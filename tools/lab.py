#!/usr/bin/env python3
"""circuit-lab helper.

  lab.py new <dir> [--board uno|nano|esp32] [--title T]   create <dir>/circuit.json
  lab.py serve <dir> [--port 8977] [--open]                editor + compile/upload/sim API on 127.0.0.1
  lab.py check <dir|circuit.json> [--json]                 wiring report (nets + errors/warnings)
  lab.py list                                              component types
  lab.py pins <type>                                       pin ids/roles of a component
  lab.py compile <dir> [--fqbn F]                          arduino-cli compile of circuit.json "code"
  lab.py upload <dir> --port P [--fqbn F]                  compile + upload to the board
  lab.py ports                                             connected boards (arduino-cli board list)
  lab.py export <dir> [-o file.html]                       single standalone HTML (view/edit, no compile)
  lab.py part <type>|all [-o preview.svg]                  validate a part definition (+ preview SVG of one part)
"""
import argparse, json, os, re, shutil, subprocess, sys, threading, time, webbrowser
from http.server import ThreadingHTTPServer, BaseHTTPRequestHandler
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
APP = ROOT / "app"
FQBN_RE = re.compile(r"^[\w.-]+:[\w.-]+:[\w.-]+(:[\w=,.-]+)?$")
PORT_RE = re.compile(r"^[\w/.:\\-]+$")
BOARDS = {"uno": ("arduino-uno", "arduino:avr:uno"), "nano": ("arduino-nano", "arduino:avr:nano"),
          "esp32": ("esp32-devkit", "esp32:esp32:esp32doit-devkit-v1")}
LIBS = {  # header -> Arduino library registry name
    "Adafruit_SSD1306.h": "Adafruit SSD1306", "Adafruit_GFX.h": "Adafruit GFX Library", "LiquidCrystal_I2C.h": "LiquidCrystal I2C",
    "DHT.h": "DHT sensor library", "Adafruit_Sensor.h": "Adafruit Unified Sensor", "Keypad.h": "Keypad", "Servo.h": "Servo",
    "ESP32Servo.h": "ESP32Servo", "U8g2lib.h": "U8g2", "NewPing.h": "NewPing", "Adafruit_SH110X.h": "Adafruit SH110X",
    "OneWire.h": "OneWire", "Adafruit_MPU6050.h": "Adafruit MPU6050", "DallasTemperature.h": "DallasTemperature", "PubSubClient.h": "PubSubClient", "ArduinoJson.h": "ArduinoJson",
}


def circuit_path(p):
    p = Path(p).expanduser().resolve()
    return p if p.suffix == ".json" else p / "circuit.json"


def load(p):
    f = circuit_path(p)
    return json.loads(f.read_text(encoding="utf-8")) if f.exists() else None


def need(cmd):
    if not shutil.which(cmd):
        sys.exit(f"'{cmd}' not found in PATH")


def run(cmd, timeout=600):
    try:
        r = subprocess.run(cmd, capture_output=True, text=True, timeout=timeout)
        return r.returncode == 0, (r.stdout + r.stderr).strip()
    except subprocess.TimeoutExpired:
        return False, "timeout"
    except FileNotFoundError as e:
        return False, str(e)


def missing_libs(log):
    out = []
    for h in sorted(set(re.findall(r"([\w/.-]+\.h): No such file or directory", log))):
        out.append({"header": h, "library": LIBS.get(os.path.basename(h))})
    return out


def build(project, fqbn, code, upload_port=None):
    if not FQBN_RE.match(fqbn or ""):
        return {"ok": False, "log": f"invalid fqbn: {fqbn}"}
    if upload_port is not None and not PORT_RE.match(upload_port):
        return {"ok": False, "log": f"invalid port: {upload_port}"}
    if not shutil.which("arduino-cli"):
        return {"ok": False, "log": "arduino-cli is not installed. Get it from https://arduino.github.io/arduino-cli/"}
    bdir = Path(project) / ".build"
    sk = bdir / "sketch"
    out = bdir / ("out-" + re.sub(r"[^\w]+", "_", fqbn))
    sk.mkdir(parents=True, exist_ok=True)
    (sk / "sketch.ino").write_text(code or "", encoding="utf-8")
    ok, log = run(["arduino-cli", "compile", "--fqbn", fqbn, "--output-dir", str(out), str(sk)])
    res = {"ok": ok, "log": log, "missing": missing_libs(log)}
    if "platform not installed" in log.lower() or "unknown fqbn" in log.lower() or "platform '" in log.lower():
        core = ":".join(fqbn.split(":")[:2])
        res["log"] += f"\n\n→ Board core missing: arduino-cli core install {core}"
    if ok:
        hexf = out / "sketch.ino.hex"
        if hexf.exists():
            res["hex"] = hexf.read_text()
        m = re.search(r"Sketch uses (\d+) bytes \((\d+)%\)", log)
        if m:
            res["size"] = f"{m.group(1)} bytes ({m.group(2)}%)"
    if ok and upload_port is not None:
        ok2, log2 = run(["arduino-cli", "upload", "-p", upload_port, "--fqbn", fqbn, "--input-dir", str(out), str(sk)])
        res["ok"] = ok2
        res["log"] = log + "\n\n--- upload ---\n" + log2
        if not ok2 and ("permission denied" in log2.lower()):
            res["log"] += "\n\n→ No permission on the serial port. On Linux: sudo usermod -aG dialout $USER (uucp on Arch), then log out and back in."
        if not ok2 and fqbn.startswith("esp32") and ("connect" in log2.lower() or "timed out" in log2.lower()):
            res["log"] += "\n\n→ ESP32: hold the BOOT button until the upload starts."
    return res


def ports():
    ok, out = run(["arduino-cli", "board", "list", "--format", "json"], 30)
    res = []
    if ok:
        try:
            data = json.loads(out)
            items = data.get("detected_ports", data) if isinstance(data, dict) else data
            for it in items:
                port = it.get("port", {})
                b = (it.get("matching_boards") or [{}])[0]
                if port.get("protocol") in ("serial", None):
                    res.append({"address": port.get("address"), "board": b.get("name"), "fqbn": b.get("fqbn"), "label": port.get("label")})
        except Exception:
            pass
    return res


def save_circuit(project, data):
    f = circuit_path(project)
    f.parent.mkdir(parents=True, exist_ok=True)
    tmp = f.with_suffix(".tmp")
    tmp.write_text(json.dumps(data, ensure_ascii=False, indent=2), encoding="utf-8")
    os.replace(tmp, f)
    if data.get("code") is not None:
        sk = f.parent / "sketch"
        sk.mkdir(exist_ok=True)
        (sk / "sketch.ino").write_text(data["code"], encoding="utf-8")
    return str(f.stat().st_mtime_ns)


def make_handler(project):
    project = Path(project).resolve()

    class H(BaseHTTPRequestHandler):
        def log_message(self, *a):
            pass

        def send(self, code, body, ctype="application/json; charset=utf-8"):
            if not isinstance(body, (bytes, bytearray)):
                body = json.dumps(body, ensure_ascii=False).encode()
            self.send_response(code)
            self.send_header("Content-Type", ctype)
            self.send_header("Content-Length", str(len(body)))
            self.send_header("Cache-Control", "no-store")
            self.end_headers()
            self.wfile.write(body)

        def body(self):
            n = int(self.headers.get("Content-Length") or 0)
            return json.loads(self.rfile.read(n) or b"{}") if n else {}

        def do_GET(self):
            path = self.path.split("?")[0]
            f = circuit_path(project)
            if path == "/api/ping":
                return self.send(200, {"ok": True, "project": str(project)})
            if path == "/api/circuit":
                return self.send(200, load(project) or {})
            if path == "/api/mtime":
                return self.send(200, {"mtime": str(f.stat().st_mtime_ns) if f.exists() else "0"})
            if path == "/api/ports":
                return self.send(200, {"ports": ports()})
            name = "index.html" if path in ("/", "") else path.lstrip("/")
            if "/" in name or name.startswith("."):
                return self.send(404, {"error": "not found"})
            p = APP / name
            if not p.is_file():
                return self.send(404, {"error": "not found"})
            ctype = {"html": "text/html", "js": "text/javascript", "css": "text/css", "svg": "image/svg+xml"}.get(p.suffix[1:], "application/octet-stream")
            return self.send(200, p.read_bytes(), ctype + "; charset=utf-8")

        def do_POST(self):
            path = self.path.split("?")[0]
            # only accept same-origin JSON posts
            origin = self.headers.get("Origin")
            if origin and not re.match(r"^http://(127\.0\.0\.1|localhost)(:\d+)?$", origin):
                return self.send(403, {"error": "forbidden origin"})
            try:
                b = self.body()
            except Exception:
                return self.send(400, {"error": "bad json"})
            if path == "/api/circuit":
                if not isinstance(b, dict) or "components" not in b:
                    return self.send(400, {"error": "not a circuit"})
                return self.send(200, {"ok": True, "mtime": save_circuit(project, b)})
            if path == "/api/compile":
                return self.send(200, build(project, b.get("fqbn"), b.get("code", "")))
            if path == "/api/upload":
                return self.send(200, build(project, b.get("fqbn"), b.get("code", ""), b.get("port") or ""))
            return self.send(404, {"error": "not found"})

    return H


def cmd_serve(a):
    project = Path(a.dir).expanduser().resolve()
    project.mkdir(parents=True, exist_ok=True)
    if not circuit_path(project).exists():
        cmd_new(argparse.Namespace(dir=str(project), board="uno", title=project.name))
    port = a.port
    for _ in range(20):
        try:
            srv = ThreadingHTTPServer(("127.0.0.1", port), make_handler(project))
            break
        except OSError:
            port += 1
    else:
        sys.exit("no free port")
    url = f"http://127.0.0.1:{port}/"
    print(f"circuit-lab: {url}  (project: {project})", flush=True)
    if a.open:
        threading.Timer(0.5, lambda: webbrowser.open(url)).start()
    try:
        srv.serve_forever()
    except KeyboardInterrupt:
        pass


def cmd_new(a):
    d = Path(a.dir).expanduser().resolve()
    f = circuit_path(d)
    if f.exists():
        print(f"exists: {f}")
        return
    t, fq = BOARDS.get(a.board, BOARDS["uno"])
    data = {"title": a.title or d.name, "board": fq,
            "components": [{"id": {"arduino-uno": "uno1", "arduino-nano": "nano1", "esp32-devkit": "esp1"}[t], "type": t, "x": 60, "y": 60, "rot": 0, "props": {}}],
            "wires": [], "steps": [], "code": "void setup() {\n}\n\nvoid loop() {\n}\n"}
    save_circuit(d, data)
    print(f"created {f}")


def node_check(args):
    need("node")
    r = subprocess.run(["node", str(APP / "check.js")] + args, text=True)
    return r.returncode


def cmd_check(a):
    f = circuit_path(a.target)
    if not f.exists():
        sys.exit(f"not found: {f}")
    sys.exit(node_check([str(f)] + (["--json"] if a.json else [])))


def cmd_compile(a):
    data = load(a.dir) or sys.exit("no circuit.json")
    r = build(Path(a.dir).resolve(), a.fqbn or data.get("board"), data.get("code", ""))
    print(r["log"])
    for m in r.get("missing", []):
        print(f"MISSING {m['header']} -> arduino-cli lib install \"{m['library']}\"" if m["library"] else f"MISSING {m['header']}")
    print("OK" if r["ok"] else "FAILED", r.get("size", ""))
    sys.exit(0 if r["ok"] else 1)


def cmd_upload(a):
    data = load(a.dir) or sys.exit("no circuit.json")
    r = build(Path(a.dir).resolve(), a.fqbn or data.get("board"), data.get("code", ""), a.port)
    print(r["log"])
    print("UPLOADED" if r["ok"] else "FAILED")
    sys.exit(0 if r["ok"] else 1)


def cmd_ports(a):
    for p in ports():
        print(f"{p['address']:<16} {p.get('board') or '?':<28} {p.get('fqbn') or ''}")


def cmd_export(a):
    data = load(a.dir) or sys.exit("no circuit.json")
    html = (APP / "index.html").read_text(encoding="utf-8")
    for name in ["components.js", "parts-extra.js", "rules.js", "sim.js", "editor.js"]:
        js = (APP / name).read_text(encoding="utf-8").replace("</script", "<\\/script")
        html = html.replace(f'<script src="{name}"></script>', f"<script>\n{js}\n</script>")
    html = html.replace('<link rel="stylesheet" href="style.css">', "<style>\n" + (APP / "style.css").read_text(encoding="utf-8") + "\n</style>")
    blob = json.dumps(data, ensure_ascii=False).replace("</", "<\\/")
    html = html.replace('<script id="embedded-circuit" type="application/json">null</script>', f'<script id="embedded-circuit" type="application/json">{blob}</script>')
    html = html.replace("<title>Circuit Lab</title>", f"<title>{data.get('title', 'Circuit Lab')}</title>")
    out = Path(a.o) if a.o else circuit_path(a.dir).parent / "circuit.html"
    out.write_text(html, encoding="utf-8")
    print(f"wrote {out}")


def cmd_part(a):
    args = ["--part", "--all" if a.type == "all" else a.type]
    if a.type != "all":
        args += ["--svg", str(Path(a.o or f"{a.type}-preview.svg").resolve())]
    sys.exit(node_check(args))


def main():
    p = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    s = p.add_subparsers(dest="cmd", required=True)
    x = s.add_parser("new"); x.add_argument("dir"); x.add_argument("--board", default="uno", choices=list(BOARDS)); x.add_argument("--title"); x.set_defaults(f=cmd_new)
    x = s.add_parser("serve"); x.add_argument("dir"); x.add_argument("--port", type=int, default=8977); x.add_argument("--open", action="store_true"); x.set_defaults(f=cmd_serve)
    x = s.add_parser("check"); x.add_argument("target"); x.add_argument("--json", action="store_true"); x.set_defaults(f=cmd_check)
    x = s.add_parser("list"); x.set_defaults(f=lambda a: sys.exit(node_check(["--list"])))
    x = s.add_parser("pins"); x.add_argument("type"); x.set_defaults(f=lambda a: sys.exit(node_check(["--pins", a.type])))
    x = s.add_parser("compile"); x.add_argument("dir"); x.add_argument("--fqbn"); x.set_defaults(f=cmd_compile)
    x = s.add_parser("upload"); x.add_argument("dir"); x.add_argument("--port", required=True); x.add_argument("--fqbn"); x.set_defaults(f=cmd_upload)
    x = s.add_parser("ports"); x.set_defaults(f=cmd_ports)
    x = s.add_parser("part"); x.add_argument("type"); x.add_argument("-o"); x.set_defaults(f=cmd_part)
    x = s.add_parser("export"); x.add_argument("dir"); x.add_argument("-o"); x.set_defaults(f=cmd_export)
    a = p.parse_args()
    a.f(a)


if __name__ == "__main__":
    main()

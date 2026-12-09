---
name: circuit-lab
license: MIT
description: Design, draw, check, simulate and upload Arduino / ESP32 electronics circuits as a realistic Tinkercad-style breadboard diagram the user can edit in the browser. Use whenever the user wants to wire or connect a microcontroller (ESP32, Arduino Uno, Nano) to parts (OLED, LCD, LED, button, servo, relay, keypad, DHT22, HC-SR04, buzzer, potentiometer, breadboard), asks "how do I connect X to Y" (if a part is missing from the library, the skill adds it), wants a wiring diagram, a step-by-step build guide, to check a circuit for mistakes, simulate a sketch, or upload code with arduino-cli. Also triggers on Arabic requests such as كيف اشبك / وصل / توصيل / دائرة / مخطط / اردوينو / esp32 / شاشة / حساس / ارفع الكود.
---

# circuit-lab

A circuit is one JSON file (`<project>/circuit.json`). The skill ships:

| Part | Path | Job |
|---|---|---|
| Editor | `app/index.html` (+ `components.js`, `rules.js`, `sim.js`, `editor.js`) | Realistic drag-and-drop 2D canvas, wiring, build steps, issue panel, code editor, live AVR simulation |
| Checker | `app/rules.js` (via `lab.py check`) | Netlist + electrical rules → errors / warnings / tips with fixes |
| Helper | `tools/lab.py` | `new`, `serve`, `check`, `list`, `pins`, `part`, `compile`, `upload`, `ports`, `export` |
| Extra parts | `app/parts-extra.js` | New parts you add go here (see "Adding a missing part") |
| Examples | `examples/uno-button-led`, `examples/esp32-oled` | Copy these as templates |

`L=<this skill's folder>/tools/lab.py` below (for example `~/.claude/skills/circuit-lab/tools/lab.py`, or wherever your agent installed it). Needs `python3`, `node`; compile, upload and sim need `arduino-cli` (with the board's core installed).

## Workflow

1. **Understand the goal and choose the simplest parts.** Before you draw anything, push back when a simpler or safer option exists (see "Advise, don't just obey").
2. **Make a project folder** next to the user's work (not inside the skill): `python3 $L new <dir> --board uno|nano|esp32 --title "..."`.
3. **Look up the parts**: `python3 $L list` gives the types. `python3 $L pins <type>` gives pin ids, offsets, roles and voltage limits. Never guess pin ids.
4. **Write `circuit.json`**, following the schema and layout rules below. Give every component and wire a `step` and write the matching `steps[]` text.
5. **Check it**: `python3 $L check <dir>`. Fix every ✖ error and ⚠ warning yourself. Leave one in only when the user insists, and tell them so. Read the "Connections" list it prints to confirm every net is what you meant.
6. **Write the sketch** into the `"code"` field and run `python3 $L compile <dir>`. If it reports `MISSING x.h → arduino-cli lib install "Name"`, tell the user which library is missing and install it once they agree. The same goes for a missing core (`arduino-cli core install esp32:esp32`).
7. **Open the editor**: run `python3 $L serve <dir>` in the background. It prints `circuit-lab: http://127.0.0.1:PORT/`. The default port is 8977, and it moves up if that one is taken. Open that URL in the browser pane (`preview_start` with `url`) or give it to the user.
8. **Explain in chat, step by step**: keep it short, one line per step that matches `steps[]`, and point them at the **Steps** panel and the ◀ ▶ buttons.
9. **When the user edits the canvas**, the editor autosaves to `circuit.json`. To review their work, read that file and run `check`, then explain each issue in plain words with the fix. You may also edit `circuit.json` directly: the open editor reloads within ~2 s and shows "Your agent updated the circuit".
10. **Upload to hardware.** Run `python3 $L ports`, confirm the port with the user, then `python3 $L upload <dir> --port /dev/ttyUSB0`. The user can also use the **⬆ Upload** button. ESP32 that won't connect: hold **BOOT**. Linux "permission denied": the user is not in the `dialout` group (`uucp` on Arch).
11. **To share**, run `python3 $L export <dir>`. It writes `circuit.html`, a single file that views and edits offline, with no compile, upload or sim.

## Advise, don't just obey

The user learns from you, so act like a careful lab partner.

- **Refuse to silently draw something harmful.** If the user asks for 3V3→GND, 5V into an ESP32 GPIO, an LED with no resistor, VCC/GND swapped, a 3.3 V-only module on 5 V, SDA/SCL swapped, or an output on GPIO 34–39, say clearly that it won't work or will damage something, explain why in one sentence, and give the correct wiring. If they still want it (for learning), draw it. The checker will show it in red.
- **Offer simpler alternatives** whenever they exist:
  - A button between the pin and GND with `INPUT_PULLUP` instead of a pull-down resistor.
  - An I2C OLED or LCD (4 wires) instead of SPI or a parallel LCD.
  - Ready-made modules (relay module, DHT on a breakout) instead of bare parts.
  - On ESP32, keep to its default I2C pins 21/22, and avoid strapping pins 0/2/12/15 and input-only pins 34–39 for outputs.
  - An external 5 V supply with a common GND for more than one servo or any motor.
  - A voltage divider (1k/2k) for 5 V signals going into an ESP32 (for example HC-SR04 ECHO), or a 3.3 V sensor variant.
  - Uno/Nano when they want to simulate here, since only AVR boards simulate.
- **Say what is not simulated.** OLED, LCD, DHT22 and HC-SR04 are drawn but not emulated. Set their `props.text` to show the expected screen.

## circuit.json schema

```json
{
  "title": "ESP32 + OLED",
  "board": "esp32:esp32:esp32doit-devkit-v1",
  "components": [
    {"id": "esp1",  "type": "esp32-devkit",  "x": 60,  "y": 60, "rot": 0, "props": {}, "step": 1},
    {"id": "oled1", "type": "oled-ssd1306",  "x": 260, "y": 10, "rot": 0, "props": {"text": "Hello\nESP32!"}, "step": 1}
  ],
  "wires": [
    {"id": "w1", "from": "esp1.3V3", "to": "oled1.VCC", "color": "red",
     "points": [[230,250],[230,-20],[310,-20]], "step": 2, "note": "3.3V → VCC"}
  ],
  "steps": [ {"title": "The parts", "text": "…"}, {"title": "Power", "text": "Red wire from **3V3** to **VCC**."} ],
  "code": "…Arduino sketch…"
}
```

- `board` is the arduino-cli FQBN used for compile and upload. Uno `arduino:avr:uno`, Nano `arduino:avr:nano`, ESP32 DevKit `esp32:esp32:esp32doit-devkit-v1` (or `esp32:esp32:esp32`).
- Endpoints are `"<componentId>.<pinId>"`. Breadboard holes are `bb1.a12`, `bb1.j3`, and rails are `bb1.T+5`, `bb1.T-5`, `bb1.B+5`, `bb1.B-5`.
- `rot` is 0, 90, 180 or 270, clockwise about the part's centre.
- `step` is the 1-based index into `steps`. In build mode, items with a higher step are hidden and the current step glows. Items without `step` are always shown.
- `steps[].text` supports `**bold**`, `` `code` `` and newlines.
- `points` are optional bend points in world coordinates. Without them the wire is a straight line.
- `props` per type: led `color` (red/green/blue/yellow/white/orange); resistor `ohms`; potentiometer `value` 0–1023; servo `angle`; oled/lcd `text` (display only).

## Layout rules (to look like the Tinkercad reference)

- **Units**: 10 px = 0.1″, one breadboard pitch. A pin's world position at `rot: 0` is `comp.x + pin.x, comp.y + pin.y`, with offsets from `lab.py pins`.
- **Placement**: put the board on the left (Uno 270×210, ESP32 120×210, Nano 80×180), the breadboard (320×200) to its right with a ~50 px gap, and modules above, right or below. Don't let parts overlap.
- **Breadboard holes**: x = `bb.x + 15 + (col-1)*10`. y = `bb.y` + a 45, b 55, c 65, d 75, e 85 | f 115, g 125, h 135, i 145, j 155 | rails T+ 15, T- 25, B+ 175, B- 185. Columns 6, 12, 18, 24 and 30 have no rail hole.
- **Connectivity**: each column's a–e holes are joined, and so are its f–j holes. The two halves are not joined. Each rail is joined along its length. The top and bottom rails are not joined: bridge them with wires.
- **Parts on the breadboard need no wire.** Set `x,y` so each pin lands exactly on a hole (`comp.x = holeX - pin.x`). Pins within 3 px of a hole auto-connect.
  - LED (`K` at 5,45, `A` at 15,45): legs in row e, body above.
  - Resistor (pins 5,5 and 45,5): spans 4 columns.
  - Button (30×40, legs 20 apart and 30 apart): straddles the centre gap, rows e and f.
  - Never put both legs of a part in the same column half. The checker flags this.
- **Wire colours**: red = power (5V/3V3/VIN/+ rail), black = GND, blue = SDA, yellow = SCL. Use green, orange, purple, cyan or white for other signals. Use the same colour for the same signal everywhere.
- **Neat routing**: use orthogonal bends (`points`) with separate "lanes" spaced 10 px apart, so parallel wires don't sit on top of each other and don't cross through part bodies. Leave the board's header vertically (up from top headers, down from bottom headers) and come into module pins from the side the pins face.
- After writing, run `check`. If you can, open the editor and take a screenshot to confirm it looks clean. Fix overlaps by moving lanes.

## Parts library

Boards: `arduino-uno`, `arduino-nano`, `esp32-devkit`.
Basic: `breadboard`, `resistor`.
Input: `button`, `potentiometer`, `ldr`, `keypad-4x4`.
Output: `led`, `buzzer`, `servo`, `relay`.
Display: `oled-ssd1306`, `lcd1602-i2c`.
Sensor: `dht22`, `hc-sr04`, `mpu6050`.

Plus any parts in `app/parts-extra.js` (for example `mpu6050`). Always run `python3 $L list` for the current list.

## Adding a missing part (do it yourself)

If the user's circuit needs a part that `list` doesn't have (MPU6050, NeoPixel, stepper driver, a different board…), **don't refuse and don't substitute silently. Add it**, then use it:

1. **Get the real pinout.** Use the module's actual header order and pin names (from the datasheet or a breakout's silkscreen; search the web if you can). Note each pin's voltage range, I2C/PWM role, and whether its output is 5 V.
2. **Write a `CL.define('type-id', {...})` block in `app/parts-extra.js`.** Never edit `components.js`. Copy the `mpu6050` block there as a template.
   - `type-id`: lowercase-with-dashes. `cat`: boards, basic, input, output, display or sensor.
   - Size it to the real module: 1 mm ≈ 4 px (10 px = 0.1″). Put header pins 10 px apart on one line, the way they sit on the real board, so the part fits breadboard holes.
   - Give every pin the right `role` (table below). This is what lets the checker catch wiring mistakes on the new part: `vcc` with the true `vmin`/`vmax`, `gnd`, `sig` with `func: 'SDA'|'SCL'|'PWM'`, `dir`, `outV: 5` for 5 V outputs, `req: true` for pins that must be wired, `nc` for unused pins.
   - Draw it realistically with `CL.H` helpers and the shared `cl-*` gradients: PCB colour, chips (`qfn`), SMD parts (`smd`), header (`malePins`), mounting holes (`hole`), labels (`txt`).
   - New boards also need `board: true`, `logic` (3.3 or 5), `fqbn`, and `io` pins with `funcs`.
3. **Validate**: `python3 $L part <type-id>`. It must print ✔. Fix every ERROR. It also writes `<type-id>-preview.svg` (pins circled in red): open it, or take a screenshot, and check that it looks like the real module and the pins sit on the header.
4. **Run `python3 $L part all`** to confirm nothing else broke.
5. **If the part needs a special rule** (for example "needs a 1000 µF capacitor" or "never drive from a GPIO"), add it in `app/rules.js` → `check()`, near the existing per-type rules.
6. **Tell the user** that you added the part and that it lives in `app/parts-extra.js`, so it's available in future circuits too. If the module needs a library, add its header to `LIBS` in `tools/lab.py`.

Pin roles:

| Role | Meaning |
|---|---|
| `pwr` (v, src) | power source |
| `gnd` (src for boards) | ground |
| `io` (funcs, sim) | GPIO |
| `vcc` (vmin/vmax) | module power input |
| `sig` (func SDA/SCL/PWM, dir, outV, req, pullup) | module signal |
| `pass` | passive lead |
| `nc` | not connected / unused |

## What the checker catches (codes)

| Severity | Codes |
|---|---|
| Errors | `short`, `power-conflict`, `overvoltage-gpio`, `module-overvoltage`, `vcc-to-gnd`, `gnd-to-power`, `no-power`, `no-ground`, `i2c-swapped`, `i2c-wrong-pin` (Uno), `input-only-pin`, LED straight on 5V |
| Warnings | `led-no-resistor`, `led-reversed`, `led-shorted`, `button-shorted`, `floating-input`, `module-undervoltage`, `powered-from-gpio`, `gpio-to-power`, `gpio-to-gnd`, `i2c-nondefault` (ESP32), `level-shift`, `needs-pwm`, `pot-not-analog`, `pot-ends`, `keypad-pins`, `unconnected` |
| Tips | `use-input-pullup`, `strap-pin`, `serial-pins`, `needs-pullup`, `servo-power`, `resistor-shorted` |

## Simulation

Simulation covers Uno and Nano only. It compiles with arduino-cli and runs the HEX in avr8js, loaded from esm.sh, so it needs internet.

It handles:

- digital I/O and pull-ups
- buttons and the keypad matrix (click them)
- LEDs (through resistors) and the onboard L LED
- buzzer (on or toggling), relay, servo (pulse width)
- `analogRead` from a potentiometer (the slider in Properties)
- Serial output in the "Serial Monitor" box

ESP32 gets compile and upload only.

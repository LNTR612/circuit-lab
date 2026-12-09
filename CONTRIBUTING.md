# Contributing to Circuit Lab

Thanks for helping! The most useful contributions are **new parts**, **new wiring checks**, and **bug reports with a `circuit.json` attached**.

## Setup

```bash
git clone https://github.com/LNTR612/circuit-lab.git
cd circuit-lab
python3 tools/lab.py part all                               # validate every part
python3 tools/lab.py check examples/uno-button-led          # run the wiring checker
python3 tools/lab.py serve examples/uno-button-led          # open the editor at http://127.0.0.1:8977/
```

You need Python 3.8+ and Node.js. Compiling, simulating and uploading also need [`arduino-cli`](https://arduino.github.io/arduino-cli/). There are no npm or pip dependencies.

## Adding a part

New parts go in **`app/parts-extra.js`**. Don't edit `components.js` for new parts. Copy the `mpu6050` block as a template:

```js
CL.define('my-part', {
  name: 'My part', cat: 'sensor',        // boards | basic | input | output | display | sensor
  w: 90, h: 64,                          // size in px — 10 px = 0.1" (one breadboard pitch)
  pins: [
    { id: 'VCC', x: 10, y: 58, role: 'vcc', vmin: 3.3, vmax: 5.5 },
    { id: 'GND', x: 20, y: 58, role: 'gnd' },
    { id: 'SDA', x: 30, y: 58, role: 'sig', func: 'SDA', dir: 'bi', req: true },
  ],
  draw(props, sim) { return `<rect … fill="url(#cl-blue)"/>` + CL.H.malePins(this.pins, 'up'); },
});
```

Checklist:

1. **Use the real pinout**: the same pin names and order as the real module's header.
2. **Size it to the real module** (1 mm ≈ 4 px). Put the header pins 10 px apart so the part fits breadboard holes.
3. **Set the right `role` on every pin.** Roles drive the wiring checker:

   | Role | Use for |
   |---|---|
   | `vcc` + `vmin`/`vmax` | module power input |
   | `gnd` | ground |
   | `sig` + `func` (`SDA`/`SCL`/`PWM`), `dir` (`in`/`out`/`bi`), `outV` (e.g. `5` for 5 V outputs), `req` (must be wired) | signals |
   | `pass` | passive leads (resistor legs, switch legs) |
   | `nc` | unused pins |
   | `pwr` / `io` | boards only |

4. **Make it look real.** Use the helpers in `CL.H` (`txt`, `malePins`, `hole`, `qfn`, `smd`, `smdLed`, `leg`…) and the shared gradients (`url(#cl-metal)`, `url(#cl-gold)`, `url(#cl-blue)`, `url(#cl-glass)`…). Look at the existing parts in `components.js` for ideas.
5. **Validate it**:
   ```bash
   python3 tools/lab.py part my-part    # must print ✔, and writes my-part-preview.svg
   python3 tools/lab.py part all
   ```
   Open the preview SVG and check that the red pin circles sit on the header.
6. If the part needs an Arduino library, add its header → library name to `LIBS` in `tools/lab.py`.
7. Add the part to the parts list in `README.md` and `SKILL.md`.

## Adding a wiring check

Rules live in `app/rules.js` → `check()`. Each issue is:

```js
add(level /* 'error' | 'warn' | 'info' */, 'kebab-code', 'What is wrong, in plain words.', 'How to fix it.', [nodes]);
```

Keep messages short and friendly, and always include a concrete fix. Test it with a small `circuit.json` that triggers the rule: `python3 tools/lab.py check that.json`.

## Pull requests

- Keep each PR focused: one part, or one rule, or one fix.
- Run `python3 tools/lab.py part all` and check both examples before opening it.
- Include a screenshot when you change how something looks.
- The code is plain JavaScript (no build step) and standard-library Python. Please keep it that way.

## Reporting bugs

Open an issue with:

- what you expected and what happened;
- the `circuit.json` (or a screenshot of the editor);
- your OS, browser and `arduino-cli version` for compile and upload problems.

By contributing you agree that your work is released under the [MIT License](LICENSE).

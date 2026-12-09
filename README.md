# Circuit Lab — an AI agent skill for Arduino & ESP32 circuits

Circuit Lab is an [Agent Skill](https://agentskills.io/) (`SKILL.md` format). It works with any AI coding agent that supports skills, including Claude Code, OpenAI Codex, Cursor, GitHub Copilot, Gemini CLI and OpenCode. Your agent uses it to design, draw, check, simulate and upload microcontroller circuits. Each circuit is drawn as a realistic, Tinkercad-style breadboard diagram that you can edit in the browser.

![Circuit Lab editor: ESP32 wired to an SSD1306 OLED, with step-by-step build guide](docs/screenshot.png)

Ask your agent something like *"How do I connect an OLED to my ESP32?"* and it builds the following for you:

- A **realistic wiring diagram**: real-looking boards, parts and colour-coded wires, so you can see exactly which wire goes where.
- A **step-by-step build guide**: build mode highlights one step at a time.
- A **wiring check** that warns about mistakes and suggests fixes:
  - shorts (3V3 → GND)
  - an LED with no resistor
  - swapped SDA/SCL
  - a 5V signal into a 3.3V pin
  - a floating button input
  - …
- **Any part you need**: if a module isn't in the library, the agent draws it from the real pinout and adds it.
- **Working code** that you can simulate in the browser (Uno/Nano) and upload to a real board with `arduino-cli`.

## Features

| | |
|---|---|
| **Editor** | Drag parts from the palette, wire pin to pin, add bend points, rotate, undo/redo, zoom/pan. Parts snap into breadboard holes. Changes autosave to `circuit.json`. |
| **Parts** | Arduino Uno R3, Arduino Nano, ESP32 DevKit V1, half breadboard, LED, resistor (colour bands), push button, potentiometer, LDR, buzzer, SG90 servo, 5V relay module, SSD1306 OLED, 16x2 I2C LCD, DHT22, HC-SR04, MPU6050, 4x4 keypad. **Missing a part? The agent adds it for you**: it writes the part from the real pinout, validates it, and keeps it for future circuits. |
| **Checker** | Builds the netlist (breadboard strips and rails included) and reports errors, warnings and tips, each with a fix |
| **Simulation** | AVR emulation via [avr8js](https://github.com/wokwi/avr8js): LEDs, buttons, keypad, potentiometer, buzzer, relay, servo and Serial Monitor |
| **Hardware** | Compile and upload with `arduino-cli`. Missing libraries are detected and named. |
| **Export** | Standalone single-file HTML viewer, plus an SVG image |

## Install

**Any agent**, with the [`skills`](https://www.npmjs.com/package/skills) installer:

```bash
npx skills add LNTR612/circuit-lab
```

**Or manually:** clone the repo into your agent's skills folder.

| Agent | Global skills folder |
|---|---|
| Claude Code | `~/.claude/skills/` |
| OpenAI Codex | `~/.codex/skills/` |
| Cursor | `~/.cursor/skills/` |
| GitHub Copilot | `~/.copilot/skills/` |
| Gemini CLI | `~/.gemini/skills/` |
| OpenCode | `~/.config/opencode/skills/` |

```bash
git clone https://github.com/LNTR612/circuit-lab.git ~/.claude/skills/circuit-lab
```

(Replace `~/.claude/skills` with your agent's folder from the table.)

Requirements:

- Python 3.8+ (standard library only)
- Node.js (optional; used for the CLI checker)
- [`arduino-cli`](https://arduino.github.io/arduino-cli/), needed for compiling, simulating and uploading. Install the cores you need:

```bash
arduino-cli core install arduino:avr
arduino-cli core install esp32:esp32
```

## Use it without an agent

```bash
L=~/.claude/skills/circuit-lab/tools/lab.py   # or your install path
python3 $L new my-project --board uno      # start a project
python3 $L serve my-project                # open the editor at http://127.0.0.1:8977/
python3 $L check my-project                # run the wiring checker
python3 $L compile my-project              # verify the sketch
python3 $L ports                           # list connected boards
python3 $L upload my-project --port /dev/ttyUSB0
python3 $L export my-project               # standalone circuit.html
python3 $L list                            # available parts
python3 $L part all                        # validate every part definition
python3 $L pins esp32-devkit               # pins of a part
```

Try the examples:

```bash
python3 ~/.claude/skills/circuit-lab/tools/lab.py serve ~/.claude/skills/circuit-lab/examples/uno-button-led
```

## Layout

```
SKILL.md          instructions the agent follows
app/              browser editor (index.html, editor.js, style.css)
  components.js   SVG part library + pin definitions
  rules.js        netlist + electrical rule checker
  sim.js          AVR simulation
  parts-extra.js  extra parts (add new ones here)
  check.js        node CLI for the checker + part validator
tools/lab.py      local server + CLI (check, compile, upload, export)
examples/         ready-made circuits
```

The server binds to `127.0.0.1` only.

## Contributing

New parts, wiring checks and bug reports are welcome. See [CONTRIBUTING.md](CONTRIBUTING.md). New parts go in `app/parts-extra.js`.

## License

[MIT](LICENSE) © LNTR612 - Abdullah AL-humaidi

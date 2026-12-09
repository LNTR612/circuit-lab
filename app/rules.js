/* circuit-lab: netlist + electrical rule checker. Shared by the browser editor and `lab.py check`. */
(function (root, factory) {
  const lib = factory(typeof module === 'object' && module.exports ? require('./components.js') : root.CircuitLib);
  if (typeof module === 'object' && module.exports) module.exports = lib;
  else root.CircuitRules = lib;
})(typeof self !== 'undefined' ? self : this, function (CL) {
  'use strict';
  const T = CL.types;

  function split(node) { const i = node.indexOf('.'); return i < 0 ? [node, ''] : [node.slice(0, i), node.slice(i + 1)]; }

  /* Build electrical nets.
   * opts.resistors: treat resistors as conductors   opts.closed: extra [nodeA,nodeB] edges (pressed switches) */
  function buildNets(circuit, opts = {}) {
    const parent = new Map();
    const find = n => { let r = n; while (parent.get(r) !== r) r = parent.get(r); let c = n; while (parent.get(c) !== r) { const nx = parent.get(c); parent.set(c, r); c = nx; } return r; };
    const add = n => { if (!parent.has(n)) parent.set(n, n); };
    const union = (a, b) => { if (!parent.has(a) || !parent.has(b)) return false; const ra = find(a), rb = find(b); if (ra !== rb) parent.set(ra, rb); return true; };
    const comps = new Map();
    const bad = [];
    for (const c of circuit.components || []) {
      const t = T[c.type]; if (!t) { bad.push({ code: 'unknown-type', comp: c.id, type: c.type }); continue; }
      comps.set(c.id, c);
      for (const p of t.pins) add(c.id + '.' + p.id);
      for (const b of t.buses) for (let i = 1; i < b.length; i++) union(c.id + '.' + b[0], c.id + '.' + b[i]);
      if (opts.resistors && c.type === 'resistor') union(c.id + '.1', c.id + '.2');
    }
    // parts pushed into breadboard holes
    const holes = new Map(), inserted = [];
    for (const c of comps.values()) if (T[c.type].breadboard) for (const p of T[c.type].pins) { const q = CL.pinPos(c, p.id); holes.set(Math.round(q.x) + ',' + Math.round(q.y), c.id + '.' + p.id); }
    if (holes.size) for (const c of comps.values()) {
      const t = T[c.type]; if (t.breadboard || t.board) continue;
      for (const p of t.pins) {
        const q = CL.pinPos(c, p.id); let hit = null;
        for (let dx = -3; dx <= 3 && !hit; dx++) for (let dy = -3; dy <= 3 && !hit; dy++) hit = holes.get(Math.round(q.x + dx) + ',' + Math.round(q.y + dy));
        if (hit) { union(c.id + '.' + p.id, hit); inserted.push([c.id + '.' + p.id, hit]); }
      }
    }
    for (const w of circuit.wires || []) if (!union(w.from, w.to)) bad.push({ code: 'bad-wire', wire: w.id, from: w.from, to: w.to });
    for (const [a, b] of opts.closed || []) union(a, b);
    const nets = new Map();
    for (const n of parent.keys()) { const r = find(n); if (!nets.has(r)) nets.set(r, []); nets.get(r).push(n); }
    const info = node => { const [cid, pid] = split(node); const c = comps.get(cid); const t = c && T[c.type]; return t ? { comp: c, t, pin: t.pinMap[pid], node } : null; };
    return { find, nets, info, comps, inserted, bad, netOf: n => (parent.has(n) ? nets.get(find(n)) : null) };
  }

  function label(N, node) {
    const i = N.info(node); if (!i) return node;
    return `${i.comp.label || i.t.name} [${i.comp.id}] · ${i.pin.label || i.pin.id}`;
  }
  const short = (N, node) => { const i = N.info(node); return i ? `${i.comp.label || i.t.name} ${i.pin.label || i.pin.id}` : node; };

  function classify(N, members) {
    const r = { pwr: [], gnd: [], io: [], vcc: [], mgnd: [], sig: [], other: [], real: [] };
    for (const n of members) {
      const i = N.info(n); if (!i) continue;
      if (!i.pin.bb) r.real.push(n);
      const p = i.pin;
      if (p.role === 'pwr') r.pwr.push(n);
      else if (p.role === 'gnd') (p.src ? r.gnd : r.mgnd).push(n);
      else if (p.role === 'io') r.io.push(n);
      else if (p.role === 'vcc') r.vcc.push(n);
      else if (p.role === 'sig') r.sig.push(n);
      else if (!p.bb) r.other.push(n);
    }
    return r;
  }
  const boardName = (N, n) => N.info(n).comp.label || N.info(n).t.name;
  const logicOf = (N, n) => N.info(n).t.logic || 5;
  const volt = (N, list) => Math.max(...list.map(n => N.info(n).pin.v));
  const INPUT_ONLY_FIX = 'GPIO 34, 35, 36 (VP) and 39 (VN) are input-only. Use D4, D5, D18, D19, D23 or D25–D27 instead.';

  function check(circuit) {
    const N = buildNets(circuit);
    const issues = [];
    const add = (level, code, msg, fix, nodes = []) => issues.push({ level, code, msg, fix, nodes });
    for (const b of N.bad) {
      if (b.code === 'unknown-type') add('error', b.code, `Unknown part type "${b.type}" (${b.comp}).`, 'Use a type from the library: ' + Object.keys(T).join(', '));
      else add('error', b.code, `Wire ${b.wire || ''} points to a pin that doesn't exist: ${b.from} → ${b.to}.`, 'Check the part id and pin id (lab.py pins <type>).');
    }
    const C = new Map();
    for (const [root, members] of N.nets) C.set(root, classify(N, members));
    const netC = n => C.get(N.find(n));
    const isolated = n => netC(n).real.length <= 1;
    const hasResistorTo = (n, kind) => {
      for (const m of N.netOf(n)) { const i = N.info(m); if (!i || i.comp.type !== 'resistor') continue; const other = i.comp.id + '.' + (i.pin.id === '1' ? '2' : '1'); if (netC(other)[kind].length) return true; }
      return false;
    };
    const list = (ns) => ns.map(n => short(N, n)).join(', ');

    for (const [, c] of C) {
      if (c.pwr.length && c.gnd.length) add('error', 'short', `Short circuit: ${list(c.pwr)} is wired straight to GND. This can burn the regulator or the USB port.`, 'Remove that wire now. Power goes to VCC, ground goes to GND.', [...c.pwr, ...c.gnd]);
      if (new Set(c.pwr.map(n => N.info(n).pin.v)).size > 1) add('error', 'power-conflict', `Two different supply voltages are joined: ${c.pwr.map(n => short(N, n)).join(' and ')}.`, "Never tie 5V and 3.3V together. Pick one.", c.pwr);
      for (const n of c.io) {
        const lg = logicOf(N, n);
        if (c.pwr.length) {
          const v = volt(N, c.pwr);
          if (v > lg + 0.3) add('error', 'overvoltage-gpio', `${short(N, n)} gets ${v}V, but ${boardName(N, n)} pins only tolerate ${lg}V. The pin can be destroyed.`, 'Use a voltage divider or a level shifter, or feed it from 3.3V.', [n, ...c.pwr]);
          else add('warn', 'gpio-to-power', `${short(N, n)} is tied directly to power. If the code sets it as OUTPUT LOW, it shorts.`, 'Put a 1k–10k resistor in between, or only use it as INPUT.', [n, ...c.pwr]);
        }
        if (c.gnd.length) add('warn', 'gpio-to-gnd', `${short(N, n)} is tied directly to GND. If the code drives it HIGH, it shorts.`, 'Put a resistor or a button in between instead of a bare wire.', [n, ...c.gnd]);
        const f = N.info(n).pin.funcs || [];
        if (c.real.length > 1) {
          if (f.includes('STRAP')) add('info', 'strap-pin', `${short(N, n)} is an ESP32 strapping pin: its level at power-up affects boot${N.info(n).pin.gpio === 12 ? ' (GPIO12 pulled HIGH at boot stops it from starting)' : ''}.`, 'If uploading or booting acts up, move it to D18, D19 or D23.', [n]);
          if ((f.includes('RX') || f.includes('TX')) && N.info(n).t.logic === 5) add('info', 'serial-pins', `${short(N, n)} is shared with the USB serial port. Uploads or Serial Monitor may fail while it's connected.`, 'Use D2–D13 instead.', [n]);
        }
      }
      for (const n of c.vcc) {
        const p = N.info(n).pin;
        if (c.pwr.length) {
          const v = volt(N, c.pwr);
          if (v > p.vmax + 0.2) add('error', 'module-overvoltage', `${short(N, n)} is rated up to ${p.vmax}V but is connected to ${v}V.`, 'Power it from 3.3V.', [n, ...c.pwr]);
          else if (v < p.vmin - 0.2) add('warn', 'module-undervoltage', `${short(N, n)} needs at least ${p.vmin}V but only gets ${v}V. It may misbehave or not work.`, v < 5 ? 'Power it from 5V or VIN.' : 'Use a higher supply.', [n, ...c.pwr]);
        } else if (c.gnd.length) add('error', 'vcc-to-gnd', `${short(N, n)} is connected to GND instead of power. The part won't turn on.`, 'Move the wire to 5V or 3.3V, whichever the part needs.', [n, ...c.gnd]);
        else if (c.io.length) add('warn', 'powered-from-gpio', `${short(N, n)} is powered from a GPIO pin (${list(c.io)}). It can't supply enough current and may damage the pin.`, 'Connect VCC directly to 5V or 3.3V.', [n, ...c.io]);
        else if (isolated(n)) add('warn', 'unconnected', `${short(N, n)} is not connected. The part has no power.`, 'Wire it to 5V or 3.3V on the board.', [n]);
        else add('error', 'no-power', `${short(N, n)} is wired up but never reaches a power source.`, 'Trace the line and connect it to 5V or 3.3V.', [n]);
      }
      for (const n of c.mgnd) {
        if (c.pwr.length) { add('error', 'gnd-to-power', `${short(N, n)} is connected to power (${list(c.pwr)}). The polarity is reversed.`, 'Swap the two wires: GND to GND, VCC to power.', [n, ...c.pwr]); continue; }
        if (c.gnd.length) continue;
        if (isolated(n)) add('warn', 'unconnected', `${short(N, n)} is not connected to GND.`, 'Wire it to any GND pin on the board.', [n]);
        else if (c.io.length) add('warn', 'gnd-on-gpio', `${short(N, n)} goes to a GPIO pin instead of GND.`, 'Move it to GND.', [n, ...c.io]);
        else add('error', 'no-ground', `${short(N, n)} is wired up but never reaches the board's GND.`, 'Every part must share the same ground (GND).', [n]);
      }
      for (const n of c.sig) {
        const p = N.info(n).pin;
        if (p.func === 'SDA' || p.func === 'SCL') {
          const other = p.func === 'SDA' ? 'SCL' : 'SDA';
          if (!c.io.length) { if (isolated(n) || p.req) add('warn', 'unconnected', `${short(N, n)} (${p.func}) is not connected to the microcontroller.`, `Wire it to the board's ${p.func} pin.`, [n]); continue; }
          for (const m of c.io) {
            const f = N.info(m).pin.funcs || [];
            if (f.includes(p.func)) continue;
            if (f.includes(other)) add('error', 'i2c-swapped', `${short(N, n)} is on ${short(N, m)}, which is the ${other} pin. SDA and SCL are swapped.`, 'Swap the SDA and SCL wires.', [n, m]);
            else if (N.info(m).t.logic === 3.3) add('warn', 'i2c-nondefault', `${p.func} is on ${short(N, m)}, which isn't the ESP32's default I2C pin (SDA = D21, SCL = D22).`, `Move it to ${p.func === 'SDA' ? 'D21' : 'D22'}, or call Wire.begin(SDA, SCL) with your pin numbers.`, [n, m]);
            else add('error', 'i2c-wrong-pin', `${p.func} is on ${short(N, m)}. On Uno/Nano, I2C is fixed: SDA = A4, SCL = A5.`, `Move it to ${p.func === 'SDA' ? 'A4' : 'A5'} (or the ${p.func} header pin next to AREF on the Uno).`, [n, m]);
          }
          continue;
        }
        if (!c.io.length && !c.pwr.length && !c.gnd.length) { if (p.req) add('warn', 'unconnected', `${short(N, n)} is not connected to the microcontroller.`, 'Wire it to a GPIO pin.', [n]); continue; }
        for (const m of c.io) {
          const f = N.info(m).pin.funcs || [];
          if ((p.dir === 'in' || p.dir === 'bi') && (f.includes('IN_ONLY') || f.includes('ANALOG_ONLY'))) add('error', 'input-only-pin', `${short(N, m)} is input-only, so it can't drive ${short(N, n)}.`, f.includes('ANALOG_ONLY') ? 'A6/A7 on the Nano are analog-read only. Use D2–D13.' : INPUT_ONLY_FIX, [n, m]);
          if (p.outV && p.outV > logicOf(N, m) + 0.3) add('warn', 'level-shift', `${short(N, n)} outputs ${p.outV}V into ${short(N, m)}, which only tolerates ${logicOf(N, m)}V.`, 'Add a voltage divider: 1kΩ from the signal to the pin, 2kΩ from the pin to GND.', [n, m]);
          if (p.func === 'PWM' && !f.includes('PWM')) add('warn', 'needs-pwm', `${short(N, n)} needs a PWM pin, and ${short(N, m)} isn't one.`, N.info(m).t.logic === 5 ? 'Use one of 3, 5, 6, 9, 10, 11.' : 'Most ESP32 pins support PWM. Avoid 34–39.', [n, m]);
        }
        if (p.pullup && c.io.length && !hasResistorTo(n, 'pwr')) add('info', 'needs-pullup', `${short(N, n)} needs a ${p.pullup} pull-up to VCC (most breakout boards already include one).`, `If you're using the bare sensor, add a ${p.pullup} resistor between DATA and VCC.`, [n]);
      }
    }

    for (const comp of N.comps.values()) {
      const t = T[comp.type], id = comp.id, nm = comp.label || t.name;
      if (comp.type === 'led') {
        const a = netC(id + '.A'), k = netC(id + '.K');
        if (N.find(id + '.A') === N.find(id + '.K')) { add('warn', 'led-shorted', `Both legs of ${nm} [${id}] are on the same net, so it can never light.`, 'On a breadboard, put each leg in a different column.', [id + '.A']); continue; }
        for (const m of a.io.concat(k.io)) { const f = N.info(m).pin.funcs || []; if (f.includes('IN_ONLY') || f.includes('ANALOG_ONLY')) add('error', 'input-only-pin', `${short(N, m)} is input-only, so it can't light ${nm} [${id}].`, f.includes('ANALOG_ONLY') ? 'Use D2–D13.' : INPUT_ONLY_FIX, [m, id + '.A']); }
        const aDrive = a.pwr.length || a.io.length, kDrive = k.pwr.length || k.io.length;
        if (aDrive && k.gnd.length) add(a.pwr.length ? 'error' : 'warn', 'led-no-resistor', `${nm} [${id}] has no current-limiting resistor. ${a.pwr.length ? 'It will burn out.' : 'It can burn out or stress the pin.'}`, 'Add a 220Ω–330Ω resistor in series (on either leg).', [id + '.A', id + '.K']);
        else if (a.gnd.length && kDrive) add('warn', 'led-reversed', `${nm} [${id}] is backwards: the long leg (+) is on GND.`, 'Flip it: long leg (anode) to the signal, short leg (cathode) to GND.', [id + '.A', id + '.K']);
        else if (isolated(id + '.A') && isolated(id + '.K')) add('info', 'unconnected', `${nm} [${id}] isn't connected to anything.`, 'Plug it into the breadboard or wire its legs.', [id + '.A']);
      }
      if (comp.type === 'resistor' && N.find(id + '.1') === N.find(id + '.2') && !isolated(id + '.1')) add('info', 'resistor-shorted', `Both legs of resistor [${id}] are on the same net, so it does nothing.`, 'On a breadboard, put each leg in a different column.', [id + '.1']);
      if (comp.type === 'button') {
        if (N.find(id + '.1a') === N.find(id + '.2a')) { add('warn', 'button-shorted', `Button [${id}] is placed wrong: both sides are always connected, so it reads as permanently pressed.`, 'Rotate it 90° or seat it across the centre gap of the breadboard.', [id + '.1a', id + '.2a']); continue; }
        const s1 = netC(id + '.1a'), s2 = netC(id + '.2a');
        for (const [x, y, nx] of [[s1, s2, id + '.1a'], [s2, s1, id + '.2a']]) {
          if (!x.io.length) continue;
          if (y.gnd.length) add('info', 'use-input-pullup', `Button [${id}] sits between ${short(N, x.io[0])} and GND.`, 'Use pinMode(pin, INPUT_PULLUP): it reads LOW when pressed and HIGH when released. No resistor needed.', [x.io[0]]);
          else if (y.pwr.length && !hasResistorTo(nx, 'gnd')) add('warn', 'floating-input', `Button [${id}] connects ${short(N, x.io[0])} to power, but there's no pull-down resistor. When released, the pin floats and reads random values.`, 'Simplest fix: wire the other side to GND instead and use INPUT_PULLUP. Or add a 10k resistor from the pin to GND.', [x.io[0]]);
        }
      }
      if (comp.type === 'potentiometer') {
        const w = netC(id + '.W');
        for (const m of w.io) if (!(N.info(m).pin.funcs || []).includes('ADC')) add('warn', 'pot-not-analog', `The wiper of potentiometer [${id}] is on ${short(N, m)}, which can't read analog values.`, N.info(m).t.logic === 5 ? 'Use A0–A5.' : 'Use D32, D33, D34, D35, VP or VN (ADC1).', [id + '.W', m]);
        const e1 = netC(id + '.1'), e2 = netC(id + '.2');
        if (w.io.length && !((e1.pwr.length && e2.gnd.length) || (e2.pwr.length && e1.gnd.length))) add('warn', 'pot-ends', `Potentiometer [${id}] needs one end on power and the other on GND, so the wiper gives a changing value.`, 'Wire one end to 5V (3.3V on ESP32) and the other to GND.', [id + '.1', id + '.2']);
      }
      if (comp.type === 'keypad-4x4') {
        const miss = t.pins.filter(p => !netC(id + '.' + p.id).io.length).map(p => p.id);
        if (miss.length && miss.length < 8) add('warn', 'keypad-pins', `Keypad [${id}]: pins ${miss.join(', ')} aren't connected to GPIO pins.`, 'The keypad needs 8 pins: 4 rows and 4 columns, each on its own GPIO.', miss.map(p => id + '.' + p));
        else if (miss.length === 8) add('info', 'unconnected', `Keypad [${id}] isn't connected.`, 'Wire R1–R4 and C1–C4 to 8 GPIO pins (on an Uno, for example D9 down to D2).', []);
      }
      if (comp.type === 'servo') {
        const v = netC(id + '.V+');
        if (v.pwr.some(n => !N.info(n).pin.vin && N.info(n).pin.v === 5)) add('info', 'servo-power', `Servo [${id}] is powered from the board's 5V pin. One SG90 is fine.`, 'For several servos or a bigger one, use an external 5V supply and join its GND to the board GND.', [id + '.V+']);
      }
    }
    const seen = new Set();
    const out = issues.filter(i => { const k = i.code + '|' + i.nodes.slice().sort().join(','); if (seen.has(k)) return false; seen.add(k); return true; });
    const order = { error: 0, warn: 1, info: 2 };
    return out.sort((a, b) => order[a.level] - order[b.level]);
  }

  /* Human readable connection list: one line per net that joins 2+ real pins on different parts */
  function describe(circuit) {
    const N = buildNets(circuit);
    const lines = [];
    for (const [, members] of N.nets) {
      const real = members.filter(n => { const i = N.info(n); return i && !i.pin.bb; });
      if (real.length < 2) continue;
      if (new Set(real.map(n => split(n)[0])).size < 2) continue;
      const via = members.filter(n => { const i = N.info(n); return i && i.pin.bb; });
      lines.push({ pins: real.map(n => label(N, n)), nodes: real, via: via.length ? [...new Set(via.map(n => { const [c, p] = split(n); return c + ':' + (/^[a-e]/.test(p) ? 'col ' + p.slice(1) + ' a-e' : /^[f-j]/.test(p) ? 'col ' + p.slice(1) + ' f-j' : 'rail ' + p.replace(/\d+$/, '')); }))] : [] });
    }
    return lines;
  }

  return { buildNets, check, describe, label };
});

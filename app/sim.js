/* circuit-lab: live simulation for AVR boards (Uno / Nano) using avr8js.
 * The sketch is compiled to HEX by arduino-cli (via lab.py), then executed instruction by instruction here.
 * Simulated: digital I/O, pull-ups, buttons, keypad matrix, LEDs (through resistors), buzzer, relay,
 * servo pulse width, analogRead from potentiometers, Serial output. */
(function (root) {
  'use strict';
  const AVR_URL = 'https://esm.sh/avr8js@0.20.1';

  function loadHex(hex, target) {
    let base = 0;
    for (const raw of hex.split(/\r?\n/)) {
      const line = raw.trim(); if (line[0] !== ':') continue;
      const n = parseInt(line.substr(1, 2), 16), addr = parseInt(line.substr(3, 4), 16), type = parseInt(line.substr(7, 2), 16);
      if (type === 0) for (let i = 0; i < n; i++) target[base + addr + i] = parseInt(line.substr(9 + i * 2, 2), 16);
      else if (type === 2) base = parseInt(line.substr(9, 4), 16) << 4;
      else if (type === 4) base = parseInt(line.substr(9, 4), 16) << 16;
    }
  }
  function pinMap(name) {
    let m = /^D(\d+)$/.exec(name || ''); if (m) { const n = +m[1]; return n < 8 ? ['D', n] : n < 14 ? ['B', n - 8] : null; }
    m = /^A(\d)$/.exec(name || ''); if (m && +m[1] < 6) return ['C', +m[1]];
    return null;
  }

  async function start({ circuit, board, hex, onState, onPins, onSerial }) {
    const A = await import(AVR_URL);
    const CL = root.CircuitLib, CR = root.CircuitRules, T = CL.types;
    const prog = new Uint8Array(0x8000); loadHex(hex, prog);
    const cpu = new A.CPU(new Uint16Array(prog.buffer));
    new A.AVRTimer(cpu, A.timer0Config); new A.AVRTimer(cpu, A.timer1Config); new A.AVRTimer(cpu, A.timer2Config);
    const P = { B: new A.AVRIOPort(cpu, A.portBConfig), C: new A.AVRIOPort(cpu, A.portCConfig), D: new A.AVRIOPort(cpu, A.portDConfig) };
    const usart = new A.AVRUSART(cpu, A.usart0Config, 16e6);
    let sbuf = '', txT = 0; usart.onByteTransmit = b => { sbuf += String.fromCharCode(b); txT = cpu.cycles; };
    let adc = null; try { if (A.AVRADC && A.adcConfig) adc = new A.AVRADC(cpu, A.adcConfig); } catch (e) { adc = null; }

    const bt = T[board.type], simPins = [];
    const seen = new Set();
    for (const p of bt.pins) if (p.role === 'io' && p.sim) { const m = pinMap(p.sim); if (m) simPins.push({ node: board.id + '.' + p.id, name: p.sim, port: m[0], bit: m[1], dup: seen.has(p.sim) }), seen.add(p.sim); }
    const out = {};
    const pressed = new Map();
    let G = null, guard = false;

    function rebuild() {
      const closed = [];
      for (const [id, k] of pressed) {
        const c = circuit.components.find(x => x.id === id); if (!c) continue;
        for (const s of T[c.type].switches || []) if (c.type === 'button' || s[2] === k) closed.push([id + '.' + s[0], id + '.' + s[1]]);
      }
      const N = CR.buildNets(circuit, { closed });
      const g = n => N.find(n);
      const drv = new Map();
      for (const [r, members] of N.nets) {
        const d = { pwr: false, gnd: false, io: [] };
        for (const n of members) { const i = N.info(n); if (!i) continue; if (i.pin.role === 'pwr') d.pwr = true; else if (i.pin.role === 'gnd' && i.pin.src) d.gnd = true; }
        drv.set(r, d);
      }
      for (const sp of simPins) { sp.g = g(sp.node); drv.get(sp.g).io.push(sp); }
      const res = [], leds = [], buz = [], rel = [], servos = [], pots = [], btns = [], kps = [];
      for (const c of circuit.components) {
        const id = c.id;
        if (c.type === 'resistor') res.push([g(id + '.1'), g(id + '.2')]);
        else if (c.type === 'led') leds.push({ id, a: g(id + '.A'), k: g(id + '.K') });
        else if (c.type === 'buzzer') buz.push({ id, p: g(id + '.+'), n: g(id + '.-'), last: null, t: -1e12 });
        else if (c.type === 'relay') rel.push({ id, g: g(id + '.IN') });
        else if (c.type === 'servo') servos.push({ id, g: g(id + '.SIG'), prev: null, rise: 0, angle: c.props && c.props.angle != null ? c.props.angle : 90 });
        else if (c.type === 'potentiometer') pots.push({ c, w: g(id + '.W'), e1: g(id + '.1'), e2: g(id + '.2') });
        else if (c.type === 'button') btns.push(id);
        else if (c.type === 'keypad-4x4') kps.push(id);
      }
      if (G) for (const s of servos) { const o = G.servos.find(x => x.id === s.id); if (o) { s.angle = o.angle; s.prev = o.prev; s.rise = o.rise; } }
      G = { N, drv, res, leds, buz, rel, servos, pots, btns, kps };
      applyPots(); updateInputs();
    }
    function readOutputs() {
      for (const sp of simPins) { if (sp.dup) continue; const st = P[sp.port].pinState(sp.bit); out[sp.name] = st === A.PinState.High ? 1 : st === A.PinState.Low ? 0 : null; }
    }
    function strong(r) {
      const d = G.drv.get(r); if (!d) return null;
      if (d.gnd) return 0; if (d.pwr) return 1;
      for (const sp of d.io) { const v = out[sp.name]; if (v != null) return v; }
      return null;
    }
    function viaRes(r) {
      const seenG = new Set([r]); let q = [r];
      while (q.length) {
        const nq = [];
        for (const x of q) for (const [a, b] of G.res) {
          const y = a === x ? b : b === x ? a : null; if (y == null || seenG.has(y)) continue;
          seenG.add(y); const v = strong(y); if (v != null) return v; nq.push(y);
        }
        q = nq;
      }
      return null;
    }
    const level = r => { const v = strong(r); return v != null ? v : viaRes(r); };
    function updateInputs() {
      guard = true;
      for (const sp of simPins) {
        if (sp.dup) continue;
        const st = P[sp.port].pinState(sp.bit);
        if (st !== A.PinState.Input && st !== A.PinState.InputPullUp) continue;
        const d = G.drv.get(sp.g); let v = null;
        if (d.gnd) v = 0; else if (d.pwr) v = 1;
        else for (const o of d.io) if (o.name !== sp.name && out[o.name] != null) { v = out[o.name]; break; }
        if (v == null) v = st === A.PinState.InputPullUp ? 1 : viaRes(sp.g);
        if (v == null) v = 0;
        P[sp.port].setPin(sp.bit, !!v);
      }
      guard = false;
    }
    function applyPots() {
      if (!adc) return;
      for (const p of G.pots) {
        let v1 = level(p.e1), v2 = level(p.e2); if (v1 == null) v1 = 0; if (v2 == null) v2 = 1;
        const val = Number(p.c.props && p.c.props.value != null ? p.c.props.value : 512) / 1023;
        const volts = 5 * (v1 + (v2 - v1) * val);
        for (const sp of G.drv.get(p.w).io) if (sp.port === 'C') adc.channelValues[sp.bit] = volts;
      }
    }
    function onChange() {
      if (guard) return;
      readOutputs(); updateInputs();
      for (const s of G.servos) {
        const v = level(s.g);
        if (v === 1 && s.prev !== 1) s.rise = cpu.cycles;
        if (v !== 1 && s.prev === 1) { const us = (cpu.cycles - s.rise) / 16; if (us > 400 && us < 2700) s.angle = Math.max(0, Math.min(180, (us - 544) / (2400 - 544) * 180)); }
        s.prev = v;
      }
      for (const b of G.buz) { const v = level(b.p); if (v !== b.last) { if (b.last != null) b.t = cpu.cycles; b.last = v; } }
    }
    P.B.addListener(onChange); P.C.addListener(onChange); P.D.addListener(onChange);

    const prev = {};
    function emit(id, st) { const k = JSON.stringify(st); if (prev[id] !== k) { prev[id] = k; onState(id, st); } }
    function visuals() {
      for (const l of G.leds) emit(l.id, { on: level(l.a) === 1 && level(l.k) === 0 });
      for (const b of G.buz) emit(b.id, { on: level(b.n) !== 1 && (level(b.p) === 1 || cpu.cycles - b.t < 16e6 * 0.06) });
      for (const r of G.rel) emit(r.id, { on: level(r.g) === 1 });
      for (const s of G.servos) emit(s.id, { angle: Math.round(s.angle) });
      for (const id of G.btns) emit(id, { pressed: pressed.has(id) });
      for (const id of G.kps) emit(id, { key: pressed.get(id) || null });
      emit(board.id, { power: true, L: out.D13 === 1, TX: cpu.cycles - txT < 16e6 * 0.05 && txT > 0 });
    }

    rebuild(); readOutputs();
    let running = true, raf = 0, last = performance.now();
    function frame(now) {
      if (!running) return;
      const dt = Math.min(50, now - last); last = now;
      const target = cpu.cycles + 16e6 * dt / 1000;
      try { while (cpu.cycles < target) { A.avrInstruction(cpu); cpu.tick(); } } catch (e) { running = false; onSerial('\n[sim error] ' + e.message + '\n'); return; }
      visuals();
      if (sbuf) { onSerial(sbuf); sbuf = ''; }
      if (onPins) onPins(Object.assign({}, out));
      raf = requestAnimationFrame(frame);
    }
    raf = requestAnimationFrame(frame);

    return {
      stop() { running = false; cancelAnimationFrame(raf); },
      press(id, down) { if (down) pressed.set(id, true); else pressed.delete(id); rebuild(); },
      key(id, k, down) { if (down) pressed.set(id, k); else pressed.delete(id); rebuild(); },
      setPot() { applyPots(); },
    };
  }
  root.CircuitSim = { start };
})(window);

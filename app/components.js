/* circuit-lab: component library (realistic SVG).
 * Every part = { name, cat, w, h, pins[], buses[][], defaults{}, draw(props, simState) -> svg }
 * Coordinates: 10px = 0.1 inch (one breadboard pitch). Pin roles:
 *   pwr  : power source pin (board 5V/3V3/VIN), has v
 *   gnd  : ground. src:true on boards (a source), modules need one
 *   io   : microcontroller GPIO, has funcs[] and sim name
 *   vcc  : module power input, has vmin/vmax
 *   sig  : module signal, func (SDA/SCL/PWM), dir in|out|bi, outV (output level), req
 *   pass : passive lead (resistor, breadboard hole, LED leg, switch leg)
 *   rst/ref/nc : misc
 * Shared gradients/filters live in DEFS (ids prefixed "cl-"); the host page injects them once.
 * Works in the browser (window.CircuitLib) and in node (require).
 */
(function (root, factory) {
  const lib = factory();
  if (typeof module === 'object' && module.exports) {
    module.exports = lib;
    try { require('./parts-extra.js'); } catch (e) { if (e.code !== 'MODULE_NOT_FOUND' || !String(e.message).includes('parts-extra')) throw e; }
  } else root.CircuitLib = lib;
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';
  const T = {};
  const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const FONT = 'Arial,Helvetica,sans-serif';

  /* ───────── shared paint ───────── */
  const LED_COLORS = {
    red: ['#ff8a80', '#e53935', '#7f0f0c'], green: ['#a5f3a8', '#2ea043', '#0d4d17'], blue: ['#9fd0ff', '#1e88e5', '#0a3a7a'],
    yellow: ['#fff8b0', '#fdd835', '#9a7d00'], white: ['#ffffff', '#e9eef2', '#9aa7b0'], orange: ['#ffd29a', '#fb8c00', '#8f4a00'],
  };
  const stopsOf = st => st.map(([o, c, a]) => `<stop offset="${o}" stop-color="${c}"${a != null ? ` stop-opacity="${a}"` : ''}/>`).join('');
  const lin = (id, st, x2 = 0, y2 = 1) => `<linearGradient id="${id}" x1="0" y1="0" x2="${x2}" y2="${y2}">${stopsOf(st)}</linearGradient>`;
  const rad = (id, st, cx = 0.5, cy = 0.5, r = 0.5) => `<radialGradient id="${id}" cx="${cx}" cy="${cy}" r="${r}">${stopsOf(st)}</radialGradient>`;
  const DEFS = [
    '<filter id="cl-shadow" x="-15%" y="-15%" width="135%" height="140%"><feDropShadow dx="2.5" dy="4" stdDeviation="3.2" flood-color="#000" flood-opacity=".5"/></filter>',
    '<filter id="cl-soft" x="-10%" y="-10%" width="130%" height="130%"><feDropShadow dx="0.8" dy="1.2" stdDeviation="0.8" flood-color="#000" flood-opacity=".45"/></filter>',
    '<filter id="cl-glow" x="-150%" y="-150%" width="400%" height="400%"><feGaussianBlur stdDeviation="6"/></filter>',
    lin('cl-metal', [[0, '#fbfcfd'], [0.42, '#c9ced3'], [0.58, '#a9b0b7'], [1, '#e6e9ec']]),
    lin('cl-metal-h', [[0, '#e6e9ec'], [0.45, '#b4bac0'], [0.55, '#9ea5ac'], [1, '#eef0f2']], 1, 0),
    lin('cl-metal-d', [[0, '#9aa1a8'], [0.5, '#6b7279'], [1, '#8c939a']]),
    lin('cl-gold', [[0, '#fff1b8'], [0.45, '#e2b84a'], [1, '#9c7420']], 1, 0),
    rad('cl-gold-r', [[0, '#fff1b8'], [0.55, '#e0b445'], [1, '#93691a']], 0.38, 0.35, 0.65),
    lin('cl-black', [[0, '#4a4a4a'], [0.12, '#2a2a2a'], [1, '#0d0d0d']]),
    lin('cl-black-h', [[0, '#151515'], [0.5, '#383838'], [1, '#121212']], 1, 0),
    lin('cl-uno', [[0, '#2f93cc'], [0.55, '#1b78ad'], [1, '#125f8c']], 1, 1),
    lin('cl-blue', [[0, '#2f7fd6'], [1, '#174f99']], 1, 1),
    lin('cl-navy', [[0, '#21508f'], [1, '#0f2b57']], 1, 1),
    lin('cl-dark', [[0, '#30353c'], [1, '#14171b']], 1, 1),
    lin('cl-green', [[0, '#3c9a47'], [1, '#1c5e25']], 1, 1),
    lin('cl-bb', [[0, '#ffffff'], [1, '#e7e7e1']]),
    lin('cl-groove', [[0, '#cfcfc8'], [0.5, '#e4e4de'], [1, '#cfcfc8']]),
    lin('cl-res', [[0, '#a8875a'], [0.25, '#f5e3c0'], [0.55, '#dcc194'], [1, '#97774b']]),
    lin('cl-cyl', [[0, '#000', 0.35], [0.25, '#fff', 0.35], [0.45, '#fff', 0], [1, '#000', 0.4]]),
    lin('cl-cyl-h', [[0, '#000', 0.4], [0.3, '#fff', 0.25], [0.5, '#fff', 0], [1, '#000', 0.45]], 1, 0),
    lin('cl-glass', [[0, '#fff', 0.22], [0.4, '#fff', 0.04], [0.41, '#fff', 0], [1, '#fff', 0]], 1, 1),
    lin('cl-lcd', [[0, '#d4ef7a'], [1, '#9bc53a']]),
    lin('cl-white', [[0, '#ffffff'], [1, '#d9d9d4']], 1, 1),
    lin('cl-servo', [[0, '#3f8ae0'], [0.5, '#2563b8'], [1, '#1a4a91']]),
    lin('cl-relay', [[0, '#3d8de6'], [1, '#1d5bb0']], 1, 1),
    lin('cl-key-b', [[0, '#bfe2ff'], [1, '#6fb2ea']]),
    lin('cl-key-r', [[0, '#ffc4c4'], [1, '#e57373']]),
    lin('cl-ribbon', [[0, '#d9c27a', 0.9], [1, '#b39a4a', 0.9]], 1, 0),
    rad('cl-cap', [[0, '#3d3d3d'], [0.7, '#1a1a1a'], [1, '#000']], 0.4, 0.35, 0.7),
    rad('cl-knob', [[0, '#ffffff'], [0.6, '#d4d8dc'], [1, '#8c939a']], 0.38, 0.35, 0.7),
    rad('cl-buzz', [[0, '#3a3a3a'], [0.75, '#161616'], [1, '#050505']], 0.4, 0.35, 0.7),
    rad('cl-ultra', [[0, '#e9ecef'], [0.8, '#b7bdc3'], [1, '#7b838b']], 0.4, 0.35, 0.7),
    '<pattern id="cl-mesh" width="3" height="3" patternUnits="userSpaceOnUse"><rect width="3" height="3" fill="#1d1d1d"/><circle cx="1.5" cy="1.5" r="0.8" fill="#6b6b6b"/></pattern>',
    ...Object.entries(LED_COLORS).map(([k, [l, m, d]]) => rad('cl-led-' + k, [[0, '#fff', 0.95], [0.18, l], [0.6, m], [1, d]], 0.35, 0.3, 0.8)),
  ].join('');

  function txt(x, y, s, o = {}) {
    return `<text x="${x}" y="${y}" font-family="${o.font || FONT}" font-size="${o.size || 7}" fill="${o.fill || '#fff'}" text-anchor="${o.anchor || 'middle'}" dominant-baseline="central"${o.weight ? ` font-weight="${o.weight}"` : ''}${o.rot ? ` transform="rotate(${o.rot} ${x} ${y})"` : ''}${o.ls ? ` letter-spacing="${o.ls}"` : ''}>${esc(s)}</text>`;
  }
  const hole = (x, y, r = 3.2, ring = 'url(#cl-gold-r)') => `<circle cx="${x}" cy="${y}" r="${r + 1.6}" fill="${ring}"/><circle cx="${x}" cy="${y}" r="${r}" fill="#0b0b0b"/>`;
  function femaleRow(pins) {
    if (!pins.length) return '';
    const xs = pins.map(p => p.x), ys = pins.map(p => p.y);
    const x0 = Math.min(...xs) - 5, x1 = Math.max(...xs) + 5, y0 = Math.min(...ys) - 5, y1 = Math.max(...ys) + 5;
    let s = `<rect x="${x0}" y="${y0}" width="${x1 - x0}" height="${y1 - y0}" rx="0.8" fill="url(#cl-black)" stroke="#000" stroke-width="0.5"/>`;
    for (const p of pins) s += `<rect x="${p.x - 2.7}" y="${p.y - 2.7}" width="5.4" height="5.4" fill="#3c3c3c"/><rect x="${p.x - 2}" y="${p.y - 2}" width="4" height="4" fill="#000"/>`;
    return s;
  }
  function pads(pins) {
    let s = '';
    for (const p of pins) s += `<circle cx="${p.x}" cy="${p.y}" r="4" fill="url(#cl-gold-r)" stroke="#7a5a14" stroke-width="0.4"/><rect x="${p.x - 1.4}" y="${p.y - 1.4}" width="2.8" height="2.8" fill="#2a2a2a"/><rect x="${p.x - 1}" y="${p.y - 1}" width="1.2" height="1.2" fill="#cfcfcf" opacity=".6"/>`;
    return s;
  }
  function malePins(pins, dir) {
    const xs = pins.map(p => p.x), ys = pins.map(p => p.y);
    let s = dir === 'up'
      ? `<rect x="${Math.min(...xs) - 5}" y="${Math.min(...ys) - 2.5}" width="${Math.max(...xs) - Math.min(...xs) + 10}" height="5" fill="url(#cl-black)"/>`
      : `<rect x="${Math.min(...xs) - 2.5}" y="${Math.min(...ys) - 5}" width="5" height="${Math.max(...ys) - Math.min(...ys) + 10}" fill="url(#cl-black-h)"/>`;
    for (const p of pins) s += dir === 'up' ? `<rect x="${p.x - 1.1}" y="${p.y - 5}" width="2.2" height="9" rx="0.4" fill="url(#cl-gold)"/>` : `<rect x="${p.x - 5}" y="${p.y - 1.1}" width="9" height="2.2" rx="0.4" fill="url(#cl-gold)"/>`;
    return s;
  }
  function leg(x1, y1, x2, y2, w = 1.7) {
    return `<line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" stroke="#8d949a" stroke-width="${w}" stroke-linecap="round"/><line x1="${x1 - w * 0.2}" y1="${y1}" x2="${x2 - w * 0.2}" y2="${y2}" stroke="#eef1f3" stroke-width="${w * 0.35}" stroke-linecap="round" opacity=".8"/>`;
  }
  const smd = (x, y, w, h, body = '#1c1c1c', end = '#c9ced3') => `<rect x="${x}" y="${y}" width="${w}" height="${h}" fill="${end}"/><rect x="${x + w * 0.22}" y="${y}" width="${w * 0.56}" height="${h}" fill="${body}"/>`;
  const smdV = (x, y, w, h, body = '#1c1c1c', end = '#c9ced3') => `<rect x="${x}" y="${y}" width="${w}" height="${h}" fill="${end}"/><rect x="${x}" y="${y + h * 0.22}" width="${w}" height="${h * 0.56}" fill="${body}"/>`;
  function qfn(cx, cy, s, rot = 0, label = '') {
    let o = `<g transform="rotate(${rot} ${cx} ${cy})"><rect x="${cx - s / 2}" y="${cy - s / 2}" width="${s}" height="${s}" rx="0.8" fill="url(#cl-black)"/>`;
    const n = Math.max(3, Math.round(s / 2.2));
    for (let i = 0; i < n; i++) { const d = -s / 2 + (i + 0.5) * s / n; o += `<rect x="${cx + d - 0.4}" y="${cy - s / 2 - 1}" width="0.8" height="1" fill="#bbb"/><rect x="${cx + d - 0.4}" y="${cy + s / 2}" width="0.8" height="1" fill="#bbb"/><rect x="${cx - s / 2 - 1}" y="${cy + d - 0.4}" width="1" height="0.8" fill="#bbb"/><rect x="${cx + s / 2}" y="${cy + d - 0.4}" width="1" height="0.8" fill="#bbb"/>`; }
    o += `<circle cx="${cx - s / 2 + 2}" cy="${cy - s / 2 + 2}" r="0.7" fill="#555"/>` + (label ? txt(cx, cy, label, { size: Math.min(4, s / 4), fill: '#9a9a9a' }) : '') + '</g>';
    return o;
  }
  const smdLed = (x, y, on, col, lab) => `<rect x="${x}" y="${y}" width="7" height="4" fill="#d8d8d8"/><rect x="${x + 1.5}" y="${y + 0.5}" width="4" height="3" fill="${on ? col : '#8a8a7a'}"/>` + (on ? `<circle cx="${x + 3.5}" cy="${y + 2}" r="7" fill="${col}" opacity=".6" filter="url(#cl-glow)"/>` : '') + (lab ? txt(x - 5, y + 2, lab, { size: 4.5, anchor: 'end' }) : '');
  const io = (id, x, y, funcs = [], extra = {}) => Object.assign({ id, x, y, label: id, role: 'io', funcs, sim: id }, extra);

  function finish(t) {
    t.pinMap = {};
    for (const p of t.pins) { if (!p.label) p.label = p.id; t.pinMap[p.id] = p; }
    t.buses = t.buses || [];
    t.defaults = t.defaults || {};
    return t;
  }
  function def(type, t) { t.type = type; T[type] = finish(t); }

  /* ───────────────────────── Arduino UNO R3 ───────────────────────── */
  {
    const pins = [];
    const D = [['D0', 250, ['RX']], ['D1', 240, ['TX']], ['D2', 230, ['INT0']], ['D3', 220, ['PWM', 'INT1']], ['D4', 210, []], ['D5', 200, ['PWM']], ['D6', 190, ['PWM']], ['D7', 180, []],
      ['D8', 164, []], ['D9', 154, ['PWM']], ['D10', 144, ['PWM', 'SS']], ['D11', 134, ['PWM', 'MOSI']], ['D12', 124, ['MISO']], ['D13', 114, ['SCK', 'LED']]];
    for (const [id, x, f] of D) pins.push(io(id, x, 10, f));
    pins.push({ id: 'GND3', x: 104, y: 10, label: 'GND', role: 'gnd', src: true });
    pins.push({ id: 'AREF', x: 94, y: 10, role: 'ref' });
    pins.push(io('SDA', 84, 10, ['SDA'], { sim: 'A4' }));
    pins.push(io('SCL', 74, 10, ['SCL'], { sim: 'A5' }));
    pins.push({ id: 'NC', x: 110, y: 200, role: 'nc', label: '' });
    pins.push({ id: 'IOREF', x: 120, y: 200, role: 'pwr', v: 5, src: true });
    pins.push({ id: 'RESET', x: 130, y: 200, role: 'rst' });
    pins.push({ id: '3V3', x: 140, y: 200, role: 'pwr', v: 3.3, src: true, label: '3.3V' });
    pins.push({ id: '5V', x: 150, y: 200, role: 'pwr', v: 5, src: true });
    pins.push({ id: 'GND1', x: 160, y: 200, label: 'GND', role: 'gnd', src: true });
    pins.push({ id: 'GND2', x: 170, y: 200, label: 'GND', role: 'gnd', src: true });
    pins.push({ id: 'VIN', x: 180, y: 200, role: 'pwr', v: 5, src: true, vin: true });
    ['A0', 'A1', 'A2', 'A3', 'A4', 'A5'].forEach((id, i) => pins.push(io(id, 200 + i * 10, 200, ['ADC'].concat(id === 'A4' ? ['SDA'] : id === 'A5' ? ['SCL'] : []))));
    def('arduino-uno', {
      name: 'Arduino UNO R3', cat: 'boards', board: true, logic: 5, fqbn: 'arduino:avr:uno', sim: 'avr',
      w: 270, h: 210, pins, buses: [['GND1', 'GND2', 'GND3'], ['SDA', 'A4'], ['SCL', 'A5']],
      draw(p, st = {}) {
        const P = this.pinMap;
        const dig1 = ['D0', 'D1', 'D2', 'D3', 'D4', 'D5', 'D6', 'D7'].map(i => P[i]);
        const dig2 = ['D8', 'D9', 'D10', 'D11', 'D12', 'D13', 'GND3', 'AREF', 'SDA', 'SCL'].map(i => P[i]);
        const pwr = ['NC', 'IOREF', 'RESET', '3V3', '5V', 'GND1', 'GND2', 'VIN'].map(i => P[i]);
        const ana = ['A0', 'A1', 'A2', 'A3', 'A4', 'A5'].map(i => P[i]);
        let s = `<path d="M8 0 H262 Q270 0 270 8 V176 L262 184 V202 Q262 210 254 210 H8 Q0 210 0 202 V8 Q0 0 8 0Z" fill="url(#cl-uno)" stroke="#0d4a6e" stroke-width="1"/>`;
        s += `<path d="M8 1.2 H262 Q268.8 1.2 268.8 8" fill="none" stroke="#7cc4ec" stroke-width="0.8" opacity=".6"/>`;
        s += `<g stroke="#4aa3d6" stroke-width="0.9" fill="none" opacity=".35"><path d="M60 100 H90 L100 110 H180"/><path d="M60 112 H85 L95 122 H170"/><path d="M200 40 V120 L210 130"/><path d="M230 40 V95"/><path d="M120 120 L140 100 H200"/><path d="M40 140 H100 L110 150"/></g>`;
        for (const [x, y] of [[60, 9], [55, 199], [259, 70], [259, 176]]) s += hole(x, y, 3.2, '#e9e3c8');
        s += `<g filter="url(#cl-soft)"><rect x="-24" y="40" width="70" height="46" rx="1.5" fill="url(#cl-metal)" stroke="#6d747b" stroke-width="0.6"/><rect x="-24" y="45" width="62" height="36" fill="url(#cl-metal-h)" opacity=".7"/><rect x="-21" y="51" width="31" height="24" rx="2" fill="#3a3f45"/><rect x="-16" y="56" width="21" height="14" fill="url(#cl-metal)"/><path d="M14 44 V82 M22 44 V82 M30 44 V82" stroke="#8b9299" stroke-width=".6"/></g>`;
        s += `<g filter="url(#cl-soft)"><rect x="-8" y="160" width="54" height="38" rx="2" fill="url(#cl-black)" stroke="#000"/><rect x="-8" y="166" width="16" height="26" fill="#111"/><circle cx="0" cy="179" r="6.5" fill="#050505" stroke="#2a2a2a"/><circle cx="0" cy="179" r="2" fill="url(#cl-metal)"/><path d="M14 162 V196" stroke="#2e2e2e"/></g>`;
        for (const cx of [64, 88]) s += `<g filter="url(#cl-soft)"><circle cx="${cx}" cy="174" r="10.5" fill="#1b1b1b"/><circle cx="${cx}" cy="174" r="9.5" fill="url(#cl-metal)"/><path d="M${cx - 5} 174 h10 M${cx} 169 v10" stroke="#8f969c" stroke-width="1.2"/><path d="M${cx - 9} 170 A10 10 0 0 1 ${cx - 4} 164.5" stroke="#0b5ed7" stroke-width="2.2" fill="none"/></g>`;
        s += `<rect x="52" y="124" width="22" height="16" fill="url(#cl-black)"/><rect x="55" y="118" width="16" height="6" fill="url(#cl-metal)"/>${[54, 61, 68].map(x => `<rect x="${x}" y="140" width="4" height="5" fill="url(#cl-metal)"/>`).join('')}`;
        s += smd(80, 140, 12, 5, '#222') + smd(30, 120, 9, 4) + smd(30, 128, 9, 4, '#5b4a35') + smd(130, 92, 9, 4) + smd(142, 92, 9, 4, '#5b4a35') + smdV(232, 100, 4, 9) + smdV(222, 100, 4, 9, '#5b4a35');
        s += `<g filter="url(#cl-soft)"><rect x="18" y="12" width="22" height="22" rx="1.5" fill="url(#cl-metal)" stroke="#6d747b" stroke-width=".6"/><circle cx="29" cy="23" r="7.5" fill="#7f1717"/><circle cx="29" cy="22.4" r="6.3" fill="#d32f2f"/><ellipse cx="27" cy="20" rx="3" ry="1.6" fill="#fff" opacity=".35"/></g>` + txt(29, 38, 'RESET', { size: 4.5 });
        s += `<g filter="url(#cl-soft)"><rect x="84" y="100" width="26" height="11" rx="5.5" fill="url(#cl-metal)" stroke="#7d848b" stroke-width=".6"/></g>` + txt(97, 105.5, '16.000', { size: 4, fill: '#555' });
        s += qfn(71, 73, 15, 45, '16U2');
        s += femaleRow(dig1) + femaleRow(dig2) + femaleRow(pwr) + femaleRow(ana);
        for (let r = 0; r < 3; r++) for (let c = 0; c < 2; c++) s += `<rect x="${244 + c * 9}" y="${96 + r * 9}" width="7" height="7" fill="url(#cl-black)"/><rect x="${246.4 + c * 9}" y="${98.4 + r * 9}" width="2.2" height="2.2" fill="url(#cl-gold)"/>`;
        s += txt(264, 108, 'ICSP', { size: 4, rot: 90 });
        for (const pn of dig1.concat(dig2)) s += txt(pn.x, 25, pn.id.startsWith('D') ? (P[pn.id].funcs.includes('PWM') ? '~' : '') + pn.id.slice(1) : pn.label, { size: 5.5, rot: -90, anchor: 'end' });
        for (const pn of pwr.concat(ana)) s += txt(pn.x, 186, pn.label, { size: 5.5, rot: -90, anchor: 'start' });
        s += `<path d="M175 36 H255" stroke="#fff" stroke-width=".7"/>` + txt(215, 41, 'DIGITAL (PWM~)', { size: 6 });
        s += `<path d="M118 166 H182 M195 166 H255" stroke="#fff" stroke-width=".7"/>` + txt(150, 170, 'POWER', { size: 5.5 }) + txt(225, 170, 'ANALOG IN', { size: 5.5 });
        s += `<g filter="url(#cl-soft)">`;
        for (let i = 0; i < 14; i++) s += `<rect x="${111.5 + i * 10}" y="131" width="4.5" height="6" fill="url(#cl-metal)"/><rect x="${111.5 + i * 10}" y="161" width="4.5" height="6" fill="url(#cl-metal)"/>`;
        s += `<rect x="108" y="135" width="142" height="28" rx="1.5" fill="url(#cl-black)" stroke="#000"/><circle cx="108" cy="149" r="3.5" fill="#0a0a0a"/><circle cx="116" cy="157" r="1.6" fill="#0a0a0a" stroke="#333" stroke-width=".4"/></g>`;
        s += txt(180, 146, 'ATMEGA328P-PU', { size: 6.5, fill: '#bdbdbd', ls: 0.8 }) + txt(180, 155, '1923  AU', { size: 4.5, fill: '#888' });
        s += `<g transform="translate(150 68)"><ellipse cx="-9" cy="0" rx="10" ry="7" fill="none" stroke="#fff" stroke-width="3.2"/><ellipse cx="11" cy="0" rx="10" ry="7" fill="none" stroke="#fff" stroke-width="3.2"/><path d="M-13 0h7M8 0h7M11.5 -3.5v7" stroke="#fff" stroke-width="1.8"/></g>`;
        s += `<rect x="176" y="60" width="44" height="17" rx="8.5" fill="none" stroke="#fff" stroke-width="1.6"/>` + txt(198, 69, 'UNO', { size: 11, weight: 'bold' });
        s += txt(160, 88, 'ARDUINO', { size: 10, weight: 'bold', ls: 1.5 });
        s += smdLed(104, 46, st.L, '#ffb300', 'L') + smdLed(104, 56, st.TX, '#ffb300', 'TX') + smdLed(104, 66, st.RX, '#ffb300', 'RX') + smdLed(230, 78, st.power, '#4cff6a', '') + txt(244, 80, 'ON', { size: 5 });
        return s;
      },
    });
  }

  /* ───────────────────────── Arduino Nano ───────────────────────── */
  {
    const left = ['D13', '3V3', 'AREF', 'A0', 'A1', 'A2', 'A3', 'A4', 'A5', 'A6', 'A7', '5V', 'RST1', 'GND1', 'VIN'];
    const right = ['D12', 'D11', 'D10', 'D9', 'D8', 'D7', 'D6', 'D5', 'D4', 'D3', 'D2', 'GND2', 'RST2', 'D0', 'D1'];
    const pwm = ['D3', 'D5', 'D6', 'D9', 'D10', 'D11'];
    const mk = (id, x, y) => {
      if (id === '3V3') return { id, x, y, role: 'pwr', v: 3.3, src: true, label: '3V3' };
      if (id === '5V') return { id, x, y, role: 'pwr', v: 5, src: true };
      if (id === 'VIN') return { id, x, y, role: 'pwr', v: 5, src: true, vin: true };
      if (id.startsWith('GND')) return { id, x, y, role: 'gnd', src: true, label: 'GND' };
      if (id.startsWith('RST')) return { id, x, y, role: 'rst', label: 'RST' };
      if (id === 'AREF') return { id, x, y, role: 'ref', label: 'REF' };
      if (id === 'A6' || id === 'A7') return io(id, x, y, ['ADC', 'ANALOG_ONLY'], { sim: null });
      if (id.startsWith('A')) return io(id, x, y, ['ADC'].concat(id === 'A4' ? ['SDA'] : id === 'A5' ? ['SCL'] : []));
      const f = []; if (pwm.includes(id)) f.push('PWM'); if (id === 'D0') f.push('RX'); if (id === 'D1') f.push('TX'); if (id === 'D13') f.push('SCK', 'LED');
      return io(id, x, y, f, { label: id === 'D0' ? 'RX0' : id === 'D1' ? 'TX1' : id });
    };
    const pins = left.map((id, i) => mk(id, 10, 25 + i * 10)).concat(right.map((id, i) => mk(id, 70, 25 + i * 10)));
    def('arduino-nano', {
      name: 'Arduino Nano', cat: 'boards', board: true, logic: 5, fqbn: 'arduino:avr:nano', sim: 'avr',
      w: 80, h: 180, pins, buses: [['GND1', 'GND2'], ['RST1', 'RST2']],
      draw(p, st = {}) {
        let s = `<rect x="0" y="0" width="80" height="180" rx="3" fill="url(#cl-uno)" stroke="#0d4a6e"/>`;
        s += `<g filter="url(#cl-soft)"><rect x="26" y="-10" width="28" height="24" rx="1.5" fill="url(#cl-metal)" stroke="#6d747b" stroke-width=".6"/><rect x="30" y="-10" width="20" height="5" fill="#3a3f45"/></g>`;
        s += pads(this.pins);
        for (const pn of this.pins) s += txt(pn.x < 40 ? 17 : 63, pn.y, pn.label, { size: 5, anchor: pn.x < 40 ? 'start' : 'end' });
        s += qfn(40, 92, 22, 45, 'MEGA328P');
        s += `<g filter="url(#cl-soft)"><rect x="32" y="44" width="16" height="12" rx="1" fill="url(#cl-metal)"/><circle cx="40" cy="50" r="3.6" fill="#f2f2f2" stroke="#888" stroke-width=".5"/></g>`;
        s += `<rect x="31" y="127" width="18" height="7" rx="3.5" fill="url(#cl-metal)" stroke="#7d848b" stroke-width=".5"/>`;
        s += smd(24, 140, 8, 4) + smd(48, 140, 8, 4, '#5b4a35') + qfn(40, 152, 8, 0);
        s += smdLed(25, 18, st.L, '#ffb300', '') + smdLed(48, 18, st.power, '#4cff6a', '');
        s += txt(40, 170, 'NANO', { size: 7.5, weight: 'bold', ls: 1 });
        return s;
      },
    });
  }

  /* ─────────────────────── ESP32 DevKit V1 (30 pin) ─────────────────────── */
  {
    const L = [['EN', 'rst'], ['VP', 36, ['ADC', 'IN_ONLY']], ['VN', 39, ['ADC', 'IN_ONLY']], ['D34', 34, ['ADC', 'IN_ONLY']], ['D35', 35, ['ADC', 'IN_ONLY']], ['D32', 32, ['ADC', 'TOUCH']], ['D33', 33, ['ADC', 'TOUCH']],
      ['D25', 25, ['ADC', 'DAC']], ['D26', 26, ['ADC', 'DAC']], ['D27', 27, ['ADC', 'TOUCH']], ['D14', 14, ['ADC', 'TOUCH']], ['D12', 12, ['ADC', 'STRAP']], ['D13', 13, ['ADC', 'TOUCH']], ['GND1', 'gnd'], ['VIN', 'vin']];
    const R = [['D23', 23, ['MOSI']], ['D22', 22, ['SCL']], ['TX0', 1, ['TX']], ['RX0', 3, ['RX']], ['D21', 21, ['SDA']], ['D19', 19, ['MISO']], ['D18', 18, ['SCK']], ['D5', 5, ['SS', 'STRAP']],
      ['TX2', 17, ['TX2']], ['RX2', 16, ['RX2']], ['D4', 4, ['ADC', 'TOUCH']], ['D2', 2, ['ADC', 'STRAP', 'LED']], ['D15', 15, ['ADC', 'STRAP']], ['GND2', 'gnd'], ['3V3', 'pwr']];
    const mk = (row, x, y) => {
      const [id, g, f] = row;
      if (g === 'rst') return { id, x, y, role: 'rst' };
      if (g === 'gnd') return { id, x, y, role: 'gnd', src: true, label: 'GND' };
      if (g === 'vin') return { id, x, y, role: 'pwr', v: 5, src: true, vin: true };
      if (g === 'pwr') return { id, x, y, role: 'pwr', v: 3.3, src: true };
      return io(id, x, y, f.concat(['PWM']).filter(z => !(z === 'PWM' && f.includes('IN_ONLY'))), { gpio: g, sim: null });
    };
    const pins = L.map((r, i) => mk(r, 10, 50 + i * 10)).concat(R.map((r, i) => mk(r, 110, 50 + i * 10)));
    def('esp32-devkit', {
      name: 'ESP32 DevKit V1', cat: 'boards', board: true, logic: 3.3, fqbn: 'esp32:esp32:esp32doit-devkit-v1', sim: null,
      w: 120, h: 210, pins, buses: [['GND1', 'GND2']],
      draw(p, st = {}) {
        let s = `<rect x="0" y="0" width="120" height="210" rx="4" fill="url(#cl-dark)" stroke="#000"/>`;
        s += `<g filter="url(#cl-soft)"><rect x="26" y="-8" width="68" height="106" rx="1.5" fill="#1d2a20" stroke="#0e1510"/>`;
        s += `<path d="M31 -2 h9 v13 h6 v-13 h6 v13 h6 v-13 h6 v13 h6 v-13 h9" fill="none" stroke="#d9ad3f" stroke-width="2.2"/>`;
        s += `<rect x="29" y="20" width="62" height="75" rx="1.5" fill="url(#cl-metal)" stroke="#7b8288" stroke-width=".6"/><rect x="29" y="20" width="62" height="75" rx="1.5" fill="url(#cl-glass)"/>`;
        s += `<rect x="32" y="23" width="56" height="69" rx="1" fill="none" stroke="#f6f7f8" stroke-width=".7" opacity=".8"/></g>`;
        s += txt(60, 38, 'ESP32-WROOM-32', { size: 5.5, fill: '#4a5056', weight: 'bold' }) + txt(60, 48, 'Wi-Fi  BT  BLE', { size: 4.5, fill: '#5d6268' });
        s += `<rect x="46" y="58" width="28" height="18" rx="2" fill="none" stroke="#7b8288" stroke-width=".7"/>` + txt(60, 64, 'FCC ID', { size: 3.8, fill: '#6d7278' }) + txt(60, 71, '2AC7Z-ESPWROOM32', { size: 3, fill: '#6d7278' });
        for (let i = 0; i < 9; i++) s += `<rect x="${31 + i * 6.6}" y="94" width="3" height="4" fill="url(#cl-gold)"/>`;
        s += pads(this.pins);
        for (const pn of this.pins) s += txt(pn.x < 60 ? 17 : 103, pn.y, pn.label, { size: 5, anchor: pn.x < 60 ? 'start' : 'end', fill: '#f2f2f2' });
        s += `<g filter="url(#cl-soft)"><rect x="34" y="112" width="20" height="13" fill="url(#cl-black)"/><rect x="36" y="107" width="16" height="5" fill="url(#cl-metal)"/></g>` + txt(44, 118.5, 'AMS1117', { size: 3, fill: '#999' });
        s += qfn(72, 148, 16, 0, 'CP2102');
        s += smd(60, 114, 8, 4) + smd(60, 120, 8, 4, '#5b4a35') + smdV(30, 135, 4, 8) + smdV(36, 135, 4, 8, '#6d5a3c') + smd(42, 160, 8, 4) + smd(48, 150, 8, 4, '#5b4a35');
        for (const [x, l] of [[43, 'EN'], [77, 'BOOT']]) s += `<g filter="url(#cl-soft)"><rect x="${x - 8.5}" y="177" width="17" height="13" rx="1.2" fill="url(#cl-metal)" stroke="#6d747b" stroke-width=".5"/><circle cx="${x}" cy="183.5" r="4" fill="url(#cl-cap)"/></g>` + txt(x, 171, l, { size: 4.5 });
        s += `<g filter="url(#cl-soft)"><rect x="44" y="195" width="32" height="17" rx="2" fill="url(#cl-metal)" stroke="#6d747b" stroke-width=".6"/><rect x="48" y="199" width="24" height="5" rx="1" fill="#3a3f45"/></g>`;
        s += smdLed(40, 163, st.power, '#ff3b3b', '') + smdLed(73, 163, st.D2, '#3fa9ff', '');
        return s;
      },
    });
  }

  /* ─────────────────────── Half breadboard ─────────────────────── */
  {
    const pins = [], buses = [];
    const cx = c => 15 + (c - 1) * 10;
    const top = 'abcde', bot = 'fghij';
    const rowY = { a: 45, b: 55, c: 65, d: 75, e: 85, f: 115, g: 125, h: 135, i: 145, j: 155 };
    for (let c = 1; c <= 30; c++) {
      for (const r of top + bot) pins.push({ id: r + c, x: cx(c), y: rowY[r], role: 'pass', bb: true });
      buses.push([...top].map(r => r + c), [...bot].map(r => r + c));
    }
    for (const [r, y] of [['T+', 15], ['T-', 25], ['B+', 175], ['B-', 185]]) {
      const bus = [];
      for (let c = 1; c <= 30; c++) if (c % 6 !== 0) { pins.push({ id: r + c, x: cx(c), y, role: 'pass', bb: true, rail: r }); bus.push(r + c); }
      buses.push(bus);
    }
    let holesSvg = '';
    for (const pn of pins) holesSvg += `<rect x="${pn.x - 2.3}" y="${pn.y - 2.3}" width="4.6" height="4.6" rx="0.5" fill="#cfcfc8"/><rect x="${pn.x - 1.8}" y="${pn.y - 1.6}" width="3.6" height="3.6" rx="0.4" fill="#2a2a2a"/>`;
    def('breadboard', {
      name: 'Breadboard (half)', cat: 'basic', breadboard: true,
      w: 320, h: 200, pins, buses,
      draw() {
        let s = `<rect x="0" y="0" width="320" height="200" rx="5" fill="url(#cl-bb)" stroke="#bdbdb6"/><rect x="2" y="1" width="316" height="2" rx="1" fill="#fff"/>`;
        s += `<rect x="4" y="95" width="312" height="12" rx="2" fill="url(#cl-groove)"/>`;
        s += `<rect x="4" y="34" width="312" height="1" fill="#e0e0da"/><rect x="4" y="165" width="312" height="1" fill="#e0e0da"/>`;
        s += `<line x1="10" y1="8" x2="310" y2="8" stroke="#e53935" stroke-width="1.4"/><line x1="10" y1="32" x2="310" y2="32" stroke="#1e63c9" stroke-width="1.4"/>`;
        s += `<line x1="10" y1="168" x2="310" y2="168" stroke="#e53935" stroke-width="1.4"/><line x1="10" y1="192" x2="310" y2="192" stroke="#1e63c9" stroke-width="1.4"/>`;
        s += txt(5, 15, '+', { size: 8, fill: '#e53935', weight: 'bold' }) + txt(5, 25, '−', { size: 8, fill: '#1e63c9', weight: 'bold' }) + txt(5, 175, '+', { size: 8, fill: '#e53935', weight: 'bold' }) + txt(5, 185, '−', { size: 8, fill: '#1e63c9', weight: 'bold' });
        s += holesSvg;
        for (const r of 'abcdefghij') s += txt(6, rowY[r], r, { size: 5.5, fill: '#9a9a92' }) + txt(314, rowY[r], r, { size: 5.5, fill: '#9a9a92' });
        for (const c of [1, 5, 10, 15, 20, 25, 30]) s += txt(cx(c), 38.5, c, { size: 5, fill: '#9a9a92' }) + txt(cx(c), 161.5, c, { size: 5, fill: '#9a9a92' });
        return s;
      },
    });
  }

  /* ─────────────────────── Passive parts ─────────────────────── */
  def('led', {
    name: 'LED 5mm', cat: 'output', w: 20, h: 50,
    pins: [{ id: 'K', x: 5, y: 45, role: 'pass', label: 'Cathode (−)', led: 'K' }, { id: 'A', x: 15, y: 45, role: 'pass', label: 'Anode (+)', led: 'A' }],
    defaults: { color: 'red' },
    draw(p, st = {}) {
      const key = LED_COLORS[p.color] ? p.color : 'red', col = LED_COLORS[key];
      let s = leg(5, 28, 5, 45) + `<path d="M15 28 V33 L17.5 35.5 L15 38 V45" stroke="#8d949a" stroke-width="1.7" fill="none" stroke-linejoin="round"/>`;
      if (st.on) s += `<circle cx="10" cy="12" r="16" fill="${col[1]}" opacity=".85" filter="url(#cl-glow)"/>`;
      s += `<path d="M2 28 V10 A8 8 0 0 1 18 10 V28 Z" fill="url(#cl-led-${key})" fill-opacity="${st.on ? 1 : 0.82}" stroke="${col[2]}" stroke-opacity=".6" stroke-width="0.6"/>`;
      s += `<path d="M4 27 V17 H9 L8 21 V27 Z" fill="${col[2]}" opacity=".45"/><path d="M12 27 V19 H14 V27 Z" fill="${col[2]}" opacity=".4"/>`;
      if (st.on) s += `<ellipse cx="10" cy="11" rx="5" ry="6" fill="#fff" opacity=".55"/>`;
      s += `<path d="M5 9 A5 5 0 0 1 9 4.5" stroke="#fff" stroke-opacity=".85" stroke-width="1.6" fill="none" stroke-linecap="round"/>`;
      s += `<path d="M1.2 25.5 H20 V30 H1.2 Z" fill="url(#cl-led-${key})" stroke="${col[2]}" stroke-opacity=".6" stroke-width="0.5"/><rect x="1.2" y="25.5" width="18.8" height="4.5" fill="url(#cl-cyl)" opacity=".6"/>`;
      return s;
    },
  });

  function resistorBands(ohms) {
    let v = Math.max(0.1, Number(ohms) || 0), exp = 0;
    while (v >= 100) { v /= 10; exp++; }
    while (v < 10) { v *= 10; exp--; }
    v = Math.round(v); if (v >= 100) { v /= 10; exp++; }
    return [Math.floor(v / 10), v % 10, exp];
  }
  const BAND = ['#111', '#7b4a1e', '#d32f2f', '#f57c00', '#fdd835', '#2e7d32', '#1565c0', '#7b1fa2', '#9e9e9e', '#fafafa'];
  function fmtOhm(v) { v = Number(v); return v >= 1e6 ? (v / 1e6) + 'MΩ' : v >= 1e3 ? (v / 1e3) + 'kΩ' : v + 'Ω'; }
  def('resistor', {
    name: 'Resistor', cat: 'basic', w: 50, h: 10,
    pins: [{ id: '1', x: 5, y: 5, role: 'pass', label: 'Pin 1' }, { id: '2', x: 45, y: 5, role: 'pass', label: 'Pin 2' }],
    defaults: { ohms: 220 },
    draw(p) {
      const [a, b, e] = resistorBands(p.ohms);
      const body = 'M12 1.2 Q12 -0.3 14.5 -0.3 H18 Q19.5 1.3 21 1.3 H29 Q30.5 1.3 32 -0.3 H35.5 Q38 -0.3 38 1.2 V8.8 Q38 10.3 35.5 10.3 H32 Q30.5 8.7 29 8.7 H21 Q19.5 8.7 18 10.3 H14.5 Q12 10.3 12 8.8 Z';
      let s = leg(5, 5, 13, 5, 1.5) + leg(37, 5, 45, 5, 1.5);
      s += `<path d="${body}" fill="url(#cl-res)" stroke="#8a6d44" stroke-width="0.4"/>`;
      const mul = e < 0 ? '#c9a640' : BAND[e] || '#fff';
      s += `<rect x="15" y="-0.2" width="2.2" height="10.4" fill="${BAND[a]}"/><rect x="21.3" y="1.3" width="2.2" height="7.4" fill="${BAND[b]}"/><rect x="26.3" y="1.3" width="2.2" height="7.4" fill="${mul}"/><rect x="33" y="-0.2" width="2.2" height="10.4" fill="#c9a640"/>`;
      s += `<path d="${body}" fill="url(#cl-cyl)"/><title>${fmtOhm(p.ohms)}</title>`;
      return s;
    },
  });

  def('button', {
    name: 'Push button', cat: 'input', w: 30, h: 40,
    pins: [{ id: '1a', x: 5, y: 5, role: 'pass', label: '1a' }, { id: '2a', x: 25, y: 5, role: 'pass', label: '2a' }, { id: '1b', x: 5, y: 35, role: 'pass', label: '1b' }, { id: '2b', x: 25, y: 35, role: 'pass', label: '2b' }],
    buses: [['1a', '1b'], ['2a', '2b']], switches: [['1a', '2a']],
    draw(p, st = {}) {
      let s = leg(5, 5, 5, 9) + leg(25, 5, 25, 9) + leg(5, 31, 5, 35) + leg(25, 31, 25, 35);
      s += `<rect x="0" y="8" width="30" height="24" rx="1.2" fill="url(#cl-metal)" stroke="#5f666d" stroke-width=".6"/><rect x="2.5" y="10.5" width="25" height="19" rx="1" fill="url(#cl-black)"/>`;
      for (const [x, y] of [[4.5, 12.5], [25.5, 12.5], [4.5, 27.5], [25.5, 27.5]]) s += `<circle cx="${x}" cy="${y}" r="1.3" fill="url(#cl-metal-d)"/>`;
      const r = st.pressed ? 6.4 : 7.2;
      s += `<circle cx="15" cy="20.5" r="${r + 1}" fill="#000" opacity=".55"/><circle cx="15" cy="20" r="${r}" fill="url(#cl-cap)"/>`;
      s += st.pressed ? `<circle cx="15" cy="20" r="${r - 1.5}" fill="#111"/>` : `<ellipse cx="13" cy="17.5" rx="3.2" ry="1.8" fill="#fff" opacity=".18"/>`;
      return s;
    },
  });

  def('potentiometer', {
    name: 'Potentiometer 10k', cat: 'input', w: 40, h: 45,
    pins: [{ id: '1', x: 10, y: 40, role: 'pass', label: 'End 1 (GND)', pot: 'end' }, { id: 'W', x: 20, y: 40, role: 'pass', label: 'Wiper (signal)', pot: 'wiper' }, { id: '2', x: 30, y: 40, role: 'pass', label: 'End 2 (VCC)', pot: 'end' }],
    defaults: { value: 512 },
    draw(p) {
      const ang = -135 + 270 * (Math.max(0, Math.min(1023, p.value)) / 1023);
      let s = leg(10, 32, 10, 40) + leg(20, 32, 20, 40) + leg(30, 32, 30, 40);
      s += `<rect x="1" y="3" width="38" height="31" rx="2.5" fill="url(#cl-blue)" stroke="#123a66" stroke-width=".6"/><rect x="1" y="3" width="38" height="31" rx="2.5" fill="url(#cl-glass)"/>` + txt(20, 31, '103', { size: 4.5, fill: '#cfe3ff' });
      s += `<circle cx="20" cy="17" r="12.5" fill="#cfd4d8" stroke="#6f767d" stroke-width=".6"/><circle cx="20" cy="17" r="11" fill="url(#cl-knob)"/>`;
      s += `<g transform="rotate(${ang} 20 17)"><rect x="18.6" y="6.5" width="2.8" height="21" rx="1" fill="#555" opacity=".85"/><rect x="18.6" y="6.5" width="2.8" height="4" rx="1" fill="#e53935"/></g>`;
      return s;
    },
  });

  def('ldr', {
    name: 'Photoresistor (LDR)', cat: 'input', w: 20, h: 45,
    pins: [{ id: '1', x: 5, y: 40, role: 'pass' }, { id: '2', x: 15, y: 40, role: 'pass' }],
    draw() {
      let s = leg(5, 18, 5, 40) + leg(15, 18, 15, 40);
      s += `<circle cx="10" cy="11" r="10" fill="#e9d6a8" stroke="#a08a58" stroke-width=".6"/><path d="M4 6.5 h11 v2 h-10 v2 h10 v2 h-10 v2 h10 v2 h-11" fill="none" stroke="#a8381f" stroke-width="1.1"/>`;
      s += `<circle cx="10" cy="11" r="10" fill="url(#cl-glass)"/><ellipse cx="7" cy="6" rx="3.5" ry="2" fill="#fff" opacity=".45"/>`;
      return s;
    },
  });

  /* ─────────────────────── Output modules ─────────────────────── */
  def('buzzer', {
    name: 'Buzzer', cat: 'output', w: 40, h: 46,
    pins: [{ id: '+', x: 15, y: 42, role: 'sig', dir: 'in', label: '+ (signal)', req: true }, { id: '-', x: 25, y: 42, role: 'gnd', label: '− (GND)' }],
    draw(p, st = {}) {
      let s = leg(15, 34, 15, 42) + leg(25, 34, 25, 42);
      if (st.on) s += `<g stroke="#ffb74d" stroke-width="1.6" fill="none" stroke-linecap="round"><path d="M39 9 q5 11 0 22"/><path d="M43 5 q8 15 0 30"/><path d="M1 9 q-5 11 0 22"/></g>`;
      s += `<circle cx="20" cy="20" r="17.5" fill="#000"/><circle cx="20" cy="20" r="17" fill="url(#cl-buzz)"/><circle cx="20" cy="20" r="12.5" fill="none" stroke="#2a2a2a" stroke-width=".8"/>`;
      s += `<circle cx="20" cy="20" r="3.2" fill="#000" stroke="#333" stroke-width=".6"/>` + txt(9, 9, '+', { size: 9, fill: '#ddd', weight: 'bold' }) + `<ellipse cx="13" cy="10" rx="6" ry="3" fill="#fff" opacity=".08"/>`;
      return s;
    },
  });

  def('servo', {
    name: 'Servo SG90', cat: 'output', w: 120, h: 46,
    pins: [{ id: 'GND', x: 5, y: 13, role: 'gnd', label: 'GND (brown)' }, { id: 'V+', x: 5, y: 23, role: 'vcc', vmin: 4.8, vmax: 6, label: 'V+ (red)' }, { id: 'SIG', x: 5, y: 33, role: 'sig', dir: 'in', func: 'PWM', label: 'Signal (orange)', req: true }],
    defaults: { angle: 90 },
    draw(p, st = {}) {
      const a = st.angle != null ? st.angle : p.angle;
      let s = `<rect x="0" y="7" width="11" height="32" rx="1" fill="url(#cl-black-h)" stroke="#000" stroke-width=".5"/>`;
      for (const y of [13, 23, 33]) s += `<rect x="3" y="${y - 2}" width="4" height="4" fill="#000"/>`;
      s += `<path d="M11 13 C23 13 22 20 33 20.5" stroke="#5d3b22" stroke-width="2.6" fill="none"/><path d="M11 23 C22 23 23 23 33 23" stroke="#d32f2f" stroke-width="2.6" fill="none"/><path d="M11 33 C23 33 22 26 33 25.5" stroke="#f39c12" stroke-width="2.6" fill="none"/>`;
      s += `<g filter="url(#cl-soft)"><rect x="27" y="15.5" width="90" height="15" rx="1.2" fill="url(#cl-servo)" stroke="#123f80" stroke-width=".5"/><circle cx="31.5" cy="23" r="2" fill="#0f2e5c"/><circle cx="112.5" cy="23" r="2" fill="#0f2e5c"/>`;
      s += `<rect x="35" y="5" width="74" height="36" rx="2" fill="url(#cl-servo)" stroke="#123f80" stroke-width=".6"/><rect x="35" y="5" width="74" height="36" rx="2" fill="url(#cl-glass)"/></g>`;
      s += `<rect x="40" y="16" width="30" height="13" rx="1" fill="#fff" opacity=".92"/>` + txt(55, 20.5, 'TowerPro', { size: 3.6, fill: '#1a4a91', weight: 'bold' }) + txt(55, 25.5, 'SG90  9g', { size: 4.2, fill: '#222', weight: 'bold' });
      s += `<circle cx="92" cy="23" r="10" fill="#2a6ccc" stroke="#123f80" stroke-width=".6"/><circle cx="92" cy="23" r="5" fill="#f4f4f4" stroke="#999" stroke-width=".5"/>`;
      s += `<g transform="rotate(${a - 90} 92 23)" filter="url(#cl-soft)"><path d="M88 23 L89.5 0 Q92 -3.5 94.5 0 L96 23 A4 4 0 0 1 88 23Z" fill="#fafafa" stroke="#9a9a9a" stroke-width=".6"/>${[4, 9, 14].map(y => `<circle cx="92" cy="${y}" r="0.9" fill="#bbb"/>`).join('')}<circle cx="92" cy="23" r="3" fill="url(#cl-metal)"/><circle cx="92" cy="23" r="1" fill="#555"/></g>`;
      return s;
    },
  });

  def('relay', {
    name: 'Relay module 5V', cat: 'output', w: 112, h: 70,
    pins: [{ id: 'IN', x: 6, y: 25, role: 'sig', dir: 'in', label: 'IN (S)', req: true }, { id: 'VCC', x: 6, y: 35, role: 'vcc', vmin: 4.5, vmax: 5.5, label: 'VCC (+)' }, { id: 'GND', x: 6, y: 45, role: 'gnd', label: 'GND (−)' },
      { id: 'NO', x: 106, y: 25, role: 'pass', label: 'NO' }, { id: 'COM', x: 106, y: 35, role: 'pass', label: 'COM' }, { id: 'NC', x: 106, y: 45, role: 'pass', label: 'NC' }],
    draw(p, st = {}) {
      let s = `<rect x="0" y="0" width="112" height="70" rx="3" fill="url(#cl-navy)" stroke="#0b1f3f"/>` + hole(6, 6, 2, '#d8d8d8') + hole(6, 64, 2, '#d8d8d8');
      s += malePins(this.pins.slice(0, 3), 'left');
      for (const pn of this.pins.slice(0, 3)) s += txt(16, pn.y, pn.id, { size: 4.5, anchor: 'start' });
      s += `<g filter="url(#cl-soft)"><rect x="30" y="8" width="50" height="46" rx="2" fill="url(#cl-relay)" stroke="#0e3f85" stroke-width=".6"/><rect x="30" y="8" width="50" height="46" rx="2" fill="url(#cl-glass)"/></g>`;
      s += txt(55, 20, 'SONGLE', { size: 5.5, weight: 'bold' }) + txt(55, 29, 'SRD-05VDC-SL-C', { size: 4 }) + txt(55, 37, '10A 250VAC', { size: 4 }) + txt(55, 44, '10A 30VDC', { size: 4 });
      s += `<g filter="url(#cl-soft)"><rect x="86" y="14" width="25" height="42" rx="1" fill="url(#cl-relay)" stroke="#164f8a" stroke-width=".6"/></g>`;
      for (const pn of this.pins.slice(3)) s += `<circle cx="${pn.x - 6}" cy="${pn.y}" r="4.3" fill="url(#cl-metal)" stroke="#555" stroke-width=".5"/><path d="M${pn.x - 9} ${pn.y + 1.2} l6 -2.4" stroke="#555" stroke-width="1"/>` + txt(pn.x - 16, pn.y, pn.label, { size: 4.2 });
      s += `<rect x="15" y="54" width="8" height="5" rx="1" fill="url(#cl-black)"/>` + smd(66, 58, 9, 4) + smdLed(16, 61, st.on, '#ff3b3b', '');
      return s;
    },
  });

  /* ─────────────────────── Displays ─────────────────────── */
  function screenText(text, x, y, lh, size, color, maxLines) {
    if (!text) return '';
    return String(text).split('\n').slice(0, maxLines).map((l, i) => `<text x="${x}" y="${y + i * lh}" font-family="monospace" font-size="${size}" font-weight="bold" fill="${color}">${esc(l)}</text>`).join('');
  }
  def('oled-ssd1306', {
    name: 'OLED 0.96" SSD1306 I2C', cat: 'display', w: 110, h: 110,
    pins: [{ id: 'GND', x: 40, y: 8, role: 'gnd' }, { id: 'VCC', x: 50, y: 8, role: 'vcc', vmin: 3.0, vmax: 5.5 }, { id: 'SCL', x: 60, y: 8, role: 'sig', func: 'SCL', dir: 'in', req: true }, { id: 'SDA', x: 70, y: 8, role: 'sig', func: 'SDA', dir: 'bi', req: true }],
    defaults: { text: '', address: '0x3C' },
    draw(p, st = {}) {
      let s = `<rect x="0" y="0" width="110" height="110" rx="4" fill="url(#cl-navy)" stroke="#081a36"/>`;
      for (const [x, y] of [[7, 7], [103, 7], [7, 103], [103, 103]]) s += hole(x, y, 2.2, '#d9d9d9');
      s += malePins(this.pins, 'up');
      for (const pn of this.pins) s += txt(pn.x, 17, pn.id, { size: 4.6, rot: -90, anchor: 'end' });
      s += `<rect x="38" y="92" width="34" height="14" fill="#c9942e" opacity=".85"/><rect x="38" y="92" width="34" height="14" fill="url(#cl-cyl-h)" opacity=".5"/>`;
      s += `<g filter="url(#cl-soft)"><rect x="5" y="27" width="100" height="68" rx="1.5" fill="#1a1a1a" stroke="#000"/></g><rect x="10" y="32" width="90" height="51" fill="#020304"/>`;
      s += screenText(st.text != null ? st.text : p.text, 14, 43, 11, 9.5, '#8fe3ff', 4);
      s += `<rect x="5" y="27" width="100" height="68" rx="1.5" fill="url(#cl-glass)"/>`;
      return s;
    },
  });

  def('lcd1602-i2c', {
    name: 'LCD 16x2 + I2C', cat: 'display', w: 320, h: 140,
    pins: [{ id: 'GND', x: 8, y: 40, role: 'gnd' }, { id: 'VCC', x: 8, y: 50, role: 'vcc', vmin: 4.5, vmax: 5.5 }, { id: 'SDA', x: 8, y: 60, role: 'sig', func: 'SDA', dir: 'bi', req: true }, { id: 'SCL', x: 8, y: 70, role: 'sig', func: 'SCL', dir: 'in', req: true }],
    defaults: { text: 'Hello, World!\nArduino LCD', address: '0x27' },
    draw(p) {
      let s = `<rect x="0" y="0" width="320" height="140" rx="4" fill="url(#cl-green)" stroke="#123d17"/>`;
      for (const [x, y] of [[10, 10], [310, 10], [10, 130], [310, 130]]) s += hole(x, y, 3, '#d9d9d9');
      s += `<rect x="1" y="26" width="24" height="58" rx="1" fill="#14141a"/>` + malePins(this.pins, 'left');
      for (const pn of this.pins) s += txt(30, pn.y, pn.id, { size: 5.5, anchor: 'start' });
      s += `<g filter="url(#cl-soft)"><rect x="40" y="18" width="266" height="104" rx="3" fill="url(#cl-metal-d)" stroke="#3a3f45" stroke-width=".8"/><rect x="48" y="26" width="250" height="88" rx="2" fill="#111"/></g>`;
      s += `<rect x="56" y="36" width="234" height="68" fill="url(#cl-lcd)"/>`;
      for (let r = 0; r < 2; r++) for (let c = 0; c < 16; c++) s += `<rect x="${60 + c * 14.3}" y="${42 + r * 30}" width="12.3" height="24" fill="#90bb33" opacity=".55"/>`;
      const lines = String(p.text || '').split('\n');
      for (let r = 0; r < 2; r++) for (let c = 0; c < 16; c++) { const ch = (lines[r] || '')[c]; if (ch && ch !== ' ') s += `<text x="${66.15 + c * 14.3}" y="${60 + r * 30}" font-family="monospace" font-size="16" font-weight="bold" fill="#203008" text-anchor="middle">${esc(ch)}</text>`; }
      s += `<rect x="56" y="36" width="234" height="68" fill="url(#cl-glass)"/>`;
      return s;
    },
  });

  /* ─────────────────────── Sensors / input modules ─────────────────────── */
  def('dht22', {
    name: 'DHT22 temp/humidity', cat: 'sensor', w: 50, h: 80,
    pins: [{ id: 'VCC', x: 10, y: 75, role: 'vcc', vmin: 3.3, vmax: 5.5 }, { id: 'DATA', x: 20, y: 75, role: 'sig', dir: 'bi', req: true, pullup: '10k' }, { id: 'NC', x: 30, y: 75, role: 'nc' }, { id: 'GND', x: 40, y: 75, role: 'gnd' }],
    draw() {
      let s = this.pins.map(pn => leg(pn.x, 60, pn.x, 75)).join('');
      s += `<g filter="url(#cl-soft)"><rect x="2" y="0" width="46" height="62" rx="3" fill="url(#cl-white)" stroke="#b5b5ae" stroke-width=".6"/></g>`;
      for (let r = 0; r < 6; r++) for (let c = 0; c < 4; c++) s += `<rect x="${8 + c * 9}" y="${6 + r * 7}" width="6" height="4" rx="1" fill="#2f2f2f"/><rect x="${8 + c * 9}" y="${6 + r * 7}" width="6" height="1.2" rx=".6" fill="#000" opacity=".5"/>`;
      s += txt(25, 54, 'AM2302', { size: 5.5, fill: '#666', weight: 'bold' });
      return s;
    },
  });

  def('hc-sr04', {
    name: 'Ultrasonic HC-SR04', cat: 'sensor', w: 180, h: 85,
    pins: [{ id: 'VCC', x: 75, y: 80, role: 'vcc', vmin: 4.5, vmax: 5.5 }, { id: 'TRIG', x: 85, y: 80, role: 'sig', dir: 'in', req: true }, { id: 'ECHO', x: 95, y: 80, role: 'sig', dir: 'out', outV: 5, req: true }, { id: 'GND', x: 105, y: 80, role: 'gnd' }],
    draw() {
      let s = this.pins.map(pn => `<rect x="${pn.x - 1.1}" y="68" width="2.2" height="14" rx=".4" fill="url(#cl-gold)"/>`).join('') + `<rect x="70" y="69" width="40" height="5" fill="url(#cl-black)"/>`;
      s += `<rect x="0" y="0" width="180" height="70" rx="3" fill="url(#cl-blue)" stroke="#103d75"/>`;
      for (const [x, y] of [[5, 5], [175, 5], [5, 65], [175, 65]]) s += hole(x, y, 1.8, '#d9d9d9');
      for (const [cx, l] of [[42, 'T'], [138, 'R']]) s += `<g filter="url(#cl-shadow)"><circle cx="${cx}" cy="34" r="30" fill="url(#cl-ultra)" stroke="#6b737b" stroke-width=".6"/></g><circle cx="${cx}" cy="34" r="23" fill="url(#cl-mesh)" stroke="#3b3b3b" stroke-width="1.2"/><circle cx="${cx}" cy="34" r="23" fill="url(#cl-glass)"/>` + txt(cx + (cx < 90 ? 34 : -34), 8, l, { size: 6 });
      s += `<g filter="url(#cl-soft)"><rect x="77" y="8" width="26" height="10" rx="5" fill="url(#cl-metal)" stroke="#7d848b" stroke-width=".5"/></g>` + txt(90, 30, 'HC-SR04', { size: 6.5, weight: 'bold' });
      s += qfn(90, 46, 9, 0) + smd(72, 56, 8, 4) + smd(100, 56, 8, 4, '#5b4a35');
      for (const pn of this.pins) s += txt(pn.x, 63, { VCC: 'Vcc', TRIG: 'Trig', ECHO: 'Echo', GND: 'Gnd' }[pn.id], { size: 4, rot: -90 });
      return s;
    },
  });

  {
    const pins = ['R1', 'R2', 'R3', 'R4', 'C1', 'C2', 'C3', 'C4'].map((id, i) => ({ id, x: 45 + i * 10, y: 225, role: 'pass', label: id, keypad: true }));
    const KEYS = [['1', '2', '3', 'A'], ['4', '5', '6', 'B'], ['7', '8', '9', 'C'], ['*', '0', '#', 'D']];
    const switches = [];
    KEYS.forEach((row, r) => row.forEach((k, c) => switches.push(['R' + (r + 1), 'C' + (c + 1), k])));
    def('keypad-4x4', {
      name: 'Keypad 4x4', cat: 'input', w: 160, h: 230, pins, switches, keys: KEYS,
      draw(p, st = {}) {
        let s = `<rect x="40" y="168" width="80" height="34" fill="url(#cl-ribbon)"/>`;
        for (const pn of this.pins) s += `<rect x="${pn.x - 0.8}" y="168" width="1.6" height="34" fill="#8a6f2a" opacity=".7"/>`;
        s += `<rect x="38" y="200" width="84" height="16" rx="1" fill="url(#cl-black)"/>`;
        for (const pn of this.pins) s += `<rect x="${pn.x - 1.1}" y="212" width="2.2" height="17" rx=".4" fill="url(#cl-gold)"/>`;
        s += `<g filter="url(#cl-shadow)"><rect x="0" y="0" width="160" height="178" rx="8" fill="#232323" stroke="#0a0a0a"/></g><rect x="8" y="8" width="144" height="162" rx="6" fill="none" stroke="#e6e6e6" stroke-width="1.6"/>`;
        KEYS.forEach((row, r) => row.forEach((k, c) => {
          const x = 16 + c * 33, y = 16 + r * 38, letter = /[A-D*#]/.test(k), on = st.key === k, dy = on ? 1.5 : 0;
          s += `<g class="kp-key" data-key="${esc(k)}"><rect x="${x}" y="${y + 1.5}" width="27" height="30" rx="3.5" fill="#000" opacity=".45"/><rect x="${x}" y="${y + dy}" width="27" height="30" rx="3.5" fill="${on ? '#fff59d' : letter ? 'url(#cl-key-r)' : 'url(#cl-key-b)'}" stroke="${letter ? '#c75b5b' : '#4f8fc4'}" stroke-width=".7"/><rect x="${x + 3}" y="${y + 2 + dy}" width="21" height="5" rx="2.5" fill="#fff" opacity=".35"/>` + txt(x + 13.5, y + 15.5 + dy, k, { size: 13, fill: '#fff', weight: 'bold' }) + `</g>`;
        }));
        return s;
      },
    });
  }

  /* ─────────────────────── helpers ─────────────────────── */
  function xform(c, x, y) {
    const t = T[c.type];
    const r = (((c.rot || 0) % 360) + 360) % 360, cx = t.w / 2, cy = t.h / 2, dx = x - cx, dy = y - cy;
    let rx = dx, ry = dy;
    if (r === 90) { rx = -dy; ry = dx; } else if (r === 180) { rx = -dx; ry = -dy; } else if (r === 270) { rx = dy; ry = -dx; }
    return { x: c.x + cx + rx, y: c.y + cy + ry };
  }
  function pinPos(c, pid) { const t = T[c.type]; const p = t && t.pinMap[pid]; return p ? xform(c, p.x, p.y) : null; }
  function bbox(c) {
    const t = T[c.type]; const pts = [xform(c, 0, 0), xform(c, t.w, 0), xform(c, 0, t.h), xform(c, t.w, t.h)];
    const xs = pts.map(p => p.x), ys = pts.map(p => p.y);
    return { x: Math.min(...xs), y: Math.min(...ys), w: Math.max(...xs) - Math.min(...xs), h: Math.max(...ys) - Math.min(...ys) };
  }
  const CATS = { boards: 'Boards', basic: 'Basics', input: 'Inputs', output: 'Outputs', display: 'Displays', sensor: 'Sensors' };
  /* drawing helpers for parts defined outside this file (see parts-extra.js) */
  const H = { esc, txt, hole, femaleRow, pads, malePins, leg, smd, smdV, qfn, smdLed, io, screenText, FONT };
  function define(type, spec) {
    if (!/^[a-z0-9][a-z0-9-]*$/.test(type)) throw new Error(`bad type id "${type}" (use lowercase-with-dashes)`);
    if (T[type]) throw new Error(`type "${type}" already exists`);
    def(type, spec);
    return T[type];
  }
  return { types: T, pinPos, xform, bbox, fmtOhm, CATS, LED_COLORS, DEFS, define, H };
});

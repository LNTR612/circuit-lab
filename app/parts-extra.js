/* circuit-lab: extra parts.
 * Add new parts HERE, not in components.js. Loaded after components.js in the browser, auto-loaded in node.
 *
 *   CL.define('type-id', { name, cat, w, h, pins: [...], buses, switches, defaults, draw(props, simState) { return '<svg…>' } })
 *
 * - cat: boards | basic | input | output | display | sensor
 * - pins on the 10 px (0.1") lattice, coordinates relative to the part's top-left, inside 0..w / 0..h
 * - pin roles: pwr {v} · gnd · io {funcs, sim} · vcc {vmin, vmax} · sig {func SDA|SCL|PWM, dir in|out|bi, outV, req, pullup} · pass · nc
 * - drawing helpers in CL.H: txt, leg, malePins, femaleRow, pads, hole, smd, smdV, qfn, smdLed, screenText, esc
 * - shared gradients (fill="url(#cl-…)"): cl-metal, cl-gold, cl-gold-r, cl-black, cl-blue, cl-navy, cl-dark, cl-green, cl-glass, cl-cyl, cl-white …
 * Validate with:  python3 tools/lab.py part <type-id>   (checks pins + writes a preview SVG)
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) factory(require('./components.js'));
  else factory(root.CircuitLib);
})(typeof self !== 'undefined' ? self : this, function (CL) {
  'use strict';
  const { txt, malePins, hole, qfn, smd, smdLed } = CL.H;

  /* ─────────── MPU6050 accelerometer + gyro (GY-521 breakout) ─────────── */
  CL.define('mpu6050', {
    name: 'MPU6050 gyro/accel (GY-521)', cat: 'sensor', w: 90, h: 64,
    pins: [
      { id: 'VCC', x: 10, y: 58, role: 'vcc', vmin: 3.3, vmax: 5.5 },
      { id: 'GND', x: 20, y: 58, role: 'gnd' },
      { id: 'SCL', x: 30, y: 58, role: 'sig', func: 'SCL', dir: 'in', req: true },
      { id: 'SDA', x: 40, y: 58, role: 'sig', func: 'SDA', dir: 'bi', req: true },
      { id: 'XDA', x: 50, y: 58, role: 'nc', label: 'XDA (aux I2C)' },
      { id: 'XCL', x: 60, y: 58, role: 'nc', label: 'XCL (aux I2C)' },
      { id: 'AD0', x: 70, y: 58, role: 'pass', label: 'AD0 (address: LOW 0x68, HIGH 0x69)' },
      { id: 'INT', x: 80, y: 58, role: 'sig', dir: 'out', outV: 3.3, label: 'INT (interrupt)' },
    ],
    defaults: { address: '0x68' },
    draw() {
      let s = `<rect x="0" y="0" width="90" height="56" rx="3" fill="url(#cl-blue)" stroke="#103d75"/>`;
      s += hole(7, 7, 2.6, '#d9d9d9') + hole(83, 7, 2.6, '#d9d9d9');
      s += malePins(this.pins, 'up');
      for (const p of this.pins) s += txt(p.x, 47, p.id, { size: 4.2, rot: -90 });
      s += qfn(45, 22, 13, 0, 'MPU');
      s += `<rect x="16" y="14" width="12" height="9" fill="url(#cl-black)"/>` + smd(18, 27, 7, 3.5) + smd(62, 14, 7, 3.5, '#5b4a35') + smd(62, 20, 7, 3.5) + smdLed(62, 27, true, '#4cff6a', '');
      s += `<g stroke="#fff" stroke-width="1" fill="#fff"><path d="M70 37 h12" /><path d="M82 37 l-3 -2 v4z"/><path d="M70 37 v-10"/><path d="M70 27 l-2 3 h4z"/></g>` + txt(85, 37, 'X', { size: 4.5, anchor: 'start' }) + txt(70, 24, 'Y', { size: 4.5 });
      s += txt(26, 38, 'GY-521', { size: 6, weight: 'bold' });
      return s;
    },
  });
});

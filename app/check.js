#!/usr/bin/env node
/* CLI used by tools/lab.py:  node check.js <circuit.json> [--json] | --pins <type> | --list | --part <type>|--all [--svg out.svg] */
const fs = require('fs');
const CL = require('./components.js');
const R = require('./rules.js');
const a = process.argv.slice(2);
if (a[0] === '--list') {
  for (const [k, t] of Object.entries(CL.types)) console.log(`${k.padEnd(16)} ${t.cat.padEnd(8)} ${t.name}  (${t.w}x${t.h})`);
  process.exit(0);
}
if (a[0] === '--pins') {
  const t = CL.types[a[1]];
  if (!t) { console.error('unknown type. use --list'); process.exit(1); }
  console.log(`${t.name}  size ${t.w}x${t.h}  ${t.fqbn ? 'fqbn ' + t.fqbn : ''}`);
  if (t.breadboard) { console.log('holes: a1..e30 (top half, each column a-e joined), f1..j30 (bottom half), rails T+ T- B+ B- with column number (cols 6,12,18,24,30 missing). Hole xy = (15+(col-1)*10, a=45..e=85, f=115..j=155, T+=15, T-=25, B+=175, B-=185)'); process.exit(0); }
  for (const p of t.pins) console.log(`  ${p.id.padEnd(6)} @(${p.x},${p.y})  ${p.role}${p.v ? ' ' + p.v + 'V' : ''}${p.vmin ? ` ${p.vmin}-${p.vmax}V` : ''}${p.func ? ' ' + p.func : ''}${p.funcs && p.funcs.length ? ' [' + p.funcs.join(',') + ']' : ''}${p.gpio != null ? ' GPIO' + p.gpio : ''}  ${p.label !== p.id ? p.label : ''}`);
  if (t.buses.length) console.log('  internally joined:', t.buses.map(b => b.join('=')).join('  '));
  if (Object.keys(t.defaults).length) console.log('  props:', JSON.stringify(t.defaults));
  process.exit(0);
}
if (a[0] === '--part') {
  /* validate one part (or --all) and optionally write a preview SVG */
  const ROLES = ['pwr', 'gnd', 'io', 'vcc', 'sig', 'pass', 'rst', 'ref', 'nc'];
  const validate = (type) => {
    const t = CL.types[type], err = [], warn = [];
    if (!t) return { err: [`unknown type "${type}" (see --list)`], warn };
    if (!t.name) err.push('missing name');
    if (!CL.CATS[t.cat]) err.push(`cat "${t.cat}" must be one of ${Object.keys(CL.CATS).join(', ')}`);
    if (!(t.w > 0 && t.h > 0)) err.push('w and h must be positive');
    if (!t.pins.length) err.push('no pins');
    const ids = new Set(), spots = new Set();
    for (const p of t.pins) {
      const at = `pin ${p.id}`;
      if (!/^[A-Za-z0-9_+\-]+$/.test(p.id)) err.push(`${at}: id may only use letters, digits, _ + -`);
      if (ids.has(p.id)) err.push(`${at}: duplicate id`); ids.add(p.id);
      if (!Number.isInteger(p.x) || !Number.isInteger(p.y)) err.push(`${at}: x/y must be integers`);
      if (p.x < 0 || p.x > t.w || p.y < 0 || p.y > t.h) err.push(`${at}: (${p.x},${p.y}) is outside the ${t.w}x${t.h} body`);
      if (spots.has(p.x + ',' + p.y)) err.push(`${at}: same position as another pin`); spots.add(p.x + ',' + p.y);
      if (!ROLES.includes(p.role)) err.push(`${at}: role "${p.role}" must be one of ${ROLES.join(', ')}`);
      if (p.role === 'pwr' && typeof p.v !== 'number') err.push(`${at}: pwr needs v (volts)`);
      if (p.role === 'vcc' && !(p.vmin <= p.vmax)) err.push(`${at}: vcc needs vmin <= vmax`);
      if (p.role === 'io' && !Array.isArray(p.funcs)) err.push(`${at}: io needs funcs []`);
      if (p.role === 'sig' && p.func && !['SDA', 'SCL', 'PWM'].includes(p.func)) err.push(`${at}: sig func must be SDA, SCL or PWM`);
      if (p.role === 'sig' && p.dir && !['in', 'out', 'bi'].includes(p.dir)) err.push(`${at}: dir must be in, out or bi`);
    }
    const p0 = t.pins[0];
    if (p0 && !t.board && t.pins.some(p => (p.x - p0.x) % 10 || (p.y - p0.y) % 10)) warn.push('pins are not all on one 10 px grid: the part will not sit in breadboard holes');
    for (const b of t.buses.concat(t.switches || [])) for (const id of b.slice(0, b.length === 3 && t.switches && t.switches.includes(b) ? 2 : b.length)) if (!t.pinMap[id]) err.push(`bus/switch refers to missing pin "${id}"`);
    for (const st of [{}, { on: true, pressed: true }]) {
      let svg = '';
      try { svg = t.draw(Object.assign({}, t.defaults), st); } catch (e) { err.push(`draw() threw: ${e.message}`); break; }
      if (typeof svg !== 'string' || !svg.includes('<')) err.push('draw() must return an SVG string');
      else if (/undefined|NaN/.test(svg)) err.push('draw() output contains "undefined" or "NaN"');
    }
    return { err, warn };
  };
  const list = a[1] === '--all' ? Object.keys(CL.types) : [a[1]];
  let bad = 0;
  for (const type of list) {
    const { err, warn } = validate(type);
    bad += err.length;
    console.log(`${err.length ? '✖' : '✔'} ${type}${err.length ? '' : `  (${CL.types[type].pins.length} pins)`}`);
    err.forEach(e => console.log('    ERROR ' + e)); warn.forEach(w => console.log('    warn  ' + w));
  }
  const out = a[a.indexOf('--svg') + 1];
  if (a.includes('--svg') && out && !bad && list.length === 1) {
    const t = CL.types[list[0]], m = 40, W = t.w + m * 2, Hh = t.h + m * 2;
    let pins = '';
    for (const p of t.pins) pins += `<circle cx="${p.x}" cy="${p.y}" r="2.6" fill="none" stroke="#ff3b6b" stroke-width="1"/><text x="${p.x + 3}" y="${p.y + 9}" font-size="4.5" fill="#ff8fab" font-family="monospace">${CL.H.esc(p.id)}</text>`;
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${-m} ${-m} ${W} ${Hh}" width="${W * 4}" height="${Hh * 4}"><defs>${CL.DEFS}</defs><rect x="${-m}" y="${-m}" width="${W}" height="${Hh}" fill="#10151c"/><g filter="url(#cl-shadow)">${t.draw(Object.assign({}, t.defaults), {})}</g>${pins}<text x="${-m + 4}" y="${-m + 10}" font-size="7" fill="#8b98a9" font-family="sans-serif">${CL.H.esc(t.name)} · ${t.w}x${t.h}</text></svg>`;
    fs.writeFileSync(out, svg);
    console.log('preview: ' + out);
  }
  process.exit(bad ? 2 : 0);
}
const c = JSON.parse(fs.readFileSync(a[0], 'utf8'));
const issues = R.check(c), conns = R.describe(c);
if (a.includes('--json')) { console.log(JSON.stringify({ issues, connections: conns }, null, 1)); process.exit(0); }
const icon = { error: '✖ ERROR', warn: '⚠ WARN ', info: 'ℹ INFO ' };
console.log(`== ${c.title || 'circuit'}: ${c.components.length} parts, ${(c.wires || []).length} wires ==`);
console.log('\n-- Connections (nets) --');
conns.forEach((l, i) => console.log(`${String(i + 1).padStart(2)}. ${l.pins.join('  ⟷  ')}${l.via.length ? '   (via ' + l.via.join(', ') + ')' : ''}`));
console.log(`\n-- Issues: ${issues.filter(i => i.level === 'error').length} errors, ${issues.filter(i => i.level === 'warn').length} warnings --`);
if (!issues.length) console.log('No problems found ✔');
for (const i of issues) console.log(`${icon[i.level]} [${i.code}] ${i.msg}\n          → ${i.fix}`);
process.exit(issues.some(i => i.level === 'error') ? 2 : 0);

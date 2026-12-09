#!/usr/bin/env node
/* CLI used by tools/lab.py:  node check.js <circuit.json> [--json] | --pins <type> | --list */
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

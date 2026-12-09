/* circuit-lab editor */
(function () {
  'use strict';
  const CL = window.CircuitLib, CR = window.CircuitRules, T = CL.types;
  const $ = s => document.querySelector(s), $$ = s => [...document.querySelectorAll(s)];
  const NS = 'http://www.w3.org/2000/svg';
  const svg = $('#svg'), vp = $('#viewport'), Lc = $('#L-comps'), Lw = $('#L-wires'), Lo = $('#L-overlay'), tip = $('#tip');
  const WC = { red: '#e53935', black: '#1a1a1a', blue: '#1e88e5', yellow: '#fdd835', green: '#43a047', orange: '#fb8c00', purple: '#8e24aa', white: '#f5f5f5', cyan: '#00acc1', brown: '#795548', gray: '#9e9e9e', pink: '#ec407a' };
  const AUTO = ['green', 'orange', 'purple', 'cyan', 'pink', 'white', 'brown'];
  const DEFAULT_CODE = 'void setup() {\n  pinMode(13, OUTPUT);\n}\n\nvoid loop() {\n  digitalWrite(13, HIGH);\n  delay(500);\n  digitalWrite(13, LOW);\n  delay(500);\n}\n';
  const esc = s => String(s == null ? '' : s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const md = s => esc(s).replace(/\*\*(.+?)\*\*/g, '<b>$1</b>').replace(/`([^`]+)`/g, '<code>$1</code>').replace(/\n/g, '<br>');
  const split = n => { const i = n.indexOf('.'); return [n.slice(0, i), n.slice(i + 1)]; };

  let C, view = { x: 40, y: 40, k: 1 }, sel = null, wiring = null, drag = null, stepIdx = -1;
  let simCtl = null, simState = {}, issues = [], NET = null, SERVER = false, flashNodes = [], lastMtime = 0, saveTimer = null, pendingSave = false;
  const hist = [], fut = [];

  /* ───────── data ───────── */
  function blank() { return { title: 'New circuit', board: 'arduino:avr:uno', components: [{ id: 'uno1', type: 'arduino-uno', x: 60, y: 60 }], wires: [], steps: [], code: DEFAULT_CODE }; }
  function normalize(c) {
    c = Object.assign({ title: 'Circuit', board: '', components: [], wires: [], steps: [], code: '' }, c);
    c.components.forEach(k => { k.rot = k.rot || 0; k.props = k.props || {}; });
    c.wires.forEach((w, i) => { if (!w.id) w.id = 'w' + (i + 1); w.points = w.points || []; });
    if (!c.board) { const b = c.components.find(k => T[k.type] && T[k.type].board); c.board = b ? T[b.type].fqbn : 'arduino:avr:uno'; }
    return c;
  }
  const byId = id => C.components.find(c => c.id === id);
  const wireById = id => C.wires.find(w => w.id === id);
  function newId(prefix) { let i = 1; const ids = new Set(C.components.map(c => c.id).concat(C.wires.map(w => w.id))); while (ids.has(prefix + i)) i++; return prefix + i; }
  function pushHist() { hist.push(JSON.stringify(C)); if (hist.length > 150) hist.shift(); fut.length = 0; }
  function undo() { if (!hist.length) return; fut.push(JSON.stringify(C)); C = JSON.parse(hist.pop()); sel = null; changed(); }
  function redo() { if (!fut.length) return; hist.push(JSON.stringify(C)); C = JSON.parse(fut.pop()); sel = null; changed(); }
  function nodePos(node) { const [cid, pid] = split(node); const c = byId(cid); return c ? CL.pinPos(c, pid) : null; }
  const colorOf = c => WC[c] || c || WC.green;

  /* ───────── view ───────── */
  function applyView() { vp.setAttribute('transform', `translate(${view.x} ${view.y}) scale(${view.k})`); }
  function toWorld(e) { const r = svg.getBoundingClientRect(); return { x: (e.clientX - r.left - view.x) / view.k, y: (e.clientY - r.top - view.y) / view.k }; }
  function fit() {
    if (!C.components.length) return;
    let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9;
    for (const c of C.components) { if (!T[c.type]) continue; const b = CL.bbox(c); x0 = Math.min(x0, b.x); y0 = Math.min(y0, b.y); x1 = Math.max(x1, b.x + b.w); y1 = Math.max(y1, b.y + b.h); }
    for (const w of C.wires) for (const [x, y] of w.points || []) { x0 = Math.min(x0, x); y0 = Math.min(y0, y); x1 = Math.max(x1, x); y1 = Math.max(y1, y); }
    const r = svg.getBoundingClientRect(), pad = 60;
    view.k = Math.max(0.3, Math.min(2.2, Math.min((r.width - pad * 2) / (x1 - x0), (r.height - pad * 2) / (y1 - y0))));
    view.x = (r.width - (x1 - x0) * view.k) / 2 - x0 * view.k; view.y = (r.height - (y1 - y0) * view.k) / 2 - y0 * view.k;
    applyView();
  }
  function zoomAt(f, cx, cy) { const k = Math.max(0.25, Math.min(5, view.k * f)); view.x = cx - (cx - view.x) * (k / view.k); view.y = cy - (cy - view.y) * (k / view.k); view.k = k; applyView(); }

  /* ───────── render ───────── */
  const stepNum = () => (stepIdx >= 0 ? stepIdx + 1 : 0);
  function stepCls(o) { if (!stepNum() || !o.step) return ''; return o.step > stepNum() ? 'ghost' : o.step === stepNum() ? 'cur' : ''; }
  function compSVG(c) {
    const t = T[c.type]; if (!t) return '';
    const p = Object.assign({}, t.defaults, c.props);
    const cls = ['comp', sel && sel.kind === 'comp' && sel.id === c.id ? 'sel' : '', stepCls(c)].join(' ');
    let s = `<g class="${cls}" data-id="${esc(c.id)}" transform="translate(${c.x} ${c.y}) rotate(${c.rot || 0} ${t.w / 2} ${t.h / 2})">`;
    s += `<rect class="hit" x="-5" y="-5" width="${t.w + 10}" height="${t.h + 10}" rx="6"/>`;
    s += `<g filter="url(#cl-shadow)">${t.draw(p, simState[c.id] || {})}</g>`;
    for (const pn of t.pins) s += `<circle class="pin${pn.bb ? ' bbh' : ''}" data-node="${esc(c.id)}.${esc(pn.id)}" cx="${pn.x}" cy="${pn.y}" r="${pn.bb ? 3.4 : 4.2}"/>`;
    return s + '</g>';
  }
  function order(c) { const t = T[c.type]; return t ? (t.breadboard ? 0 : t.board ? 1 : 2) : 3; }
  function renderComps() { Lc.innerHTML = C.components.slice().sort((a, b) => order(a) - order(b)).map(compSVG).join(''); }
  function refreshComp(id) {
    const c = byId(id), g = Lc.querySelector(`g.comp[data-id="${CSS.escape(id)}"]`); if (!c || !g) return;
    const tmp = document.createElementNS(NS, 'g'); tmp.innerHTML = compSVG(c); g.replaceWith(tmp.firstChild);
  }
  function roundedPath(pts, r = 7) {
    let d = `M${pts[0].x} ${pts[0].y}`;
    for (let i = 1; i < pts.length - 1; i++) {
      const a = pts[i - 1], b = pts[i], c = pts[i + 1];
      const l1 = Math.hypot(b.x - a.x, b.y - a.y), l2 = Math.hypot(c.x - b.x, c.y - b.y), rr = Math.min(r, l1 / 2, l2 / 2);
      if (!l1 || !l2) continue;
      d += ` L${b.x - (b.x - a.x) / l1 * rr} ${b.y - (b.y - a.y) / l1 * rr} Q${b.x} ${b.y} ${b.x + (c.x - b.x) / l2 * rr} ${b.y + (c.y - b.y) / l2 * rr}`;
    }
    const z = pts[pts.length - 1]; return d + ` L${z.x} ${z.y}`;
  }
  function wirePts(w) { const a = nodePos(w.from), b = nodePos(w.to); if (!a || !b) return null; return [a, ...(w.points || []).map(([x, y]) => ({ x, y })), b]; }
  function isDark(hex) { const m = /^#?([0-9a-f]{6})$/i.exec(hex); if (!m) return false; const n = parseInt(m[1], 16); return ((n >> 16) * 0.3 + ((n >> 8) & 255) * 0.59 + (n & 255) * 0.11) < 60; }
  function wireSVG(w) {
    const pts = wirePts(w); if (!pts) return '';
    const d = roundedPath(pts), col = colorOf(w.color), dk = isDark(col), on = sel && sel.kind === 'wire' && sel.id === w.id;
    let s = `<g class="wire${on ? ' sel' : ''} ${stepCls(w)}" data-id="${esc(w.id)}"><path class="w-hit" d="${d}"/>`;
    s += `<path d="${d}" fill="none" stroke="${dk ? '#9a9a9a' : '#000'}" stroke-opacity="${dk ? 0.7 : 0.5}" stroke-width="6.4" stroke-linecap="round" stroke-linejoin="round" pointer-events="none"/>`;
    s += `<path class="w-core" d="${d}" fill="none" stroke="${col}" stroke-width="4" stroke-linecap="round" stroke-linejoin="round" pointer-events="none"/>`;
    s += `<path d="${d}" fill="none" stroke="#fff" stroke-opacity="${dk ? 0.18 : 0.28}" stroke-width="1.1" stroke-linecap="round" transform="translate(-0.7 -0.9)" pointer-events="none"/>`;
    for (const p of [pts[0], pts[pts.length - 1]]) s += `<rect x="${p.x - 3.2}" y="${p.y - 3.2}" width="6.4" height="6.4" rx="1" fill="${col}" stroke="#000" stroke-opacity=".6" stroke-width=".8" pointer-events="none"/>`;
    if (on) (w.points || []).forEach(([x, y], i) => { s += `<circle class="wp" data-wire="${esc(w.id)}" data-i="${i}" cx="${x}" cy="${y}" r="4.5"/>`; });
    return s + '</g>';
  }
  function renderWires() { Lw.innerHTML = C.wires.map(wireSVG).join(''); }
  function renderOverlay() {
    let s = '';
    if (!simCtl) for (const is of issues) { if (is.level === 'info') continue; for (const n of is.nodes.slice(0, 6)) { const p = nodePos(n); if (p) s += `<circle class="mark ${is.level}" cx="${p.x}" cy="${p.y}" r="8"/>`; } }
    for (const n of flashNodes) { const p = nodePos(n); if (p) s += `<circle class="flash" cx="${p.x}" cy="${p.y}" r="11"/>`; }
    if (wiring) {
      const a = nodePos(wiring.from), pts = [a, ...wiring.pts.map(([x, y]) => ({ x, y })), wiring.mouse || a];
      s += `<path d="${roundedPath(pts)}" fill="none" stroke="${colorOf(wiring.color)}" stroke-width="4" stroke-dasharray="7 5" stroke-linecap="round" opacity=".9" pointer-events="none"/>`;
    }
    Lo.innerHTML = s;
  }
  function renderAll() { renderComps(); renderWires(); renderOverlay(); }
  function changed(opts = {}) {
    analyse(); renderAll(); renderSide();
    if (!opts.noSave) scheduleSave();
  }
  function analyse() { try { NET = CR.buildNets(C); issues = CR.check(C); } catch (e) { console.error(e); issues = []; } updateBadge(); }

  /* ───────── side panels ───────── */
  function showTab(name) { $$('.tabs button').forEach(b => b.classList.toggle('on', b.dataset.tab === name)); $$('.tab').forEach(t => t.classList.toggle('on', t.id === 'tab-' + name)); }
  function updateBadge() {
    const e = issues.filter(i => i.level === 'error').length, w = issues.filter(i => i.level === 'warn').length, b = $('#badge');
    b.className = e ? 'e' : w ? 'w' : 'k'; b.textContent = e ? e : w ? w : '✓';
  }
  function renderSide() { renderSteps(); renderCheck(); renderProps(); $('#title').value = C.title || ''; renderStepbar(); }
  function renderSteps() {
    const el = $('#tab-steps'); const st = C.steps || [];
    let h = `<div class="row wrap"><button data-act="step-prev">◀ Back</button><button data-act="step-next" class="primary">Next ▶</button><button data-act="step-all">${stepIdx < 0 ? 'Build mode' : 'Show all'}</button></div>`;
    if (!st.length) h += `<div class="lbl">No steps yet. Ask your AI agent to write them, or add your own here.</div>`;
    st.forEach((s, i) => { h += `<div class="step${i === stepIdx ? ' on' : ''}" data-step="${i}"><span class="n">${i + 1}</span><span class="t">${esc(s.title)}</span>${s.text ? `<div class="d">${md(s.text)}</div>` : ''}</div>`; });
    h += `<div class="row wrap"><button data-act="step-add">+ Step</button>${stepIdx >= 0 ? '<button data-act="step-assign">Assign selection to this step</button><button data-act="step-edit">Edit</button><button data-act="step-del">Delete step</button>' : ''}</div>`;
    el.innerHTML = h;
  }
  function renderStepbar() {
    const b = $('#stepbar'), st = C.steps || [];
    if (stepIdx < 0 || !st[stepIdx]) { b.style.display = 'none'; return; }
    b.style.display = 'flex';
    b.innerHTML = `<button data-act="step-prev">◀</button><span><b>${stepIdx + 1}/${st.length}</b> · ${esc(st[stepIdx].title)}</span><button data-act="step-next">▶</button><button data-act="step-all">✕</button>`;
  }
  function renderCheck() {
    const el = $('#tab-check');
    const icon = { error: '✖', warn: '⚠', info: 'ℹ' };
    let h = '';
    const real = issues.filter(i => i.level !== 'info');
    if (!real.length) h += `<div class="ok">✔ No wiring problems found.</div>`;
    issues.forEach((is, i) => { h += `<div class="issue ${is.level}" data-issue="${i}"><span class="code">${esc(is.code)}</span><b>${icon[is.level]}</b> ${esc(is.msg)}<div class="fix">← ${esc(is.fix)}</div></div>`; });
    h += `<div class="row wrap"><button data-act="copy-report">Copy report for your agent</button></div>`;
    try {
      const conns = CR.describe(C);
      h += `<h4>Connections (${conns.length})</h4><ol class="conns">` + conns.map(l => `<li>${l.pins.map(esc).join(' ⟷ ')}</li>`).join('') + '</ol>';
    } catch (e) { /* ignore */ }
    el.innerHTML = h;
  }
  function pinRoleText(p, t) {
    if (!p) return '';
    if (p.role === 'pwr') return `Power source ${p.v}V`;
    if (p.role === 'gnd') return p.src ? 'Ground (GND)' : 'Ground (connect to GND)';
    if (p.role === 'io') return `GPIO${p.gpio != null ? ' ' + p.gpio : ''} · ${t.logic}V${p.funcs && p.funcs.length ? ' · ' + p.funcs.join(', ') : ''}`;
    if (p.role === 'vcc') return `Power input ${p.vmin}–${p.vmax}V`;
    if (p.role === 'sig') return `Signal${p.func ? ' ' + p.func : ''}${p.dir === 'out' ? ' (output)' : p.dir === 'in' ? ' (input)' : ''}`;
    if (p.bb) return /^[TB][+-]/.test(p.id) ? `${p.id[1] === '+' ? 'Power (+)' : 'Ground (−)'} rail: the whole row is connected` : `Hole ${p.id}: joined with ${/^[a-e]/.test(p.id) ? 'a–e' : 'f–j'} in the same column`;
    return p.role;
  }
  function connList(node) {
    if (!NET) return [];
    const net = NET.netOf(node) || [];
    return net.filter(n => n !== node).filter(n => { const i = NET.info(n); return i && !i.pin.bb; }).map(n => { const i = NET.info(n); return `${i.comp.label || i.t.name} · ${i.pin.label}`; });
  }
  function renderProps() {
    const el = $('#tab-props');
    if (!sel) {
      el.innerHTML = `<div class="kv"><span>Parts</span><span>${C.components.length}</span><span>Wires</span><span>${C.wires.length}</span><span>Steps</span><span>${(C.steps || []).length}</span></div><div class="lbl">Select a part or wire to edit it.</div>`;
      return;
    }
    if (sel.kind === 'comp') {
      const c = byId(sel.id); if (!c) { sel = null; return renderProps(); }
      const t = T[c.type], p = Object.assign({}, t.defaults, c.props);
      let h = `<h4>${esc(t.name)}</h4><div class="row"><label>ID</label><input value="${esc(c.id)}" disabled dir="ltr"></div>`;
      h += `<div class="row"><label>Label</label><input data-prop="label" value="${esc(c.label || '')}" placeholder="${esc(t.name)}"></div>`;
      if (c.type === 'led') h += `<div class="row"><label>Color</label><select data-pp="color">${Object.keys(CL.LED_COLORS).map(k => `<option ${p.color === k ? 'selected' : ''}>${k}</option>`).join('')}</select></div>`;
      if (c.type === 'resistor') h += `<div class="row"><label>Ohms</label><input data-pp="ohms" type="number" value="${p.ohms}" dir="ltr"><span>${CL.fmtOhm(p.ohms)}</span></div>`;
      if (c.type === 'potentiometer') h += `<div class="row"><label>Value</label><input data-pp="value" type="range" min="0" max="1023" value="${p.value}"><span>${p.value}</span></div>`;
      if (c.type === 'servo') h += `<div class="row"><label>Angle</label><input data-pp="angle" type="range" min="0" max="180" value="${p.angle}"><span>${p.angle}°</span></div>`;
      if (c.type === 'oled-ssd1306' || c.type === 'lcd1602-i2c') h += `<div class="row"><label>Text</label><textarea data-pp="text" rows="3" dir="ltr" style="flex:1">${esc(p.text)}</textarea></div><div class="lbl">Display text only — not simulated.</div>`;
      h += `<div class="row"><label>Step</label><input data-prop="step" type="number" min="0" value="${c.step || ''}" placeholder="none"></div>`;
      h += `<div class="row wrap"><button data-act="rotate">⟳ Rotate</button><button data-act="delete">✕ Delete</button>${c.type === 'button' || c.type === 'keypad-4x4' ? '<span class="lbl">Click it during simulation</span>' : ''}</div>`;
      if (!t.breadboard) {
        h += `<h4>Pins</h4><table class="pins">` + t.pins.map(pn => { const n = c.id + '.' + pn.id, cl = connList(n); return `<tr data-node="${esc(n)}"><td><b>${esc(pn.label)}</b></td><td>${esc(pinRoleText(pn, t))}</td><td>${cl.length ? '→ ' + esc(cl.join(', ')) : '<span style="color:#777">—</span>'}</td></tr>`; }).join('') + '</table>';
      }
      el.innerHTML = h;
    } else {
      const w = wireById(sel.id); if (!w) { sel = null; return renderProps(); }
      const lab = n => { const i = NET && NET.info(n); return i ? `${i.comp.label || i.t.name} · ${i.pin.label}` : n; };
      let h = `<h4>Wire ${esc(w.id)}</h4><div class="kv"><span>From</span><span dir="ltr">${esc(lab(w.from))}</span><span>To</span><span dir="ltr">${esc(lab(w.to))}</span></div>`;
      h += `<div class="row wrap">${Object.entries(WC).map(([k, v]) => `<span class="sw${(w.color || '') === k ? ' on' : ''}" data-color="${k}" title="${k}" style="background:${v}"></span>`).join('')}</div>`;
      h += `<div class="row"><label>Step</label><input data-wprop="step" type="number" min="0" value="${w.step || ''}" placeholder="none"></div>`;
      h += `<div class="row"><label>Note</label><input data-wprop="note" value="${esc(w.note || '')}"></div>`;
      h += `<div class="row wrap"><button data-act="straighten">Straighten</button><button data-act="delete">✕ Delete</button></div><div class="lbl">Double-click the wire to add a bend. Right-click a bend to remove it.</div>`;
      el.innerHTML = h;
    }
  }

  /* ───────── editing ops ───────── */
  function addComp(type, at) {
    const t = T[type]; if (!t) return;
    pushHist();
    const prefix = { 'arduino-uno': 'uno', 'arduino-nano': 'nano', 'esp32-devkit': 'esp', breadboard: 'bb', 'oled-ssd1306': 'oled', 'lcd1602-i2c': 'lcd', 'keypad-4x4': 'keypad', 'hc-sr04': 'sonar', potentiometer: 'pot', resistor: 'r' }[type] || type.replace(/[^a-z]/g, '');
    const r = svg.getBoundingClientRect();
    const ctr = at || { x: (r.width / 2 - view.x) / view.k, y: (r.height / 2 - view.y) / view.k };
    const c = { id: newId(prefix), type, x: ctr.x - t.w / 2, y: ctr.y - t.h / 2, rot: 0, props: {} };
    snapComp(c); C.components.push(c);
    if (t.board && C.components.filter(k => T[k.type].board).length === 1) C.board = t.fqbn;
    sel = { kind: 'comp', id: c.id }; changed(); showTab('props');
  }
  function snapComp(c) {
    const t = T[c.type];
    if (t.breadboard || t.board) { c.x = Math.round(c.x / 10) * 10; c.y = Math.round(c.y / 10) * 10; return; }
    const p0 = CL.pinPos(c, t.pins[0].id);
    let best = null, bd = 13 * 13;
    for (const b of C.components) if (T[b.type] && T[b.type].breadboard) for (const h of T[b.type].pins) { const q = CL.pinPos(b, h.id), d = (q.x - p0.x) ** 2 + (q.y - p0.y) ** 2; if (d < bd) { bd = d; best = q; } }
    const tg = best || { x: Math.round(p0.x / 5) * 5, y: Math.round(p0.y / 5) * 5 };
    c.x += tg.x - p0.x; c.y += tg.y - p0.y;
  }
  function delSel() {
    if (!sel || simCtl) return;
    pushHist();
    if (sel.kind === 'comp') { C.components = C.components.filter(c => c.id !== sel.id); C.wires = C.wires.filter(w => split(w.from)[0] !== sel.id && split(w.to)[0] !== sel.id); }
    else C.wires = C.wires.filter(w => w.id !== sel.id);
    sel = null; changed();
  }
  function rotateSel() {
    if (!sel || sel.kind !== 'comp' || simCtl) return;
    const c = byId(sel.id); pushHist(); c.rot = ((c.rot || 0) + 90) % 360; snapComp(c); changed();
  }
  function autoColor(a, b) {
    const ra = NET && NET.info(a), rb = NET && NET.info(b);
    const roles = [ra, rb].filter(Boolean).map(i => i.pin);
    const railOf = p => p.bb && p.rail ? p.rail[1] : null;
    if (roles.some(p => p.role === 'gnd' || railOf(p) === '-')) return 'black';
    if (roles.some(p => p.role === 'pwr' || p.role === 'vcc' || railOf(p) === '+')) return 'red';
    const f = roles.map(p => p.func || (p.funcs || []).find(x => x === 'SDA' || x === 'SCL')).find(Boolean);
    if (f === 'SDA') return 'blue'; if (f === 'SCL') return 'yellow';
    return AUTO[C.wires.length % AUTO.length];
  }
  function finishWire(to) {
    const from = wiring.from;
    if (to === from) { wiring = null; renderOverlay(); return; }
    pushHist();
    const w = { id: newId('w'), from, to, color: wiring.color, points: wiring.pts.map(p => p.slice()) };
    if (stepNum()) w.step = stepNum();
    C.wires.push(w); wiring = null; sel = { kind: 'wire', id: w.id }; changed();
  }

  /* ───────── pointer handling ───────── */
  function pick(e) {
    const els = document.elementsFromPoint(e.clientX, e.clientY);
    const wp = els.find(x => x.classList && x.classList.contains('wp'));
    const pin = els.find(x => x.classList && x.classList.contains('pin') && !x.closest('.ghost'));
    const wireEl = (els.find(x => x.closest && x.closest('.wire')) || null);
    const wire = wireEl && wireEl.closest('.wire');
    const key = els.find(x => x.closest && x.closest('.kp-key'));
    const comp = (els.find(x => x.closest && x.closest('.comp')) || null);
    return { wp, pin, wire, key: key && key.closest('.kp-key'), comp: comp && comp.closest('.comp') };
  }
  function nearWireEnd(wireG, pinEl) { const w = wireById(wireG.dataset.id); const n = pinEl.dataset.node; return w && (w.from === n || w.to === n); }
  let pan = null;
  svg.addEventListener('pointerdown', e => {
    if (e.button === 2) return;
    const m = toWorld(e), h = pick(e);
    hideTip();
    if (simCtl) { // simulation interactions only
      if (h.key) { const id = h.comp.dataset.id; simCtl.key(id, h.key.dataset.key, true); drag = { simKey: [id, h.key.dataset.key] }; return; }
      if (h.comp && byId(h.comp.dataset.id).type === 'button') { simCtl.press(h.comp.dataset.id, true); drag = { simBtn: h.comp.dataset.id }; return; }
      pan = { sx: e.clientX, sy: e.clientY, vx: view.x, vy: view.y }; return;
    }
    if (wiring) {
      if (h.pin) return finishWire(h.pin.dataset.node);
      wiring.pts.push([Math.round(m.x / 5) * 5, Math.round(m.y / 5) * 5]); renderOverlay(); return;
    }
    if (h.wp) { const w = wireById(h.wp.dataset.wire); pushHist(); drag = { wp: w, i: +h.wp.dataset.i }; return; }
    if (h.pin && (!h.wire || nearWireEnd(h.wire, h.pin))) {
      const n = h.pin.dataset.node;
      wiring = { from: n, pts: [], mouse: m, color: null }; wiring.color = autoColor(n, n); renderOverlay(); return;
    }
    if (h.wire) { sel = { kind: 'wire', id: h.wire.dataset.id }; renderWires(); renderProps(); showTab('props'); return; }
    if (h.pin) { const n = h.pin.dataset.node; wiring = { from: n, pts: [], mouse: m, color: autoColor(n, n) }; renderOverlay(); return; }
    if (h.comp) {
      const id = h.comp.dataset.id, c = byId(id);
      sel = { kind: 'comp', id };
      const carry = [];
      if (T[c.type].breadboard && NET) for (const [a, hole] of NET.inserted) if (split(hole)[0] === id) { const o = byId(split(a)[0]); if (o && !carry.includes(o)) carry.push(o); }
      drag = { comp: c, start: m, ox: c.x, oy: c.y, moved: false, carry: carry.map(o => ({ o, x: o.x, y: o.y })), snap: JSON.stringify(C) };
      renderComps(); renderWires(); renderProps(); showTab('props'); return;
    }
    sel = null; renderComps(); renderWires(); renderProps();
    pan = { sx: e.clientX, sy: e.clientY, vx: view.x, vy: view.y };
  });
  window.addEventListener('pointermove', e => {
    if (pan) { view.x = pan.vx + e.clientX - pan.sx; view.y = pan.vy + e.clientY - pan.sy; applyView(); return; }
    const m = toWorld(e);
    if (drag && drag.comp) {
      const dx = m.x - drag.start.x, dy = m.y - drag.start.y;
      if (!drag.moved && Math.hypot(dx, dy) * view.k < 3) return;
      drag.moved = true;
      drag.comp.x = drag.ox + dx; drag.comp.y = drag.oy + dy;
      for (const k of drag.carry) { k.o.x = k.x + dx; k.o.y = k.y + dy; }
      for (const k of [drag.comp, ...drag.carry.map(z => z.o)]) { const g = Lc.querySelector(`g.comp[data-id="${CSS.escape(k.id)}"]`), t = T[k.type]; if (g) g.setAttribute('transform', `translate(${k.x} ${k.y}) rotate(${k.rot || 0} ${t.w / 2} ${t.h / 2})`); }
      renderWires(); Lo.innerHTML = ''; return;
    }
    if (drag && drag.wp) { drag.wp.points[drag.i] = [Math.round(m.x / 5) * 5, Math.round(m.y / 5) * 5]; renderWires(); return; }
    if (wiring) { wiring.mouse = m; const h = pick(e); if (h.pin) { const p = nodePos(h.pin.dataset.node); wiring.mouse = p; } renderOverlay(); }
    if (e.target.closest && e.target.closest('#svg')) hover(e); else hideTip();
  });
  window.addEventListener('pointerup', () => {
    if (pan) { pan = null; return; }
    if (!drag) return;
    if (drag.simBtn) simCtl && simCtl.press(drag.simBtn, false);
    if (drag.simKey) simCtl && simCtl.key(drag.simKey[0], drag.simKey[1], false);
    if (drag.comp && drag.moved) {
      const dx0 = drag.comp.x, dy0 = drag.comp.y;
      snapComp(drag.comp);
      const sx = drag.comp.x - dx0, sy = drag.comp.y - dy0;
      for (const k of drag.carry) { k.o.x += sx; k.o.y += sy; }
      // move bend points of wires whose both ends moved
      const moved = new Set([drag.comp.id, ...drag.carry.map(k => k.o.id)]);
      const tdx = drag.comp.x - drag.ox, tdy = drag.comp.y - drag.oy;
      for (const w of C.wires) if (moved.has(split(w.from)[0]) && moved.has(split(w.to)[0])) w.points = (w.points || []).map(([x, y]) => [x + tdx, y + tdy]);
      hist.push(drag.snap); fut.length = 0;
      changed();
    } else if (drag.wp) changed();
    drag = null;
  });
  svg.addEventListener('dblclick', e => {
    if (simCtl) return;
    const h = pick(e); if (!h.wire) return;
    const w = wireById(h.wire.dataset.id), m = toWorld(e), pts = wirePts(w);
    let best = 0, bd = Infinity;
    for (let i = 0; i < pts.length - 1; i++) { const d = segDist(m, pts[i], pts[i + 1]); if (d < bd) { bd = d; best = i; } }
    pushHist(); w.points.splice(best, 0, [Math.round(m.x / 5) * 5, Math.round(m.y / 5) * 5]); sel = { kind: 'wire', id: w.id }; changed();
  });
  function segDist(p, a, b) { const l = (b.x - a.x) ** 2 + (b.y - a.y) ** 2; let t = l ? ((p.x - a.x) * (b.x - a.x) + (p.y - a.y) * (b.y - a.y)) / l : 0; t = Math.max(0, Math.min(1, t)); return Math.hypot(p.x - a.x - t * (b.x - a.x), p.y - a.y - t * (b.y - a.y)); }
  svg.addEventListener('contextmenu', e => {
    e.preventDefault();
    if (wiring) { if (wiring.pts.length) wiring.pts.pop(); else wiring = null; renderOverlay(); return; }
    const h = pick(e);
    if (h.wp) { const w = wireById(h.wp.dataset.wire); pushHist(); w.points.splice(+h.wp.dataset.i, 1); changed(); }
  });
  svg.addEventListener('wheel', e => { e.preventDefault(); const r = svg.getBoundingClientRect(); zoomAt(e.deltaY < 0 ? 1.12 : 1 / 1.12, e.clientX - r.left, e.clientY - r.top); }, { passive: false });
  svg.addEventListener('dragover', e => e.preventDefault());
  svg.addEventListener('drop', e => { e.preventDefault(); const type = e.dataTransfer.getData('text/plain'); if (T[type] && !simCtl) addComp(type, toWorld(e)); });

  function hover(e) {
    const h = pick(e);
    const r = $('#stage').getBoundingClientRect();
    let html = '';
    if (h.pin) {
      const n = h.pin.dataset.node, i = NET && NET.info(n);
      if (i) {
        const cl = connList(n);
        html = `<b>${esc(i.comp.label || i.t.name)}</b> · ${esc(i.pin.label)}<br><span class="m">${esc(pinRoleText(i.pin, i.t))}</span>` + (cl.length ? `<br>Connected to: ${esc(cl.join(', '))}` : '<br><span class="m">Not connected</span>');
        if (simCtl && simState.__pins && i.pin.sim && simState.__pins[i.pin.sim] != null) html += `<br>State: <b>${simState.__pins[i.pin.sim] ? 'HIGH' : 'LOW'}</b>`;
      }
    } else if (h.wire) {
      const w = wireById(h.wire.dataset.id);
      if (w && NET) { const a = NET.info(w.from), b = NET.info(w.to); html = `Wire <b>${esc(w.color || '')}</b><br>${esc(a ? (a.comp.label || a.t.name) + ' · ' + a.pin.label : w.from)} ⟵⟶ ${esc(b ? (b.comp.label || b.t.name) + ' · ' + b.pin.label : w.to)}${w.note ? '<br><span class="m">' + esc(w.note) + '</span>' : ''}`; }
    }
    if (!html) return hideTip();
    tip.innerHTML = html; tip.style.display = 'block';
    let x = e.clientX - r.left + 14, y = e.clientY - r.top + 14;
    if (x + 330 > r.width) x = e.clientX - r.left - 330;
    tip.style.left = x + 'px'; tip.style.top = y + 'px';
  }
  function hideTip() { tip.style.display = 'none'; }

  /* ───────── steps ───────── */
  function gotoStep(i) {
    const n = (C.steps || []).length; if (!n) return;
    stepIdx = Math.max(-1, Math.min(n - 1, i)); renderAll(); renderSteps(); renderStepbar();
  }

  /* ───────── io: server, files ───────── */
  async function api(path, body) {
    const r = await fetch(path, body ? { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) } : {});
    return r.json();
  }
  function scheduleSave() {
    try { localStorage.setItem('circuit-lab', JSON.stringify(C)); } catch (e) { /* ignore */ }
    if (!SERVER) return;
    clearTimeout(saveTimer); pendingSave = true;
    saveTimer = setTimeout(async () => { try { const r = await api('/api/circuit', C); if (r.mtime) lastMtime = r.mtime; } catch (e) { setServer(false); } pendingSave = false; }, 700);
  }
  async function poll() {
    if (!SERVER || drag || wiring || pendingSave) return;
    try {
      const r = await api('/api/mtime');
      if (r.mtime && lastMtime && r.mtime !== lastMtime) {
        lastMtime = r.mtime;
        const d = await api('/api/circuit'); if (d && d.components) { pushHist(); C = normalize(d); $('#code').value = C.code || ''; changed({ noSave: true }); toast('Your agent updated the circuit ✨'); }
      } else if (r.mtime && !lastMtime) lastMtime = r.mtime;
    } catch (e) { setServer(false); }
  }
  function setServer(on) {
    SERVER = on; const s = $('#srv'); s.className = 'srv ' + (on ? 'on' : 'off'); s.querySelector('b').textContent = on ? 'Connected' : 'Offline';
    $$('.srvonly').forEach(x => { x.style.display = on ? '' : 'none'; });
  }
  function download(name, text, type = 'application/json') { const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([text], { type })); a.download = name; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 2000); }
  const safeName = () => (C.title || 'circuit').replace(/[^\w-]+/g, '_');
  function log(t, clear) { const el = $('#log'); el.textContent = (clear ? '' : el.textContent) + t + '\n'; el.scrollTop = el.scrollHeight; }
  let toastT; function toast(t) { const el = $('#toast'); el.textContent = t; el.style.display = 'block'; clearTimeout(toastT); toastT = setTimeout(() => (el.style.display = 'none'), 2600); }
  async function refreshPorts() {
    if (!SERVER) return;
    try {
      const r = await api('/api/ports'); const s = $('#port'), cur = s.value;
      s.innerHTML = '<option value="">— port —</option>' + (r.ports || []).map(p => `<option value="${esc(p.address)}">${esc(p.address)}${p.board ? ' · ' + esc(p.board) : ''}</option>`).join('');
      if (cur) s.value = cur; else if ((r.ports || []).length === 1) s.value = r.ports[0].address;
    } catch (e) { /* ignore */ }
  }
  function reportMissing(r) {
    if (r.missing && r.missing.length) for (const m of r.missing) log(`⚠ Missing library: ${m.header}${m.library ? `  →  install it: arduino-cli lib install "${m.library}"  (or ask your agent to install it)` : ''}`);
  }
  async function compile() {
    showTab('code'); log(`⏳ Verifying (${C.board})…`, true);
    const r = await api('/api/compile', { fqbn: C.board, code: C.code });
    log(r.log || ''); reportMissing(r); log(r.ok ? '✔ Compiled successfully' : '✖ Compile errors'); return r;
  }
  async function upload() {
    const port = $('#port').value;
    if (!port) { toast('Pick a port first (plug the board in over USB, then press ↻)'); return; }
    showTab('code'); log(`⏳ Uploading to ${port} (${C.board})…`, true);
    const r = await api('/api/upload', { fqbn: C.board, port, code: C.code });
    log(r.log || ''); reportMissing(r); log(r.ok ? '✔ Upload done' : '✖ Upload failed');
  }

  /* ───────── simulation ───────── */
  async function toggleSim() {
    const btn = $('#simBtn');
    if (simCtl) { simCtl.stop(); simCtl = null; simState = {}; btn.textContent = '▶ Simulate'; btn.classList.remove('running'); renderAll(); return; }
    const bc = C.components.find(c => T[c.type] && T[c.type].board);
    if (!bc) { toast('Add a board first'); return; }
    if (T[bc.type].sim !== 'avr') { showTab('code'); log('ℹ Live simulation is available for Arduino Uno and Nano only.\nFor ESP32, press "✔ Verify" to check the code, then "⬆ Upload".', true); return; }
    if (!SERVER) { showTab('code'); log('ℹ Simulation needs arduino-cli to compile the sketch. Start the server:\npython3 <skill-folder>/tools/lab.py serve <project-folder>', true); return; }
    const errs = issues.filter(i => i.level === 'error');
    if (errs.length && !confirm(`There are ${errs.length} wiring error(s). Simulate anyway?`)) return;
    btn.textContent = '⏳ Compiling…'; btn.disabled = true;
    const fq = T[bc.type].fqbn;
    let r;
    try { r = await api('/api/compile', { fqbn: fq, code: C.code, hex: true }); } catch (e) { r = { ok: false, log: String(e) }; }
    btn.disabled = false; btn.textContent = '▶ Simulate';
    if (!r.ok || !r.hex) { showTab('code'); log(r.log || '', true); reportMissing(r); log('✖ Could not compile the sketch'); return; }
    $('#serial').textContent = '';
    try {
      simCtl = await window.CircuitSim.start({
        circuit: C, board: bc, hex: r.hex,
        onState(id, st) { simState[id] = st; refreshComp(id); },
        onPins(p) { simState.__pins = p; },
        onSerial(t) { const el = $('#serial'); el.textContent += t; if (el.textContent.length > 20000) el.textContent = el.textContent.slice(-15000); el.scrollTop = el.scrollHeight; },
      });
    } catch (e) { log('✖ Simulation error: ' + e.message); return; }
    sel = null; wiring = null; btn.textContent = '■ Stop'; btn.classList.add('running'); renderAll(); toast('Simulation running — click buttons to press them');
  }

  /* ───────── palette ───────── */
  function buildPalette() {
    const q = ($('#search').value || '').trim().toLowerCase();
    let h = '';
    for (const [cat, name] of Object.entries(CL.CATS)) {
      const items = Object.values(T).filter(t => t.cat === cat && (!q || (t.name + t.type).toLowerCase().includes(q)));
      if (!items.length) continue;
      h += `<div class="cat">${name}</div><div class="grid">`;
      for (const t of items) h += `<div class="part" draggable="true" data-type="${t.type}" title="${esc(t.name)}"><div class="thumb"><svg viewBox="-14 -14 ${t.w + 28} ${t.h + 28}" preserveAspectRatio="xMidYMid meet">${t.draw(Object.assign({}, t.defaults), {})}</svg></div><span>${esc(t.name)}</span></div>`;
      h += '</div>';
    }
    $('#parts').innerHTML = h;
  }

  /* ───────── UI bindings ───────── */
  function bindUI() {
    document.addEventListener('click', e => {
      const b = e.target.closest('[data-act]');
      if (b) return act(b.dataset.act, b);
      const tab = e.target.closest('[data-tab]'); if (tab) return showTab(tab.dataset.tab);
      const part = e.target.closest('.part'); if (part && !simCtl) return addComp(part.dataset.type);
      const st = e.target.closest('[data-step]'); if (st) return gotoStep(+st.dataset.step);
      const is = e.target.closest('[data-issue]'); if (is) return flash(issues[+is.dataset.issue].nodes);
      const sw = e.target.closest('[data-color]'); if (sw && sel && sel.kind === 'wire') { pushHist(); wireById(sel.id).color = sw.dataset.color; changed(); return; }
      const tr = e.target.closest('tr[data-node]'); if (tr) return flash([tr.dataset.node]);
    });
    document.addEventListener('dragstart', e => { const p = e.target.closest && e.target.closest('.part'); if (p) e.dataTransfer.setData('text/plain', p.dataset.type); });
    $('#search').addEventListener('input', buildPalette);
    $('#title').addEventListener('change', e => { pushHist(); C.title = e.target.value; scheduleSave(); });
    $('#code').addEventListener('input', e => { C.code = e.target.value; scheduleSave(); });
    $('#code').addEventListener('keydown', e => { if (e.key === 'Tab') { e.preventDefault(); const t = e.target, s = t.selectionStart; t.setRangeText('  ', s, t.selectionEnd, 'end'); C.code = t.value; } });
    $('#fqbn').addEventListener('change', e => { C.board = e.target.value; scheduleSave(); });
    $('#tab-props').addEventListener('input', e => {
      const el = e.target;
      if (!sel) return;
      if (sel.kind === 'comp') {
        const c = byId(sel.id);
        if (el.dataset.pp) {
          const k = el.dataset.pp; let v = el.value; if (el.type === 'number' || el.type === 'range') v = Number(v);
          c.props[k] = v; if (el.nextElementSibling && el.type === 'range') el.nextElementSibling.textContent = k === 'angle' ? v + '°' : v;
          if (simCtl && k === 'value' && c.type === 'potentiometer') simCtl.setPot(c.id, v);
          refreshComp(c.id); scheduleSave();
        }
        if (el.dataset.prop === 'label') { c.label = el.value; refreshComp(c.id); scheduleSave(); }
        if (el.dataset.prop === 'step') { c.step = el.value ? Number(el.value) : undefined; scheduleSave(); renderAll(); }
      } else {
        const w = wireById(sel.id);
        if (el.dataset.wprop === 'step') { w.step = el.value ? Number(el.value) : undefined; renderWires(); scheduleSave(); }
        if (el.dataset.wprop === 'note') { w.note = el.value; scheduleSave(); }
      }
    });
    $('#tab-props').addEventListener('change', e => { if (sel && sel.kind === 'comp' && e.target.dataset.pp) { pushHist(); analyse(); renderSide(); } });
    window.addEventListener('keydown', e => {
      if (e.target.closest('input,textarea,select')) return;
      const k = e.key.toLowerCase();
      if ((e.ctrlKey || e.metaKey) && k === 'z') { e.preventDefault(); e.shiftKey ? redo() : undo(); return; }
      if ((e.ctrlKey || e.metaKey) && k === 'y') { e.preventDefault(); redo(); return; }
      if ((e.ctrlKey || e.metaKey) && k === 's') { e.preventDefault(); act('download'); return; }
      if (k === 'escape') { wiring = null; sel = null; flashNodes = []; renderAll(); renderProps(); }
      if (k === 'delete' || k === 'backspace') delSel();
      if (k === 'r') rotateSel();
      if (k === 'f') fit();
      if (k === 'arrowright' && stepIdx >= 0) gotoStep(stepIdx + 1);
      if (k === 'arrowleft' && stepIdx >= 0) gotoStep(stepIdx - 1);
    });
    $('#fileJson').addEventListener('change', async e => { const f = e.target.files[0]; if (!f) return; try { pushHist(); C = normalize(JSON.parse(await f.text())); $('#code').value = C.code || ''; sel = null; changed(); fit(); } catch (err) { toast('Invalid file'); } e.target.value = ''; });
    $('#fileIno').addEventListener('change', async e => { const f = e.target.files[0]; if (!f) return; pushHist(); C.code = await f.text(); $('#code').value = C.code; scheduleSave(); toast('Code loaded'); e.target.value = ''; });
    window.addEventListener('resize', () => applyView());
  }
  function flash(nodes) { flashNodes = nodes || []; renderOverlay(); setTimeout(() => { flashNodes = []; renderOverlay(); }, 2200); }
  function act(a) {
    switch (a) {
      case 'undo': return undo();
      case 'redo': return redo();
      case 'rotate': return rotateSel();
      case 'delete': return delSel();
      case 'fit': return fit();
      case 'zin': { const r = svg.getBoundingClientRect(); return zoomAt(1.2, r.width / 2, r.height / 2); }
      case 'zout': { const r = svg.getBoundingClientRect(); return zoomAt(1 / 1.2, r.width / 2, r.height / 2); }
      case 'open': return $('#fileJson').click();
      case 'download': return download(safeName() + '.json', JSON.stringify(C, null, 2));
      case 'image': {
        const clone = svg.cloneNode(true); clone.querySelector('#L-overlay').innerHTML = '';
        clone.setAttribute('viewBox', `${-view.x / view.k} ${-view.y / view.k} ${svg.clientWidth / view.k} ${svg.clientHeight / view.k}`); clone.querySelector('#viewport').removeAttribute('transform');
        clone.setAttribute('style', 'background:#202226');
        return download(safeName() + '.svg', clone.outerHTML, 'image/svg+xml');
      }
      case 'sim': return toggleSim();
      case 'ino-open': return $('#fileIno').click();
      case 'ino-save': return download(safeName() + '.ino', C.code || '', 'text/plain');
      case 'compile': return compile();
      case 'upload': return upload();
      case 'ports': return refreshPorts();
      case 'step-next': return gotoStep(stepIdx + 1);
      case 'step-prev': return gotoStep(stepIdx - 1);
      case 'step-all': return gotoStep(stepIdx < 0 ? 0 : -1);
      case 'step-add': { const t = prompt('Step title'); if (!t) return; const d = prompt('Description (optional)') || ''; pushHist(); C.steps.push({ title: t, text: d }); stepIdx = C.steps.length - 1; changed(); return; }
      case 'step-edit': { const s = C.steps[stepIdx]; if (!s) return; const t = prompt('Step title', s.title); if (t == null) return; const d = prompt('Description', s.text || ''); pushHist(); s.title = t; s.text = d || ''; changed(); return; }
      case 'step-del': { if (stepIdx < 0) return; pushHist(); const n = stepIdx + 1; C.steps.splice(stepIdx, 1); for (const o of C.components.concat(C.wires)) { if (o.step === n) delete o.step; else if (o.step > n) o.step--; } stepIdx = Math.min(stepIdx, C.steps.length - 1); changed(); return; }
      case 'step-assign': { if (!sel || stepIdx < 0) return toast('Select a part or wire first'); pushHist(); const o = sel.kind === 'comp' ? byId(sel.id) : wireById(sel.id); o.step = stepIdx + 1; changed(); return; }
      case 'straighten': { const w = sel && wireById(sel.id); if (w) { pushHist(); w.points = []; changed(); } return; }
      case 'copy-report': {
        const txt = `Circuit: ${C.title}\n` + issues.map(i => `[${i.level}] ${i.code}: ${i.msg} → ${i.fix}`).join('\n') + '\n\nConnections:\n' + CR.describe(C).map(l => '- ' + l.pins.join(' <-> ')).join('\n');
        navigator.clipboard.writeText(txt).then(() => toast('Copied — paste it to your agent')); return;
      }
    }
  }

  /* ───────── boot ───────── */
  async function boot() {
    try { const r = await fetch('/api/ping'); setServer(r.ok && (await r.json()).ok === true); } catch (e) { setServer(false); }
    let data = null;
    if (SERVER) { try { const r = await fetch('/api/circuit'); if (r.ok) { data = await r.json(); if (!data || !data.components) data = null; } } catch (e) { /* none */ } }
    if (!data) { try { data = JSON.parse($('#embedded-circuit').textContent); } catch (e) { data = null; } }
    if (!data && !SERVER) { try { data = JSON.parse(localStorage.getItem('circuit-lab')); } catch (e) { data = null; } }
    C = normalize(data || blank());
    const boards = Object.values(T).filter(t => t.board).map(t => [t.fqbn, t.name]).concat([['esp32:esp32:esp32', 'ESP32 Dev Module']]);
    if (!boards.some(b => b[0] === C.board)) boards.push([C.board, C.board]);
    $('#fqbn').innerHTML = boards.map(([f, n]) => `<option value="${esc(f)}">${esc(n)} (${esc(f)})</option>`).join('');
    $('#fqbn').value = C.board;
    $('#code').value = C.code || '';
    svg.querySelector('defs').insertAdjacentHTML('beforeend', CL.DEFS);
    buildPalette(); bindUI(); analyse(); renderAll(); renderSide(); applyView();
    requestAnimationFrame(fit);
    if ((C.steps || []).length) showTab('steps'); else if (issues.some(i => i.level !== 'info')) showTab('check');
    if (SERVER) { refreshPorts(); const r = await api('/api/mtime'); lastMtime = r.mtime || 0; setInterval(poll, 1500); }
  }
  boot();
})();

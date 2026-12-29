'use strict';
const $ = s => document.querySelector(s), $$ = s => [...document.querySelectorAll(s)];
const PAPERS = { grid: ['Сетка', 21, 29.7], a4: ['A4 вертикально', 21, 29.7], a4l: ['A4 горизонтально', 29.7, 21], a5: ['A5 вертикально', 14.8, 21], a5l: ['A5 горизонтально', 21, 14.8], letter: ['US Letter вертикально', 21.59, 27.94], letterl: ['US Letter горизонтально', 27.94, 21.59] };
const PX100 = 96 / 2.54, FULL = 300 / 2.54, MAX_ITEMS = 100;
const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
const fmt = (n, d = 1) => (Math.round(n * 10 ** d) / 10 ** d).toString().replace('.', ',');
const num = s => parseFloat(String(s).replace(',', '.'));

const assets = new Map();            // id → {id, kind, name, canvas, thumb, box?, sample?}
const S = {
  looks: [], cur: null,
  set: { theme: 'light', guides: true, magnet: false, contour: false, contourOut: true, offMm: 2, fast: false, ratio: true, frame: false,
    grab: 'point', soft: true, radius: 2.5, mirror: false, lines: true, ghost: 100, eraseMode: 'erase', brush: .6, feather: 20, tol: 40 },
};
let bgMove = false, mode = 'move', prevMode = null, sel = new Set(), pts = new Set(), kind = 'cloth', sideTab = 'tool', picking = null;
let view = { z: 30, x: 0, y: 0 }, drag = null, cursor = null, snapLines = [], dirty = false, hist = [], hi = -1;
const look = () => S.looks.find(l => l.id === S.cur) || S.looks[0];
const items = () => look().items;
const byId = id => items().find(i => i.id === id);
const selected = () => items().filter(i => sel.has(i.id));
const movable = () => selected().filter(i => !i.locked && !i.hidden);
const one = () => { const s = selected(); return s.length === 1 ? s[0] : null; };
/* Комната: fmt — лист, на который она ложится (free = сама по себе), fit — способ заполнения, zoom и x, y (см) — ручная подгонка, trim — срезать однотонные края */
const ROOM0 = { fmt: 'free', fit: 'cover', zoom: 1, x: 0, y: 0, trim: false };
const isRoom = (l = look()) => !PAPERS[l.bg];
const roomSet = (l = look()) => ({ ...ROOM0, ...l.room });
const paperKey = (l = look()) => isRoom(l) ? roomSet(l).fmt : l.bg;
const paper = () => { const k = paperKey(), p = PAPERS[k] || PAPERS.a4; return { w: p[1], h: p[2], sheet: k !== 'grid' && !!PAPERS[k] }; };
const doll = () => items().find(i => i.kind === 'doll');
const patch = (it, p) => { const l = look(), k = l.items.findIndex(i => i.id === it.id); if (k < 0) return it; return l.items[k] = { ...l.items[k], ...p }; };

/* ---------- номера версий объектов для кэша ---------- */
const vers = new WeakMap(); let vn = 0;
const ver = o => { if (!o) return 0; if (!vers.has(o)) vers.set(o, ++vn); return vers.get(o); };
const touch = o => vers.set(o, ++vn);

/* ---------- история ---------- */
const snap = () => ({ items: items().map(i => ({ ...i })), bg: look().bg, room: look().room });
function commit() { hist.length = hi + 1; hist.push(snap()); if (hist.length > 50) hist.shift(); hi = hist.length - 1; save(); ui(); }
function resetHistory() { hist = [snap()]; hi = 0; ui(); }
function restore(s) { look().items = s.items.filter(i => assets.has(i.asset)).map(i => ({ ...i })); look().bg = s.bg; look().room = s.room; sel = new Set([...sel].filter(byId)); pts.clear(); save(); ui(); }
function step(d) { if (drag || !hist[hi + d]) return; hi += d; restore(hist[hi]); }

/* ---------- запекание вещи ---------- */
const bakeCache = new Map(), smallTex = new WeakMap();
function texture(it, cap) {
  const a = assets.get(it.asset).canvas; let src = a;
  if (cap && Math.max(a.width, a.height) > cap) {
    src = smallTex.get(a);
    if (!src) { const k = cap / Math.max(a.width, a.height); src = mkCanvas(a.width * k, a.height * k); const x = src.getContext('2d'); x.imageSmoothingQuality = 'high'; x.drawImage(a, 0, 0, src.width, src.height); smallTex.set(a, src); }
  }
  if (!it.erase) return src;
  const c = mkCanvas(src.width, src.height), x = c.getContext('2d'); x.drawImage(src, 0, 0);
  x.globalCompositeOperation = 'destination-out'; x.imageSmoothingQuality = 'high'; x.drawImage(it.erase, 0, 0, c.width, c.height); return c;
}
function bake(it, { ppcm = FULL, contour = false, cap = 0 } = {}) {
  const key = `${it.asset}|${ver(it.erase)}|${cap}`;
  const b = warpImage(texture(it, cap), key, it.mesh, it.w, it.h, ppcm), scan = alphaScan(b);
  const out = decorate(b, scan, it.tabs, contour && it.kind !== 'doll' ? { off: S.set.offMm / 10, line: .05 } : null);
  return { ...out, scan, w0: it.w, h0: it.h };
}
function baked(it) {
  const live = drag && drag.live === it.id, key = [it.asset, ver(it.erase), ver(it.mesh), ver(it.tabs), it.w.toFixed(3), it.h.toFixed(3), S.set.contour ? S.set.offMm : '', S.set.fast ? 'f' : ''].join('|');
  const c = bakeCache.get(it.id);
  if (c && (c.key === key && (!c.live || live))) return c;
  if (c && drag && drag.scaling) return c; // во время растягивания показываем готовую картинку
  const b = bake(it, live ? { ppcm: S.set.fast ? 30 : 50, cap: 900 } : { ppcm: S.set.fast ? 50 : FULL, contour: S.set.contour });
  b.key = key; b.live = live; bakeCache.set(it.id, b); return b;
}
function drawItem(ctx, it, b, alpha) {
  ctx.save(); ctx.globalAlpha = (it.opacity ?? 1) * (alpha ?? 1); ctx.translate(it.x, it.y); ctx.rotate(it.rot || 0); if (it.flip) ctx.scale(-1, 1);
  ctx.scale(it.w / b.w0, it.h / b.h0); ctx.drawImage(b.canvas, b.x, b.y, b.w, b.h); ctx.restore();
}
function roomRect() { const p = paper(), d = doll(), h = Math.max(25, d ? d.h * 1.2 : 0), im = roomImage(look().bg), c = im && roomCrop(im), w = im ? h * c.w / c.h : h * 4 / 3; return { x: p.w / 2 - w / 2, y: p.h / 2 - h / 2, w, h }; }
/* Однотонные края вокруг картинки (например, от снимка экрана); результат в пикселях исходника */
const cropCache = new WeakMap();
function roomCrop(im) {
  const W = im.width, H = im.height, all = { x: 0, y: 0, w: W, h: H }; if (!roomSet().trim) return all; if (cropCache.has(im)) return cropCache.get(im);
  const k = Math.min(1, 700 / Math.max(W, H)), c = mkCanvas(W * k, H * k, true), x = c.getContext('2d'); x.drawImage(im, 0, 0, c.width, c.height);
  const w = c.width, h = c.height, d = x.getImageData(0, 0, w, h).data, at = (i, j) => { const p = (j * w + i) * 4, a = d[p + 3] / 255; return [0, 1, 2].map(q => d[p + q] * a + 255 * (1 - a)); }, far = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
  const ref = at(1, 1), same = [[w - 2, 1], [1, h - 2], [w - 2, h - 2]].every(p => far(at(...p), ref) < 22), row = j => { let n = 0; for (let i = 0; i < w; i++) if (far(at(i, j), ref) > 26) n++; return n > w * .02; }, col = i => { let n = 0; for (let j = 0; j < h; j++) if (far(at(i, j), ref) > 26) n++; return n > h * .02; };
  let r = all; if (same) { let t = 0, b = h - 1, l = 0, q = w - 1; while (t < b && !row(t)) t++; while (b > t && !row(b)) b--; while (l < q && !col(l)) l++; while (q > l && !col(q)) q--;
    if (b - t > h * .2 && q - l > w * .2) { const g = v => v ? v + 1 : 0, X = g(l) / k, Y = g(t) / k; r = { x: X, y: Y, w: (q === w - 1 ? W : q / k) - X, h: (b === h - 1 ? H : b / k) - Y }; } }
  cropCache.set(im, r); return r;
}
function drawBackdrop(ctx) { // на листе картинка обрезается по его краю
  const im = roomImage(look().bg); if (!im) return; const p = paper(), s = roomCrop(im);
  if (!p.sheet) { const r = roomRect(); ctx.drawImage(im, s.x, s.y, s.w, s.h, r.x, r.y, r.w, r.h); return; }
  const o = roomSet(), kx = p.w / s.w, ky = p.h / s.h, k = o.fit === 'contain' ? Math.min(kx, ky) : Math.max(kx, ky), w = s.w * (o.fit === 'stretch' ? kx : k) * o.zoom, h = s.h * (o.fit === 'stretch' ? ky : k) * o.zoom;
  ctx.save(); ctx.beginPath(); ctx.rect(0, 0, p.w, p.h); ctx.clip(); ctx.drawImage(im, s.x, s.y, s.w, s.h, p.w / 2 + o.x - w / 2, p.h / 2 + o.y - h / 2, w, h); ctx.restore();
}
const roomCache = {};
function roomImage(bg) {
  if (assets.get(bg)) return assets.get(bg).canvas;
  if (!ROOMS[bg]) return null;
  if (!roomCache[bg]) { const im = roomCache[bg] = new Image(); im.onload = draw; im.src = svgURL(ROOMS[bg][1], [0, 0, 1200, 900]); }
  return roomCache[bg].complete && roomCache[bg].naturalWidth ? roomCache[bg] : null;
}

/* ---------- координаты ---------- */
const toCm = p => ({ x: (p.x - view.x) / view.z, y: (p.y - view.y) / view.z });
const toPx = p => ({ x: p.x * view.z + view.x, y: p.y * view.z + view.y });
const rot = (x, y, a) => ({ x: x * Math.cos(a) - y * Math.sin(a), y: x * Math.sin(a) + y * Math.cos(a) });
const local = (it, p) => { const q = rot(p.x - it.x, p.y - it.y, -(it.rot || 0)); if (it.flip) q.x = -q.x; return q; };
const world = (it, x, y) => { const q = rot(it.flip ? -x : x, y, it.rot || 0); return { x: q.x + it.x, y: q.y + it.y }; };
const uvPx = (it, p) => toPx(world(it, (p[0] - .5) * it.w, (p[1] - .5) * it.h));
function aabb(list) {
  let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9;
  for (const it of list) for (const [a, b] of [[-.5, -.5], [.5, -.5], [.5, .5], [-.5, .5]]) { const p = world(it, a * it.w, b * it.h); x0 = Math.min(x0, p.x); x1 = Math.max(x1, p.x); y0 = Math.min(y0, p.y); y1 = Math.max(y1, p.y); }
  return { x: x0, y: y0, w: x1 - x0, h: y1 - y0 };
}
function hit(p, locked) {
  const c = toCm(p), L = items();
  for (let k = L.length - 1; k >= 0; k--) {
    const it = L[k]; if (it.hidden || (it.locked && !locked)) continue;
    const q = local(it, c), b = baked(it); if (b.scan.at(q.x * b.w0 / it.w, q.y * b.h0 / it.h) > 30) return it;
  }
  return movable().find(it => { const q = local(it, c); return Math.abs(q.x) < it.w / 2 && Math.abs(q.y) < it.h / 2; }) || null;
}
const withGroup = it => it.g ? items().filter(i => i.g === it.g).map(i => i.id) : [it.id];

/* ---------- экран ---------- */
const cv = $('#cv'), cx = cv.getContext('2d'); let VW = 0, VH = 0; const RUL = 24;
function resize() { const r = $('#stage').getBoundingClientRect(), d = devicePixelRatio || 1; if (!r.width || !look()) return; const old = VW; VW = r.width; VH = r.height; cv.width = Math.round(VW * d); cv.height = Math.round(VH * d); if (!old || !view.touched) fit(); else draw(); }
function fit(box) {
  const p = paper(), d = doll(), room = isRoom() && !p.sheet ? roomRect() : null;
  const b = box || room || (p.sheet ? { x: 0, y: 0, w: p.w, h: p.h } : d ? aabb([d]) : { x: 0, y: 0, w: p.w, h: p.h }), m = 30;
  view.z = clamp(Math.min((VW - RUL - m * 2) / b.w, (VH - RUL - m * 2) / b.h), 2, 600);
  view.x = RUL + (VW - RUL) / 2 - (b.x + b.w / 2) * view.z; view.y = RUL + (VH - RUL) / 2 - (b.y + b.h / 2) * view.z; view.touched = !!box; draw();
}
function zoomAt(k, p = { x: VW / 2, y: VH / 2 }) { const c = toCm(p); view.z = clamp(view.z * k, 2, 600); view.x = p.x - c.x * view.z; view.y = p.y - c.y * view.z; view.touched = true; draw(); }
function draw() { if (!dirty) { dirty = true; requestAnimationFrame(paint); } }
function css(v) { return getComputedStyle(document.documentElement).getPropertyValue(v).trim(); }
let C = {}; const readColors = () => C = Object.fromEntries(['ink', 'panel', 'tape', 'tape-ink', 'mark', 'desk', 'bad'].map(k => [k, css('--' + k)]));

function paint() {
  dirty = false; if (!VW || !look()) return;
  const d = devicePixelRatio || 1, p = paper(), bg = look().bg;
  cx.setTransform(d, 0, 0, d, 0, 0); cx.clearRect(0, 0, VW, VH); cx.imageSmoothingEnabled = true; cx.imageSmoothingQuality = S.set.fast ? 'low' : 'high';
  if (bg === 'grid') drawGrid();
  cx.save(); cx.translate(view.x, view.y); cx.scale(view.z, view.z);
  if (p.sheet) {
    cx.shadowColor = '#0004'; cx.shadowBlur = 16; cx.shadowOffsetY = 4; cx.fillStyle = '#fff'; cx.fillRect(0, 0, p.w, p.h); cx.shadowColor = 'transparent'; if (isRoom()) drawBackdrop(cx);
    cx.strokeStyle = '#9aaba3'; cx.lineWidth = 1 / view.z; cx.setLineDash([5 / view.z, 4 / view.z]); cx.strokeRect(.5, .5, p.w - 1, p.h - 1); cx.setLineDash([]);
  } else if (bg !== 'grid') drawBackdrop(cx);
  const ghost = mode === 'mesh' && one() ? one().id : null;
  for (const it of items()) if (!it.hidden && assets.has(it.asset)) drawItem(cx, it, baked(it), it.id === ghost ? S.set.ghost / 100 : 1);
  cx.restore();
  if (snapLines.length) { cx.strokeStyle = C.bad; cx.lineWidth = 1; for (const l of snapLines) { const a = toPx({ x: l.v, y: l.v }); cx.beginPath(); l.ax === 'x' ? (cx.moveTo(a.x, 0), cx.lineTo(a.x, VH)) : (cx.moveTo(0, a.y), cx.lineTo(VW, a.y)); cx.stroke(); } }
  if (mode === 'move') drawFrame(); else if (mode === 'mesh') drawMesh(); else if (mode === 'erase') { const it = one(); if (it) outline(it, true); }
  if (drag && drag.type === 'box') { const a = drag.a, b = drag.b; cx.fillStyle = C.mark + '22'; cx.strokeStyle = C.mark; cx.lineWidth = 1; cx.fillRect(a.x, a.y, b.x - a.x, b.y - a.y); cx.strokeRect(a.x, a.y, b.x - a.x, b.y - a.y); }
  if (cursor && one() && !one().locked) {
    const r = mode === 'erase' && S.set.eraseMode !== 'wand' ? S.set.brush / 2 : mode === 'mesh' && S.set.grab === 'brush' ? S.set.radius : 0;
    if (r) { for (const [c, w] of [['#fff', 3.5], ['#17332b', 1.5]]) { cx.strokeStyle = c; cx.lineWidth = w; cx.beginPath(); cx.arc(cursor.x, cursor.y, r * view.z, 0, 7); cx.stroke(); } }
  }
  drawRulers(); $('#zoom').textContent = Math.round(view.z / PX100 * 100) + '%';
}
function drawGrid() {
  cx.fillStyle = '#fff'; cx.fillRect(0, 0, VW, VH); const s = view.z < 9 ? 5 : 1, o = rulerZero();
  const a = toCm({ x: 0, y: 0 }), b = toCm({ x: VW, y: VH });
  for (const ax of ['x', 'y']) for (let k = Math.floor((a[ax] - o[ax]) / s); k * s + o[ax] < b[ax]; k++) { const v = (k * s + o[ax]) * view.z + view[ax]; cx.fillStyle = (k * s) % 5 ? '#e6ede9' : '#c3d2ca'; ax === 'x' ? cx.fillRect(Math.round(v), 0, 1, VH) : cx.fillRect(0, Math.round(v), VW, 1); }
}
function rulerZero() { const d = doll(); if (look().bg === 'grid' && d) { const b = aabb([d]); return { x: b.x, y: b.y }; } return { x: 0, y: 0 }; }
function drawRulers() { // портновская лента
  const o = rulerZero(), big = view.z > 34 ? 1 : view.z > 15 ? 2 : view.z > 7 ? 5 : 10, small = view.z > 70 ? .1 : view.z > 12 ? .5 : big;
  cx.fillStyle = C.tape; cx.fillRect(0, 0, VW, RUL); cx.fillRect(0, 0, RUL, VH);
  const s = selected(); if (s.length) { const b = aabb(s), a = toPx(b); cx.fillStyle = '#fff9'; cx.fillRect(a.x, 0, b.w * view.z, RUL); cx.fillRect(0, a.y, RUL, b.h * view.z); }
  cx.fillStyle = C['tape-ink']; cx.font = '11px "Segoe UI",system-ui,sans-serif'; cx.textAlign = 'center'; cx.textBaseline = 'alphabetic';
  for (const ax of ['x', 'y']) {
    const len = ax === 'x' ? VW : VH, z0 = o[ax] * view.z + view[ax];
    for (let k = Math.ceil((RUL - z0) / view.z / small); ; k++) {
      const v = Math.round(k * small * 10) / 10, q = z0 + v * view.z; if (q > len) break;
      const lab = Math.abs(v / big - Math.round(v / big)) < 1e-6, h = lab ? 9 : Math.abs(v - Math.round(v)) < 1e-6 ? 7 : 4;
      ax === 'x' ? cx.fillRect(Math.round(q), RUL - h, 1, h) : cx.fillRect(RUL - h, Math.round(q), h, 1);
      if (lab && q > RUL + 8) { if (ax === 'x') cx.fillText(v, q, 12); else { cx.save(); cx.translate(12, q); cx.rotate(-Math.PI / 2); cx.fillText(v, 0, 0); cx.restore(); } }
    }
  }
  if (cursor) { cx.fillStyle = C.bad; cx.fillRect(cursor.x, 0, 1, RUL); cx.fillRect(0, cursor.y, RUL, 1); }
  cx.fillStyle = C.ink; cx.fillRect(0, 0, RUL, RUL); cx.fillStyle = C.panel; cx.textBaseline = 'middle'; cx.fillText('см', RUL / 2, RUL / 2);
}
const boxPts = it => [[0, 0], [1, 0], [1, 1], [0, 1]].map(p => uvPx(it, p));
function outline(it, dash) { const q = boxPts(it); cx.beginPath(); q.forEach((p, i) => i ? cx.lineTo(p.x, p.y) : cx.moveTo(p.x, p.y)); cx.closePath(); cx.lineWidth = 1.5; cx.strokeStyle = C.mark; cx.setLineDash(dash ? [6, 4] : []); cx.stroke(); cx.setLineDash([]); }
/* ручки рамки: углы, стороны, поворот */
function handles() {
  const m = movable(); if (!m.length) return [];
  let pt; if (m.length === 1) pt = (u, v) => uvPx({ ...m[0], flip: false }, [u, v]);
  else { const b = aabb(m); pt = (u, v) => toPx({ x: b.x + b.w * u, y: b.y + b.h * v }); }
  const H = [[0, 0], [1, 0], [1, 1], [0, 1]].map(([u, v]) => ({ t: 'corner', u, v, ...pt(u, v) }));
  // на мелкой вещи планки не должны загораживать углы
  if (m.length === 1) for (const [u, v] of [[.5, 0], [1, .5], [.5, 1], [0, .5]]) if ((u === .5 ? m[0].w : m[0].h) * view.z > 44) H.push({ t: 'side', u, v, ...pt(u, v) });
  const a = pt(.5, 0), c = pt(.5, .5), l = Math.hypot(a.x - c.x, a.y - c.y) || 1;
  let rx = a.x + (a.x - c.x) / l * 34, ry = a.y + (a.y - c.y) / l * 34;
  if (ry < RUL + 12 && a.y > c.y - l) ry = Math.max(ry, RUL + 14);
  H.push({ t: 'rot', x: rx, y: ry, from: a }); return H;
}
function drawFrame() {
  for (const it of selected()) outline(it, it.locked || sel.size > 1);
  const H = handles(), m = movable();
  if (m.length > 1) { cx.strokeStyle = C.mark; cx.lineWidth = 1.5; const a = H[0], b = H[2]; cx.strokeRect(a.x, a.y, b.x - a.x, b.y - a.y); }
  for (const h of H) {
    cx.fillStyle = h.t === 'rot' ? C.mark : '#fff'; cx.strokeStyle = C.mark; cx.lineWidth = 2;
    if (h.t === 'rot') { cx.beginPath(); cx.moveTo(h.from.x, h.from.y); cx.lineTo(h.x, h.y); cx.stroke(); }
    cx.beginPath(); if (h.t === 'side') { cx.save(); cx.translate(h.x, h.y); cx.rotate((m[0].rot || 0) + (h.u === .5 ? 0 : Math.PI / 2)); cx.rect(-9, -4, 18, 8); cx.restore(); } else cx.arc(h.x, h.y, h.t === 'rot' ? 9 : 8, 0, 7);
    cx.fill(); cx.stroke();
  }
}
function drawMesh() {
  const it = one(); if (!it) { selected().forEach(i => outline(i, true)); return; }
  const m = it.mesh || meshNew(); const P = m.pts.map(p => uvPx(it, p));
  if (S.set.lines) {
    for (const [c, w] of [['#ffffffb0', 3], ['#1d52d6', 1.2]]) {
      cx.strokeStyle = c; cx.lineWidth = w; cx.beginPath(); const n = m.curve ? 5 : 1;
      for (let j = 0; j < m.r; j++) for (let i = 0; i <= (m.c - 1) * n; i++) { const q = uvPx(it, meshEval(m, i / n / (m.c - 1), j / (m.r - 1))); i ? cx.lineTo(q.x, q.y) : cx.moveTo(q.x, q.y); }
      for (let i = 0; i < m.c; i++) for (let j = 0; j <= (m.r - 1) * n; j++) { const q = uvPx(it, meshEval(m, i / (m.c - 1), j / n / (m.r - 1))); j ? cx.lineTo(q.x, q.y) : cx.moveTo(q.x, q.y); }
      cx.stroke();
    }
  }
  const pins = new Set(m.pins), near = cursor && !drag ? pointAt(cursor) : -1, tight = Math.hypot(P[1].x - P[0].x, P[1].y - P[0].y) < 26 ? 3 : 5;
  P.forEach((p, k) => {
    const on = pts.has(k), r = tight + (on ? 2 : 0) + (k === near ? 2 : 0); cx.beginPath();
    pins.has(k) ? cx.rect(p.x - r, p.y - r, r * 2, r * 2) : cx.arc(p.x, p.y, r, 0, 7);
    cx.fillStyle = pins.has(k) ? '#17332b' : on ? '#f2b632' : '#1d52d6'; cx.fill(); cx.strokeStyle = '#fff'; cx.lineWidth = 1.5; cx.stroke();
  });
}
function pointAt(p, touchy) {
  const it = one(); if (!it) return -1; const m = it.mesh || meshNew(); let best = touchy ? 26 : 14, k = -1;
  m.pts.forEach((q, i) => { const a = uvPx(it, q), d = Math.hypot(a.x - p.x, a.y - p.y); if (d < best) { best = d; k = i; } }); return k;
}

/* ---------- сетка: правки ---------- */
function meshMove(m, group, du, dv, it, soft) {
  // вес каждой точки: 1 у схваченных, плавно падает к краю радиуса; зеркальная сторона получает обратный сдвиг
  const R = S.set.radius, pin = new Set(m.pins), G = [...group];
  const w = m.pts.map((p, k) => {
    if (pin.has(k)) return 0; if (group.has(k)) return 1; if (!soft) return 0;
    let d = 1e9; for (const g of G) d = Math.min(d, Math.hypot((p[0] - m.pts[g][0]) * it.w, (p[1] - m.pts[g][1]) * it.h));
    return d < R ? (1 - (d / R) ** 2) ** 2 : 0;
  });
  return { ...m, pts: m.pts.map((p, k) => {
    if (pin.has(k)) return p;
    const a = w[k], b = S.set.mirror ? w[mirrorOf(m, k)] : 0, s = Math.max(1, a + b);
    return a || b ? [p[0] + (a - b) * du / s, p[1] + (a + b) * dv / s] : p;
  }) };
}
const mirrorOf = (m, k) => { const i = k % m.c; return k - i + m.c - 1 - i; };
const ptsOr = m => pts.size ? [...pts] : m.pts.map((_, k) => k);
function meshEdit(fn) { const it = one(); if (!it || it.locked) return toast('Сначала выберите одну незаблокированную вещь'); const m = it.mesh || meshNew(); patch(it, { mesh: fn({ ...m, pts: m.pts.map(p => [...p]) }, it) }); commit(); }
const meshScale = (kx, ky) => meshEdit(m => {
  const P = ptsOr(m), pin = new Set(m.pins), all = new Set(P); if (S.set.mirror) P.forEach(k => all.add(mirrorOf(m, k)));
  const run = set => { const x = set.map(k => m.pts[k][0]), y = set.map(k => m.pts[k][1]), ax = (Math.min(...x) + Math.max(...x)) / 2, ay = ky === 1 ? 0 : Math.min(...y); for (const k of set) if (!pin.has(k)) m.pts[k] = [ax + (m.pts[k][0] - ax) * kx, ay + (m.pts[k][1] - ay) * ky]; };
  const mir = P.map(k => mirrorOf(m, k)); S.set.mirror && !mir.some(k => P.includes(k)) ? (run(P), run(mir)) : run([...all]); return m;
});
function meshSmooth(m) {
  const pin = new Set(m.pins), src = m.pts.map(p => [...p]);
  for (const k of ptsOr(m)) {
    if (pin.has(k)) continue; const i = k % m.c, j = (k / m.c) | 0, n = [];
    if (i > 0 && i < m.c - 1) n.push(src[k - 1], src[k + 1]); if (j > 0 && j < m.r - 1) n.push(src[k - m.c], src[k + m.c]);
    if (n.length) m.pts[k] = [0, 1].map(q => src[k][q] * .5 + n.reduce((a, p) => a + p[q], 0) / n.length * .5);
  }
  return m;
}
function density(c, r) { c = clamp(c, 3, 17); r = clamp(r, 3, 21); pts.clear(); meshEdit(m => meshResample(m, c, r)); }

/* ---------- ластик ---------- */
function eraseCanvas(it) {
  const a = assets.get(it.asset).canvas, k = Math.min(1, 1000 / Math.max(a.width, a.height)), c = mkCanvas(a.width * k, a.height * k);
  if (it.erase) c.getContext('2d').drawImage(it.erase, 0, 0); return c;
}
const texUV = (it, p) => { const q = local(it, toCm(p)); return meshInverse(it.mesh, q.x / it.w + .5, q.y / it.h + .5); };
function eraseDab(it, uv, prev) {
  const c = it.erase, x = c.getContext('2d'), k = c.width / it.w, ky = c.height / it.h, r = S.set.brush / 2, soft = S.set.feather / 100;
  const n = prev ? Math.max(1, Math.ceil(Math.hypot((uv[0] - prev[0]) * it.w, (uv[1] - prev[1]) * it.h) / (r * .2))) : 1;
  x.globalCompositeOperation = S.set.eraseMode === 'restore' ? 'destination-out' : 'source-over';
  for (let i = 1; i <= n; i++) {
    const u = prev ? prev[0] + (uv[0] - prev[0]) * i / n : uv[0], v = prev ? prev[1] + (uv[1] - prev[1]) * i / n : uv[1];
    x.setTransform(k, 0, 0, ky, u * c.width, v * c.height); const g = x.createRadialGradient(0, 0, r * (1 - soft) * .98, 0, 0, r); g.addColorStop(0, '#000'); g.addColorStop(1, '#0000');
    x.fillStyle = g; x.beginPath(); x.arc(0, 0, r, 0, 7); x.fill();
  }
  x.setTransform(1, 0, 0, 1, 0, 0); touch(c);
}
function wand(it, uv) {
  const e = eraseCanvas(it), W = e.width, H = e.height, t = mkCanvas(W, H, true), x = t.getContext('2d'); x.drawImage(texture(it, 0), 0, 0, W, H);
  const X = Math.floor(uv[0] * W), Y = Math.floor(uv[1] * H); if (X < 0 || Y < 0 || X >= W || Y >= H) return false;
  const d = x.getImageData(0, 0, W, H).data, s = Y * W + X; if (d[s * 4 + 3] < 20) return false;
  const c = [0, 1, 2].map(q => d[s * 4 + q]), mark = new Uint8Array(W * H);
  floodFill(W, H, [s], p => d[p * 4 + 3] > 8 && Math.hypot(d[p * 4] - c[0], d[p * 4 + 1] - c[1], d[p * 4 + 2] - c[2]) <= S.set.tol, mark);
  const m = mkCanvas(W, H), mx = m.getContext('2d'), im = mx.createImageData(W, H); for (let p = 0; p < W * H; p++) if (mark[p]) im.data[p * 4 + 3] = 255;
  mx.putImageData(im, 0, 0); const ex = e.getContext('2d'); for (const [a, b] of [[0, 0], [1, 0], [-1, 0], [0, 1], [0, -1]]) ex.drawImage(m, a, b);
  patch(it, { erase: e }); commit(); return true;
}

/* ---------- мышь и касания ---------- */
const ptr = new Map(); let pinch = null, space = false;
const pos = e => { const r = cv.getBoundingClientRect(); return { x: e.clientX - r.left, y: e.clientY - r.top }; };
cv.addEventListener('pointerdown', e => {
  cv.focus({ preventScroll: true }); try { cv.setPointerCapture(e.pointerId); } catch {}
  const p = pos(e); ptr.set(e.pointerId, p); cursor = p;
  if (ptr.size === 2) { cancelDrag(); const [a, b] = [...ptr.values()], m = movable(); pinch = { d: Math.hypot(a.x - b.x, a.y - b.y), a: Math.atan2(b.y - a.y, b.x - a.x), c: { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }, it: mode === 'move' && m.length === 1 && hit(a) ? m[0] : null }; return; }
  if (ptr.size > 2) return;
  if (e.button === 1 || space || mode === 'hand') { drag = { type: 'pan', p, v: { ...view } }; cv.style.cursor = 'grabbing'; return; }
  if (e.button) return;
  if (bgMove) { drag = { type: 'bg', p, start: roomSet() }; return; }
  const touchy = e.pointerType === 'touch';
  if (mode === 'move') downMove(p, e, touchy); else if (mode === 'mesh') downMesh(p, e, touchy); else if (mode === 'erase') downErase(p);
  draw();
});
function cancelDrag() { if (drag?.type === 'bg') look().room = drag.start; if (drag && drag.type !== 'pan' && drag.type !== 'box') { look().items = hist[hi].items.map(i => ({ ...i })); } drag = null; snapLines = []; draw(); }
function downMove(p, e, touchy) {
  const h = handles().find(h => Math.hypot(h.x - p.x, h.y - p.y) < (touchy ? 22 : 13)), m = movable();
  const start = () => m.map(i => ({ ...i }));
  if (h) { drag = { type: h.t, h, p, start: start(), box: aabb(m), scaling: h.t !== 'rot' }; return; }
  let it = hit(p); const inside = m.length && !e.shiftKey && it && sel.has(it.id);
  if (!it) { if (!e.shiftKey) sel.clear(); drag = { type: 'box', a: p, b: p, for: 'items', keep: new Set(sel) }; ui(); return; }
  if (!inside) { const g = withGroup(it); if (e.shiftKey || e.ctrlKey) { const on = sel.has(it.id); g.forEach(i => on ? sel.delete(i) : sel.add(i)); } else sel = new Set(g); pts.clear(); ui(); }
  drag = { type: 'move', p, start: movable().map(i => ({ ...i })) };
}
function downMesh(p, e, touchy) {
  const it = one();
  if (!it || it.locked) { const h = hit(p); if (h) { sel = new Set([h.id]); pts.clear(); ui(); } return; }
  const m = it.mesh || meshNew(), base = { type: 'mesh', id: it.id, live: it.id, p, m, it: { ...it } };
  if (S.set.grab === 'brush') { drag = { ...base, brush: true, last: p }; return; }
  const k = pointAt(p, touchy);
  if (k < 0) { drag = { type: 'box', a: p, b: p, for: 'points', keep: e.shiftKey ? new Set(pts) : new Set() }; return; }
  const i = k % m.c, j = (k / m.c) | 0; let g;
  if (S.set.grab === 'row') g = new Set(m.pts.map((_, q) => q).filter(q => ((q / m.c) | 0) === j)); else if (S.set.grab === 'col') g = new Set(m.pts.map((_, q) => q).filter(q => q % m.c === i));
  else if (e.shiftKey) { pts.has(k) ? pts.delete(k) : pts.add(k); ui(); return; }
  else g = pts.has(k) ? new Set(pts) : new Set([k]);
  if ([...g].every(q => m.pins.includes(q))) toast('Точка закреплена. Нажмите «Закрепить» ещё раз, чтобы отпустить её');
  pts = g; drag = { ...base, g }; ui();
}
function downErase(p) {
  let it = one(); if (!it || it.locked) { const h = hit(p); if (h) { sel = new Set([h.id]); ui(); } return; }
  const uv = texUV(it, p);
  if (S.set.eraseMode === 'wand') { if (!wand(it, uv)) toast('Нажмите на цветное пятно на самой вещи'); return; }
  it = patch(it, { erase: eraseCanvas(it) }); eraseDab(it, uv); drag = { type: 'erase', live: it.id, id: it.id, uv };
}
let lastMove = null;
cv.addEventListener('pointermove', e => {
  const p = pos(e); cursor = p; if (ptr.has(e.pointerId)) ptr.set(e.pointerId, p);
  if (pinch && ptr.size === 2) {
    const [a, b] = [...ptr.values()], d = Math.hypot(a.x - b.x, a.y - b.y), c = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }, k = d / (pinch.d || 1);
    if (pinch.it) { const t = pinch.it, an = Math.atan2(b.y - a.y, b.x - a.x) - pinch.a; drag = drag || { type: 'pinch', scaling: true }; patch(t, { w: Math.max(.3, t.w * k), h: Math.max(.3, t.h * k), rot: (t.rot || 0) + (Math.abs(an) > .12 ? an : 0), x: t.x + (c.x - pinch.c.x) / view.z, y: t.y + (c.y - pinch.c.y) / view.z }); draw(); }
    else { zoomAt(k, c); view.x += c.x - pinch.c.x; view.y += c.y - pinch.c.y; pinch.d = d; pinch.c = c; }
    return;
  }
  lastMove = { p, shift: e.shiftKey, alt: e.altKey }; if (drag) onDrag(p, e); else hover(p); draw();
});
function hover(p) {
  let c = 'default';
  if (mode === 'hand' || space) c = 'grab'; else if (bgMove) c = 'move'; else if (mode === 'erase') c = 'crosshair';
  else if (mode === 'mesh') c = S.set.grab === 'brush' ? 'crosshair' : pointAt(p) >= 0 ? 'move' : 'crosshair';
  else { const h = handles().find(h => Math.hypot(h.x - p.x, h.y - p.y) < 13); c = h ? (h.t === 'rot' ? 'grab' : 'pointer') : hit(p) ? 'move' : 'default'; }
  cv.style.cursor = c;
}
function onDrag(p, e) {
  const D = drag, dx = (p.x - D.p?.x) / view.z, dy = (p.y - D.p?.y) / view.z;
  if (D.type === 'pan') { view.x = D.v.x + p.x - D.p.x; view.y = D.v.y + p.y - D.p.y; view.touched = true; return; }
  if (D.type === 'box') { D.b = p; return; }
  if (D.type === 'bg') { D.on = true; look().room = { ...D.start, x: clamp(D.start.x + dx, -60, 60), y: clamp(D.start.y + dy, -60, 60) }; return; }
  if (D.type === 'move') { if (!D.on && Math.hypot(p.x - D.p.x, p.y - D.p.y) < 4) return; D.on = true; const s = e.altKey ? (snapLines = [], { x: dx, y: dy }) : snapMove(D.start, dx, dy); for (const i of D.start) patch(i, { x: i.x + s.x, y: i.y + s.y }); return; }
  if (D.type === 'mesh') {
    const it = D.it;
    if (D.brush) {
      const a = local(it, toCm(D.last)), b = local(it, toCm(p)), cur = byId(D.id).mesh || D.m, R = S.set.radius, pin = new Set(cur.pins), du = (b.x - a.x) / it.w, dv = (b.y - a.y) / it.h, f = (q, sx) => { const d = Math.hypot((q[0] - .5) * it.w - sx * a.x, (q[1] - .5) * it.h - a.y); return d < R ? (1 - (d / R) ** 2) ** 2 : 0; };
      D.last = p; D.on = true; patch(it, { mesh: { ...cur, pts: cur.pts.map((q, k) => { if (pin.has(k)) return q; const w = f(q, 1), v = S.set.mirror ? f(q, -1) : 0, s = Math.max(1, w + v); return w || v ? [q[0] + (w - v) * du / s, q[1] + (w + v) * dv / s] : q; }) } }); return;
    }
    if (!D.on && Math.hypot(p.x - D.p.x, p.y - D.p.y) < 3) return; D.on = true;
    const a = local(it, toCm(D.p)), b = local(it, toCm(p)); let u = (b.x - a.x) / it.w, v = (b.y - a.y) / it.h; if (e.shiftKey) Math.abs(u * it.w) > Math.abs(v * it.h) ? v = 0 : u = 0;
    patch(it, { mesh: meshMove(D.m, D.g, u, v, it, S.set.soft) }); return;
  }
  if (D.type === 'erase') { const it = byId(D.id), uv = texUV(it, p); eraseDab(it, uv, D.uv); D.uv = uv; return; }
  D.on = true; const B = D.box, c = { x: B.x + B.w / 2, y: B.y + B.h / 2 }, q = toCm(p);
  if (D.type === 'rot') {
    const o = D.start.length === 1 ? D.start[0] : c, a0 = toCm(D.p); let a = Math.atan2(q.y - o.y, q.x - o.x) - Math.atan2(a0.y - o.y, a0.x - o.x);
    if (D.start.length === 1) { let r = (D.start[0].rot || 0) + a; const st = e.shiftKey ? Math.PI / 12 : Math.PI / 2, n = Math.round(r / st) * st; if (e.shiftKey || Math.abs(r - n) < .035) r = n; a = r - (D.start[0].rot || 0); } else if (e.shiftKey) a = Math.round(a / (Math.PI / 12)) * Math.PI / 12;
    for (const i of D.start) { const r = rot(i.x - o.x, i.y - o.y, a); patch(i, { x: o.x + r.x, y: o.y + r.y, rot: Math.atan2(Math.sin((i.rot || 0) + a), Math.cos((i.rot || 0) + a)) }); } sizes(); return;
  }
  if (D.start.length === 1) { // растягивание вещи: противоположная сторона стоит на месте
    const i = D.start[0], r = i.rot || 0, sx = D.h.u * 2 - 1, sy = D.h.v * 2 - 1, l = rot(q.x - i.x, q.y - i.y, -r), ax = -sx * i.w / 2, ay = -sy * i.h / 2;
    let w = sx ? Math.max(.3, (l.x - ax) * sx) : i.w, h = sy ? Math.max(.3, (l.y - ay) * sy) : i.h;
    if (D.type === 'corner' && S.set.ratio !== e.shiftKey) { const k = Math.max(.02, ((l.x - ax) * sx * i.w + (l.y - ay) * sy * i.h) / (i.w * i.w + i.h * i.h)); w = i.w * k; h = i.h * k; }
    const m = rot(ax + sx * w / 2, ay + sy * h / 2, r); patch(i, { w, h, x: i.x + m.x, y: i.y + m.y });
  } else {
    const ax = B.x + B.w * (1 - D.h.u), ay = B.y + B.h * (1 - D.h.v), hx = B.x + B.w * D.h.u - ax, hy = B.y + B.h * D.h.v - ay, k = Math.max(.05, ((q.x - ax) * hx + (q.y - ay) * hy) / (hx * hx + hy * hy));
    for (const i of D.start) patch(i, { w: i.w * k, h: i.h * k, x: ax + (i.x - ax) * k, y: ay + (i.y - ay) * k });
  }
  sizes();
}
function snapMove(start, dx, dy) {
  snapLines = []; const B = aabb(start), out = { x: dx, y: dy }, ids = new Set(start.map(i => i.id)), d = doll(), t = 7 / view.z;
  const tg = { x: [], y: [] }; if (S.set.guides) {
    const add = b => { tg.x.push(b.x, b.x + b.w / 2, b.x + b.w); tg.y.push(b.y, b.y + b.h / 2, b.y + b.h); };
    for (const i of items()) if (!ids.has(i.id) && !i.hidden) add(aabb([i])); const p = paper(); if (p.sheet) { add({ x: 0, y: 0, w: p.w, h: p.h }); add({ x: .5, y: .5, w: p.w - 1, h: p.h - 1 }); }
    for (const ax of ['x', 'y']) { const s = ax === 'x' ? B.w : B.h, o = ax === 'x' ? dx : dy; let best = t; for (const v of tg[ax]) for (const f of [0, .5, 1]) { const g = v - (B[ax] + o + s * f); if (Math.abs(g) < Math.abs(best)) { best = g; snapLines = snapLines.filter(l => l.ax !== ax).concat({ ax, v }); } } if (best !== t) out[ax] = o + best; }
  }
  if (S.set.magnet && d && !ids.has(d.id)) { const c = d.x - (B.x + B.w / 2 + dx); if (Math.abs(c) < 1.2) { out.x = dx + c; snapLines = snapLines.filter(l => l.ax !== 'x').concat({ ax: 'x', v: d.x }); } }
  return out;
}
function up(e) {
  ptr.delete(e.pointerId);
  if (pinch) { if (ptr.size < 2) { const did = pinch.it && drag; pinch = null; drag = null; if (did) commit(); draw(); } return; }
  const D = drag; drag = null; snapLines = []; if (e.pointerType === 'touch') cursor = null; if (!D) return draw();
  if (D.type === 'pan') hover(D.p);
  else if (D.type === 'box') {
    const x0 = Math.min(D.a.x, D.b.x), x1 = Math.max(D.a.x, D.b.x), y0 = Math.min(D.a.y, D.b.y), y1 = Math.max(D.a.y, D.b.y), click = x1 - x0 < 5 && y1 - y0 < 5;
    if (D.for === 'points') { const it = one(); if (click) { const h = hit(D.a); if (h && h.id !== it.id) sel = new Set([h.id]); pts.clear(); } else { pts = D.keep; it.mesh = it.mesh || meshNew(); it.mesh.pts.forEach((q, k) => { const a = uvPx(it, q); if (a.x >= x0 && a.x <= x1 && a.y >= y0 && a.y <= y1) pts.add(k); }); } }
    else if (!click) for (const it of items()) if (!it.locked && !it.hidden) { const b = aabb([it]), a = toPx(b); if (a.x < x1 && a.x + b.w * view.z > x0 && a.y < y1 && a.y + b.h * view.z > y0) withGroup(it).forEach(i => sel.add(i)); }
    ui();
  } else if (D.on || D.type === 'erase') commit(); else ui();
}
cv.addEventListener('pointerup', up); cv.addEventListener('pointercancel', e => { cancelDrag(); up(e); });
cv.addEventListener('pointerleave', () => { if (!drag) { cursor = null; draw(); } });
cv.addEventListener('wheel', e => { e.preventDefault(); if (e.shiftKey) { view.x -= e.deltaY || e.deltaX; view.touched = true; draw(); } else zoomAt(Math.exp(-clamp(e.deltaY, -120, 120) * .0016), pos(e)); }, { passive: false });
cv.addEventListener('dblclick', e => { if (mode !== 'move') return; const h = hit(pos(e)); if (h) { sel = new Set([h.id]); setMode('mesh'); } });

/* ---------- клавиатура ---------- */
addEventListener('keydown', e => {
  if (e.target.matches('input:not([type=range]):not([type=checkbox]),select') || $('#dlg').open) return;
  const c = e.ctrlKey || e.metaKey, k = e.code, go = f => { e.preventDefault(); f(); };
  if (c && k === 'KeyZ') return go(() => step(e.shiftKey ? 1 : -1)); if (c && k === 'KeyY') return go(() => step(1));
  if (c && k === 'KeyC' && !String(getSelection()) && selected().length) return go(ACT.copyPic);
  if (c && k === 'KeyX' && movable().length) return go(ACT.cut);
  if (c && k === 'KeyD') return go(ACT.copy); if (c && k === 'KeyG') return go(e.shiftKey ? ACT.ungroup : ACT.group);
  if (c && k === 'KeyA') return go(() => mode === 'mesh' ? ACT.mAll() : (sel = new Set(items().filter(i => !i.locked && !i.hidden).map(i => i.id)), ui())); if (c) return;
  if (k === 'Space' && !e.target.matches('button')) { e.preventDefault(); space = true; cv.style.cursor = 'grab'; return; }
  const M = { KeyV: 'move', KeyG: 'mesh', KeyE: 'erase', KeyH: 'hand' }[k]; if (M) return setMode(M);
  if (k === 'Delete' || k === 'Backspace') return go(ACT.remove);
  if (k === 'Escape') { if (drag) cancelDrag(); else if (bgMove) bgMove = false; else if (pts.size) pts.clear(); else sel.clear(); return ui(); }
  if (k === 'BracketLeft' || k === 'BracketRight') { const n = mode === 'mesh' ? 'radius' : 'brush'; S.set[n] = clamp(+(S.set[n] * (k === 'BracketLeft' ? .85 : 1.18)).toFixed(2), n === 'brush' ? .1 : .5, n === 'brush' ? 4 : 8); return ui(); }
  const A = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[k];
  if (A && !e.target.matches('input')) go(() => {
    const s = e.shiftKey ? .5 : .05, dx = A[0] * s, dy = A[1] * s;
    if (mode === 'mesh') { const it = one(); if (!it || !pts.size || it.locked) return; const q = local({ ...it, x: 0, y: 0 }, { x: dx, y: dy }); patch(it, { mesh: meshMove(it.mesh || meshNew(), pts, q.x / it.w, q.y / it.h, it, S.set.soft) }); commit(); }
    else if (movable().length) { movable().forEach(i => patch(i, { x: i.x + dx, y: i.y + dy })); commit(); }
  });
});
addEventListener('keyup', e => { if (e.code === 'Space') { space = false; if (cursor) hover(cursor); } });

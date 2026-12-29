'use strict';
/* ---------- сохранение файлов ---------- */
function saveBlob(blob, name) { const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name.replace(/[\\/:*?"<>|]/g, '_'); document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 30000); }
const toBlob = (c, type = 'image/png', q) => new Promise((ok, no) => c.toBlob(b => b ? ok(b) : no(new Error('Картинка слишком большая')), type, q));
const CRC = new Uint32Array(256).map((_, n) => { for (let k = 0; k < 8; k++) n = n & 1 ? 0xedb88320 ^ (n >>> 1) : n >>> 1; return n >>> 0; });
/* Записывает в PNG физический размер (блок pHYs), чтобы печать 100 % дала сантиметры */
async function pngWithSize(canvas, ppcm) {
  const src = new Uint8Array(await (await toBlob(canvas)).arrayBuffer()), ch = new Uint8Array(21), v = new DataView(ch.buffer), ppm = Math.round(ppcm * 100);
  v.setUint32(0, 9); ch.set([112, 72, 89, 115], 4); v.setUint32(8, ppm); v.setUint32(12, ppm); ch[16] = 1;
  let c = 0xffffffff; for (let i = 4; i < 17; i++) c = CRC[(c ^ ch[i]) & 255] ^ (c >>> 8); v.setUint32(17, (c ^ 0xffffffff) >>> 0);
  return new Blob([src.subarray(0, 33), ch, src.subarray(33)], { type: 'image/png' });
}
/* pages: [{w,h (см), canvas}] → PDF, где 1 см равен 1 см на бумаге */
async function makePDF(pages) {
  const parts = [], off = []; let len = 0; const enc = new TextEncoder();
  const put = d => { const b = typeof d === 'string' ? enc.encode(d) : d; parts.push(b); len += b.length; };
  const obj = (n, f) => { off[n] = len; put(n + ' 0 obj\n'); f(); put('\nendobj\n'); };
  put('%PDF-1.4\n'); const K = 72 / 2.54, N = pages.length;
  obj(1, () => put('<</Type/Catalog/Pages 2 0 R/ViewerPreferences<</PrintScaling/None>>>>'));
  obj(2, () => put(`<</Type/Pages/Count ${N}/Kids[${pages.map((_, i) => 3 + i * 3 + ' 0 R').join(' ')}]>>`));
  for (let i = 0; i < N; i++) {
    const p = pages[i], a = 3 + i * 3, W = (p.w * K).toFixed(3), H = (p.h * K).toFixed(3), jpg = new Uint8Array(await (await toBlob(p.canvas, 'image/jpeg', .95)).arrayBuffer()), s = `q ${W} 0 0 ${H} 0 0 cm /I Do Q`;
    obj(a, () => put(`<</Type/Page/Parent 2 0 R/MediaBox[0 0 ${W} ${H}]/Resources<</XObject<</I ${a + 2} 0 R>>>>/Contents ${a + 1} 0 R>>`));
    obj(a + 1, () => put(`<</Length ${s.length}>>\nstream\n${s}\nendstream`));
    obj(a + 2, () => { put(`<</Type/XObject/Subtype/Image/Width ${p.canvas.width}/Height ${p.canvas.height}/ColorSpace/DeviceRGB/BitsPerComponent 8/Filter/DCTDecode/Length ${jpg.length}>>\nstream\n`); put(jpg); put('\nendstream'); });
  }
  const x = len, n = 3 + N * 3; put(`xref\n0 ${n}\n0000000000 65535 f \n`); for (let i = 1; i < n; i++) put(String(off[i]).padStart(10, '0') + ' 00000 n \n');
  put(`trailer\n<</Size ${n}/Root 1 0 R>>\nstartxref\n${x}\n%%EOF`); return new Blob(parts, { type: 'application/pdf' });
}

/* ---------- сцена целиком ---------- */
const outBake = it => bake(it, { ppcm: FULL, contour: S.set.contourOut });
function extent(list) { // место с учётом сетки, клапанов и линии вырезания
  let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9;
  for (const { it, b } of list) for (const [u, v] of [[0, 0], [1, 0], [1, 1], [0, 1]]) { const p = world(it, b.x + b.w * u, b.y + b.h * v); x0 = Math.min(x0, p.x); x1 = Math.max(x1, p.x); y0 = Math.min(y0, p.y); y1 = Math.max(y1, p.y); }
  return { x: x0, y: y0, w: x1 - x0, h: y1 - y0 };
}
function renderScene({ doll: withDoll, area, white, room }) {
  const list = items().filter(i => !i.hidden && (withDoll || i.kind !== 'doll')).map(it => ({ it, b: outBake(it) })); if (!list.length) return null;
  const r = area || extent(list), k = Math.min(FULL, 7000 / Math.max(r.w, r.h)), c = mkCanvas(r.w * k, r.h * k), x = c.getContext('2d'); x.imageSmoothingQuality = 'high';
  if (white) { x.fillStyle = '#fff'; x.fillRect(0, 0, c.width, c.height); }
  x.scale(k, k); x.translate(-r.x, -r.y); if (room) drawBackdrop(x);
  for (const { it, b } of list) drawItem(x, it, b); return { canvas: c, k, w: r.w, h: r.h };
}
/* Только выбранные вещи на прозрачном фоне: для копирования и сохранения */
function renderPicked(L) {
  const list = L.map(it => ({ it, b: bake(it) })), r = extent(list), k = Math.min(FULL, 4000 / Math.max(r.w, r.h)), c = mkCanvas(r.w * k, r.h * k), x = c.getContext('2d');
  x.imageSmoothingQuality = 'high'; x.scale(k, k); x.translate(-r.x, -r.y); for (const { it, b } of list) drawItem(x, it, b); return { canvas: c, k };
}
const sheetArea = () => { const p = paper(); return { x: 0, y: 0, w: p.w, h: p.h }; };
const fname = s => `${look().name} — ${s}`;
async function exportAs(what) {
  toast('Готовлю файл…'); await new Promise(r => setTimeout(r, 40));
  try {
    if (what === 'layout') return layoutDialog();
    let s;
    if (what === 'clothes') s = renderScene({ doll: false });
    else if (what === 'doll') s = renderScene({ doll: true });
    else if (what === 'room') { if (!isRoom() || !roomImage(look().bg)) return toast('Сначала выберите комнату: Лист → Фон'); s = renderScene({ doll: true, room: true, white: paper().sheet, area: paper().sheet ? sheetArea() : roomRect() }); }
    else s = renderScene({ doll: true, area: sheetArea(), white: true, room: isRoom() && paper().sheet });
    if (!s) return toast(what === 'clothes' ? 'На кукле пока нет одежды' : 'На поле пока ничего нет');
    if (what === 'pdf') saveBlob(await makePDF([s]), fname('лист.pdf'));
    else saveBlob(await pngWithSize(s.canvas, s.k), fname({ clothes: 'одежда', doll: 'с куклой', room: 'в комнате', sheet: 'лист' }[what] + '.png'));
    toast('Файл скачан. Печатайте в масштабе 100 %');
  } catch (e) { console.error(e); toast('Не получилось сохранить файл: ' + e.message); }
}

/* ---------- раскладка вещей по страницам ---------- */
function packPieces(P, pw, ph, m = .7, gap = .35) {
  const W = pw - m * 2, H = ph - m * 2; let page = 0, x = 0, y = 0, row = 0;
  for (const p of P) { p.r = 0; if ((p.w > W || p.h > H) && p.h <= W && p.w <= H) p.r = 1; }
  const w = p => p.r ? p.h : p.w, h = p => p.r ? p.w : p.h;
  for (const p of [...P].sort((a, b) => h(b) - h(a))) {
    if (x && x + w(p) > W) { x = 0; y += row + gap; row = 0; }
    if (y && y + h(p) > H) { page++; x = y = row = 0; }
    p.page = page; p.x = m + x; p.y = m + y; p.big = w(p) > W + .01 || h(p) > H + .01; x += w(p) + gap; row = Math.max(row, h(p));
  }
  return P.length ? page + 1 : 0;
}
function layoutDialog() {
  const o = { paper: paper().sheet ? paperKey() : 'a4', doll: false, all: false, ruler: true }; let P = [], n = 0;
  const D = openDialog(`<h2>Раскладка для печати</h2><div class="opts"><select id="lp">${Object.entries(PAPERS).filter(([k]) => k !== 'grid').map(([k, v]) => `<option value="${k}">${v[0]}</option>`).join('')}</select>
    <label class="sw"><input type="checkbox" data-o="doll">Добавить куклу</label><label class="sw"><input type="checkbox" data-o="all">Вещи со всех страниц</label><label class="sw"><input type="checkbox" data-o="ruler" checked>Линейка 5 см для проверки</label></div>
    <p class="note" id="lw"></p><div class="pages"></div><p class="note">Вещи можно двигать, в том числе на другую страницу. Двойной щелчок поворачивает на 90°.</p>
    <div class="row"><button data-x="auto">Разложить заново</button><button data-x="close">Закрыть</button><button class="main" data-x="pdf">Скачать PDF</button></div>`, 'big');
  const box = D.querySelector('.pages'), size = () => PAPERS[o.paper].slice(1), pw = p => p.r ? p.h : p.w, ph = p => p.r ? p.w : p.h;
  const collect = () => { const L = o.all ? S.looks : [look()], seen = new Set(); P = []; for (const l of L) for (const it of l.items) { if (it.hidden || (it.kind === 'doll' && (!o.doll || seen.has(it.asset)))) continue; if (it.kind === 'doll') seen.add(it.asset); const b = outBake(it), c = mkCanvas(b.canvas.width, b.canvas.height), x = c.getContext('2d'); if (it.flip) { x.translate(c.width, 0); x.scale(-1, 1); } x.drawImage(b.canvas, 0, 0); P.push({ c, name: it.name, w: b.w, h: b.h }); } };
  const page = (x, k, i) => { const [W, H] = size(); x.setTransform(k, 0, 0, k, 0, 0); x.imageSmoothingQuality = 'high'; x.fillStyle = '#fff'; x.fillRect(0, 0, W, H);
    for (const p of P) if (p.page === i) { x.save(); x.translate(p.x + pw(p) / 2, p.y + ph(p) / 2); if (p.r) x.rotate(Math.PI / 2); x.drawImage(p.c, -p.w / 2, -p.h / 2, p.w, p.h); x.restore(); }
    if (o.ruler) { x.fillStyle = '#33413c'; x.fillRect(.7, H - .5, 5, .03); for (let q = 0; q <= 5; q++) x.fillRect(.7 + q - .015, H - .65, .03, .18); x.font = '.28px sans-serif'; x.fillText('5 см', 5.85, H - .42); } };
  const redraw = () => { const [W] = size(); [...box.children].forEach((c, i) => page(c.getContext('2d'), c.width / W, i)); const big = P.filter(p => p.big).map(p => p.name); $('#lw').textContent = !P.length ? 'На кукле пока нет одежды.' : `Страниц: ${n}. ` + (big.length ? `Не помещается целиком: ${big.join(', ')}. Выберите лист больше или уменьшите вещь.` : 'Все вещи помещаются.'); D.querySelector('[data-x=pdf]').disabled = !P.length; };
  const build = () => { n = packPieces(P, ...size()); pagesUp(); };
  const pagesUp = () => { const [W, H] = size(), w = Math.min(330, innerWidth - 90), d = Math.min(2, devicePixelRatio || 1); box.replaceChildren(...Array.from({ length: n }, () => { const c = mkCanvas(w * d, w * H / W * d); c.style.width = w + 'px'; return c; })); redraw(); };
  const at = e => { const el = document.elementFromPoint(e.clientX, e.clientY), i = [...box.children].indexOf(el); if (i < 0) return null; const r = el.getBoundingClientRect(), k = size()[0] / r.width; return { i, x: (e.clientX - r.left) * k, y: (e.clientY - r.top) * k }; };
  const find = a => a && P.findLast(p => p.page === a.i && a.x > p.x && a.x < p.x + pw(p) && a.y > p.y && a.y < p.y + ph(p)); let g = null;
  box.onpointerdown = e => { const a = at(e), p = find(a); if (p) { g = { p, dx: a.x - p.x, dy: a.y - p.y }; P.push(P.splice(P.indexOf(p), 1)[0]); e.preventDefault(); } };
  box.onpointermove = e => { if (!g) return; const a = at(e); if (a) { const [W, H] = size(), p = g.p; p.page = a.i; p.x = pw(p) > W ? 0 : clamp(a.x - g.dx, 0, W - pw(p)); p.y = ph(p) > H ? 0 : clamp(a.y - g.dy, 0, H - ph(p)); redraw(); } };
  box.onpointerup = box.onpointerleave = () => { g = null; };
  box.ondblclick = e => { const p = find(at(e)); if (p) { p.r = p.r ? 0 : 1; const [W, H] = size(); p.x = clamp(p.x, 0, Math.max(0, W - pw(p))); p.y = clamp(p.y, 0, Math.max(0, H - ph(p))); p.big = pw(p) > W || ph(p) > H; redraw(); } };
  D.querySelector('#lp').value = o.paper; D.querySelector('#lp').onchange = e => { o.paper = e.target.value; build(); };
  D.querySelectorAll('[data-o]').forEach(c => c.onchange = () => { o[c.dataset.o] = c.checked; if (c.dataset.o !== 'ruler') { collect(); build(); } else redraw(); });
  D.querySelector('[data-x=auto]').onclick = build; D.querySelector('[data-x=close]').onclick = () => D.close();
  D.querySelector('[data-x=pdf]').onclick = async () => { const [W, H] = size(), out = []; for (let i = 0; i < n; i++) { if (!P.some(p => p.page === i)) continue; const c = mkCanvas(W * FULL, H * FULL); page(c.getContext('2d'), FULL, i); out.push({ canvas: c, w: W, h: H }); } saveBlob(await makePDF(out), fname('раскладка.pdf')); toast('PDF скачан. Печатайте в масштабе 100 %'); };
  collect(); build();
}

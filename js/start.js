'use strict';
/* ---------- подсказки и окна ---------- */
let hintT; function toast(t) { const h = $('#hint'); h.textContent = t; h.classList.add('on'); clearTimeout(hintT); hintT = setTimeout(() => h.classList.remove('on'), 3200); }
const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
function openDialog(html, cls = '') { const d = $('#dlg'); if (d.open) d.close(); d.className = cls; d.innerHTML = `<button class="x" title="Закрыть" aria-label="Закрыть">${icon('close')}</button>` + html; d.onclose = null; d.onclick = null; d.querySelector('.x').onclick = () => d.close(); d.showModal(); return d; }
function ask(title, { text = '', value = null, ok = 'Готово', danger = false } = {}) {
  return new Promise(res => {
    const d = openDialog(`<h2>${esc(title)}</h2>${text ? `<p>${esc(text)}</p>` : ''}${value !== null ? `<input id="askIn" value="${esc(value)}">` : ''}<div class="row"><button data-no>Отмена</button><button class="${danger ? 'danger' : 'main'}" data-ok>${esc(ok)}</button></div>`); let r = null;
    const yes = () => { r = value !== null ? $('#askIn').value.trim() || null : true; d.close(); };
    d.querySelector('[data-ok]').onclick = yes; d.querySelector('[data-no]').onclick = () => d.close(); d.onclose = () => res(r);
    if (value !== null) { $('#askIn').select(); $('#askIn').onkeydown = e => { if (e.key === 'Enter') { e.preventDefault(); yes(); } }; }
  });
}
function choose(title, list) { return new Promise(res => { let r = null; const d = openDialog(`<h2>${esc(title)}</h2><div class="choices">${list.map((c, i) => `<button data-i2="${i}"><b>${esc(c[1])}</b>${c[2] ? `<small>${esc(c[2])}</small>` : ''}</button>`).join('')}</div>`); d.querySelectorAll('[data-i2]').forEach(b => b.onclick = () => { r = list[b.dataset.i2][0]; d.close(); }); d.onclick = e => { const q = d.getBoundingClientRect(); if (e.target === d && (e.clientX < q.left || e.clientX > q.right || e.clientY < q.top || e.clientY > q.bottom)) d.close(); }; d.onclose = () => res(r); }); }

/* ---------- хранилище в браузере ---------- */
let db = null, saveT = 0, saving = Promise.resolve(); const blobs = new WeakMap();
const openDB = () => new Promise(ok => { try { const r = indexedDB.open('loskutok', 1); r.onupgradeneeded = () => { r.result.createObjectStore('assets', { keyPath: 'id' }); r.result.createObjectStore('state'); }; r.onsuccess = () => ok(r.result); r.onerror = () => ok(null); } catch { ok(null); } });
const tx = (store, mode, f) => new Promise((ok, no) => { const t = db.transaction(store, mode), r = f(t.objectStore(store)); t.oncomplete = () => ok(r && r.result); t.onerror = t.onabort = () => no(t.error); });
const canvasBlob = c => { if (!blobs.has(c)) blobs.set(c, toBlob(c)); return blobs.get(c); };
async function packState() { const looks = []; for (const l of S.looks) looks.push({ ...l, items: await Promise.all(l.items.map(async i => ({ ...i, erase: i.erase ? await canvasBlob(i.erase) : null }))) }); return { looks, cur: S.cur, set: S.set }; }
function save() { clearTimeout(saveT); $('#saved').textContent = 'Сохраняю…'; saveT = setTimeout(() => { saving = saving.then(saveNow); }, 700); }
async function saveNow() { if (!db) { $('#saved').textContent = 'Браузер не даёт сохранять. Скачайте проект файлом.'; return; } try { const d = await packState(); await tx('state', 'readwrite', s => s.put(d, 'main')); $('#saved').textContent = 'Всё сохранено в этом браузере'; } catch (e) { console.error(e); $('#saved').textContent = 'Не удалось сохранить: мало места. Скачайте проект файлом.'; } }
const loadImage = src => new Promise((ok, no) => { const i = new Image(), u = src instanceof Blob ? URL.createObjectURL(src) : src; i.onload = () => { ok(i); if (u !== src) URL.revokeObjectURL(u); }; i.onerror = () => no(new Error('Файл не открылся как картинка')); i.src = u; });
function toCanvas(im, cap = 2400) { const w = im.naturalWidth || im.width, h = im.naturalHeight || im.height, k = Math.min(1, cap / Math.max(w, h)), c = mkCanvas(w * k, h * k), x = c.getContext('2d'); x.imageSmoothingQuality = 'high'; x.drawImage(im, 0, 0, c.width, c.height); return c; }
async function unpackState(d) { for (const l of d.looks) l.name = l.name.replace(/^Образ (?=\d)/, 'Страница '); // прежнее название страниц
  for (const l of d.looks) l.items = (await Promise.all(l.items.map(async i => ({ ...i, erase: i.erase ? toCanvas(await loadImage(i.erase)) : null })))).filter(i => assets.has(i.asset)); S.looks = d.looks; S.cur = d.cur; Object.assign(S.set, d.set); }
function putAsset(a) { const k = 120 / Math.max(a.canvas.width, a.canvas.height), t = mkCanvas(a.canvas.width * k, a.canvas.height * k), x = t.getContext('2d'); x.imageSmoothingQuality = 'high'; x.drawImage(a.canvas, 0, 0, t.width, t.height); a.thumb = t.toDataURL(); assets.set(a.id, a); return a; }
async function storeAsset(a) { putAsset(a); if (db) try { const blob = await canvasBlob(a.canvas); await tx('assets', 'readwrite', s => s.put({ id: a.id, kind: a.kind, name: a.name, pad: a.pad, blob })); } catch { toast('В браузере мало места, вещь не сохранится'); } }

/* ---------- вещи на поле ---------- */
function newItem(a, w, h, x, y, more) { return { id: uid(), asset: a.id, kind: a.kind, name: a.name, x, y, w, h, rot: 0, flip: false, locked: false, hidden: false, opacity: 1, g: null, tabs: null, mesh: null, erase: null, ...more }; }
function wear(a) {
  const L = look(), p = paper(), d = doll(), asp = a.canvas.width / a.canvas.height;
  if (a.kind === 'doll') {
    const h = d ? d.h : 20, it = newItem(a, h * asp, h, d ? d.x : p.w / 2, d ? d.y : p.h / 2, { locked: true });
    if (d) { it.id = d.id; L.items[L.items.indexOf(d)] = it; } else L.items.unshift(it); commit(); if (!d) fit(); return toast('Кукла на поле. Она закреплена, снять замок можно в «Слоях»');
  }
  if (L.items.length >= MAX_ITEMS + 1) return toast(`На одной странице помещается ${MAX_ITEMS} вещей`);
  let w, h, x = d ? d.x : p.w / 2, y = d ? d.y : p.h / 2; const base = assets.get(d?.asset);
  if (a.box && base?.box) { const k = d.h / base.box[3]; w = a.box[2] * k; h = a.box[3] * k; x = d.x + (a.box[0] + a.box[2] / 2 - base.box[0] - base.box[2] / 2) * k; y = d.y + (a.box[1] + a.box[3] / 2 - base.box[1] - base.box[3] / 2) * k; }
  else { const H = d ? d.h : 20, max = a.kind === 'acc' ? H * .16 : H * .4; const k = max / Math.max(1, asp); h = k; w = k * asp; if (d && a.kind === 'cloth') y = d.y - d.h * .02; }
  const it = newItem(a, w, h, x, y); L.items.push(it); sel = new Set([it.id]); pts.clear(); if (mode === 'hand') setMode('move'); commit(); document.body.classList.remove('ward');
}
async function importFiles(files) {
  const list = [...files].filter(f => f.type.startsWith('image/')); if (!list.length) return toast('Нужны картинки: PNG, JPG или WebP');
  const q = []; for (const f of list) try { q.push({ name: f.name.replace(/\.[^.]+$/, '').slice(0, 40), src: toCanvas(await loadImage(f)) }); } catch { toast(`«${f.name}» не открылся как картинка`); }
  let all = null;
  for (let i = 0; i < q.length; i++) { const r = all || await importDialog(q[i], q.length - i); if (!r) continue; if (r.all) all = r; const o = all && !r.once ? { ...r, name: q[i].name, cut: !hasAlpha(q[i].src) && (r.cut || r.auto) } : r; const c = trimCanvas(o.cut ? removeBackground(q[i].src, o.tol, o.holes) : q[i].src); r.once = false; if (!c) { toast(`«${o.name}»: после удаления фона ничего не осталось`); continue; } const a = { id: uid(), kind: o.kind, name: o.name || 'Без названия', canvas: c, pad: { w: q[i].src.width / c.width, h: q[i].src.height / c.height } }; await storeAsset(a); kind = a.kind; if (a.kind === 'doll' || q.length === 1) wear(a); }
  ui();
}
/* Вставка скопированной картинки: Ctrl+V или кнопка «Вставить» */
let pasted = 0;
const pasteName = f => /^(image|unknown|)$/i.test(f.name.replace(/\.[^.]+$/, '')) ? new File([f], `Вставка ${++pasted}.png`, { type: f.type }) : f;
function pasteFiles(files) { const l = [...files].filter(f => f.type.startsWith('image/')); if (!l.length) return clip?.only ? pasteClip() : toast('В буфере нет картинки. Скопируйте её ещё раз'); return ours(l).then(y => y ? pasteClip() : importFiles(l.map(pasteName))); }
async function pasteButton() {
  if (clip?.only) return pasteClip();
  if (!navigator.clipboard?.read) return toast('Нажмите Ctrl+V, чтобы вставить картинку');
  let list; try { list = await navigator.clipboard.read(); } catch { return toast('Браузер не дал прочитать буфер. Нажмите Ctrl+V'); }
  const out = []; for (const i of list) { const t = i.types.find(t => t === 'image/png') || i.types.find(t => t.startsWith('image/')); if (t) out.push(new File([await i.getType(t)], 'image.png', { type: t })); }
  return out.length ? pasteFiles(out) : toast('Картинка не нашлась. Если вы копировали файл из папки, нажмите Ctrl+V');
}
/* Копирование: в буфер идёт PNG только выбранных вещей, а сам слой запоминается, чтобы вставить его здесь со всеми правками */
let clip = null; // {items, look, w, h, only}: only значит, что в буфер системы записать не вышло
async function copyPicked() {
  const L = selected().filter(i => !i.hidden); if (!L.length) { toast('Сначала выберите вещь'); return false; }
  const s = renderPicked(L); clip = { items: L.map(i => ({ ...i })), look: S.cur, w: s.canvas.width, h: s.canvas.height };
  try { await navigator.clipboard.write([new ClipboardItem({ 'image/png': toBlob(s.canvas) })]); toast(L.length > 1 ? `Скопировано вещей: ${L.length}` : `«${L[0].name}»: картинка скопирована`); }
  catch { clip.only = true; toast('Скопировано, но вставить можно только здесь, в «Лоскутке»'); }
  return true;
}
async function ours(files) { if (!clip || files.length !== 1) return false; try { const i = await loadImage(files[0]); return i.naturalWidth === clip.w && i.naturalHeight === clip.h; } catch { return false; } }
function pasteClip() {
  const L = clip.items.filter(i => assets.has(i.asset)); if (!L.length) return toast('Этой вещи уже нет в гардеробе'); if (items().length + L.length > MAX_ITEMS + 1) return toast(`На одной странице помещается ${MAX_ITEMS} вещей`);
  const n = duplicate(L, clip.look === S.cur ? .6 : 0).map(i => ({ ...i, locked: false })); look().items.push(...n); clip = { ...clip, items: n, look: S.cur }; sel = new Set(n.map(i => i.id)); pts.clear(); if (mode === 'hand') setMode('move'); commit();
}
/* Меню по правой кнопке вместо меню браузера: тот видит всё поле как одну картинку */
function closeMenu() { $('#menu').hidden = true; }
function openMenu(x, y) {
  const s = selected(), free = movable().length > 0, m = $('#menu'), row = (a, i, t, k = '') => `<button role="menuitem" data-act="${a}">${icon(i)}<span>${t}</span><kbd>${k}</kbd></button>`, hr = '<hr>';
  m.innerHTML = (s.length ? row('copyPic', 'copy', 'Копировать картинку', 'Ctrl+C') : '') + row('paste', 'paste', 'Вставить', 'Ctrl+V') + (s.length ? row('savePic', 'down', 'Сохранить как PNG') : '')
    + (free ? hr + row('copy', 'plus', 'Сделать копию рядом', 'Ctrl+D') + row('up', 'up1', 'На слой выше') + row('down', 'dn1', 'На слой ниже') + row('flip', 'flip', 'Отразить') : '')
    + (s.length ? hr + row('toggleLock', free ? 'lock' : 'unlock', free ? 'Закрепить' : 'Снять замок') : hr + row('download', 'down', 'Скачать всё поле…')) + (free ? row('remove', 'trash', 'Снять с поля', 'Del') : '');
  m.hidden = false; const r = m.getBoundingClientRect(); m.style.left = clamp(x, 6, Math.max(6, innerWidth - r.width - 6)) + 'px'; m.style.top = clamp(y, 6, Math.max(6, innerHeight - r.height - 6)) + 'px'; m.querySelector('button').focus({ preventScroll: true });
}
function bindMenu() {
  const m = $('#menu');
  cv.addEventListener('contextmenu', e => {
    e.preventDefault(); if (e.pointerType === 'touch' && (mode !== 'move' || (drag && (drag.on || !['move', 'box'].includes(drag.type))))) return;
    if (drag) cancelDrag(); ptr.clear(); const it = hit(pos(e), true);
    if (it && !sel.has(it.id)) { sel = new Set(withGroup(it)); pts.clear(); } else if (!it && mode === 'move') sel.clear(); ui(); openMenu(e.clientX, e.clientY);
  });
  m.addEventListener('contextmenu', e => e.preventDefault()); m.addEventListener('click', closeMenu);
  m.addEventListener('keydown', e => { const b = [...m.querySelectorAll('button')], i = b.indexOf(document.activeElement), d = { ArrowDown: 1, ArrowUp: -1 }[e.key]; if (d) b[(i + d + b.length) % b.length].focus(); else if (e.key === 'Escape' || e.key === 'Tab') { closeMenu(); cv.focus(); } else return; e.preventDefault(); e.stopPropagation(); });
  addEventListener('pointerdown', e => { if (!m.contains(e.target)) closeMenu(); }, true); addEventListener('wheel', e => { if (!m.contains(e.target)) closeMenu(); }, { capture: true, passive: true }); addEventListener('resize', closeMenu); addEventListener('blur', closeMenu);
}
function importDialog(f, left) {
  return new Promise(res => {
    const clean = hasAlpha(f.src); let r = null, t;
    const d = openDialog(`<h2>Новая картинка</h2><div class="prev"></div><p class="note">${clean ? 'Фон уже прозрачный, картинка готова.' : 'У картинки есть фон, редактор уберёт его. Проверьте результат на клетчатом поле.'}</p>
      <div class="seg">${[['cloth', 'Одежда'], ['acc', 'Аксессуар'], ['doll', 'Кукла']].map(k => `<button data-k="${k[0]}">${k[1]}</button>`).join('')}</div>
      <label class="fld">Название<input id="iN" value="${esc(f.name)}"></label>
      <label class="sw"><input type="checkbox" id="iC" ${clean ? '' : 'checked'}>Убрать фон</label><label class="rng">Сила<input type="range" id="iT" min="4" max="140" value="34"><output>34</output></label>
      <label class="sw"><input type="checkbox" id="iH">Убрать этот цвет и внутри вещи</label>
      <div class="row"><button data-no>Пропустить</button>${left > 1 ? `<button data-all>Добавить все (${left})</button>` : ''}<button class="main" data-ok>Добавить</button></div>`);
    let k = kind; const seg = () => d.querySelectorAll('[data-k]').forEach(b => { b.classList.toggle('on', b.dataset.k === k); b.onclick = () => { k = b.dataset.k; seg(); }; }); seg();
    const small = toCanvas(f.src, 700), val = () => ({ kind: k, name: $('#iN').value.trim(), cut: $('#iC').checked, tol: +$('#iT').value, holes: $('#iH').checked });
    const show = () => { const v = val(); d.querySelector('output').textContent = v.tol; d.querySelector('.prev').replaceChildren(v.cut ? removeBackground(small, v.tol, v.holes) : small); }; show();
    ['#iC', '#iT', '#iH'].forEach(s => $(s).oninput = () => { clearTimeout(t); t = setTimeout(show, 60); });
    d.querySelector('[data-ok]').onclick = () => { r = val(); d.close(); }; d.querySelector('[data-no]').onclick = () => d.close(); if (left > 1) d.querySelector('[data-all]').onclick = () => { r = { ...val(), all: true, once: true, auto: true }; d.close(); };
    d.onclose = () => { clearTimeout(t); res(r); };
  });
}
function reorder(dir) {
  const L = items(), m = new Set(movable().map(i => i.id)); if (!m.size) return;
  if (dir === 'top' || dir === 'bottom') { const a = L.filter(i => m.has(i.id)), b = L.filter(i => !m.has(i.id)), k = dir === 'bottom' && b[0]?.kind === 'doll' ? 1 : 0; look().items = dir === 'top' ? [...b, ...a] : [...b.slice(0, k), ...a, ...b.slice(k)]; }
  else { const s = dir > 0 ? L.length - 1 : 0; for (let i = s; i >= 0 && i < L.length; i -= dir) { const j = i + dir; if (m.has(L[i].id) && L[j] && !m.has(L[j].id)) [L[i], L[j]] = [L[j], L[i]]; } }
  commit();
}
function duplicate(list, shift) { const g = {}; return list.map(i => ({ ...i, id: uid(), x: i.x + shift, y: i.y + shift, g: i.g ? (g[i.g] = g[i.g] || uid()) : null })); }
/* Первый свободный номер: после удаления страниц названия не повторяются */
const pageName = () => { for (let n = 1; ; n++) if (!S.looks.some(l => l.name === `Страница ${n}`)) return `Страница ${n}`; };
function switchLook(id) { bgMove = false; S.cur = id; sel.clear(); pts.clear(); bakeCache.clear(); resetHistory(); fit(); save(); }
const need = f => () => movable().length ? f() : toast(selected().length ? 'Слой закреплён. Снимите замок в «Слоях»' : 'Сначала выберите вещь');

const ACT = {
  undo: () => step(-1), redo: () => step(1), zoomIn: () => zoomAt(1.25), zoomOut: () => zoomAt(.8), zoom100: () => zoomAt(PX100 / view.z), fit: () => fit(),
  full: () => document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen?.().catch(() => toast('Здесь полный экран недоступен')),
  theme: () => { S.set.theme = S.set.theme === 'dark' ? 'light' : 'dark'; save(); ui(); },
  wardrobe: () => document.body.classList.toggle('ward'), side: () => { document.body.classList.toggle('noside'); },
  upload: () => $('#file').click(), paste: pasteButton, roomPhoto: () => $('#room').click(),
  pickMode: () => { picking = picking ? null : new Set(); ui(); },
  pickDelete: async () => { if (!picking?.size) return; const n = picking.size, ids = new Set(picking); if (!await ask(`Удалить из гардероба: ${n}?`, { text: 'Эти вещи исчезнут и со всех страниц. Отменить это нельзя.', ok: 'Удалить', danger: true })) return; for (const id of ids) { assets.delete(id); bakeCache.clear(); if (db) await tx('assets', 'readwrite', s => s.put({ id, gone: true })); } for (const l of S.looks) l.items = l.items.filter(i => !ids.has(i.asset)); sel.clear(); picking = null; resetHistory(); save(); },
  toTop: need(() => reorder('top')), toBottom: need(() => reorder('bottom')), up: need(() => reorder(1)), down: need(() => reorder(-1)),
  flip: need(() => { const m = movable(), b = aabb(m), c = b.x + b.w / 2; m.forEach(i => patch(i, { flip: !i.flip, x: 2 * c - i.x, rot: -(i.rot || 0) })); commit(); }),
  copy: need(() => { const m = movable(); if (items().length + m.length > MAX_ITEMS + 1) return toast(`На одной странице помещается ${MAX_ITEMS} вещей`); const n = duplicate(m, .6); look().items.push(...n); sel = new Set(n.map(i => i.id)); commit(); }),
  unrotate: need(() => { movable().forEach(i => patch(i, { rot: 0 })); commit(); }),
  remove: need(() => { const m = new Set(movable().map(i => i.id)); look().items = items().filter(i => !m.has(i.id)); sel.clear(); pts.clear(); commit(); }),
  bgMove: () => { const on = !bgMove; if (on) { setMode('move'); sel.clear(); sideTab = 'sheet'; toast('Тяните фон мышью или пальцем. Вещи останутся на месте'); } bgMove = on; ui(); }, bgCenter: () => setRoom({ zoom: 1, x: 0, y: 0 }),
  copyPic: () => copyPicked(), cut: async () => { if (await copyPicked()) ACT.remove(); },
  savePic: async () => { const s = selected().filter(i => !i.hidden); if (!s.length) return; try { const r = renderPicked(s); saveBlob(await pngWithSize(r.canvas, r.k), (s.length > 1 ? 'вещи' : s[0].name) + '.png'); } catch (e) { toast('Не получилось сохранить файл: ' + e.message); } },
  toggleLock: () => { const on = movable().length > 0; selected().forEach(i => patch(i, { locked: on })); commit(); },
  natural: need(() => { movable().forEach(i => patch(i, { w: i.h * natural(i) })); commit(); }),
  ratio: () => { S.set.ratio = !S.set.ratio; save(); ui(); },
  group: need(() => { if (movable().length < 2) return toast('Выберите хотя бы две вещи'); const g = uid(); movable().forEach(i => patch(i, { g })); commit(); }),
  ungroup: need(() => { movable().forEach(i => patch(i, { g: null })); commit(); }), unselect: () => { sel.clear(); pts.clear(); ui(); },
  toLook: need(async () => { const o = S.looks.filter(l => l.id !== S.cur), m = movable(); const id = o.length ? await choose('Куда скопировать?', [...o.map(l => [l.id, l.name]), ['+', 'Новая страница']]) : '+'; if (!id) return; let l = S.looks.find(l => l.id === id); if (!l) { l = { id: uid(), name: pageName(), bg: look().bg, room: look().room, items: doll() ? [{ ...doll(), id: uid() }] : [] }; S.looks.push(l); } l.items.push(...duplicate(m.filter(i => i.kind !== 'doll'), 0)); save(); ui(); toast(`Скопировано в «${l.name}»`); }),
  colDn: () => { const m = one()?.mesh || meshNew(); density(m.c - 1, m.r); }, colUp: () => { const m = one()?.mesh || meshNew(); density(m.c + 1, m.r); }, rowDn: () => { const m = one()?.mesh || meshNew(); density(m.c, m.r - 1); }, rowUp: () => { const m = one()?.mesh || meshNew(); density(m.c, m.r + 1); },
  mNarrow: () => meshScale(.95, 1), mWide: () => meshScale(1.05, 1), mShort: () => meshScale(1, .95), mLong: () => meshScale(1, 1.05), mSmooth: () => meshEdit(meshSmooth),
  mAll: () => { const it = one(); if (it) { const n = (it.mesh || meshNew()).pts.length; pts = pts.size === n ? new Set() : new Set(Array(n).keys()); ui(); } },
  mPin: () => pts.size ? meshEdit(m => { const p = new Set(m.pins), off = [...pts].every(k => p.has(k)); pts.forEach(k => off ? p.delete(k) : p.add(k)); m.pins = [...p]; return m; }) : toast('Сначала выберите точки сетки'),
  mRevert: () => pts.size ? meshEdit(m => { const f = meshNew(m.c, m.r); pts.forEach(k => m.pts[k] = f.pts[k]); return m; }) : toast('Сначала выберите точки, которые нужно вернуть'),
  mReset: () => { pts.clear(); meshEdit(m => meshNew(m.c, m.r, m.curve)); },
  zoomItem: () => { const it = one(); if (it) fit(aabb([it])); }, eraseReset: () => { const it = one(); if (it?.erase) { patch(it, { erase: null }); commit(); } else toast('На этой вещи ничего не стёрто'); },
  toggleDoll: () => { const d = doll(); if (!d) return toast('Выберите куклу в гардеробе'); patch(d, { hidden: !d.hidden }); commit(); },
  clear: async () => { if (await ask('Очистить поле?', { text: 'Все вещи снимутся с куклы. Это можно отменить стрелкой назад.', ok: 'Очистить', danger: true })) { look().items = items().filter(i => i.kind === 'doll'); sel.clear(); pts.clear(); commit(); } },
  download: async () => { const w = await choose('Что скачать?', [['layout', 'PDF: раскладка одежды', 'Вещи сами разложатся по страницам, можно поправить'], ['pdf', 'PDF: лист как на экране', 'С куклой, размер сохраняется'], ['clothes', 'PNG: только одежда', 'Прозрачный фон, 300 точек на дюйм'], ['doll', 'PNG: с куклой', 'Прозрачный фон'], ['sheet', 'PNG: лист целиком', 'Белый фон'], ['room', 'PNG: с комнатой', 'Для картинки или видео']]); if (w) exportAs(w); },
  lookMenu: async () => {
    const l = look(), w = await choose(l.name, [['blank', 'Новая пустая страница', 'Чистый лист без куклы и одежды'], ...(doll() ? [['new', 'Новая страница с этой куклой', 'Та же кукла, без одежды']] : []), ['dup', 'Копия этой страницы', 'Со всей одеждой'], ['ren', 'Переименовать'], ...(S.looks.length > 1 ? [['del', 'Удалить страницу']] : [])]);
    if (w === 'blank' || w === 'new' || w === 'dup') {
      const src = w === 'dup' ? l.items : w === 'new' ? l.items.filter(i => i.kind === 'doll').slice(0, 1).map(i => ({ ...i, hidden: false })) : [], bg = w === 'blank' && isRoom(l) ? (paperKey(l) === 'free' ? 'a4' : paperKey(l)) : l.bg;
      const n = { id: uid(), name: w === 'dup' ? l.name + ' (копия)' : pageName(), bg, room: l.room, items: duplicate(src, 0) }; S.looks.splice(S.looks.indexOf(l) + 1, 0, n); if (mode !== 'move') setMode('move'); switchLook(n.id);
      toast(w === 'blank' ? `«${n.name}» создана. Добавьте куклу или вещи` : `«${n.name}» создана`);
    }
    if (w === 'ren') { const n = await ask('Название страницы', { value: l.name }); if (n) { l.name = n; save(); ui(); } }
    if (w === 'del' && await ask(`Удалить «${l.name}»?`, { text: 'Отменить это нельзя.', ok: 'Удалить', danger: true })) { S.looks = S.looks.filter(x => x !== l); switchLook(S.looks[0].id); }
  },
  saveProject: async () => { toast('Собираю проект…'); const u = b => new Promise(ok => { const r = new FileReader(); r.onload = () => ok(r.result); r.readAsDataURL(b); }), d = await packState(); for (const l of d.looks) for (const i of l.items) if (i.erase) i.erase = await u(i.erase); d.assets = []; for (const a of assets.values()) d.assets.push({ id: a.id, kind: a.kind, name: a.name, box: a.box, pad: a.pad, sample: a.sample, img: await u(await canvasBlob(a.canvas)) }); saveBlob(new Blob([JSON.stringify({ app: 'loskutok', v: 1, ...d })], { type: 'application/json' }), 'Мой проект.loskut'); },
  openProject: () => $('#proj').click(),
  help: () => { openDialog(`<h2>Как пользоваться</h2>
    <p><b>1. Загрузите своё.</b> «Добавить картинки» или просто перетащите файлы на поле. Скопированную картинку можно вставить: Ctrl+V или кнопка «Вставить». Картинки с прозрачным фоном берутся как есть, у остальных фон можно убрать сразу.</p>
    <p><b>2. Впишите рост куклы</b> на вкладке «Лист». От него считаются все сантиметры.</p>
    <p><b>3. Сдвиг.</b> Углы меняют размер, планки по сторонам растягивают, кружок сверху поворачивает. Точный размер вписывается в поля.</p>
    <p><b>4. Сетка.</b> «Точка» двигает одно место, «Ряд» и «Столбец» целую линию, «Кисть» подталкивает ткань. «Симметрия» повторяет правку на другой стороне. Закреплённые точки не сдвигаются.</p>
    <p><b>5. Печать.</b> Скачайте PDF и печатайте в масштабе 100 %. На раскладке есть линейка 5 см: проверьте её обычной линейкой.</p>
    <p class="note">V, G, E, H: инструменты. Ctrl+Z и Ctrl+Y: отмена и возврат. Ctrl+C и Ctrl+V: скопировать и вставить. Ctrl+D: копия рядом. Правая кнопка на вещи: меню. Ctrl+G: группа. Скобки [ и ]: размер кисти. Alt отключает прилипание.</p><div class="row"><button class="main" onclick="$('#dlg').close()">Понятно</button></div>`); },
};

/* ---------- интерфейс ---------- */
function setMode(m) { bgMove = false; mode = m; drag = null; if (m === 'mesh' || m === 'erase') { const s = movable(); if (s.length > 1) sel = new Set([s.at(-1).id]); } sideTab = 'tool'; ui(); if ((m === 'mesh' || m === 'erase') && !one()) toast('Нажмите на вещь, которую хотите поправить'); }
/* Canva считает размер вместе с прозрачными полями картинки, а у нас поля обрезаны: padOf переводит одно в другое */
const hasPad = i => { const p = i && assets.get(i.asset)?.pad; return !!p && (p.w > 1.01 || p.h > 1.01); };
const padOf = i => S.set.frame && hasPad(i) ? assets.get(i.asset).pad : { w: 1, h: 1 };
const natural = i => { const c = assets.get(i.asset).canvas; return c.width / c.height; };
function sizes() { const s = selected(); if (!s.length) return; const p = padOf(s.length === 1 ? s[0] : null), q = s.length === 1 ? s[0] : aabb(s), b = { w: q.w * p.w, h: q.h * p.h }; if (document.activeElement !== $('#inW')) $('#inW').value = fmt(b.w, 2); if (document.activeElement !== $('#inH')) $('#inH').value = fmt(b.h, 2); }
const RNG = { radius: v => fmt(v) + ' см', ghost: v => v + ' %', brush: v => fmt(v) + ' см', feather: v => v + ' %', tol: v => v, offMm: v => fmt(v) + ' мм' };
const TABF = { len: v => fmt(v) + ' см', wid: v => fmt(v) + ' см', inset: v => Math.round(v * 100) + ' %', level: v => Math.round(v * 100) + ' %' };
function ui() {
  if (!look()) return; const s = selected(), it = one(), L = items();
  document.documentElement.dataset.theme = S.set.theme; readColors();
  $$('#tools [data-mode]').forEach(b => b.classList.toggle('on', b.dataset.mode === mode));
  $('[data-act=undo]').disabled = hi <= 0; $('[data-act=redo]').disabled = hi >= hist.length - 1;
  $('#look').innerHTML = S.looks.map(l => `<option value="${l.id}" ${l.id === S.cur ? 'selected' : ''}>${esc(l.name)}</option>`).join('');
  $$('#sideTabs button').forEach(b => b.classList.toggle('on', b.dataset.tab === sideTab)); $$('#side section').forEach(e => e.classList.toggle('on', e.dataset.pane === sideTab));
  const show = mode === 'hand' ? 'hand' : mode === 'move' ? (s.length ? 'move' : 'none') : it ? mode : 'none'; $$('[data-for]').forEach(e => e.classList.toggle('on', e.dataset.for === show));
  // гардероб
  $$('#kinds button').forEach(b => b.classList.toggle('on', b.dataset.kind === kind));
  const list = [...assets.values()].filter(a => a.kind === kind);
  $('#grid').innerHTML = list.map(a => `<button data-asset="${a.id}" class="${picking?.has(a.id) ? 'on' : ''}" title="${esc(a.name)}"><img src="${a.thumb}" alt=""><span>${esc(a.name)}</span></button>`).join('') || '<p class="note" style="grid-column:1/-1">Здесь пусто. Добавьте свои картинки.</p>';
  $('[data-act=pickMode]').textContent = picking ? 'Готово' : 'Выбрать'; $('[data-act=pickDelete]').hidden = !picking; $('[data-act=pickDelete]').textContent = `Удалить (${picking?.size || 0})`;
  // вещь
  if (s.length) {
    $('#selName').textContent = it ? it.name : `Выбрано вещей: ${s.length}`; sizes(); $('#ratio').innerHTML = icon(S.set.ratio ? 'lock' : 'unlock'); $('#ratio').classList.toggle('on', S.set.ratio);
    const b = it && !drag ? baked(it) : null, o = b?.scan.box; $('#fact').textContent = it?.locked ? 'Слой закреплён. Снимите замок во вкладке «Слои».' : o && it.mesh && !meshIsFlat(it.mesh) ? `С учётом сетки: ${fmt(o.w)} × ${fmt(o.h)} см` : '';
    $('#frameRow').hidden = !hasPad(it); $('#frameFact').hidden = !(hasPad(it) && S.set.frame); if (it) $('#frameFact').textContent = `Без полей: ${fmt(it.w)} × ${fmt(it.h)} см`;
    $('#natural').hidden = !movable().some(i => Math.abs(i.w / i.h / natural(i) - 1) > .01);
    const f = s[0], op = $('#opacity'); op.value = Math.round((f.opacity ?? 1) * 100); op.nextElementSibling.textContent = op.value + ' %';
    $('#tabsOn').checked = !!f.tabs; $('#tabsBox').hidden = !f.tabs; if (f.tabs) $$('[data-tabopt]').forEach(e => { const v = f.tabs[e.dataset.tabopt]; if (e.type === 'checkbox') e.checked = v; else { e.value = v; e.nextElementSibling.textContent = TABF[e.dataset.tabopt](v); } });
  }
  if (it) { const m = it.mesh || meshNew(); $('#mc').textContent = m.c; $('#mr').textContent = m.r; $('#curve').checked = m.curve; $$('#dens button').forEach(b => b.classList.toggle('on', b.dataset.d === `${m.c},${m.r}`)); $('#ptTitle').textContent = pts.size ? `Выбрано точек: ${pts.size}` : 'Вся вещь'; $('[data-act=mPin]').textContent = pts.size && [...pts].every(k => m.pins.includes(k)) ? 'Отпустить' : 'Закрепить'; }
  $$('[data-seg]').forEach(g => g.querySelectorAll('button').forEach(b => b.classList.toggle('on', String(S.set[g.dataset.seg]) === b.dataset.v)));
  $$('[data-num]').forEach(e => { e.value = S.set[e.dataset.num]; e.nextElementSibling.textContent = RNG[e.dataset.num](S.set[e.dataset.num]); }); $$('[data-set]').forEach(e => e.checked = S.set[e.dataset.set]);
  $$('[data-er]').forEach(e => e.hidden = (e.dataset.er === 'wand') !== (S.set.eraseMode === 'wand'));
  // слои
  $('#cnt').textContent = L.filter(i => i.kind !== 'doll').length || '';
  $('#layers').innerHTML = [...L].reverse().map(i => `<li data-id="${i.id}" class="${sel.has(i.id) ? 'on' : ''} ${i.g ? 'g' : ''}"><input type="checkbox" ${sel.has(i.id) ? 'checked' : ''} aria-label="Выбрать ${esc(i.name)}"><button class="nm ${i.hidden ? 'off' : ''}"><img src="${assets.get(i.asset)?.thumb || ''}" alt=""><span>${esc(i.name)}</span></button><button class="ic" data-l="locked" title="${i.locked ? 'Снять замок' : 'Закрепить'}">${icon(i.locked ? 'lock' : 'unlock')}</button><button class="ic" data-l="hidden" title="${i.hidden ? 'Показать' : 'Скрыть'}">${icon(i.hidden ? 'eyeoff' : 'eye')}</button></li>`).join('');
  // лист
  const rooms = [...assets.values()].filter(a => a.kind === 'room'), opt = (k, n) => `<option value="${k}" ${k === look().bg ? 'selected' : ''}>${esc(n)}</option>`;
  $('#bg').innerHTML = Object.entries(PAPERS).map(([k, v]) => opt(k, v[0])).join('') + '<optgroup label="Комнаты">' + Object.entries(ROOMS).map(([k, v]) => opt(k, v[0])).join('') + rooms.map(a => opt(a.id, a.name)).join('') + '</optgroup>';
  const R = roomSet(), onSheet = isRoom() && R.fmt !== 'free'; if (!onSheet) bgMove = false; $('#roomBox').hidden = !isRoom(); $('#roomFit').hidden = !onSheet;
  $('#roomFmt').innerHTML = '<option value="free">По размеру картинки</option>' + Object.entries(PAPERS).filter(([k]) => k !== 'grid').map(([k, v]) => `<option value="${k}">${v[0]}</option>`).join(''); $('#roomFmt').value = R.fmt; $('#roomTrim').checked = R.trim;
  $$('#roomHow button').forEach(b => b.classList.toggle('on', b.dataset.v === R.fit)); $('#roomZoom').value = Math.round(R.zoom * 100); $('#roomZoom').nextElementSibling.textContent = Math.round(R.zoom * 100) + ' %'; $('#bgMoveBtn').classList.toggle('main', bgMove); $('#bgMoveBtn').textContent = bgMove ? 'Готово' : 'Двигать фон';
  const d = doll(); if (document.activeElement !== $('#dollH')) $('#dollH').value = d ? fmt(d.h, 2) : ''; $('#dollBtn').textContent = d?.hidden ? 'Показать куклу' : 'Скрыть куклу'; draw();
}
/* Меняет подгонку комнаты; при смене формата вещи остаются по центру листа */
function setRoom(p, done = true) { const a = paper(); look().room = { ...roomSet(), ...p }; const b = paper(), dx = (b.w - a.w) / 2, dy = (b.h - a.h) / 2; if (dx || dy) items().forEach(i => patch(i, { x: i.x + dx, y: i.y + dy })); if (done) { commit(); if ('fmt' in p) fit(); } else draw(); }
function setBg(bg, room) { const a = paper(); bgMove = false; look().bg = bg; if (room) look().room = { ...ROOM0, ...room }; const b = paper(), dx = (b.w - a.w) / 2, dy = (b.h - a.h) / 2; items().forEach(i => patch(i, { x: i.x + dx, y: i.y + dy })); commit(); fit(); }
function resizeTo(ax, v) { v = num(v); const m = movable(); if (!(v > 0) || !m.length) return ui(); v = clamp(v, .3, 200); if (m.length === 1) { const i = m[0]; v /= padOf(i)[ax]; const k = v / i[ax]; patch(i, S.set.ratio ? { w: i.w * k, h: i.h * k } : { [ax]: v }); } else { const b = aabb(m), k = v / b[ax], c = { x: b.x + b.w / 2, y: b.y + b.h / 2 }; m.forEach(i => patch(i, { w: i.w * k, h: i.h * k, x: c.x + (i.x - c.x) * k, y: c.y + (i.y - c.y) * k })); } commit(); }

function bind() {
  $$('[data-i]').forEach(e => e.innerHTML = icon(e.dataset.i) + (e.tagName === 'BUTTON' ? '' : '')); $$('button[title]').forEach(b => b.setAttribute('aria-label', b.title));
  document.addEventListener('click', e => { const b = e.target.closest('[data-act]'); if (b && !b.disabled) ACT[b.dataset.act](); });
  $$('[data-mode]').forEach(b => b.onclick = () => setMode(b.dataset.mode)); $$('#sideTabs button').forEach(b => b.onclick = () => { sideTab = b.dataset.tab; ui(); }); $$('#kinds button').forEach(b => b.onclick = () => { kind = b.dataset.kind; ui(); });
  $('#grid').onclick = e => { const b = e.target.closest('[data-asset]'); if (!b) return; const id = b.dataset.asset; if (picking) { picking.has(id) ? picking.delete(id) : picking.add(id); ui(); } else wear(assets.get(id)); };
  $('#stage').addEventListener('pointerdown', () => document.body.classList.remove('ward'));
  $('#look').onchange = e => switchLook(e.target.value); $('#bg').onchange = e => setBg(e.target.value);
  $('#roomFmt').onchange = e => setRoom({ fmt: e.target.value }); $('#roomTrim').onchange = e => setRoom({ trim: e.target.checked }); $('#roomHow').onclick = e => { const b = e.target.closest('button'); if (b) setRoom({ fit: b.dataset.v, zoom: 1, x: 0, y: 0 }); };
  $('#roomZoom').oninput = e => { e.target.nextElementSibling.textContent = e.target.value + ' %'; setRoom({ zoom: e.target.value / 100 }, false); }; $('#roomZoom').onchange = commit;
  for (const [q, ax] of [['#inW', 'w'], ['#inH', 'h']]) { $(q).onchange = e => { const v = e.target.value; e.target.blur(); resizeTo(ax, v); }; $(q).onfocus = e => e.target.select(); }
  $('#dollH').onchange = e => { const v = clamp(num(e.target.value) || 0, 0, 100), d = doll(); e.target.blur(); if (!d || v < 2) return ui(); const k = v / d.h, o = { x: d.x, y: d.y }; items().forEach(i => patch(i, { w: i.w * k, h: i.h * k, x: o.x + (i.x - o.x) * k, y: o.y + (i.y - o.y) * k })); commit(); fit(); };
  $('#opacity').oninput = e => { movable().forEach(i => patch(i, { opacity: e.target.value / 100 })); e.target.nextElementSibling.textContent = e.target.value + ' %'; draw(); }; $('#opacity').onchange = commit;
  $('#tabsOn').onchange = e => { movable().forEach(i => i.kind !== 'doll' && patch(i, { tabs: e.target.checked ? { top: true, side: true, bottom: false, len: 1, wid: 1.2, inset: .28, level: .35 } : null })); commit(); };
  $$('[data-tabopt]').forEach(el => { const set = () => movable().forEach(i => i.tabs && patch(i, { tabs: { ...i.tabs, [el.dataset.tabopt]: el.type === 'checkbox' ? el.checked : +el.value } })); el.oninput = () => { set(); if (el.type === 'range') el.nextElementSibling.textContent = TABF[el.dataset.tabopt](el.value); draw(); }; el.onchange = () => { set(); commit(); }; });
  $$('[data-seg]').forEach(g => g.onclick = e => { const b = e.target.closest('button'); if (!b) return; const v = b.dataset.v; S.set[g.dataset.seg] = v === 'true' ? true : v === 'false' ? false : v; save(); ui(); });
  $$('[data-num]').forEach(el => el.oninput = () => { S.set[el.dataset.num] = +el.value; el.nextElementSibling.textContent = RNG[el.dataset.num](+el.value); save(); draw(); }); $$('[data-set]').forEach(el => el.onchange = () => { S.set[el.dataset.set] = el.checked; save(); ui(); });
  $('#dens').onclick = e => { const b = e.target.closest('button'); if (b) density(...b.dataset.d.split(',').map(Number)); }; $('#curve').onchange = e => meshEdit(m => ({ ...m, curve: e.target.checked }));
  $('#layers').onclick = e => { const li = e.target.closest('li'); if (!li) return; const i = byId(li.dataset.id), b = e.target.closest('[data-l]'); if (b) { patch(i, { [b.dataset.l]: !i[b.dataset.l] }); return commit(); } pts.clear(); if (e.target.matches('input') || e.ctrlKey || e.shiftKey) sel.has(i.id) ? sel.delete(i.id) : sel.add(i.id); else if (e.detail < 2) sel = new Set(withGroup(i)); else return ask('Название слоя', { value: i.name }).then(n => { if (n) { patch(i, { name: n }); commit(); } }); ui(); };
  $('#file').onchange = e => { const f = [...e.target.files]; e.target.value = ''; importFiles(f); };
  $('#room').onchange = async e => { const f = e.target.files[0]; e.target.value = ''; if (!f) return; try { const a = { id: uid(), kind: 'room', name: f.name.replace(/\.[^.]+$/, '').slice(0, 30), canvas: toCanvas(await loadImage(f)) }; await storeAsset(a); setBg(a.id, { fmt: a.canvas.width >= a.canvas.height ? 'a4l' : 'a4', trim: true }); sideTab = 'sheet'; document.body.classList.remove('noside'); ui(); toast('Фон положен на A4. Подгоните его на вкладке «Лист»'); } catch (x) { toast(x.message); } };
  $('#proj').onchange = async e => { const f = e.target.files[0]; e.target.value = ''; if (!f) return; try { const d = JSON.parse(await f.text()); if (d.app !== 'loskutok') throw 0; if (!await ask('Открыть проект?', { text: 'Страницы на экране заменятся страницами из файла. Вещи в гардеробе останутся.', ok: 'Открыть' })) return; for (const a of d.assets) { const o = { id: a.id, kind: a.kind, name: a.name, box: a.box, pad: a.pad, sample: a.sample, canvas: toCanvas(await loadImage(a.img)) }; o.sample ? putAsset(o) : await storeAsset(o); } await unpackState(d); switchLook(S.cur); toast('Проект открыт'); } catch (x) { console.error(x); toast('Это не файл проекта «Лоскутка»'); } };
  let depth = 0; addEventListener('dragenter', e => { if (e.dataTransfer?.types.includes('Files')) { depth++; document.body.classList.add('dragging'); } }); addEventListener('dragleave', () => { if (--depth <= 0) { depth = 0; document.body.classList.remove('dragging'); } }); addEventListener('dragover', e => e.preventDefault()); addEventListener('drop', e => { e.preventDefault(); depth = 0; document.body.classList.remove('dragging'); if (e.dataTransfer.files.length) importFiles(e.dataTransfer.files); });
  addEventListener('paste', e => { if ($('#dlg').open) return; const f = e.clipboardData?.files; if (f?.length) { e.preventDefault(); pasteFiles(f); } else if (!e.target.matches?.('input')) pasteFiles([]); });
  new ResizeObserver(resize).observe($('#stage')); addEventListener('visibilitychange', () => { if (document.hidden && saveT) { clearTimeout(saveT); saving = saving.then(saveNow); } });
}
async function start() {
  document.body.inert = true; // пока вещи загружаются, поле не реагирует на мышь
  bind(); bindMenu(); db = await openDB(); let rows = [], st = null; if (db) try { rows = await tx('assets', 'readonly', s => s.getAll()); st = await tx('state', 'readonly', s => s.get('main')); } catch (e) { console.error(e); }
  const gone = new Set(rows.filter(r => r.gone).map(r => r.id));
  for (const s of SAMPLES) if (!gone.has(s.id)) putAsset({ id: s.id, kind: s.kind, name: s.name, box: s.box, sample: true, canvas: toCanvas(await loadImage(svgURL(s.svg, s.box)), 2400) });
  for (const r of rows) if (r.blob) try { putAsset({ id: r.id, kind: r.kind, name: r.name, pad: r.pad, canvas: toCanvas(await loadImage(r.blob)) }); } catch (e) { console.error(e); }
  if (st?.looks?.length) await unpackState(st).catch(console.error);
  if (!S.looks.length) { const d = assets.get('s-doll'), l = { id: uid(), name: 'Страница 1', bg: 'grid', items: [] }; if (d) l.items.push(newItem(d, 20 * d.canvas.width / d.canvas.height, 20, 10.5, 14.85, { locked: true })); S.looks = [l]; S.cur = l.id; }
  if (!look()) S.cur = S.looks[0].id; resetHistory(); view.touched = false; resize(); document.body.inert = false; if (!st) toast('Нажмите на вещь, чтобы надеть её на куклу');
}
start().catch(e => { console.error(e); document.body.inert = false; toast('Не удалось загрузить сохранённое. Обновите страницу'); });

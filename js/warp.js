'use strict';
/* Сетка: точки хранятся в долях рамки вещи (0…1), поэтому не зависят от её размера и поворота.
   mesh = {c, r, pts:[[u,v],…], pins:[k,…], curve:true}. Объекты сетки неизменяемые: каждая правка создаёт новый. */
const mkCanvas = (w, h, read) => {
  const c = document.createElement('canvas');
  c.width = Math.max(1, Math.round(w)); c.height = Math.max(1, Math.round(h));
  if (read) c.getContext('2d', { willReadFrequently: true });
  return c;
};
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));

function meshNew(c = 7, r = 9, curve = true) {
  const pts = [];
  for (let j = 0; j < r; j++) for (let i = 0; i < c; i++) pts.push([i / (c - 1), j / (r - 1)]);
  return { c, r, pts, pins: [], curve };
}
const meshIsFlat = m => !m || m.pts.every((p, k) =>
  Math.abs(p[0] - (k % m.c) / (m.c - 1)) < 1e-6 && Math.abs(p[1] - Math.floor(k / m.c) / (m.r - 1)) < 1e-6);

function weights(t, curve) {
  if (!curve) return [0, 1 - t, t, 0];
  const a = t * t, b = a * t;
  return [-.5 * t + a - .5 * b, 1 - 2.5 * a + 1.5 * b, .5 * t + 2 * a - 1.5 * b, -.5 * a + .5 * b];
}
/* Точка поверхности: сплайн Катмулла — Рома проходит ровно через узлы сетки */
function meshEval(m, u, v) {
  const fu = clamp(u, 0, 1) * (m.c - 1), fv = clamp(v, 0, 1) * (m.r - 1);
  const i = Math.min(m.c - 2, Math.floor(fu)), j = Math.min(m.r - 2, Math.floor(fv));
  const wu = weights(fu - i, m.curve), wv = weights(fv - j, m.curve);
  let x = 0, y = 0;
  for (let b = 0; b < 4; b++) {
    if (!wv[b]) continue;
    for (let a = 0; a < 4; a++) {
      const w = wu[a] * wv[b];
      if (!w) continue;
      const p = meshPhantom(m, i + a - 1, j + b - 1);
      x += p[0] * w; y += p[1] * w;
    }
  }
  return [x, y];
}
function meshPhantom(m, i, j) { // за краем сетка продолжается по прямой
  const ext = (a, b) => [2 * a[0] - b[0], 2 * a[1] - b[1]];
  if (i < 0) return ext(meshPhantom(m, 0, j), meshPhantom(m, 1, j));
  if (i >= m.c) return ext(meshPhantom(m, m.c - 1, j), meshPhantom(m, m.c - 2, j));
  if (j < 0) return ext(meshPhantom(m, i, 0), meshPhantom(m, i, 1));
  if (j >= m.r) return ext(meshPhantom(m, i, m.r - 1), meshPhantom(m, i, m.r - 2));
  return m.pts[j * m.c + i];
}
/* Смена плотности без потери уже подогнанной формы */
function meshResample(m, c, r) {
  const n = meshNew(c, r, m.curve);
  n.pts = n.pts.map(([u, v]) => meshEval(m, u, v));
  return n;
}
function meshSurface(m) {
  const sub = m.curve ? Math.max(3, Math.round(40 / Math.max(m.c, m.r))) : 2;
  const nx = (m.c - 1) * sub + 1, ny = (m.r - 1) * sub + 1;
  const pos = new Float32Array(nx * ny * 2), uv = new Float32Array(nx * ny * 2);
  let k = 0;
  for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++, k += 2) {
    const u = i / (nx - 1), v = j / (ny - 1), p = meshEval(m, u, v);
    pos[k] = p[0]; pos[k + 1] = p[1]; uv[k] = u; uv[k + 1] = v;
  }
  return { nx, ny, pos, uv };
}
/* Обратный переход: точка на вещи → точка исходной картинки (нужно ластику) */
function meshInverse(m, px, py) {
  if (meshIsFlat(m)) return [px, py];
  const s = meshSurface(m); let best = 1e9, bu = px, bv = py;
  const tri = (a, b, c) => {
    const ax = s.pos[a * 2], ay = s.pos[a * 2 + 1], bx = s.pos[b * 2] - ax, by = s.pos[b * 2 + 1] - ay, cx = s.pos[c * 2] - ax, cy = s.pos[c * 2 + 1] - ay;
    const d = bx * cy - by * cx; if (Math.abs(d) < 1e-12) return null;
    const x = px - ax, y = py - ay, p = (x * cy - y * cx) / d, q = (bx * y - by * x) / d;
    if (p < -1e-6 || q < -1e-6 || p + q > 1 + 1e-6) return null;
    const f = o => s.uv[a * 2 + o] + p * (s.uv[b * 2 + o] - s.uv[a * 2 + o]) + q * (s.uv[c * 2 + o] - s.uv[a * 2 + o]);
    return [f(0), f(1)];
  };
  for (let j = s.ny - 2; j >= 0; j--) for (let i = s.nx - 2; i >= 0; i--) {
    const a = j * s.nx + i, r = tri(a, a + 1, a + s.nx) || tri(a + 1, a + s.nx + 1, a + s.nx);
    if (r) return r;
  }
  for (let k = 0; k < s.nx * s.ny; k++) {
    const dx = px - s.pos[k * 2], dy = py - s.pos[k * 2 + 1], d = dx * dx + dy * dy;
    if (d < best) { best = d; bu = s.uv[k * 2] + dx; bv = s.uv[k * 2 + 1] + dy; }
  }
  return [bu, bv];
}

/* ---------- рисование искривлённой картинки ---------- */
const GL = { gl: null, tried: false, texKey: null };
function glInit() {
  if (GL.tried) return GL.gl;
  GL.tried = true;
  const cv = mkCanvas(16, 16), gl = cv.getContext('webgl2', { premultipliedAlpha: true, antialias: true, alpha: true });
  if (!gl) return null;
  const sh = (t, src) => { const s = gl.createShader(t); gl.shaderSource(s, src); gl.compileShader(s); return s; };
  const p = gl.createProgram();
  gl.attachShader(p, sh(gl.VERTEX_SHADER, `#version 300 es
    in vec2 a; in vec2 t; uniform vec2 s; out vec2 v; void main(){ v=t; gl_Position=vec4(a.x/s.x*2.-1.,1.-a.y/s.y*2.,0,1); }`));
  gl.attachShader(p, sh(gl.FRAGMENT_SHADER, `#version 300 es
    precision highp float; in vec2 v; uniform sampler2D q; out vec4 o; void main(){ o=texture(q,v); }`));
  gl.linkProgram(p);
  if (!gl.getProgramParameter(p, gl.LINK_STATUS)) return null;
  gl.useProgram(p);
  Object.assign(GL, { cv, a: gl.getAttribLocation(p, 'a'), t: gl.getAttribLocation(p, 't'), s: gl.getUniformLocation(p, 's'), ba: gl.createBuffer(), bt: gl.createBuffer(), bi: gl.createBuffer(), tex: gl.createTexture(), gl });
  gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
  cv.addEventListener('webglcontextlost', () => { GL.gl = null; GL.texKey = null; });
  return gl;
}
/* Возвращает {canvas, x, y, w, h}: картинка и её место в сантиметрах от центра вещи */
function warpImage(tex, texKey, mesh, wcm, hcm, ppcm) {
  if (meshIsFlat(mesh)) {
    const k = Math.min(1, 4000 / (Math.max(wcm, hcm) * ppcm)), c = mkCanvas(wcm * ppcm * k, hcm * ppcm * k), x = c.getContext('2d');
    x.imageSmoothingQuality = 'high'; x.drawImage(tex, 0, 0, c.width, c.height);
    return { canvas: c, x: -wcm / 2, y: -hcm / 2, w: wcm, h: hcm };
  }
  const s = meshSurface(mesh), n = s.nx * s.ny;
  let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9;
  for (let k = 0; k < n; k++) { const x = s.pos[k * 2] * wcm, y = s.pos[k * 2 + 1] * hcm; x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); }
  ppcm = Math.min(ppcm, 4000 / Math.max(x1 - x0, y1 - y0, .01));
  const pad = 2 / ppcm; x0 -= pad; y0 -= pad; x1 += pad; y1 += pad;
  const W = Math.ceil((x1 - x0) * ppcm), H = Math.ceil((y1 - y0) * ppcm), P = new Float32Array(n * 2);
  for (let k = 0; k < n; k++) { P[k * 2] = (s.pos[k * 2] * wcm - x0) * ppcm; P[k * 2 + 1] = (s.pos[k * 2 + 1] * hcm - y0) * ppcm; }
  const out = mkCanvas(W, H), octx = out.getContext('2d'), gl = glInit();
  if (gl) {
    const idx = new Uint32Array((s.nx - 1) * (s.ny - 1) * 6); let q = 0;
    for (let j = 0; j < s.ny - 1; j++) for (let i = 0; i < s.nx - 1; i++) { const a = j * s.nx + i, b = a + s.nx; idx.set([a, a + 1, b, a + 1, b + 1, b], q); q += 6; }
    if (GL.cv.width !== W || GL.cv.height !== H) { GL.cv.width = W; GL.cv.height = H; }
    gl.viewport(0, 0, W, H); gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT);
    gl.bindTexture(gl.TEXTURE_2D, GL.tex);
    if (GL.texKey !== texKey) {
      gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, tex);
      gl.generateMipmap(gl.TEXTURE_2D);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      GL.texKey = texKey;
    }
    const buf = (b, loc, d) => { gl.bindBuffer(gl.ARRAY_BUFFER, b); gl.bufferData(gl.ARRAY_BUFFER, d, gl.DYNAMIC_DRAW); gl.enableVertexAttribArray(loc); gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0); };
    buf(GL.ba, GL.a, P); buf(GL.bt, GL.t, s.uv);
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, GL.bi); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, idx, gl.DYNAMIC_DRAW);
    gl.uniform2f(GL.s, W, H); gl.drawElements(gl.TRIANGLES, idx.length, gl.UNSIGNED_INT, 0);
    octx.drawImage(GL.cv, 0, 0);
  } else { // без WebGL: то же самое треугольниками на обычном холсте
    const tw = tex.width, th = tex.height, T = (a, b, c) => {
      const p = [a, b, c].map(k => [P[k * 2], P[k * 2 + 1], s.uv[k * 2] * tw, s.uv[k * 2 + 1] * th]);
      const [A, B, C] = p, d = (B[2] - A[2]) * (C[3] - A[3]) - (C[2] - A[2]) * (B[3] - A[3]); if (!d) return;
      const m = o => [((B[o] - A[o]) * (C[3] - A[3]) - (C[o] - A[o]) * (B[3] - A[3])) / d, ((C[o] - A[o]) * (B[2] - A[2]) - (B[o] - A[o]) * (C[2] - A[2])) / d];
      const [a1, c1] = m(0), [b1, d1] = m(1), cx = (A[0] + B[0] + C[0]) / 3, cy = (A[1] + B[1] + C[1]) / 3;
      octx.save(); octx.beginPath();
      p.forEach((q, i) => { const l = Math.hypot(q[0] - cx, q[1] - cy) || 1, x = q[0] + (q[0] - cx) / l * .7, y = q[1] + (q[1] - cy) / l * .7; i ? octx.lineTo(x, y) : octx.moveTo(x, y); });
      octx.clip(); octx.transform(a1, b1, c1, d1, A[0] - a1 * A[2] - c1 * A[3], A[1] - b1 * A[2] - d1 * A[3]); octx.drawImage(tex, 0, 0); octx.restore();
    };
    for (let j = 0; j < s.ny - 1; j++) for (let i = 0; i < s.nx - 1; i++) { const a = j * s.nx + i, b = a + s.nx; T(a, a + 1, b); T(a + 1, b + 1, b); }
  }
  return { canvas: out, x: x0 - wcm / 2, y: y0 - hcm / 2, w: W / ppcm, h: H / ppcm };
}

/* Маленькая карта непрозрачности: по ней считаются попадание мышью, клапаны и настоящий размер */
function alphaScan(b) {
  const k = Math.min(20, 1200 / Math.max(b.w, b.h)), c = mkCanvas(Math.ceil(b.w * k), Math.ceil(b.h * k), true), x = c.getContext('2d');
  x.drawImage(b.canvas, 0, 0, c.width, c.height);
  const d = x.getImageData(0, 0, c.width, c.height).data, W = c.width, H = c.height, a = new Uint8Array(W * H);
  let x0 = W, y0 = H, x1 = -1, y1 = -1;
  for (let i = 0; i < a.length; i++) { a[i] = d[i * 4 + 3]; if (a[i] > 40) { const X = i % W, Y = (i / W) | 0; if (X < x0) x0 = X; if (X > x1) x1 = X; if (Y < y0) y0 = Y; if (Y > y1) y1 = Y; } }
  const kx = b.w / W, ky = b.h / H;
  return { a, W, H, kx, ky, at: (X, Y) => { const i = Math.floor((X - b.x) / kx), j = Math.floor((Y - b.y) / ky); return i >= 0 && j >= 0 && i < W && j < H ? a[j * W + i] : 0; },
    box: x1 < 0 ? null : { x: b.x + x0 * kx, y: b.y + y0 * ky, w: (x1 - x0 + 1) * kx, h: (y1 - y0 + 1) * ky } };
}
/* Клапаны-трапеции от края ткани наружу; координаты в сантиметрах от центра вещи */
function tabShapes(scan, t) {
  const o = scan.box, out = []; if (!o || !t) return out;
  const find = (fx, fy, dx, dy) => { for (let i = 0; i < 3000; i++) { const X = fx + dx * i * .05, Y = fy + dy * i * .05; if (X < o.x - .1 || Y < o.y - .1 || X > o.x + o.w + .1 || Y > o.y + o.h + .1) return null; if (scan.at(X, Y) > 40) return dx ? X : Y; } return null; };
  const W = t.wid / 2, L = t.len, inn = .25;
  const vert = (cx, up) => {
    const y = [-W, -W / 2, 0, W / 2, W].map(d => find(cx + d, up ? o.y : o.y + o.h, 0, up ? 1 : -1)).filter(v => v !== null); if (!y.length) return;
    const e = up ? Math.min(...y) : Math.max(...y), deep = up ? Math.min(Math.max(...y), e + L) + inn : Math.max(Math.min(...y), e - L) - inn, tip = up ? e - L : e + L;
    out.push({ poly: [[cx - W, deep], [cx - W, e], [cx - W * .68, tip], [cx + W * .68, tip], [cx + W, e], [cx + W, deep]], fold: [[cx - W, e], [cx + W, e]] });
  };
  const horiz = (cy, left) => {
    const x = [-W, -W / 2, 0, W / 2, W].map(d => find(left ? o.x : o.x + o.w, cy + d, left ? 1 : -1, 0)).filter(v => v !== null); if (!x.length) return;
    const e = left ? Math.min(...x) : Math.max(...x), deep = left ? Math.min(Math.max(...x), e + L) + inn : Math.max(Math.min(...x), e - L) - inn, tip = left ? e - L : e + L;
    out.push({ poly: [[deep, cy - W], [e, cy - W], [tip, cy - W * .68], [tip, cy + W * .68], [e, cy + W], [deep, cy + W]], fold: [[e, cy - W], [e, cy + W]] });
  };
  const l = o.x + o.w * t.inset, r = o.x + o.w * (1 - t.inset);
  if (t.top) { vert(l, true); vert(r, true); }
  if (t.bottom) { vert(l, false); vert(r, false); }
  if (t.side) { const y = o.y + o.h * t.level; horiz(y, true); horiz(y, false); }
  return out;
}
/* Добавляет к вещи клапаны и линию вырезания */
function decorate(b, scan, tabs, contour) {
  const shapes = tabShapes(scan, tabs);
  if (!shapes.length && !contour) return b;
  const grow = contour ? contour.off + contour.line : 0, pad = (shapes.length ? tabs.len + .05 : 0) + grow + .05;
  const k = b.canvas.width / b.w, W = (b.w + pad * 2) * k, H = (b.h + pad * 2) * k;
  const core = mkCanvas(W, H), x = core.getContext('2d'); x.lineJoin = 'round';
  x.setTransform(k, 0, 0, k, (pad - b.x) * k, (pad - b.y) * k);
  for (const s of shapes) {
    x.beginPath(); s.poly.forEach((p, i) => i ? x.lineTo(...p) : x.moveTo(...p)); x.closePath();
    x.fillStyle = '#fff'; x.fill(); x.lineWidth = .03; x.strokeStyle = '#8b8f8d'; x.stroke();
    x.setLineDash([.12, .1]); x.beginPath(); x.moveTo(...s.fold[0]); x.lineTo(...s.fold[1]); x.stroke(); x.setLineDash([]);
  }
  x.drawImage(b.canvas, b.x, b.y, b.w, b.h);
  let out = core;
  if (contour) {
    out = mkCanvas(W, H); const o = out.getContext('2d');
    const ring = (r, color) => {
      const c = mkCanvas(W, H), q = c.getContext('2d'), n = clamp(Math.ceil(r * k * 1.6), 20, 72);
      for (let i = 0; i < n; i++) q.drawImage(core, Math.cos(i / n * 6.28319) * r * k, Math.sin(i / n * 6.28319) * r * k);
      q.drawImage(core, 0, 0);
      q.globalCompositeOperation = 'source-in'; q.fillStyle = color; q.fillRect(0, 0, c.width, c.height); o.drawImage(c, 0, 0);
    };
    ring(contour.off + contour.line, '#33413c'); ring(Math.max(contour.off, .02), '#ffffff'); o.drawImage(core, 0, 0);
  }
  return { canvas: out, x: b.x - pad, y: b.y - pad, w: out.width / k, h: out.height / k };
}

/* Убирает однотонный фон: заливка от краёв картинки, по желанию — и внутри (между рукавом и телом) */
function removeBackground(src, tol, holes) {
  const c = mkCanvas(src.width, src.height, true), x = c.getContext('2d'); x.drawImage(src, 0, 0);
  const W = c.width, H = c.height, im = x.getImageData(0, 0, W, H), d = im.data, N = W * H, gone = new Uint8Array(N);
  // самые частые цвета по краю: один для ровного фона, два для нарисованной «шахматки»
  const S = {}, border = [];
  for (let i = 0; i < W; i++) border.push(i, (H - 1) * W + i); for (let j = 1; j < H - 1; j++) border.push(j * W, j * W + W - 1);
  for (const p of border) { if (d[p * 4 + 3] < 20) continue; const k = (d[p * 4] >> 4) + ',' + (d[p * 4 + 1] >> 4) + ',' + (d[p * 4 + 2] >> 4), e = S[k] || (S[k] = [0, 0, 0, 0]); e[0]++; for (let q = 0; q < 3; q++) e[q + 1] += d[p * 4 + q]; }
  const top = Object.values(S).sort((a, b) => b[0] - a[0]).slice(0, 2).filter((e, i) => !i || e[0] > border.length * .2);
  const refs = top.length ? top.map(e => [e[1] / e[0], e[2] / e[0], e[3] / e[0]]) : [[255, 255, 255]];
  const dist = p => { if (d[p * 4 + 3] < 20) return 0; let m = 999; for (const r of refs) m = Math.min(m, Math.hypot(d[p * 4] - r[0], d[p * 4 + 1] - r[1], d[p * 4 + 2] - r[2])); return m; };
  if (holes) { for (let p = 0; p < N; p++) if (dist(p) <= tol) gone[p] = 1; }
  else floodFill(W, H, border.filter(p => dist(p) <= tol), p => dist(p) <= tol, gone);
  for (let p = 0; p < N; p++) {
    if (gone[p]) { d[p * 4 + 3] = 0; continue; }
    const X = p % W; // сглаживаем каёмку
    if ((X && gone[p - 1]) || (X < W - 1 && gone[p + 1]) || (p >= W && gone[p - W]) || (p < N - W && gone[p + W])) d[p * 4 + 3] = Math.min(d[p * 4 + 3], 255 * clamp((dist(p) - tol) / (tol + 20), .15, 1));
  }
  x.putImageData(im, 0, 0); return c;
}
function floodFill(W, H, seeds, ok, mark) {
  const st = []; for (const p of seeds) if (!mark[p]) { mark[p] = 1; st.push(p); }
  while (st.length) {
    const p = st.pop(), X = p % W;
    const go = q => { if (!mark[q] && ok(q)) { mark[q] = 1; st.push(q); } };
    if (X) go(p - 1); if (X < W - 1) go(p + 1); if (p >= W) go(p - W); if (p < W * (H - 1)) go(p + W);
  }
}
function trimCanvas(src) {
  const c = mkCanvas(src.width, src.height, true), x = c.getContext('2d'); x.drawImage(src, 0, 0);
  const W = c.width, H = c.height, d = x.getImageData(0, 0, W, H).data; let x0 = W, y0 = H, x1 = -1, y1 = -1;
  for (let p = 0; p < W * H; p++) if (d[p * 4 + 3] > 12) { const X = p % W, Y = (p / W) | 0; if (X < x0) x0 = X; if (X > x1) x1 = X; if (Y < y0) y0 = Y; if (Y > y1) y1 = Y; }
  if (x1 < 0) return null;
  const o = mkCanvas(x1 - x0 + 1, y1 - y0 + 1); o.getContext('2d').drawImage(c, -x0, -y0); return o;
}
function hasAlpha(src) {
  const c = mkCanvas(Math.min(300, src.width), Math.min(300, src.height), true), x = c.getContext('2d'); x.drawImage(src, 0, 0, c.width, c.height);
  const d = x.getImageData(0, 0, c.width, c.height).data; let n = 0; for (let i = 3; i < d.length; i += 4) if (d[i] < 200) n++;
  return n > d.length / 4 * .01;
}


'use strict';
/*PURE-START*/
/* ===== Modelo, geometría y exportación (sin DOM) ===== */
const LH = 1.25, PAD = 4;
const FONT_CSS = {
  sans: 'Helvetica, Arial, "Liberation Sans", sans-serif',
  serif: '"Times New Roman", Times, "Liberation Serif", serif',
  mono: '"Courier New", Courier, "Liberation Mono", monospace'
};
const FONT_MET = { sans: [0.905, 0.212], serif: [0.891, 0.216], mono: [0.833, 0.300] };
const PDF_FONTS = {
  sans: ['Helvetica', 'HelveticaBold', 'HelveticaOblique', 'HelveticaBoldOblique'],
  serif: ['TimesRoman', 'TimesRomanBold', 'TimesRomanItalic', 'TimesRomanBoldItalic'],
  mono: ['Courier', 'CourierBold', 'CourierOblique', 'CourierBoldOblique']
};
const hexRgbArr = (h) => {
  let s = String(h || '#000').replace('#', '');
  if (s.length === 3) s = s.split('').map(c => c + c).join('');
  const n = parseInt(s, 16) || 0;
  return [(n >> 16 & 255) / 255, (n >> 8 & 255) / 255, (n & 255) / 255];
};
function circlePts(w, h, n = 96) {
  const out = [];
  for (let i = 0; i < n; i++) { const a = i / n * Math.PI * 2; out.push([w / 2 + Math.cos(a) * w / 2, h / 2 + Math.sin(a) * h / 2]); }
  return out;
}
function roundRectPts(w, h, r) {
  r = Math.max(0, Math.min(r, w / 2, h / 2));
  if (r < 0.5) return [[0, 0], [w, 0], [w, h], [0, h]];
  const out = [], seg = 8;
  const corner = (cx, cy, a0) => { for (let i = 0; i <= seg; i++) { const a = a0 + (i / seg) * Math.PI / 2; out.push([cx + Math.cos(a) * r, cy + Math.sin(a) * r]); } };
  corner(w - r, r, -Math.PI / 2); corner(w - r, h - r, 0); corner(r, h - r, Math.PI / 2); corner(r, r, Math.PI);
  return out;
}
function starPts(w, h) {
  const out = [], cx = w / 2, cy = h / 2 + h * 0.03, rx = w / 2, ry = h / 2;
  for (let i = 0; i < 10; i++) {
    const a = -Math.PI / 2 + i * Math.PI / 5, k = i % 2 ? 0.40 : 1;
    out.push([cx + Math.cos(a) * rx * k, cy + Math.sin(a) * ry * k]);
  }
  return out;
}
function dashArr(dash, sw) {
  if (dash === 'dashed') return [sw * 3 + 3, sw * 2 + 2];
  if (dash === 'dotted') return [0.01, sw * 2 + 2];
  return null;
}
/* Primitivas vectoriales en coordenadas locales del objeto (0..w, 0..h). Las usan el visor y la exportación. */
function prims(it) {
  const w = it.w, h = it.h, sw = it.sw || 0, out = [];
  const dash = dashArr(it.dash, sw);
  if (it.type === 'shape') {
    let pts;
    switch (it.shape) {
      case 'ellipse': pts = circlePts(w, h); break;
      case 'triangle': pts = [[w / 2, 0], [w, h], [0, h]]; break;
      case 'diamond': pts = [[w / 2, 0], [w, h / 2], [w / 2, h], [0, h / 2]]; break;
      case 'star': pts = starPts(w, h); break;
      default: pts = roundRectPts(w, h, it.radius || 0);
    }
    out.push({ pts, closed: true, fill: it.fill || null, stroke: (it.stroke && sw > 0) ? it.stroke : null, sw, dash, cap: 'butt' });
  } else if (it.type === 'text') {
    if (it.fill || (it.stroke && sw > 0))
      out.push({ pts: [[0, 0], [w, 0], [w, h], [0, h]], closed: true, fill: it.fill || null, stroke: (it.stroke && sw > 0) ? it.stroke : null, sw, dash, cap: 'butt' });
  } else if (it.type === 'path') {
    const subs = it.subs.map(s => s.map(([u, v]) => [u * w, v * h]));
    if (it.arrow && subs.length) {
      const s = subs[subs.length - 1], n = s.length;
      if (n >= 2) {
        const p0 = s[n - 2], p1 = s[n - 1];
        let dx = p1[0] - p0[0], dy = p1[1] - p0[1]; const d = Math.hypot(dx, dy) || 1; dx /= d; dy /= d;
        const len = Math.max(10, sw * 4.6), wing = len * 0.5;
        const bx = p1[0] - dx * len, by = p1[1] - dy * len;
        s[n - 1] = [p1[0] - dx * len * 0.7, p1[1] - dy * len * 0.7];
        subs.push(null);
        out.push({ pts: [[p1[0], p1[1]], [bx - dy * wing, by + dx * wing], [bx + dy * wing, by - dx * wing]], closed: true, fill: it.stroke, stroke: it.stroke, sw: 0.6, dash: null, cap: 'butt' });
      }
    }
    for (const s of subs) if (s) out.unshift({ pts: s, closed: false, fill: null, stroke: it.stroke, sw, dash, cap: 'round' });
  }
  return out;
}
function wrapPara(p, maxW, m) {
  const lines = []; let line = ''; const words = p.split(' ');
  for (let wi = 0; wi < words.length; wi++) {
    let word = words[wi];
    const test = wi === 0 ? word : line + ' ' + word;
    if (m(test) <= maxW) { line = test; continue; }
    if (wi > 0) { lines.push(line); line = ''; }
    while (m(word) > maxW && word.length > 1) {
      let k = word.length - 1;
      while (k > 1 && m(word.slice(0, k)) > maxW) k--;
      lines.push(word.slice(0, k)); word = word.slice(k);
    }
    line = word;
  }
  lines.push(line);
  return lines;
}
const dataUrlBytes = (url) => {
  const b64 = url.slice(url.indexOf(',') + 1), bin = atob(b64), u = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) u[i] = bin.charCodeAt(i);
  return u;
};
/* Convierte coordenadas de pantalla de la página (pt, y hacia abajo) a espacio de usuario del PDF. */
function pageMapper(pg) {
  const v = pg.view || [0, 0, pg.w, pg.h], r = ((pg.rot || 0) % 360 + 360) % 360;
  const W = v[2] - v[0], H = v[3] - v[1];
  return (sx, sy) => {
    if (r === 90) return [v[0] + sy, v[1] + sx];
    if (r === 180) return [v[0] + (W - sx), v[1] + sy];
    if (r === 270) return [v[0] + (W - sy), v[1] + (H - sx)];
    return [v[0] + sx, v[1] + (H - sy)];
  };
}
async function buildPdf(PDFLib, { pages, assets, srcBytes }) {
  const { PDFDocument, rgb, StandardFonts, degrees, LineCapStyle } = PDFLib;
  const out = await PDFDocument.create();
  const src = srcBytes ? await PDFDocument.load(srcBytes, { ignoreEncryption: true, updateMetadata: false }) : null;
  const srcIdx = pages.filter(p => p.src != null).map(p => p.src);
  const copied = srcIdx.length ? await out.copyPages(src, srcIdx) : [];
  let ci = 0, sanitized = false;
  const fonts = {}, imgs = {};
  const getFont = async (n) => fonts[n] || (fonts[n] = await out.embedFont(StandardFonts[n]));
  const col = (h) => { const [r, g, b] = hexRgbArr(h); return rgb(r, g, b); };
  for (const pg of pages) {
    const page = pg.src != null ? out.addPage(copied[ci++]) : out.addPage([pg.w, pg.h]);
    const map = pageMapper(pg);
    for (const it of pg.items) {
      const th = (it.rot || 0) * Math.PI / 180, c = Math.cos(th), s = Math.sin(th);
      const cx = it.x + it.w / 2, cy = it.y + it.h / 2;
      const L = (lx, ly) => { const dx = lx - it.w / 2, dy = ly - it.h / 2; return map(cx + dx * c - dy * s, cy + dx * s + dy * c); };
      const angleAt = (lx, ly) => { const a = L(lx, ly), b = L(lx + 1, ly); return Math.atan2(b[1] - a[1], b[0] - a[0]) * 180 / Math.PI; };
      for (const pr of prims(it)) {
        if (!pr.fill && !pr.stroke) continue;
        const P = pr.pts.map(([x, y]) => L(x, y));
        const d = 'M' + P.map(p => p[0].toFixed(3) + ' ' + (-p[1]).toFixed(3)).join(' L') + (pr.closed ? ' Z' : '');
        page.drawSvgPath(d, {
          x: 0, y: 0, scale: 1,
          color: pr.fill ? col(pr.fill) : undefined,
          borderColor: pr.stroke ? col(pr.stroke) : undefined,
          borderWidth: pr.stroke ? Math.max(0.01, pr.sw) : 0,
          opacity: it.op == null ? 1 : it.op, borderOpacity: it.op == null ? 1 : it.op,
          borderLineCap: pr.cap === 'round' ? LineCapStyle.Round : LineCapStyle.Butt,
          borderDashArray: pr.dash || undefined
        });
      }
      if (it.type === 'image') {
        const a = assets[it.imgId]; if (!a) continue;
        let img = imgs[it.imgId];
        if (!img) { const bytes = dataUrlBytes(a.url); img = imgs[it.imgId] = a.url.startsWith('data:image/jpeg') ? await out.embedJpg(bytes) : await out.embedPng(bytes); }
        const bl = L(0, it.h);
        page.drawImage(img, { x: bl[0], y: bl[1], width: it.w, height: it.h, rotate: degrees(angleAt(0, it.h)), opacity: it.op == null ? 1 : it.op });
      } else if (it.type === 'text') {
        const fi = (it.bold ? 1 : 0) + (it.italic ? 2 : 0);
        const font = await getFont(PDF_FONTS[it.ff || 'sans'][fi]);
        const size = it.fs, [asc, desc] = FONT_MET[it.ff || 'sans'], lh = size * LH;
        const safe = (t) => { let o = ''; for (const ch of t) { try { font.encodeText(ch); o += ch; } catch (e) { o += '?'; sanitized = true; } } return o; };
        const paras = String(it.text || '').replace(/\r/g, '').replace(/\t/g, '    ').split('\n').map(safe);
        const meas = (t) => font.widthOfTextAtSize(t, size);
        let li = 0;
        for (const p of paras) {
          const lines = p === '' ? [''] : wrapPara(p, it.w - 2 * PAD, meas);
          for (const ln of lines) {
            if (ln !== '') {
              const lw = meas(ln);
              const lx = it.align === 'center' ? (it.w - lw) / 2 : it.align === 'right' ? it.w - PAD - lw : PAD;
              const by = PAD + li * lh + (lh - (asc + desc) * size) / 2 + asc * size;
              const P = L(lx, by);
              page.drawText(ln, { x: P[0], y: P[1], size, font, color: col(it.color || '#111827'), opacity: it.op == null ? 1 : it.op, rotate: degrees(angleAt(lx, by)) });
              if (it.ul) {
                const a = L(lx, by + size * 0.13), b = L(lx + lw, by + size * 0.13);
                page.drawLine({ start: { x: a[0], y: a[1] }, end: { x: b[0], y: b[1] }, thickness: Math.max(0.5, size * 0.06), color: col(it.color || '#111827'), opacity: it.op == null ? 1 : it.op });
              }
            }
            li++;
          }
        }
      }
    }
  }
  return { bytes: await out.save(), sanitized };
}
/*PURE-END*/


'use strict';
(() => {
/* ================= Utilidades ================= */
const $ = (s, r = document) => r.querySelector(s);
const uid = () => Math.random().toString(36).slice(2, 9);
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const NS = 'http://www.w3.org/2000/svg';
const mk = (tag, cls, html) => { const e = document.createElement(tag); if (cls) e.className = cls; if (html != null) e.innerHTML = html; return e; };
const PDFJS_WORKER = new URL('js/lib/pdf.worker.min.js', document.baseURI).href;   // KTMEX: copia local (sin internet)

const IC = {
  select: '<path d="M5 3l13 6.5-5.5 1.8L10 17z"/>',
  text: '<path d="M5 7V4.5h14V7M12 4.5v15M9 19.5h6"/>',
  sign: '<path d="M3 20c3 0 4-5 6-5s1 4 3 4 3-6 5-6 2 3 4 3"/><path d="M14 4l4 4-7 7-4 1 1-4z"/>',
  rect: '<rect x="4" y="6" width="16" height="12" rx="1.5"/>',
  ellipse: '<ellipse cx="12" cy="12" rx="8.5" ry="6"/>',
  triangle: '<path d="M12 4l9 15.5H3z"/>',
  diamond: '<path d="M12 3l9 9-9 9-9-9z"/>',
  star: '<path d="M12 3l2.7 5.6 6.1.8-4.5 4.3 1.1 6.1L12 17l-5.4 2.8 1.1-6.1L3.2 9.4l6.1-.8z"/>',
  line: '<path d="M5 19L19 5"/>',
  arrow: '<path d="M5 19L19 5M9 5h10v10"/>',
  fountain: '<path d="M12 3l5 8-5 10-5-10z"/><path d="M12 11v5"/><circle cx="12" cy="9.5" r="1" fill="currentColor"/>',
  ballpoint: '<path d="M17 3l4 4-10 10-4 1 1-4z"/><path d="M7 18l-3 3"/>',
  pencil: '<path d="M4 20l1.2-4.2L16.5 4.5a1.6 1.6 0 012.3 0l.7.7a1.6 1.6 0 010 2.3L8.2 18.8z"/><path d="M14.5 6.5l3 3"/>',
  hlfree: '<path d="M9 14l6-6 3 3-6 6H9z"/><path d="M6 20h12"/>',
  hl: '<rect x="3" y="9" width="18" height="6" rx="1" fill="currentColor" opacity=".3"/><rect x="3" y="9" width="18" height="6" rx="1"/>',
  tapar: '<path d="M4 15l8-8 7 7-5 5H8z"/><path d="M11 20h9"/>',
  check: '<path d="M5 12.5l5 5L19 7"/>',
  cross: '<path d="M6 6l12 12M18 6L6 18"/>',
  date: '<rect x="4" y="5" width="16" height="15" rx="2"/><path d="M4 10h16M8 3v4M16 3v4"/>',
  image: '<rect x="3" y="5" width="18" height="14" rx="2"/><circle cx="9" cy="10" r="1.6"/><path d="M4 18l5-5 4 4 3-3 4 4"/>',
  undo: '<path d="M9 7L4 12l5 5"/><path d="M4 12h10a6 6 0 010 12" transform="translate(0 -4)"/>',
  redo: '<path d="M15 7l5 5-5 5"/><path d="M20 12H10a6 6 0 000 12" transform="translate(0 -4)"/>',
  open: '<path d="M4 8V6a1 1 0 011-1h4l2 2h8a1 1 0 011 1v2"/><path d="M3 10h18l-2 9H5z"/>',
  download: '<path d="M12 4v11M7 11l5 5 5-5M5 20h14"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  minus: '<path d="M5 12h14"/>',
  trash: '<path d="M5 7h14M10 7V4h4v3M7 7l1 13h8l1-13M10 11v6M14 11v6"/>',
  copy: '<rect x="8" y="8" width="12" height="12" rx="2"/><path d="M16 8V6a2 2 0 00-2-2H6a2 2 0 00-2 2v8a2 2 0 002 2h2"/>',
  front: '<rect x="3" y="3" width="11" height="11" rx="1.5"/><rect x="10" y="10" width="11" height="11" rx="1.5" fill="currentColor" opacity=".35"/>',
  back: '<rect x="10" y="10" width="11" height="11" rx="1.5"/><rect x="3" y="3" width="11" height="11" rx="1.5" fill="currentColor" opacity=".35"/>',
  bold: '<path d="M7 5h6a3.5 3.5 0 010 7H7zM7 12h7a3.5 3.5 0 010 7H7z"/>',
  italic: '<path d="M10 5h8M6 19h8M14 5l-4 14"/>',
  underline: '<path d="M7 4v7a5 5 0 0010 0V4M5 20h14"/>',
  alignleft: '<path d="M4 6h16M4 10h10M4 14h16M4 18h10"/>',
  aligncenter: '<path d="M4 6h16M7 10h10M4 14h16M7 18h10"/>',
  alignright: '<path d="M4 6h16M10 10h10M4 14h16M10 18h10"/>',
  prev: '<path d="M15 6l-6 6 6 6"/>',
  next: '<path d="M9 6l6 6-6 6"/>',
  panel: '<path d="M4 7h16M4 12h16M4 17h10"/>',
  home: '<path d="M4 11l8-7 8 7"/><path d="M6 10v10h12V10"/><path d="M10 20v-6h4v6"/>',
  x: '<path d="M6 6l12 12M18 6L6 18"/>'
};
const icon = (n, s = 20) => `<svg width="${s}" height="${s}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${IC[n] || ''}</svg>`;

/* ================= Estado ================= */
let pages = [];            // [{uid, src, w, h, view, rot, items}]
const rt = {};             // runtime por página: {box,page,cv,ov,rendered,token,task}
const assets = {};         // imgId -> {url}
let sigs = [];             // [{id,url,w,h,t}]
let pdfDoc = null, srcBytes = null, fileName = 'documento.pdf', zoom = 1, tool = 'select', toolArg = null;
let sel = null, dirty = false, curPage = 0, clip = null, busy = false;
// KTMEX: el sistema pregunta antes de cerrar la ventana si hay cambios sin exportar.
try { Object.defineProperty(window, 'plumaDirty', { get: () => dirty, set: (v) => { dirty = !!v; }, configurable: true }); } catch (e) {}
const hist = { undo: [], redo: [] };

const PALETTE = ['#111827','#4b5563','#9ca3af','#ffffff','#dc2626','#f97316','#f59e0b','#ffd60a',
  '#84cc16','#16a34a','#0d9488','#06b6d4','#2563eb','#1a2fa6','#4f46e5','#9333ea',
  '#ec4899','#f43f5e','#92400e','#fef08a','#bfdbfe','#bbf7d0','#fbcfe8','#e5e7eb'];

const D = {
  text:   { ff: 'sans', fs: 14, bold: false, italic: false, ul: false, align: 'left', color: '#111827', fill: null, stroke: '#111827', sw: 0, op: 1, dash: 'solid' },
  shape:  { fill: null, stroke: '#2236c9', sw: 2, op: 1, dash: 'solid', radius: 0 },
  hl:     { fill: '#ffe14d', stroke: null, sw: 0, op: 0.5, dash: 'solid', radius: 0 },
  tapar:  { fill: '#ffffff', stroke: null, sw: 0, op: 1, dash: 'solid', radius: 0 },
  line:   { stroke: '#2236c9', sw: 2.5, op: 1, dash: 'solid' },
  fountain:  { stroke: '#1a2fa6', sw: 1.6, op: 1 },
  ballpoint: { stroke: '#1d3fc4', sw: 1.1, op: 1 },
  pencil:    { stroke: '#2f3238', sw: 1.8, op: 1 },
  hlfree: { stroke: '#ffd60a', sw: 16, op: 0.4, dash: 'solid' },
  check:  { stroke: '#16a34a', sw: 3.5, op: 1, dash: 'solid' },
  cross:  { stroke: '#dc2626', sw: 3.5, op: 1, dash: 'solid' },
  img:    { op: 1 }
};
const KINDS = {
  text: { type: 'text', dk: 'text' },
  rect: { type: 'shape', shape: 'rect', dk: 'shape' }, ellipse: { type: 'shape', shape: 'ellipse', dk: 'shape' },
  triangle: { type: 'shape', shape: 'triangle', dk: 'shape' }, diamond: { type: 'shape', shape: 'diamond', dk: 'shape' },
  star: { type: 'shape', shape: 'star', dk: 'shape' },
  hl: { type: 'shape', shape: 'rect', dk: 'hl' }, tapar: { type: 'shape', shape: 'rect', dk: 'tapar' },
  line: { type: 'path', dk: 'line' }, arrow: { type: 'path', dk: 'line', arrow: true },
  fountain: { type: 'ink', dk: 'fountain' }, ballpoint: { type: 'ink', dk: 'ballpoint' }, pencil: { type: 'ink', dk: 'pencil' }, hlfree: { type: 'path', dk: 'hlfree' },
  check: { type: 'path', dk: 'check' }, cross: { type: 'path', dk: 'cross' },
  date: { type: 'text', dk: 'text' }
};
const TOOLS = [
  { id: 'select', n: 'Seleccionar', i: 'select' },
  { id: 'text', n: 'Texto', i: 'text' },
  { id: 'sign', n: 'Firma', i: 'sign', cls: 'sig' },
  { id: 'image', n: 'Imagen', i: 'image' },
  { g: 'Formas' },
  { id: 'rect', n: 'Cuadro', i: 'rect' }, { id: 'ellipse', n: 'Elipse', i: 'ellipse' }, { id: 'triangle', n: 'Triángulo', i: 'triangle' },
  { id: 'diamond', n: 'Rombo', i: 'diamond' }, { id: 'star', n: 'Estrella', i: 'star' }, { id: 'line', n: 'Línea', i: 'line' }, { id: 'arrow', n: 'Flecha', i: 'arrow' },
  { g: 'Dibujo' },
  { id: 'fountain', n: 'Pluma', i: 'fountain' }, { id: 'ballpoint', n: 'Bolígrafo', i: 'ballpoint' }, { id: 'pencil', n: 'Lápiz', i: 'pencil' }, { id: 'hlfree', n: 'Rotulador', i: 'hlfree' }, { id: 'hl', n: 'Resaltar', i: 'hl' }, { id: 'tapar', n: 'Tapar', i: 'tapar' },
  { g: 'Sellos' },
  { id: 'check', n: 'Visto', i: 'check' }, { id: 'cross', n: 'Cruz', i: 'cross' }, { id: 'date', n: 'Fecha', i: 'date' }
];
const STICKY = new Set(['fountain', 'ballpoint', 'pencil', 'hlfree', 'hl', 'tapar']);
const PEN_RANGE = { fountain: [0.6, 8, 0.1], ballpoint: [0.4, 6, 0.1], pencil: [0.6, 10, 0.1] };

/* ================= Historial ================= */
const snap = () => JSON.stringify(pages);
function pushHist() { hist.undo.push(snap()); if (hist.undo.length > 120) hist.undo.shift(); hist.redo.length = 0; dirty = true; histBtns(); }
function restore(json) {
  const before = pages.map(p => p.uid).join();
  pages = JSON.parse(json);
  sel = null;
  if (before !== pages.map(p => p.uid).join()) buildPages(); else renderAll();
  renderProps(); histBtns(); dirty = true;
}
function undo() { if (!hist.undo.length) return; endEdit(); hist.redo.push(snap()); restore(hist.undo.pop()); }
function redo() { if (!hist.redo.length) return; endEdit(); hist.undo.push(snap()); restore(hist.redo.pop()); }
function histBtns() { $('#btnUndo').disabled = !hist.undo.length; $('#btnRedo').disabled = !hist.redo.length; }

/* ================= UI ayudas ================= */
let toastT;
function toast(msg, ms = 2600) {
  const t = $('#toast'); t.textContent = '';
  const sp = document.createElement('span'); sp.textContent = msg;
  const b = document.createElement('button'); b.type = 'button'; b.className = 'tclose'; b.setAttribute('aria-label', 'Cerrar'); b.textContent = '×'; b.onclick = () => { t.hidden = true; clearTimeout(toastT); };
  t.append(sp, b); t.hidden = false; clearTimeout(toastT); toastT = setTimeout(() => t.hidden = true, Math.max(ms, 4500));
}
function hint(msg) { const h = $('#hint'); if (msg) { h.textContent = msg; h.hidden = false; } else h.hidden = true; }
function askConfirm(title, msg, ok = 'Continuar') {
  return new Promise(res => {
    $('#cfTitle').textContent = title; $('#cfMsg').textContent = msg; $('#cfYes').textContent = ok;
    const m = $('#confirmModal'); m.hidden = false; $('#cfYes').focus();
    const done = (v) => { m.hidden = true; $('#cfYes').onclick = $('#cfNo').onclick = null; res(v); };
    $('#cfYes').onclick = () => done(true); $('#cfNo').onclick = () => done(false);
  });
}
const popEl = $('#pop');
function closePop() { popEl.hidden = true; popEl.innerHTML = ''; }
function openPop(anchor, build) {
  popEl.innerHTML = ''; build(popEl);
  const px = document.createElement('button'); px.type = 'button'; px.className = 'pclose'; px.setAttribute('aria-label', 'Cerrar'); px.textContent = '×'; px.onclick = closePop; popEl.prepend(px);
  popEl.hidden = false;
  const r = anchor.getBoundingClientRect(), pw = popEl.offsetWidth, ph = popEl.offsetHeight;
  popEl.style.left = clamp(r.left, 8, window.innerWidth - pw - 8) + 'px';
  popEl.style.top = clamp(r.bottom + 6, 8, window.innerHeight - ph - 8) + 'px';
}
document.addEventListener('pointerdown', e => { if (!popEl.hidden && !popEl.contains(e.target) && !e.target.closest('[data-popbtn]')) closePop(); }, true);

/* ================= Herramientas ================= */
function buildTools() {
  const nav = $('#tools'); nav.innerHTML = '';
  for (const t of TOOLS) {
    if (t.g) { nav.appendChild(mk('div', 'tg', t.g)); continue; }
    const b = mk('button', 'tool' + (t.cls ? ' ' + t.cls : ''), icon(t.i, 22) + '<span>' + t.n + '</span>');
    b.type = 'button'; b.dataset.tool = t.id; b.title = t.n;
    b.addEventListener('click', () => onToolClick(t.id));
    nav.appendChild(b);
  }
}
function onToolClick(id) {
  endEdit(); closePop();
  if ((id === 'image' || id === 'sign') && !pages.length) { toast('Abre un PDF primero con el botón verde'); return; }
  if (id === 'image') { $('#imgIn').click(); return; }
  if (id === 'sign') {
    if (!sigs.length) { openSigDialog(); return; }
    armSign(sigs[0].id); if (window.innerWidth <= 900) $('#panel').classList.add('open'); return;
  }
  setTool(id);
}
function setTool(id, arg) {
  tool = id; toolArg = arg || null;
  document.body.dataset.tool = id;
  document.body.classList.toggle('drawing', id !== 'select');
  document.querySelectorAll('.tool').forEach(b => b.classList.toggle('on', b.dataset.tool === id));
  document.querySelectorAll('.sigcard').forEach(c => c.classList.toggle('armed', id === 'sign' && c.dataset.id === toolArg));
  if (id !== 'select') select(null);
  hint(id === 'sign' ? 'Haz clic en la página donde quieras la firma. Esc cancela.' : (id === 'select' ? '' : (id === 'text' ? 'Haz clic o arrastra para crear un cuadro de texto.' : 'Arrastra sobre la página para dibujar. Esc para terminar.')));
  renderProps();
}

/* ================= Páginas y renderizado ================= */
const io = new IntersectionObserver(entries => {
  for (const en of entries) {
    const pg = pages.find(p => rt[p.uid] && rt[p.uid].box === en.target); if (!pg) continue;
    rt[pg.uid].visible = en.isIntersecting;
    if (en.isIntersecting) queueRender(pg);
  }
}, { root: null, rootMargin: '700px 0px' });
let renderChain = Promise.resolve();
function queueRender(pg) { renderChain = renderChain.then(() => rt[pg.uid] && rt[pg.uid].visible ? renderPdfPage(pg) : null).catch(() => {}); }
async function renderPdfPage(pg) {
  const r = rt[pg.uid]; if (!r) return;
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  let s = Math.max(0.4, zoom * dpr);
  const area = pg.w * pg.h * s * s; if (area > 16e6) s *= Math.sqrt(16e6 / area);
  if (Math.abs(r.rendered - s) < 0.01) return;
  const token = r.token = (r.token || 0) + 1;
  if (pg.src == null) {
    r.cv.width = Math.ceil(pg.w * s); r.cv.height = Math.ceil(pg.h * s);
    const x = r.cv.getContext('2d'); x.fillStyle = '#fff'; x.fillRect(0, 0, r.cv.width, r.cv.height); r.rendered = s; return;
  }
  const page = await pdfDoc.getPage(pg.src + 1);
  const vp = page.getViewport({ scale: s });
  const off = document.createElement('canvas'); off.width = Math.ceil(vp.width); off.height = Math.ceil(vp.height);
  if (r.task) { try { r.task.cancel(); } catch (e) {} }
  const task = page.render({ canvasContext: off.getContext('2d'), viewport: vp, background: 'rgb(255,255,255)' }); r.task = task;
  try { await task.promise; } catch (e) { return; }
  if (token !== r.token) return;
  r.cv.width = off.width; r.cv.height = off.height; r.cv.getContext('2d').drawImage(off, 0, 0); r.rendered = s;
}
function buildPages() {
  const wrap = $('#pagesWrap'); io.disconnect(); wrap.innerHTML = '';
  for (const k of Object.keys(rt)) delete rt[k];
  pages.forEach((pg, i) => {
    const pw = mk('div', 'pageWrap'); pw.appendChild(mk('div', 'plabel', 'Página ' + (i + 1)));
    const box = mk('div', 'pageBox'), page = mk('div', 'page'), cv = mk('canvas', 'pdfc'), ov = mk('div', 'ov');
    page.append(cv, ov); box.appendChild(page); pw.appendChild(box); wrap.appendChild(pw);
    rt[pg.uid] = { box, page, cv, ov, rendered: 0, token: 0, visible: false, wrap: pw };
    page.addEventListener('dragover', e => { if (e.dataTransfer && [...e.dataTransfer.types].includes('text/x-pluma-sig')) e.preventDefault(); });
    page.addEventListener('drop', e => {
      const id = e.dataTransfer && e.dataTransfer.getData('text/x-pluma-sig'); if (!id) return;
      e.preventDefault(); placeSignature(pages.indexOf(pg), ptAt(e, pg), id);
    });
    io.observe(box);
  });
  layoutPages(); renderAll(); updateNav(); syncEmpty();
}
function layoutPages() {
  pages.forEach(pg => {
    const r = rt[pg.uid]; if (!r) return;
    r.box.style.width = pg.w * zoom + 'px'; r.box.style.height = pg.h * zoom + 'px';
    r.page.style.width = pg.w + 'px'; r.page.style.height = pg.h + 'px'; r.page.style.transform = `scale(${zoom})`;
  });
  $('#scroller').style.setProperty('--inv', String(1 / zoom));
  $('#zVal').textContent = Math.round(zoom * 100) + '%';
}
let zoomT;
function setZoom(z, keep = true) {
  z = clamp(z, 0.25, 4); if (Math.abs(z - zoom) < 0.001) return;
  const sc = $('#scroller'), ratio = keep && sc.scrollHeight ? sc.scrollTop / sc.scrollHeight : 0, rx = sc.scrollWidth ? sc.scrollLeft / sc.scrollWidth : 0;
  zoom = z; layoutPages();
  sc.scrollTop = ratio * sc.scrollHeight; sc.scrollLeft = rx * sc.scrollWidth;
  clearTimeout(zoomT);
  zoomT = setTimeout(() => pages.forEach(pg => { const r = rt[pg.uid]; if (r && r.visible) queueRender(pg); }), 160);
}
function fitWidth() {
  if (!pages.length) return;
  const sc = $('#scroller'), maxW = Math.max(...pages.map(p => p.w));
  setZoom(clamp((sc.clientWidth - (window.innerWidth <= 900 ? 24 : 64)) / maxW, 0.25, 2), false);
}
function updateNav() {
  if (!pages.length) { $('#pgNum').value = 1; $('#pgOf').textContent = '/ 0'; return; }
  const sc = $('#scroller'), mid = sc.scrollTop + sc.clientHeight / 3; let best = 0;
  pages.forEach((pg, i) => { const r = rt[pg.uid]; if (r && r.wrap.offsetTop <= mid + 30) best = i; });
  curPage = best; $('#pgNum').value = best + 1; $('#pgNum').max = pages.length; $('#pgOf').textContent = '/ ' + pages.length;
}
function goPage(i) { if (!pages.length) return; i = clamp(i, 0, pages.length - 1); const r = rt[pages[i].uid]; if (r) $('#scroller').scrollTo({ top: r.wrap.offsetTop - 12 }); }

/* ================= Objetos: DOM ================= */
const isEl = (id) => document.querySelector('.it[data-id="' + id + '"]');
const getSel = () => { if (!sel) return null; const pg = pages[sel.pi]; return pg ? pg.items.find(i => i.id === sel.id) || null : null; };
function renderAll() { pages.forEach((_, i) => renderItems(i)); }
function renderItems(pi) {
  const pg = pages[pi], r = rt[pg.uid]; if (!r) return;
  r.ov.innerHTML = '';
  for (const it of pg.items) { const e = buildItemEl(it); r.ov.appendChild(e); if (it.type === 'text') fitText(it, e); }
  if (sel && sel.pi === pi) { const it = getSel(); if (it) decorate(it); }
}
function gfxFor(it) {
  const svg = document.createElementNS(NS, 'svg'); svg.setAttribute('class', 'gfx');
  svg.setAttribute('width', it.w); svg.setAttribute('height', it.h); svg.setAttribute('viewBox', `0 0 ${it.w} ${it.h}`);
  for (const pr of prims(it)) {
    const d = 'M' + pr.pts.map(p => p[0].toFixed(2) + ' ' + p[1].toFixed(2)).join('L') + (pr.closed ? 'Z' : '');
    const p = document.createElementNS(NS, 'path'); p.setAttribute('d', d);
    p.setAttribute('fill', pr.fill || 'none');
    if (pr.stroke) { p.setAttribute('stroke', pr.stroke); p.setAttribute('stroke-width', pr.sw); p.setAttribute('stroke-linejoin', 'round'); p.setAttribute('stroke-linecap', pr.cap === 'round' ? 'round' : 'butt'); if (pr.dash) p.setAttribute('stroke-dasharray', pr.dash.join(' ')); }
    svg.appendChild(p);
    if (it.type !== 'text') {
      const hp = document.createElementNS(NS, 'path'); hp.setAttribute('d', d); hp.setAttribute('fill', 'transparent'); hp.setAttribute('stroke', 'transparent');
      hp.setAttribute('stroke-width', Math.max(pr.sw || 0, 12)); hp.setAttribute('class', 'hit' + (pr.fill ? ' all' : '')); svg.appendChild(hp);
    }
  }
  return svg;
}
function applyBox(it, e) {
  e.style.left = it.x + 'px'; e.style.top = it.y + 'px'; e.style.width = it.w + 'px';
  e.style.height = it.type === 'text' ? 'auto' : it.h + 'px';
  e.style.transform = it.rot ? `rotate(${it.rot}deg)` : '';
}
const PLAIN = (() => { const d = document.createElement('div'); try { d.contentEditable = 'plaintext-only'; return d.contentEditable === 'plaintext-only'; } catch (e) { return false; } })();
function styleTxt(t, it) {
  t.style.fontFamily = FONT_CSS[it.ff || 'sans']; t.style.fontSize = it.fs + 'px'; t.style.color = it.color || '#111827';
  t.style.fontWeight = it.bold ? '700' : '400'; t.style.fontStyle = it.italic ? 'italic' : 'normal';
  t.style.textDecoration = it.ul ? 'underline' : 'none'; t.style.textAlign = it.align || 'left';
}
function buildItemEl(it) {
  const e = mk('div', 'it it-' + it.type); e.dataset.id = it.id; applyBox(it, e);
  e.style.opacity = it.op == null ? 1 : it.op;
  if (it.type === 'image') {
    const im = new Image(); im.alt = ''; im.draggable = false; const a = assets[it.imgId]; if (a) { im.src = a.url; ensureHit(a); } e.appendChild(im);
  } else {
    e.appendChild(gfxFor(it));
    if (it.type === 'text') { const t = mk('div', 'txt'); t.textContent = it.text; styleTxt(t, it); e.appendChild(t); }
  }
  return e;
}
function updateGfx(it, e) { const old = e.querySelector('.gfx'); const n = gfxFor(it); if (old) old.replaceWith(n); else e.prepend(n); }
function fitText(it, e) {
  e = e || isEl(it.id); if (!e) return;
  const t = e.querySelector('.txt'); if (!t) return;
  const h = Math.max(Math.ceil(t.offsetHeight), Math.ceil(it.fs * LH + 2 * PAD));
  if (Math.abs(h - it.h) > 0.5) { it.h = h; updateGfx(it, e); }
}
function refreshItem(it) {
  const old = isEl(it.id); if (!old) return;
  const n = buildItemEl(it); old.replaceWith(n);
  if (it.type === 'text') fitText(it, n);
  if (sel && sel.id === it.id) decorate(it);
}
function decorate(it) {
  const e = isEl(it.id); if (!e) return;
  e.classList.add('sel'); e.querySelectorAll('.hdl').forEach(n => n.remove());
  const dirs = it.type === 'text' ? ['e', 'w'] : ['nw', 'n', 'ne', 'e', 'se', 's', 'sw', 'w'];
  for (const d of dirs.concat('rot')) { const h = mk('i', 'hdl h-' + d); h.dataset.h = d; e.appendChild(h); }
}
function select(pi, id) {
  document.querySelectorAll('.it.sel').forEach(n => { n.classList.remove('sel'); n.querySelectorAll('.hdl').forEach(h => h.remove()); });
  sel = id ? { pi, id } : null;
  const it = getSel(); if (it) decorate(it);
  renderProps();
}

/* ================= Interacción ================= */
const pageIndexOf = (pageEl) => pages.findIndex(p => rt[p.uid] && rt[p.uid].page === pageEl);
function ptAt(ev, pg) { const r = rt[pg.uid].page.getBoundingClientRect(); return { x: (ev.clientX - r.left) / zoom, y: (ev.clientY - r.top) / zoom }; }
const ptOf = (ev, pi) => ptAt(ev, pages[pi]);
function trackDrag(e, onMove, onUp) {
  const id = e.pointerId;
  const mv = ev => { if (ev.pointerId === id) onMove(ev); };
  const up = ev => { if (ev.pointerId !== id) return; window.removeEventListener('pointermove', mv); window.removeEventListener('pointerup', up); window.removeEventListener('pointercancel', up); onUp(ev); };
  window.addEventListener('pointermove', mv); window.addEventListener('pointerup', up); window.addEventListener('pointercancel', up);
}
function hitsItem(it, ev, pi) {
  if (it.type !== 'image') return true;
  const a = assets[it.imgId]; if (!a || !a.hit) return true;
  const p = ptOf(ev, pi), cx = it.x + it.w / 2, cy = it.y + it.h / 2, th = -(it.rot || 0) * Math.PI / 180, dx = p.x - cx, dy = p.y - cy;
  const lx = dx * Math.cos(th) - dy * Math.sin(th) + it.w / 2, ly = dx * Math.sin(th) + dy * Math.cos(th) + it.h / 2;
  const u = lx / it.w, v = ly / it.h; if (u < -0.02 || v < -0.02 || u > 1.02 || v > 1.02) return false;
  const H = a.hit, r = Math.ceil((7 / zoom) * H.w / it.w), cxm = Math.round(u * (H.w - 1)), cym = Math.round(v * (H.h - 1));
  for (let yy = Math.max(0, cym - r); yy <= Math.min(H.h - 1, cym + r); yy++) for (let xx = Math.max(0, cxm - r); xx <= Math.min(H.w - 1, cxm + r); xx++) if (H.a[yy * H.w + xx] > 30) return true;
  return false;
}
function pickItem(e, pi) {
  const pg = pages[pi], seen = new Set();
  for (const el of document.elementsFromPoint(e.clientX, e.clientY)) {
    const c = el.closest && el.closest('.it'); if (!c || seen.has(c)) continue; seen.add(c);
    const it = pg.items.find(i => i.id === c.dataset.id); if (it && hitsItem(it, e, pi)) return it;
  }
  return null;
}
function onDown(e) {
  if (e.pointerType === 'mouse' && e.button !== 0) return;
  if (e.target.closest('.txt[contenteditable="true"],.txt[contenteditable="plaintext-only"]')) return;
  const hdl = e.target.closest('.hdl'), pageEl = e.target.closest('.page');
  const pi = pageEl ? pageIndexOf(pageEl) : -1;
  const hit = pi >= 0 ? pickItem(e, pi) : null;
  if (editing && !(hit && editing.id === hit.id)) endEdit();
  if (pi < 0) { if (tool === 'select' && !e.target.closest('.it')) select(null); return; }
  const pg = pages[pi];
  if (hdl && sel) { const it = getSel(); if (it) { startHandle(e, pi, it, hdl.dataset.h); return; } }
  if (tool === 'select') { if (hit) startMove(e, pi, hit); else select(null); return; }
  if (tool === 'text' && hit && hit.type === 'text') { select(pi, hit.id); startEdit(hit); e.preventDefault(); return; }
  e.preventDefault();
  startCreate(e, pi, pg);
}
function startMove(e, pi, it) {
  e.preventDefault();
  const was = sel && sel.id === it.id; if (!was) select(pi, it.id);
  const el = isEl(it.id), p0 = ptOf(e, pi), ox = it.x, oy = it.y, pg = pages[pi]; let moved = false;
  trackDrag(e, ev => {
    const p = ptOf(ev, pi), dx = p.x - p0.x, dy = p.y - p0.y;
    if (!moved && Math.hypot(dx, dy) * zoom < 4) return;
    if (!moved) { moved = true; pushHist(); }
    it.x = clamp(ox + dx, -it.w / 2, pg.w - it.w / 2); it.y = clamp(oy + dy, -it.h / 2, pg.h - it.h / 2);
    if (el) { el.style.left = it.x + 'px'; el.style.top = it.y + 'px'; }
  }, () => { if (!moved && was && it.type === 'text') startEdit(it); });
}
function startHandle(e, pi, it, dir) {
  e.preventDefault();
  const el = isEl(it.id), st = { x: it.x, y: it.y, w: it.w, h: it.h };
  const cx0 = it.x + it.w / 2, cy0 = it.y + it.h / 2, th = (it.rot || 0) * Math.PI / 180, c = Math.cos(th), s = Math.sin(th);
  const p0 = ptOf(e, pi); let pushed = false;
  trackDrag(e, ev => {
    const p = ptOf(ev, pi);
    if (!pushed) { pushHist(); pushed = true; }
    if (dir === 'rot') {
      let a = Math.atan2(p.y - cy0, p.x - cx0) * 180 / Math.PI + 90;
      if (ev.shiftKey) a = Math.round(a / 15) * 15; else { const sn = Math.round(a / 45) * 45; if (Math.abs(a - sn) < 3) a = sn; }
      it.rot = Math.round((((a % 360) + 360) % 360) * 10) / 10; applyBox(it, el); return;
    }
    const dx = p.x - p0.x, dy = p.y - p0.y, ldx = dx * c + dy * s, ldy = -dx * s + dy * c;
    const sx = dir.includes('e') ? 1 : dir.includes('w') ? -1 : 0, sy = dir.includes('s') ? 1 : dir.includes('n') ? -1 : 0;
    let w = st.w + sx * ldx, h = st.h + sy * ldy; const min = it.type === 'text' ? 30 : 6;
    if ((it.type === 'image' || ev.shiftKey) && sx && sy) { const ar = st.w / st.h, k = Math.max(w / st.w, h / st.h); w = st.w * k; h = w / ar; }
    w = Math.max(min, w); h = Math.max(min, h);
    if (!sx) w = st.w; if (!sy || it.type === 'text') h = st.h;
    const dw = w - st.w, dh = h - st.h, lcx = sx * dw / 2, lcy = sy * dh / 2;
    const ncx = cx0 + lcx * c - lcy * s, ncy = cy0 + lcx * s + lcy * c;
    it.w = w; it.h = h; it.x = ncx - w / 2; it.y = ncy - h / 2;
    applyBox(it, el);
    if (it.type === 'text') fitText(it, el); else if (it.type !== 'image') updateGfx(it, el);
    else updateGfx(it, el);
  }, () => {});
}

/* ---- creación ---- */
function newItem(key, x, y, w, h) {
  const K = KINDS[key], d = D[K.dk];
  const it = { id: uid(), type: K.type, dk: K.dk, x, y, w, h, rot: 0, ...JSON.parse(JSON.stringify(d)) };
  if (K.shape) it.shape = K.shape;
  if (K.arrow) it.arrow = true;
  return it;
}
function addItem(pi, it, editNow) {
  pushHist();
  pages[pi].items.push(it);
  const r = rt[pages[pi].uid], e = buildItemEl(it); r.ov.appendChild(e);
  if (it.type === 'text') fitText(it, e);
  select(pi, it.id);
  if (editNow) startEdit(it, true);
}
function afterCreate() { if (STICKY.has(tool)) select(null); else setTool('select'); }
function startCreate(e, pi, pg) {
  const t = tool, p0 = ptOf(e, pi), r = rt[pg.uid];
  if (t === 'sign') { if (toolArg) placeSignature(pi, p0, toolArg); return; }
  if (t === 'check' || t === 'cross') {
    const it = newItem(t, p0.x - 14, p0.y - 14, 28, 28);
    it.subs = t === 'check' ? [[[0.14, 0.55], [0.4, 0.82], [0.88, 0.2]]] : [[[0.18, 0.18], [0.82, 0.82]], [[0.82, 0.18], [0.18, 0.82]]];
    addItem(pi, it); afterCreate(); return;
  }
  if (t === 'date') {
    const it = newItem('date', p0.x - 40, p0.y - 10, 100, 24);
    it.text = new Date().toLocaleDateString('es-MX', { day: '2-digit', month: '2-digit', year: 'numeric' }); it.fs = 12;
    addItem(pi, it); afterCreate(); return;
  }
  if (t === 'fountain' || t === 'ballpoint' || t === 'pencil') { startInk(e, pi, pg, t); return; }
  if (t === 'hlfree') {
    const pts = [p0]; const svg = document.createElementNS(NS, 'svg'); svg.setAttribute('class', 'ghostsvg');
    const path = document.createElementNS(NS, 'path'); const d = D[t];
    path.setAttribute('fill', 'none'); path.setAttribute('stroke', d.stroke); path.setAttribute('stroke-width', d.sw); path.setAttribute('stroke-linecap', 'round'); path.setAttribute('stroke-linejoin', 'round'); path.setAttribute('opacity', d.op);
    svg.appendChild(path); r.ov.appendChild(svg);
    const draw = () => path.setAttribute('d', 'M' + pts.map(q => q.x.toFixed(1) + ' ' + q.y.toFixed(1)).join('L') + (pts.length === 1 ? 'l0.01 0' : ''));
    draw();
    trackDrag(e, ev => { const evs = ev.getCoalescedEvents ? ev.getCoalescedEvents() : [ev]; for (const x of (evs.length ? evs : [ev])) { const q = ptOf(x, pi), l = pts[pts.length - 1]; if (Math.hypot(q.x - l.x, q.y - l.y) > 0.5) pts.push(q); } draw(); },
      () => {
        svg.remove();
        let P = pts; if (P.length < 2) P = [pts[0], { x: pts[0].x + 0.1, y: pts[0].y }];
        P = chaikin(P);
        let x0 = Math.min(...P.map(q => q.x)), x1 = Math.max(...P.map(q => q.x)), y0 = Math.min(...P.map(q => q.y)), y1 = Math.max(...P.map(q => q.y));
        if (x1 - x0 < 6) { const m = (x0 + x1) / 2; x0 = m - 3; x1 = m + 3; } if (y1 - y0 < 6) { const m = (y0 + y1) / 2; y0 = m - 3; y1 = m + 3; }
        const it = newItem(t, x0, y0, x1 - x0, y1 - y0);
        it.subs = [P.map(q => [(q.x - x0) / (x1 - x0), (q.y - y0) / (y1 - y0)])];
        addItem(pi, it); afterCreate();
      });
    return;
  }
  if (t === 'line' || t === 'arrow') {
    const svg = document.createElementNS(NS, 'svg'); svg.setAttribute('class', 'ghostsvg');
    const ln = document.createElementNS(NS, 'line'); ln.setAttribute('stroke', D.line.stroke); ln.setAttribute('stroke-width', D.line.sw); ln.setAttribute('stroke-linecap', 'round');
    svg.appendChild(ln); r.ov.appendChild(svg);
    let p1 = p0;
    const upd = () => { ln.setAttribute('x1', p0.x); ln.setAttribute('y1', p0.y); ln.setAttribute('x2', p1.x); ln.setAttribute('y2', p1.y); }; upd();
    trackDrag(e, ev => {
      p1 = ptOf(ev, pi);
      if (ev.shiftKey) { const a = Math.round(Math.atan2(p1.y - p0.y, p1.x - p0.x) / (Math.PI / 12)) * (Math.PI / 12), d = Math.hypot(p1.x - p0.x, p1.y - p0.y); p1 = { x: p0.x + Math.cos(a) * d, y: p0.y + Math.sin(a) * d }; }
      upd();
    }, () => {
      svg.remove();
      if (Math.hypot(p1.x - p0.x, p1.y - p0.y) < 6) p1 = { x: p0.x + 120, y: p0.y };
      let x0 = Math.min(p0.x, p1.x), x1 = Math.max(p0.x, p1.x), y0 = Math.min(p0.y, p1.y), y1 = Math.max(p0.y, p1.y);
      if (x1 - x0 < 8) { const m = (x0 + x1) / 2; x0 = m - 4; x1 = m + 4; } if (y1 - y0 < 8) { const m = (y0 + y1) / 2; y0 = m - 4; y1 = m + 4; }
      const it = newItem(t, x0, y0, x1 - x0, y1 - y0);
      it.subs = [[[(p0.x - x0) / (x1 - x0), (p0.y - y0) / (y1 - y0)], [(p1.x - x0) / (x1 - x0), (p1.y - y0) / (y1 - y0)]]];
      addItem(pi, it); afterCreate();
    });
    return;
  }
  // herramientas de caja: texto, formas, resaltar, tapar
  const g = mk('div', 'ghost'); r.ov.appendChild(g); let p1 = p0;
  const upd = () => { g.style.left = Math.min(p0.x, p1.x) + 'px'; g.style.top = Math.min(p0.y, p1.y) + 'px'; g.style.width = Math.abs(p1.x - p0.x) + 'px'; g.style.height = Math.abs(p1.y - p0.y) + 'px'; }; upd();
  trackDrag(e, ev => { p1 = ptOf(ev, pi); if (ev.shiftKey && t !== 'text') { const s = Math.max(Math.abs(p1.x - p0.x), Math.abs(p1.y - p0.y)); p1 = { x: p0.x + Math.sign(p1.x - p0.x || 1) * s, y: p0.y + Math.sign(p1.y - p0.y || 1) * s }; } upd(); }, () => {
    g.remove();
    let x = Math.min(p0.x, p1.x), y = Math.min(p0.y, p1.y), w = Math.abs(p1.x - p0.x), h = Math.abs(p1.y - p0.y);
    const click = w < 8 && h < 8;
    if (t === 'text') { if (click) { w = 220; x = p0.x - 6; y = p0.y - 10; } else w = Math.max(w, 40); h = D.text.fs * LH + 2 * PAD; }
    else if (click) { w = t === 'hl' ? 160 : 120; h = t === 'hl' ? 18 : (t === 'tapar' ? 24 : 80); x = p0.x - w / 2; y = p0.y - h / 2; }
    const it = newItem(t, x, y, Math.max(w, 6), Math.max(h, 6));
    if (t === 'text') it.text = '';
    addItem(pi, it, t === 'text'); if (t !== 'text') afterCreate();
  });
}
function chaikin(P) {
  if (P.length < 3) return P;
  const o = [P[0]];
  for (let i = 0; i < P.length - 1; i++) {
    const a = P[i], b = P[i + 1];
    o.push({ x: a.x * 0.75 + b.x * 0.25, y: a.y * 0.75 + b.y * 0.25 }, { x: a.x * 0.25 + b.x * 0.75, y: a.y * 0.25 + b.y * 0.75 });
  }
  o.push(P[P.length - 1]); return o;
}

/* ---- plumas y lápices: el trazo se pinta en un PNG transparente y se inserta como imagen ---- */
function makeInkAsset(ink) {
  const S = Math.min(4, 4096 / Math.max(ink.bw, ink.bh)), c = document.createElement('canvas');
  c.width = Math.max(1, Math.ceil(ink.bw * S)); c.height = Math.max(1, Math.ceil(ink.bh * S));
  const x = c.getContext('2d'); x.setTransform(S, 0, 0, S, -ink.bx * S, -ink.by * S);
  paintStrokes(x, ink.strokes, ink.pen, ink.color, ink.sw, ink.vs);
  return { url: c.toDataURL('image/png'), ink, hit: buildHit(c) };
}
function buildHit(c) {
  const k = Math.min(1, 220 / Math.max(c.width, c.height)), w = Math.max(1, Math.round(c.width * k)), h = Math.max(1, Math.round(c.height * k));
  const m = document.createElement('canvas'); m.width = w; m.height = h; const x = m.getContext('2d', { willReadFrequently: true }); x.drawImage(c, 0, 0, w, h);
  const d = x.getImageData(0, 0, w, h).data, a = new Uint8Array(w * h); for (let i = 0; i < a.length; i++) a[i] = d[i * 4 + 3];
  return { w, h, a };
}
function ensureHit(a) {
  if (!a || a.hit || a.hitLoading) return; a.hitLoading = true;
  const im = new Image(); im.onload = () => { try { const c = document.createElement('canvas'); c.width = im.naturalWidth; c.height = im.naturalHeight; c.getContext('2d').drawImage(im, 0, 0); a.hit = buildHit(c); } catch (e) {} };
  im.src = a.url;
}
function startInk(e, pi, pg, t) {
  const r = rt[pg.uid], d = D[t], cv = document.createElement('canvas'); cv.className = 'ghostsvg';
  const S = clamp(zoom * Math.min(window.devicePixelRatio || 1, 2), 1, 3); cv.width = Math.ceil(pg.w * S); cv.height = Math.ceil(pg.h * S);
  r.ov.appendChild(cv); const x = cv.getContext('2d');
  const mkp = (ev) => { const q = ptOf(ev, pi); return { x: q.x, y: q.y, t: ev.timeStamp || performance.now(), p: ev.pressure, pen: ev.pointerType === 'pen' }; };
  const pts = [mkp(e)];
  const redraw = () => { x.setTransform(1, 0, 0, 1, 0, 0); x.clearRect(0, 0, cv.width, cv.height); x.setTransform(S, 0, 0, S, 0, 0); paintStrokes(x, [{ pts }], t, d.stroke, d.sw, zoom); cv.style.opacity = d.op; };
  redraw();
  trackDrag(e, ev => {
    const evs = ev.getCoalescedEvents ? ev.getCoalescedEvents() : [ev];
    for (const q of (evs.length ? evs : [ev])) { const p = mkp(q), l = pts[pts.length - 1]; if (Math.hypot(p.x - l.x, p.y - l.y) > 0.4) pts.push(p); }
    redraw();
  }, () => { cv.remove(); finishInk(pi, t, pts); });
}
function finishInk(pi, t, pts) {
  const d = D[t], m = 14; let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9;
  for (const p of pts) { x0 = Math.min(x0, p.x); x1 = Math.max(x1, p.x); y0 = Math.min(y0, p.y); y1 = Math.max(y1, p.y); }
  const ink = { pen: t, color: d.stroke, sw: d.sw, vs: zoom, strokes: [{ pts }], bx: x0 - m, by: y0 - m, bw: x1 - x0 + 2 * m, bh: y1 - y0 + 2 * m };
  const id = 'ink-' + uid(); assets[id] = makeInkAsset(ink);
  addItem(pi, { id: uid(), type: 'image', dk: t, imgId: id, x: ink.bx, y: ink.by, w: ink.bw, h: ink.bh, rot: 0, op: d.op });
  afterCreate();
}
const isInk = (it) => !!(it && it.type === 'image' && assets[it.imgId] && assets[it.imgId].ink);
const inkPending = {};
const curInk = (it) => (inkPending[it.id] && inkPending[it.id].ink) || assets[it.imgId].ink;
function inkSet(it, key, val) {
  const base = curInk(it), ink = { ...base, [key]: val }, rec = inkPending[it.id] || (inkPending[it.id] = {});
  rec.ink = ink; clearTimeout(rec.t);
  rec.t = setTimeout(() => { delete inkPending[it.id]; const id = 'ink-' + uid(); assets[id] = makeInkAsset(ink); it.imgId = id; refreshItem(it); }, 70);
}

/* ---- edición de texto ---- */
let editing = null;
function startEdit(it, isNew) {
  if (editing && editing.id === it.id) return;
  endEdit();
  const e = isEl(it.id); if (!e) return; const t = e.querySelector('.txt'); if (!t) return;
  e.classList.add('editing'); t.contentEditable = PLAIN ? 'plaintext-only' : 'true';
  if (!PLAIN) t.addEventListener('paste', pasteTxt);
  const before = isNew ? null : snap();
  editing = { id: it.id, it, t, e, before, orig: it.text, isNew: !!isNew };
  t.addEventListener('input', onTxtInput); t.addEventListener('blur', endEdit); t.addEventListener('keydown', onTxtKey);
  t.focus();
  const rg = document.createRange(); rg.selectNodeContents(t); if (!isNew) { const s = getSelection(); s.removeAllRanges(); s.addRange(rg); } else { rg.collapse(false); const s = getSelection(); s.removeAllRanges(); s.addRange(rg); }
}
function pasteTxt(ev) { ev.preventDefault(); const tx = (ev.clipboardData || window.clipboardData).getData('text'); document.execCommand('insertText', false, tx); }
function onTxtInput() { if (!editing) return; editing.it.text = editing.t.innerText.replace(/\n$/, ''); fitText(editing.it, editing.e); }
function onTxtKey(ev) { if (ev.key === 'Escape') { ev.preventDefault(); ev.stopPropagation(); endEdit(); } }
function endEdit() {
  if (!editing) return;
  const { it, t, e, before, orig } = editing; editing = null;
  t.removeEventListener('input', onTxtInput); t.removeEventListener('blur', endEdit); t.removeEventListener('keydown', onTxtKey); t.removeEventListener('paste', pasteTxt);
  t.contentEditable = 'false'; t.removeAttribute('contenteditable'); e.classList.remove('editing');
  it.text = t.innerText.replace(/\n$/, '');
  const pi = pages.findIndex(p => p.items.includes(it));
  if (it.text.trim() === '' && pi >= 0) {
    pages[pi].items = pages[pi].items.filter(x => x !== it); e.remove(); if (sel && sel.id === it.id) sel = null; renderProps();
    if (before) { hist.undo.push(before); hist.redo.length = 0; histBtns(); }
    return;
  }
  if (it.text !== orig) { if (before) { hist.undo.push(before); hist.redo.length = 0; } dirty = true; histBtns(); }
  fitText(it, e);
}

/* ---- acciones sobre el objeto ---- */
function delSel() { const it = getSel(); if (!it) return; endEdit(); pushHist(); pages[sel.pi].items = pages[sel.pi].items.filter(x => x !== it); const e = isEl(it.id); if (e) e.remove(); select(null); }
function dupSel() { const it = getSel(); if (!it) return; endEdit(); const c = JSON.parse(JSON.stringify(it)); c.id = uid(); c.x += 14; c.y += 14; const pi = sel.pi; pushHist(); pages[pi].items.push(c); rt[pages[pi].uid].ov.appendChild(buildItemEl(c)); if (c.type === 'text') fitText(c); select(pi, c.id); }
function zSel(dir) { const it = getSel(); if (!it) return; const arr = pages[sel.pi].items, i = arr.indexOf(it), j = dir > 0 ? arr.length - 1 : 0; if (i === j) return; pushHist(); arr.splice(i, 1); dir > 0 ? arr.push(it) : arr.unshift(it); renderItems(sel.pi); }
function copySel() { const it = getSel(); if (it) { clip = JSON.parse(JSON.stringify(it)); toast('Copiado'); } }
function pasteClip() { if (!clip) return; const pi = sel ? sel.pi : curPage, c = JSON.parse(JSON.stringify(clip)); c.id = uid(); c.x += 16; c.y += 16; clip.x += 16; clip.y += 16; pushHist(); pages[pi].items.push(c); rt[pages[pi].uid].ov.appendChild(buildItemEl(c)); if (c.type === 'text') fitText(c); select(pi, c.id); }
function nudge(dx, dy) { const it = getSel(); if (!it) return; pushHist(); it.x += dx; it.y += dy; const e = isEl(it.id); if (e) { e.style.left = it.x + 'px'; e.style.top = it.y + 'px'; } }

document.addEventListener('keydown', e => {
  if (!/^(edit|sign)$/.test(document.body.dataset.view || '')) return;
  if (!$('#sigModal').hidden || !$('#confirmModal').hidden) { if (e.key === 'Escape') { if (!$('#sigModal').hidden) closeSigDialog(); } return; }
  const typing = editing || /^(INPUT|SELECT|TEXTAREA)$/.test(document.activeElement.tagName);
  const mod = e.ctrlKey || e.metaKey;
  if (mod && e.key.toLowerCase() === 'z') { if (typing && editing) return; e.preventDefault(); e.shiftKey ? redo() : undo(); return; }
  if (mod && e.key.toLowerCase() === 'y') { if (typing) return; e.preventDefault(); redo(); return; }
  if (typing) return;
  if (e.key === 'Escape') { closePop(); if (tool !== 'select') setTool('select'); else select(null); return; }
  if (!sel) { if (mod && e.key.toLowerCase() === 'v') { e.preventDefault(); pasteClip(); } return; }
  if (e.key === 'Delete' || e.key === 'Backspace') { e.preventDefault(); delSel(); }
  else if (mod && e.key.toLowerCase() === 'd') { e.preventDefault(); dupSel(); }
  else if (mod && e.key.toLowerCase() === 'c') { e.preventDefault(); copySel(); }
  else if (mod && e.key.toLowerCase() === 'v') { e.preventDefault(); pasteClip(); }
  else if (e.key === 'Enter') { const it = getSel(); if (it && it.type === 'text') { e.preventDefault(); startEdit(it); } }
  else if (e.key.startsWith('Arrow')) { e.preventDefault(); const k = e.shiftKey ? 10 : 1; nudge(e.key === 'ArrowLeft' ? -k : e.key === 'ArrowRight' ? k : 0, e.key === 'ArrowUp' ? -k : e.key === 'ArrowDown' ? k : 0); }
});

/* ================= Barra de propiedades ================= */
const toolKey = () => (KINDS[tool] ? KINDS[tool].dk : null);
function applyProp(prop, val, first) {
  const it = getSel();
  if (it) {
    if (first) pushHist();
    if (isInk(it) && (prop === 'stroke' || prop === 'sw')) { const pen = curInk(it).pen; if (D[pen]) D[pen][prop] = val; inkSet(it, prop === 'stroke' ? 'color' : 'sw', val); return; }
    it[prop] = val; if (D[it.dk]) D[it.dk][prop] = val;
    if (prop === 'op') { const e = isEl(it.id); if (e) e.style.opacity = val; } else refreshItem(it);
  } else { const k = toolKey(); if (k) D[k][prop] = val; }
}
function setProp(prop, val) { applyProp(prop, val, true); renderProps(); }
function grp(label, ...ctl) { const g = mk('div', 'pg'); g.appendChild(mk('label', '', label)); const c = mk('div', 'ctl'); c.append(...ctl); g.appendChild(c); return g; }
function colorField(label, obj, prop, allowNone) {
  const b = mk('button', 'swatch'); b.type = 'button'; b.dataset.popbtn = '1'; b.title = label; b.setAttribute('aria-label', label);
  const i = mk('i', obj[prop] ? '' : 'none'); if (obj[prop]) i.style.background = obj[prop]; b.appendChild(i);
  b.addEventListener('click', () => openPop(b, pop => {
    const pal = mk('div', 'pal');
    for (const c of PALETTE) { const x = mk('button'); x.type = 'button'; x.style.background = c; x.title = c; x.addEventListener('click', () => { closePop(); setProp(prop, c); }); pal.appendChild(x); }
    pop.appendChild(pal);
    const foot = mk('div', 'popfoot'); const ci = mk('input'); ci.type = 'color'; ci.value = /^#[0-9a-f]{6}$/i.test(obj[prop] || '') ? obj[prop] : '#2236c9'; ci.setAttribute('aria-label', 'Color personalizado');
    ci.addEventListener('change', () => { closePop(); setProp(prop, ci.value); }); foot.appendChild(ci); foot.appendChild(mk('span', '', 'Personalizado'));
    if (allowNone) { const n = mk('button', 'btn sm', 'Sin color'); n.type = 'button'; n.style.marginLeft = 'auto'; n.addEventListener('click', () => { closePop(); setProp(prop, null); }); foot.appendChild(n); }
    pop.appendChild(foot);
  }));
  return grp(label, b);
}
function numField(label, obj, prop, min, max, step, scale = 1) {
  const i = mk('input', 'num'); i.type = 'number'; i.min = min; i.max = max; i.step = step; i.value = Math.round((obj[prop] || 0) * scale * 100) / 100; i.setAttribute('aria-label', label);
  i.addEventListener('change', () => { let v = parseFloat(i.value); if (isNaN(v)) return; v = clamp(v, min, max) / scale; setProp(prop, v); });
  return grp(label, i);
}
/* Barra deslizante con el valor siempre visible (y editable). */
function rangeField(label, obj, prop, min, max, step, scale = 1, unit = '') {
  const dec = step < 1 ? 1 : 0, fmt = (v) => String(Math.round(v * 10 ** dec) / 10 ** dec);
  const r = mk('input'); r.type = 'range'; r.min = min; r.max = max; r.step = step; r.setAttribute('aria-label', label);
  const n = mk('input', 'num sm'); n.type = 'number'; n.min = min; n.max = max; n.step = step; n.setAttribute('aria-label', label + ' (valor)');
  const cur = clamp((obj[prop] || 0) * scale, min, max); r.value = cur; n.value = fmt(cur);
  let pushed = false;
  const go = (v) => { v = clamp(v, min, max); r.value = v; n.value = fmt(v); applyProp(prop, v / scale, !pushed); pushed = true; };
  r.addEventListener('input', () => go(parseFloat(r.value)));
  r.addEventListener('change', () => { pushed = false; });
  n.addEventListener('change', () => { const v = parseFloat(n.value); if (isNaN(v)) { n.value = fmt(cur); return; } pushed = false; go(v); pushed = false; });
  const box = mk('div', 'rb'); box.append(r, n, mk('span', 'u', unit));
  return grp(label, box);
}
function selField(label, obj, prop, opts) {
  const s = mk('select', 'sel2'); s.setAttribute('aria-label', label);
  for (const [v, n] of opts) { const o = mk('option', '', n); o.value = v; if (String(obj[prop]) === v) o.selected = true; s.appendChild(o); }
  s.addEventListener('change', () => setProp(prop, s.value)); return grp(label, s);
}
function tgl(obj, prop, ic, title) {
  const b = mk('button', 'tgl' + (obj[prop] ? ' on' : ''), icon(ic, 18)); b.type = 'button'; b.title = title; b.setAttribute('aria-pressed', !!obj[prop]); b.setAttribute('aria-label', title);
  b.addEventListener('click', () => setProp(prop, !obj[prop])); return b;
}
function renderProps() {
  const bar = $('#propbar'); bar.innerHTML = '';
  const it = getSel(), key = it ? it.dk : toolKey();
  const kind = it ? (isInk(it) ? 'ink' : it.type) : (KINDS[tool] ? KINDS[tool].type : null);
  if (!kind) { bar.appendChild(mk('span', 'hintline', 'Elige una herramienta o toca un objeto para cambiar sus colores, tamaño y estilo.')); return; }
  let o = it || D[key];
  if (kind === 'ink' && it) { const ink = curInk(it); o = { stroke: ink.color, sw: ink.sw, op: it.op }; }
  const dashOpts = [['solid', 'Sólido'], ['dashed', 'Guiones'], ['dotted', 'Puntos']];
  if (kind === 'text') {
    bar.append(selField('Fuente', o, 'ff', [['sans', 'Sans (Helvetica)'], ['serif', 'Serif (Times)'], ['mono', 'Mono (Courier)']]),
      numField('Tamaño', o, 'fs', 6, 120, 1),
      grp('Estilo', tgl(o, 'bold', 'bold', 'Negrita'), tgl(o, 'italic', 'italic', 'Cursiva'), tgl(o, 'ul', 'underline', 'Subrayado')),
      grp('Alineación', ...['left', 'center', 'right'].map(a => { const b = mk('button', 'tgl' + (o.align === a ? ' on' : ''), icon('align' + a, 18)); b.type = 'button'; b.title = 'Alinear ' + a; b.setAttribute('aria-label', 'Alinear ' + a); b.addEventListener('click', () => setProp('align', a)); return b; })),
      colorField('Color', o, 'color', false), mk('div', 'sep'),
      colorField('Fondo', o, 'fill', true), colorField('Borde', o, 'stroke', false), rangeField('Grosor borde', o, 'sw', 0, 12, 0.5, 1, 'pt'),
      rangeField('Opacidad', o, 'op', 10, 100, 5, 100, '%'));
  } else if (kind === 'shape') {
    bar.append(colorField('Relleno', o, 'fill', true), colorField('Contorno', o, 'stroke', true), rangeField('Grosor', o, 'sw', 0, 30, 0.5, 1, 'pt'),
      selField('Trazo', o, 'dash', dashOpts));
    if ((it ? it.shape : KINDS[tool].shape) === 'rect') bar.append(rangeField('Esquinas', o, 'radius', 0, 60, 1, 1, 'pt'));
    bar.append(rangeField('Opacidad', o, 'op', 5, 100, 5, 100, '%'));
  } else if (kind === 'path') {
    bar.append(colorField('Color', o, 'stroke', false), rangeField('Grosor', o, 'sw', 0.5, 40, 0.5, 1, 'pt'), selField('Trazo', o, 'dash', dashOpts), rangeField('Opacidad', o, 'op', 5, 100, 5, 100, '%'));
  } else if (kind === 'ink') {
    const pen = it ? curInk(it).pen : tool, [mn, mx, st] = PEN_RANGE[pen];
    bar.append(colorField('Color', o, 'stroke', false), rangeField('Grosor', o, 'sw', mn, mx, st, 1, 'pt'), rangeField('Opacidad', o, 'op', 10, 100, 5, 100, '%'));
  } else if (kind === 'image') {
    bar.append(rangeField('Opacidad', o, 'op', 10, 100, 5, 100, '%'));
  }
  if (it) {
    bar.append(mk('div', 'sep'));
    const act = (ic, t, fn, cls) => { const b = mk('button', 'ibtn' + (cls ? ' ' + cls : ''), icon(ic, 19)); b.type = 'button'; b.title = t; b.setAttribute('aria-label', t); b.addEventListener('click', fn); return b; };
    bar.append(grp('Objeto', act('front', 'Traer al frente', () => zSel(1)), act('back', 'Enviar al fondo', () => zSel(-1)), act('copy', 'Duplicar (Ctrl+D)', dupSel), act('trash', 'Eliminar (Supr)', delSel)));
  }
}

/* ================= Imágenes ================= */
function fileToCanvasImage(file, maxDim) {
  return new Promise((res, rej) => {
    const url = URL.createObjectURL(file), im = new Image();
    im.onload = () => {
      const k = Math.min(1, maxDim / Math.max(im.naturalWidth, im.naturalHeight)), c = document.createElement('canvas');
      c.width = Math.max(1, Math.round(im.naturalWidth * k)); c.height = Math.max(1, Math.round(im.naturalHeight * k));
      c.getContext('2d').drawImage(im, 0, 0, c.width, c.height); URL.revokeObjectURL(url); res(c);
    };
    im.onerror = () => { URL.revokeObjectURL(url); rej(new Error('No se pudo leer la imagen')); };
    im.src = url;
  });
}
async function insertImageFile(file) {
  try {
    const c = await fileToCanvasImage(file, 2400);
    const jpeg = /jpe?g/i.test(file.type); const url = c.toDataURL(jpeg ? 'image/jpeg' : 'image/png', 0.9);
    const id = 'img-' + uid(); assets[id] = { url };
    const pi = curPage, pg = pages[pi], w = Math.min(pg.w * 0.5, c.width * 0.75), h = w * c.height / c.width;
    const vis = visibleCenter(pi);
    const it = { id: uid(), type: 'image', dk: 'img', imgId: id, x: vis.x - w / 2, y: vis.y - h / 2, w, h, rot: 0, op: 1 };
    addItem(pi, it); setTool('select'); select(pi, it.id);
  } catch (e) { toast('No se pudo insertar la imagen'); }
}
function visibleCenter(pi) {
  const pg = pages[pi], r = rt[pg.uid].page.getBoundingClientRect(), s = $('#scroller').getBoundingClientRect();
  const top = Math.max(r.top, s.top), bot = Math.min(r.bottom, s.bottom);
  const cy = bot > top ? (top + bot) / 2 : r.top + r.height / 2;
  return { x: pg.w / 2, y: clamp((cy - r.top) / zoom, 40, pg.h - 40) };
}

/* ================= Plumas y lápices: trazo realista ================= */
const INK = { black: '#0c0e14', blue: '#1a2fa6' };
const NIB = -0.62; // ángulo de la plumilla (rad)
const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
/* Convierte los puntos del puntero en una línea densa con ancho variable según pluma, velocidad y presión. */
function denseStroke(stroke, pen, w, vs = 1) {
  const raw = stroke.pts, n = raw.length; if (!n) return [];
  const k = pen === 'fountain' ? w / 3.2 : w;
  const dotW = pen === 'fountain' ? 3.4 * k : pen === 'ballpoint' ? w * 1.15 : w;
  if (n < 3 && dist(raw[0], raw[n - 1]) < Math.max(0.5, w * 0.4)) return [{ x: raw[0].x, y: raw[0].y, w: dotW }];
  const P = raw.map((p, i) => (i === 0 || i === n - 1) ? { ...p } : { ...p, x: (raw[i - 1].x + 2 * p.x + raw[i + 1].x) / 4, y: (raw[i - 1].y + 2 * p.y + raw[i + 1].y) / 4 });
  const W = []; let v = 0;
  for (let i = 0; i < n; i++) {
    if (i > 0) { const dt = Math.max(1, P[i].t - P[i - 1].t); v = v * 0.7 + (dist(P[i], P[i - 1]) / dt) * 0.3; }
    const f = 1 - clamp(v * vs / 2.4, 0, 1);
    let wd = pen === 'fountain' ? (1.3 + 2.9 * f) * k : pen === 'ballpoint' ? w * (0.9 + 0.2 * f) : w * (0.82 + 0.3 * f);
    if (P[i].pen && P[i].p > 0) wd *= 0.55 + 0.9 * P[i].p;
    W.push(wd);
  }
  if (n > 1) W[0] = W[1];
  for (let i = 1; i < n; i++) W[i] = W[i - 1] * 0.55 + W[i] * 0.45;
  for (let i = n - 2; i >= 0; i--) W[i] = W[i + 1] * 0.55 + W[i] * 0.45;
  const step = Math.max(0.25, Math.min(0.6, w * 0.25)), out = [];
  for (let i = 0; i < n - 1; i++) {
    const p0 = P[Math.max(0, i - 1)], p1 = P[i], p2 = P[i + 1], p3 = P[Math.min(n - 1, i + 2)];
    const steps = Math.max(1, Math.ceil(dist(p1, p2) / step));
    for (let s = 0; s < steps; s++) {
      const t = s / steps, t2 = t * t, t3 = t2 * t;
      const x = 0.5 * (2 * p1.x + (-p0.x + p2.x) * t + (2 * p0.x - 5 * p1.x + 4 * p2.x - p3.x) * t2 + (-p0.x + 3 * p1.x - 3 * p2.x + p3.x) * t3);
      const y = 0.5 * (2 * p1.y + (-p0.y + p2.y) * t + (2 * p0.y - 5 * p1.y + 4 * p2.y - p3.y) * t2 + (-p0.y + 3 * p1.y - 3 * p2.y + p3.y) * t3);
      out.push({ x, y, w: W[i] + (W[i + 1] - W[i]) * t });
    }
  }
  out.push({ x: P[n - 1].x, y: P[n - 1].y, w: W[n - 1] });
  const tp = pen === 'fountain' ? { a: 8 * k, am: 0.55, b: 16 * k, bm: 0.3 } : pen === 'ballpoint' ? { a: 2 * w, am: 0.8, b: 4 * w, bm: 0.55 } : { a: 3 * w, am: 0.45, b: 5 * w, bm: 0.35 };
  let L = 0; const cum = [0]; for (let i = 1; i < out.length; i++) { L += dist(out[i], out[i - 1]); cum.push(L); }
  for (let i = 0; i < out.length; i++) out[i].w *= Math.min(1, tp.am + (1 - tp.am) * cum[i] / tp.a) * Math.min(1, tp.bm + (1 - tp.bm) * (L - cum[i]) / tp.b);
  return out;
}
function rng32(seed) { let a = seed >>> 0; return () => { a = (a + 0x6D2B79F5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
function paintStrokes(ctx, strokes, pen, color, w, vs = 1) {
  ctx.save(); ctx.fillStyle = color; const rnd = rng32(12345);
  for (const s of strokes) {
    const D2 = denseStroke(s, pen, w, vs); if (!D2.length) continue;
    if (pen === 'fountain') {
      ctx.beginPath();
      for (const d of D2) { const rx = d.w * 0.62, ry = d.w * 0.3; ctx.moveTo(d.x + rx * Math.cos(NIB), d.y + rx * Math.sin(NIB)); ctx.ellipse(d.x, d.y, rx, ry, NIB, 0, Math.PI * 2); }
      ctx.fill();
    } else if (pen === 'ballpoint') {
      ctx.beginPath();
      for (const d of D2) { const r = d.w / 2; ctx.moveTo(d.x + r, d.y); ctx.arc(d.x, d.y, r, 0, Math.PI * 2); }
      ctx.fill();
    } else { // lápiz de grafito: cuerpo translúcido y grano
      ctx.globalAlpha = 0.17; ctx.beginPath();
      for (const d of D2) { const r = d.w * 0.5; ctx.moveTo(d.x + r, d.y); ctx.arc(d.x, d.y, r, 0, Math.PI * 2); }
      ctx.fill();
      const A = new Path2D(), B = new Path2D();
      for (const d of D2) for (let j = 0; j < 4; j++) {
        const rr = Math.sqrt(rnd()) * d.w * 0.55, an = rnd() * Math.PI * 2, q = rnd(), r = d.w * (0.09 + rnd() * 0.13);
        if (q < 0.18) continue; const px = d.x + Math.cos(an) * rr, py = d.y + Math.sin(an) * rr, P = q > 0.82 ? B : A;
        P.moveTo(px + r, py); P.arc(px, py, r, 0, Math.PI * 2);
      }
      ctx.globalAlpha = 0.4; ctx.fill(A); ctx.globalAlpha = 0.8; ctx.fill(B);
    }
  }
  ctx.restore();
}
function inkToCanvas(strokes, color, pen, w, S = 3) {
  let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9;
  for (const s of strokes) for (const d of denseStroke(s, pen, w)) { const r = d.w * 0.7 + 1; x0 = Math.min(x0, d.x - r); y0 = Math.min(y0, d.y - r); x1 = Math.max(x1, d.x + r); y1 = Math.max(y1, d.y + r); }
  if (x1 < x0) return null;
  x0 -= 3; y0 -= 3; x1 += 3; y1 += 3;
  const c = document.createElement('canvas'); c.width = Math.ceil((x1 - x0) * S); c.height = Math.ceil((y1 - y0) * S);
  const x = c.getContext('2d'); x.setTransform(S, 0, 0, S, -x0 * S, -y0 * S); paintStrokes(x, strokes, pen, color, w);
  return { canvas: c, w: x1 - x0, h: y1 - y0 };
}
function cropAlpha(c, pad = 4) {
  const x = c.getContext('2d'), d = x.getImageData(0, 0, c.width, c.height).data; let x0 = c.width, y0 = c.height, x1 = 0, y1 = 0;
  for (let y = 0; y < c.height; y++) for (let xx = 0; xx < c.width; xx++) if (d[(y * c.width + xx) * 4 + 3] > 16) { if (xx < x0) x0 = xx; if (xx > x1) x1 = xx; if (y < y0) y0 = y; if (y > y1) y1 = y; }
  if (x1 < x0) return null;
  x0 = Math.max(0, x0 - pad); y0 = Math.max(0, y0 - pad); x1 = Math.min(c.width - 1, x1 + pad); y1 = Math.min(c.height - 1, y1 + pad);
  const o = document.createElement('canvas'); o.width = x1 - x0 + 1; o.height = y1 - y0 + 1; o.getContext('2d').drawImage(c, x0, y0, o.width, o.height, 0, 0, o.width, o.height); return o;
}
const sig = { tab: 'draw', ink: 'black', pen: 'fountain', strokes: [], cur: null, font: 0, upImg: null };
const sigW = () => { const k = parseFloat($('#inkThick').value) || 1; return sig.pen === 'ballpoint' ? 2.6 * k : 3.2 * k; };
const SIG_FONTS = ['Mr Dafoe', 'Mrs Saint Delafield', 'Herr Von Muellerhoff', 'Homemade Apple'];
function padRender() {
  const c = $('#pad'), x = c.getContext('2d'); x.setTransform(1, 0, 0, 1, 0, 0); x.clearRect(0, 0, c.width, c.height);
  x.setTransform(2, 0, 0, 2, 0, 0); paintStrokes(x, sig.strokes, sig.pen, INK[sig.ink], sigW());
}
function padPt(e, ev) { const r = $('#pad').getBoundingClientRect(); return { x: (ev.clientX - r.left) * 640 / r.width, y: (ev.clientY - r.top) * 240 / r.height, t: ev.timeStamp || performance.now(), p: ev.pressure, pen: ev.pointerType === 'pen' }; }
function initPad() {
  const c = $('#pad');
  c.addEventListener('pointerdown', e => {
    e.preventDefault(); c.setPointerCapture(e.pointerId);
    sig.cur = { pts: [padPt(e, e)] }; sig.strokes.push(sig.cur); padRender();
  });
  c.addEventListener('pointermove', e => {
    if (!sig.cur) return;
    const evs = e.getCoalescedEvents ? e.getCoalescedEvents() : [e];
    for (const ev of (evs.length ? evs : [e])) { const p = padPt(e, ev), l = sig.cur.pts[sig.cur.pts.length - 1]; if (dist(p, l) > 0.8) sig.cur.pts.push(p); }
    padRender();
  });
  const end = () => { sig.cur = null; };
  c.addEventListener('pointerup', end); c.addEventListener('pointercancel', end);
  $('#padClear').addEventListener('click', () => { sig.strokes = []; padRender(); });
  $('#inkThick').addEventListener('input', padRender);
}
function typedCanvas() {
  const name = $('#typeName').value.trim(); if (!name) return null;
  const f = SIG_FONTS[sig.font], size = 110, c = document.createElement('canvas'), x = c.getContext('2d');
  x.font = `${size}px "${f}"`; const m = x.measureText(name);
  c.width = Math.ceil(m.width + 80); c.height = Math.ceil(size * 2); x.font = `${size}px "${f}"`; x.fillStyle = INK[sig.ink]; x.textBaseline = 'alphabetic'; x.fillText(name, 40, size * 1.3);
  return cropAlpha(c, 6);
}
function renderTypePrev() {
  const out = typedCanvas(), pv = $('#typePrev');
  if (!out) { pv.width = 300; pv.height = 60; const x = pv.getContext('2d'); x.clearRect(0, 0, 300, 60); x.fillStyle = '#9aa'; x.font = '16px sans-serif'; x.fillText('Tu firma escrita aparecerá aquí', 20, 36); return; }
  pv.width = out.width; pv.height = out.height; pv.getContext('2d').drawImage(out, 0, 0);
}
function buildFontList() {
  const fl = $('#fontList'); fl.innerHTML = '';
  SIG_FONTS.forEach((f, i) => { const b = mk('button', i === sig.font ? 'on' : ''); b.type = 'button'; b.style.fontFamily = `"${f}",cursive`; b.textContent = $('#typeName').value.trim() || 'Tu nombre'; b.addEventListener('click', () => { sig.font = i; buildFontList(); renderTypePrev(); }); fl.appendChild(b); });
}
async function loadFonts() { try { await Promise.all(SIG_FONTS.map(f => document.fonts.load(`40px "${f}"`, 'Abc'))); } catch (e) {} }
function uploadCanvas() {
  if (!sig.upImg) return null;
  const im = sig.upImg, k = Math.min(1, 900 / im.width), c = document.createElement('canvas'); c.width = Math.round(im.width * k); c.height = Math.round(im.height * k);
  const x = c.getContext('2d', { willReadFrequently: true }); x.drawImage(im.canvas || im, 0, 0, c.width, c.height);
  const id = x.getImageData(0, 0, c.width, c.height), d = id.data, [r, g, b] = hexToRgb(INK[sig.ink]);
  for (let i = 0; i < d.length; i += 4) { const L = 0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2], a = clamp((225 - L) / 105, 0, 1) * (d[i + 3] / 255); d[i] = r; d[i + 1] = g; d[i + 2] = b; d[i + 3] = Math.round(a * 255); }
  x.putImageData(id, 0, 0); return cropAlpha(c, 6);
}
const hexToRgb = (h) => { const n = parseInt(h.slice(1), 16); return [n >> 16 & 255, n >> 8 & 255, n & 255]; };
function renderUpPrev() {
  const out = uploadCanvas(), pv = $('#upPrev');
  if (!out) { pv.width = 300; pv.height = 60; const x = pv.getContext('2d'); x.clearRect(0, 0, 300, 60); x.fillStyle = '#9aa'; x.font = '16px sans-serif'; x.fillText('Elige una imagen para ver el resultado', 20, 36); return; }
  pv.width = out.width; pv.height = out.height; pv.getContext('2d').drawImage(out, 0, 0);
}
function openSigDialog() {
  sig.strokes = []; sig.cur = null; sig.upImg = null; $('#typeName').value = ''; $('#sigFile').value = '';
  setSigTab('draw'); setInk(sig.ink); buildFontList(); renderTypePrev(); renderUpPrev(); padRender();
  $('#sigModal').hidden = false; loadFonts().then(() => { renderTypePrev(); buildFontList(); });
}
function closeSigDialog() { $('#sigModal').hidden = true; }
function setSigTab(t) {
  sig.tab = t; document.querySelectorAll('.tabs button').forEach(b => b.classList.toggle('on', b.dataset.tab === t));
  document.querySelectorAll('#sigModal [data-pane]').forEach(p => p.hidden = p.dataset.pane !== t);
}
function setInk(k) {
  sig.ink = k; document.querySelectorAll('.ink[data-ink]').forEach(b => { const on = b.dataset.ink === k; b.classList.toggle('on', on); b.setAttribute('aria-checked', on); });
  padRender(); renderTypePrev(); renderUpPrev();
}
function shrinkTo(canvas, maxChars) {
  let url = canvas.toDataURL('image/png'), c = canvas, tries = 0;
  while (url.length > maxChars && tries < 4) { const n = document.createElement('canvas'); n.width = Math.round(c.width * 0.75); n.height = Math.round(c.height * 0.75); n.getContext('2d').drawImage(c, 0, 0, n.width, n.height); c = n; url = c.toDataURL('image/png'); tries++; }
  return { url, w: c.width, h: c.height };
}
async function confirmSig() {
  let canvas = null;
  if (sig.tab === 'draw') { const r = inkToCanvas(sig.strokes, INK[sig.ink], sig.pen, sigW(), 3); canvas = r && r.canvas; }
  else if (sig.tab === 'type') canvas = typedCanvas();
  else canvas = uploadCanvas();
  if (!canvas) { toast(sig.tab === 'draw' ? 'Dibuja tu firma primero' : sig.tab === 'type' ? 'Escribe tu nombre primero' : 'Sube una imagen primero'); return; }
  const out = shrinkTo(canvas, 200000), s = { id: uid(), url: out.url, w: out.w, h: out.h, t: Date.now() };
  closeSigDialog();
  if ($('#sigSave').checked) { sigs.unshift(s); sigs = sigs.slice(0, 12); await persistSig(s); renderSigs(); toast('Firma guardada para futuros documentos'); }
  else { sigs.unshift({ ...s, temp: true }); renderSigs(); }
  armSign(s.id);
}
function armSign(id) { const s = sigs.find(x => x.id === id); if (!s) return; assets['sig-' + id] = { url: s.url }; setTool('sign', id); }
function placeSignature(pi, p, id) {
  const s = sigs.find(x => x.id === id); if (!s) return;
  assets['sig-' + id] = { url: s.url };
  const pg = pages[pi], w = Math.min(190, pg.w * 0.4), h = w * s.h / s.w;
  const it = { id: uid(), type: 'image', dk: 'img', imgId: 'sig-' + id, sig: true, x: clamp(p.x - w / 2, -w / 2, pg.w - w / 2), y: clamp(p.y - h / 2, -h / 2, pg.h - h / 2), w, h, rot: 0, op: 1 };
  addItem(pi, it); setTool('select'); select(pi, it.id); toast('Firma colocada. Arrástrala o cambia su tamaño.');
}
function renderSigs() {
  const l = $('#sigList'); l.innerHTML = '';
  if (!sigs.length) { l.appendChild(mk('div', 'sigempty', 'Aún no tienes firmas. Crea una una sola vez y la tendrás lista en cualquier documento.')); return; }
  for (const s of sigs) {
    const c = mk('div', 'sigcard' + (tool === 'sign' && toolArg === s.id ? ' armed' : '')); c.dataset.id = s.id; c.draggable = true; c.title = 'Clic para colocar, o arrastra a la página';
    const im = new Image(); im.alt = 'Firma guardada'; im.src = s.url; c.appendChild(im);
    const d = mk('button', 'del', icon('x', 14)); d.type = 'button'; d.title = 'Quitar esta firma'; d.setAttribute('aria-label', 'Quitar esta firma');
    d.addEventListener('click', async ev => { ev.stopPropagation(); sigs = sigs.filter(x => x.id !== s.id); await removeSig(s.id); if (toolArg === s.id) setTool('select'); renderSigs(); });
    c.appendChild(d);
    c.addEventListener('click', () => { armSign(s.id); if (window.innerWidth <= 900) $('#panel').classList.remove('open'); });
    c.addEventListener('dragstart', ev => { ev.dataTransfer.setData('text/x-pluma-sig', s.id); assets['sig-' + s.id] = { url: s.url }; ev.dataTransfer.effectAllowed = 'copy'; });
    l.appendChild(c);
  }
}

/* ---- persistencia de firmas (db privada del usuario, con respaldo local) ---- */
const LS_KEY = 'pluma.sigs.v1';
let store = null;
async function initStore() {
  try { const raw = localStorage.getItem(LS_KEY); if (raw) { sigs = JSON.parse(raw); renderSigs(); } } catch (e) {}
  try {
    if (typeof claude === 'undefined' || !claude.use) return;
    const [db, user] = await Promise.all([claude.use('db'), claude.use('user')]);
    if (!db || !user) return;
    const id = await user.id(); if (!id) return;
    store = db.collection('data/users/' + id);
    const snap = await store.get(); const remote = [];
    snap.docs.forEach(d => { const v = d.data(); if (v && v.url) remote.push({ id: d.id, url: v.url, w: v.w, h: v.h, t: v.t || 0 }); });
    const map = new Map(sigs.map(s => [s.id, s])); remote.forEach(s => map.set(s.id, s));
    sigs = [...map.values()].sort((a, b) => b.t - a.t).slice(0, 12); renderSigs();
    for (const s of sigs) if (!remote.find(r => r.id === s.id) && !s.temp) store.doc(s.id).set({ url: s.url, w: s.w, h: s.h, t: s.t }).catch(() => {});
  } catch (e) { store = null; }
}
async function persistSig(s) {
  try { localStorage.setItem(LS_KEY, JSON.stringify(sigs.filter(x => !x.temp))); } catch (e) {}
  if (store) { try { await store.doc(s.id).set({ url: s.url, w: s.w, h: s.h, t: s.t }); } catch (e) {} }
}
async function removeSig(id) {
  try { localStorage.setItem(LS_KEY, JSON.stringify(sigs.filter(x => !x.temp))); } catch (e) {}
  if (store) { try { await store.doc(id).delete(); } catch (e) {} }
}

/* ================= Abrir PDF ================= */
let workerMode = 'blob';
function setupWorker() { workerMode = 'shared'; return;
  try {
    const blob = new Blob(['importScripts("' + PDFJS_WORKER + '");'], { type: 'text/javascript' });
    pdfjsLib.GlobalWorkerOptions.workerPort = new Worker(URL.createObjectURL(blob)); workerMode = 'blob';
  } catch (e) { pdfjsLib.GlobalWorkerOptions.workerPort = null; pdfjsLib.GlobalWorkerOptions.workerSrc = PDFJS_WORKER; workerMode = 'fake'; }
}
async function openWithPdfjs(bytes) {
  const attempt = () => pdfjsLib.getDocument({ data: bytes.slice(), isEvalSupported: false }).promise;
  if (workerMode === 'blob') {
    try { return await Promise.race([attempt(), new Promise((_, rej) => setTimeout(() => rej(new Error('timeout')), 9000))]); }
    catch (e) { if (e && e.name === 'PasswordException') throw e; pdfjsLib.GlobalWorkerOptions.workerPort = null; pdfjsLib.GlobalWorkerOptions.workerSrc = PDFJS_WORKER; workerMode = 'fake'; }
  }
  return attempt();
}
async function loadPdf(bytes, name) {
  $('#loading').hidden = false; $('#loading').textContent = 'Abriendo documento…';
  try {
    const doc = await openWithPdfjs(bytes);
    const list = [];
    for (let i = 1; i <= doc.numPages; i++) {
      const p = await doc.getPage(i), vp = p.getViewport({ scale: 1 });
      list.push({ uid: uid(), src: i - 1, w: vp.width, h: vp.height, view: p.view.slice(), rot: ((p.rotate % 360) + 360) % 360, items: [] });
    }
    if (pdfDoc) { try { pdfDoc.destroy(); } catch (e) {} }
    pdfDoc = doc; srcBytes = bytes; pages = list; fileName = name; sel = null; hist.undo = []; hist.redo = []; dirty = false; histBtns();
    $('#fname').textContent = name; document.title = name + ' · Pluma PDF';
    buildPages(); fitWidth(); $('#scroller').scrollTop = 0; renderProps();
    $('#btnOpen').classList.add('done'); $('#loading').hidden = true;
  } catch (e) {
    $('#loading').hidden = true;
    toast(e && e.name === 'PasswordException' ? 'Este PDF está protegido con contraseña' : 'No se pudo abrir el PDF. ¿Está dañado?', 4200);
  }
}
async function openFile(file) {
  if (!file) return;
  if (!/pdf$/i.test(file.type) && !/\.pdf$/i.test(file.name)) { if (/^image\//.test(file.type) && pages.length) insertImageFile(file); else toast('Elige un archivo PDF'); return; }
  if (dirty && !(await askConfirm('Hay cambios sin exportar', 'Si abres otro PDF perderás lo que has añadido a este documento.', 'Abrir otro PDF'))) return;
  loadPdf(new Uint8Array(await file.arrayBuffer()), file.name);
}
function syncEmpty() {
  const empty = !pages.length; document.body.classList.toggle('empty', empty);
  $('#btnExport').disabled = empty || busy;
  if (empty) { sel = null; $('#fname').textContent = ''; document.title = 'Pluma PDF'; }
}

/* ================= Exportar ================= */
async function getDownloads() { try { return (typeof claude !== 'undefined' && claude.use) ? await claude.use('downloads') : null; } catch (e) { return null; } }
async function exportPdf() {
  if (busy) return; if (!pages.length) { toast('Abre un PDF primero'); return; } endEdit(); busy = true;
  const btn = $('#btnExport'), lbl = $('#exportLbl'); btn.disabled = true; lbl.textContent = 'Generando…';
  try {
    const { bytes, sanitized } = await buildPdf(PDFLib, { pages, assets, srcBytes });
    const name = fileName.replace(/\.pdf$/i, '') + '-firmado.pdf';
    const dl = await getDownloads();
    if (dl) {
      try { await dl.save({ filename: name, data: bytes }); dirty = false; toast(sanitized ? 'PDF guardado. Algunos caracteres no compatibles se cambiaron por “?”' : 'PDF guardado con todos tus cambios', 3600); }
      catch (e) { if (e && e.code === 'declined') toast('Descarga cancelada'); else throw e; }
    } else if (window.Suite && Suite.util && Suite.util.esIOS && Suite.util.esIOS()) {
      // KTMEX: en iPhone/iPad, hoja de compartir en lugar de descarga (si no, el sistema se recarga y Pluma se cierra).
      busy = false; btn.disabled = !pages.length; lbl.textContent = 'Exportar PDF';
      if (await Suite.util.save(name, bytes)) { dirty = false; if (sanitized) toast('Algunos caracteres no compatibles se cambiaron por “?”', 3600); }
      return;
    } else {
      const url = URL.createObjectURL(new Blob([bytes], { type: 'application/pdf' })), a = document.createElement('a'); a.href = url; a.download = name; document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(url), 5000);
      dirty = false; toast('Descarga iniciada');
    }
  } catch (e) { console.error(e); toast('No se pudo exportar: ' + (e && e.message ? e.message : 'error desconocido'), 5000); }
  busy = false; btn.disabled = !pages.length; lbl.textContent = 'Exportar PDF';
}

/* ================= Páginas: añadir / eliminar ================= */
function addBlankPage() {
  if (!pages.length) { toast('Abre un PDF primero'); return; }
  endEdit(); const base = pages[curPage]; pushHist();
  pages.splice(curPage + 1, 0, { uid: uid(), src: null, w: base.w, h: base.h, view: [0, 0, base.w, base.h], rot: 0, items: [] });
  sel = null; buildPages(); goPage(curPage + 1);
}
async function delPage() {
  if (!pages.length) { toast('Abre un PDF primero'); return; }
  if (pages.length < 2) { toast('El documento necesita al menos una página'); return; }
  if (!(await askConfirm('Eliminar la página ' + (curPage + 1), 'Se quitará del documento exportado junto con lo que hayas añadido en ella. Puedes deshacerlo con Ctrl+Z.', 'Eliminar'))) return;
  endEdit(); pushHist(); pages.splice(curPage, 1); sel = null; buildPages(); goPage(Math.min(curPage, pages.length - 1));
}

/* ================= Arranque ================= */
function init() {
  document.querySelectorAll('[data-ic]').forEach(n => { n.innerHTML = icon(n.dataset.ic, 18); });
  $('#btnHome').innerHTML = icon('home', 20); $('#btnHome').onclick = async () => { if (dirty && !(await askConfirm('Hay cambios sin exportar', 'Si vuelves al inicio perderás lo que has añadido a este documento.', 'Volver al inicio'))) return; dirty = false; window.Suite.go('inicio'); };
  $('#btnUndo').innerHTML = icon('undo', 19); $('#btnRedo').innerHTML = icon('redo', 19); $('#btnPanel').innerHTML = icon('panel', 19);
  $('#zOut').innerHTML = icon('minus', 18); $('#zIn').innerHTML = icon('plus', 18); $('#pgPrev').innerHTML = icon('prev', 18); $('#pgNext').innerHTML = icon('next', 18);
  buildTools(); renderProps(); renderSigs(); histBtns(); initPad();
  const sc = $('#scroller');
  sc.addEventListener('pointerdown', onDown);
  sc.addEventListener('dblclick', e => { const it = e.target.closest('.it-text'); if (it) { const pi = pageIndexOf(it.closest('.page')), o = pages[pi].items.find(x => x.id === it.dataset.id); if (o) { select(pi, o.id); startEdit(o); } } });
  let raf = 0; sc.addEventListener('scroll', () => { cancelAnimationFrame(raf); raf = requestAnimationFrame(updateNav); }, { passive: true });
  sc.addEventListener('wheel', e => { if (e.ctrlKey || e.metaKey) { e.preventDefault(); setZoom(zoom * Math.exp(-e.deltaY * 0.0022)); } }, { passive: false });
  $('#zIn').onclick = () => setZoom(zoom * 1.15); $('#zOut').onclick = () => setZoom(zoom / 1.15); $('#zFit').onclick = fitWidth;
  $('#pgPrev').onclick = () => goPage(curPage - 1); $('#pgNext').onclick = () => goPage(curPage + 1);
  $('#pgNum').addEventListener('change', e => goPage((parseInt(e.target.value, 10) || 1) - 1));
  $('#btnUndo').onclick = undo; $('#btnRedo').onclick = redo;
  $('#btnOpen').onclick = () => $('#pdfIn').click(); $('#pdfIn').onchange = e => { openFile(e.target.files[0]); e.target.value = ''; };
  $('#imgIn').onchange = e => { const f = e.target.files[0]; e.target.value = ''; if (f && pages.length) insertImageFile(f); };
  $('#btnExport').onclick = exportPdf;
  $('#btnNewSig').onclick = openSigDialog; $('#btnAddPage').onclick = addBlankPage; $('#btnDelPage').onclick = delPage;
  $('#btnPanel').onclick = () => $('#panel').classList.toggle('open');
  $('#sigCancel').onclick = closeSigDialog; $('#sigOk').onclick = confirmSig;
  $('#sigModal').addEventListener('pointerdown', e => { if (e.target === $('#sigModal')) closeSigDialog(); });
  document.querySelectorAll('.tabs button').forEach(b => b.onclick = () => { setSigTab(b.dataset.tab); if (b.dataset.tab === 'type') { renderTypePrev(); $('#typeName').focus(); } });
  document.querySelectorAll('.ink[data-ink]').forEach(b => b.onclick = () => setInk(b.dataset.ink));
  document.querySelectorAll('.ink[data-pen]').forEach(b => b.onclick = () => { sig.pen = b.dataset.pen; document.querySelectorAll('.ink[data-pen]').forEach(x => { const on = x === b; x.classList.toggle('on', on); x.setAttribute('aria-checked', on); }); padRender(); });
  $('#typeName').addEventListener('input', () => { buildFontList(); renderTypePrev(); });
  $('#sigFile').addEventListener('change', async e => { const f = e.target.files[0]; if (!f) return; try { sig.upImg = await fileToCanvasImage(f, 1600); renderUpPrev(); } catch (er) { toast('No se pudo leer la imagen'); } });
  // arrastrar y soltar un PDF
  let dragN = 0; const act = () => /^(edit|sign)$/.test(document.body.dataset.view || '');
  window.addEventListener('dragenter', e => { if (act() && e.dataTransfer && [...e.dataTransfer.types].includes('Files')) { dragN++; $('#dropveil').hidden = false; } });
  window.addEventListener('dragleave', () => { dragN = Math.max(0, dragN - 1); if (!dragN) $('#dropveil').hidden = true; });
  window.addEventListener('dragover', e => { if (act() && e.dataTransfer && [...e.dataTransfer.types].includes('Files')) e.preventDefault(); });
  window.addEventListener('drop', e => { if (!act()) return; dragN = 0; $('#dropveil').hidden = true; const f = e.dataTransfer && e.dataTransfer.files && e.dataTransfer.files[0]; if (f) { e.preventDefault(); openFile(f); } });
  window.addEventListener('beforeunload', e => { if (dirty) { e.preventDefault(); e.returnValue = ''; } });
  window.addEventListener('resize', () => { updateNav(); });
  initStore();
  if (typeof pdfjsLib === 'undefined' || typeof PDFLib === 'undefined') { $('#loading').textContent = 'No se pudieron cargar las librerías de PDF. Revisa tu conexión y recarga.'; return; }
  setupWorker();
  $('#loading').hidden = true; syncEmpty();
}
window.PlumaApp = {
  openBytes: (bytes, name) => loadPdf(bytes, name),
  hasDoc: () => pages.length > 0,
  sign: () => onToolClick('sign'),
  refit: () => { if (pages.length) fitWidth(); updateNav(); },
  isDirty: () => dirty
};
init();
})();

'use strict';
/* Suite Pluma PDF: núcleo (enrutado, pantalla principal, marco de herramientas, utilidades compartidas). */
(() => {
const $ = (s, r = document) => r.querySelector(s);
function h(tag, props, ...kids) {
  const e = document.createElement(tag);
  if (props) for (const k in props) {
    const v = props[k]; if (v == null || v === false) continue;
    if (k === 'class') e.className = v;
    else if (k === 'text') e.textContent = v;
    else if (k === 'html') e.innerHTML = v; // solo contenido estático propio
    else if (k.startsWith('on')) e.addEventListener(k.slice(2), v);
    else if (k === 'style' && typeof v === 'object') Object.assign(e.style, v);
    else e.setAttribute(k, v === true ? '' : v);
  }
  for (const c of kids.flat(Infinity)) { if (c == null || c === false) continue; e.append(c.nodeType ? c : document.createTextNode(String(c))); }
  return e;
}
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const fmt = (n) => n < 1024 ? n + ' B' : n < 1048576 ? (n / 1024).toFixed(0) + ' KB' : (n / 1048576).toFixed(2) + ' MB';
const baseName = (n) => String(n || 'documento').replace(/\.[^.]+$/, '');
const norm = (s) => String(s).toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');
const sleep = (ms) => new Promise(r => setTimeout(r, ms));
const tick = () => new Promise(r => setTimeout(r, 0));

/* ---------- Iconos ---------- */
const G = {
  merge: '<path d="M4 4l6 6M10 5.5V10H5.5"/><path d="M20 20l-6-6M14 18.5V14h4.5"/>',
  split: '<path d="M11 11L4.5 4.5M4.5 9V4.5H9"/><path d="M13 13l6.5 6.5M15 19.5h4.5V15"/>',
  compress: '<path d="M4 9h5V4M20 9h-5V4M4 15h5v5M20 15h-5v5"/>',
  edit: '<path d="M4 20l1.2-4.2L16.5 4.5a1.6 1.6 0 012.3 0l.7.7a1.6 1.6 0 010 2.3L8.2 18.8z"/><path d="M14.5 6.5l3 3"/>',
  sign: '<path d="M3 20c3 0 4-5 6-5s1 4 3 4 3-6 5-6 2 3 4 3"/><path d="M14 4l4 4-7 7-4 1 1-4z"/>',
  watermark: '<path d="M12 3c3 4 6 6.5 6 10a6 6 0 01-12 0c0-3.5 3-6 6-10z"/>',
  rotate: '<path d="M20 12a8 8 0 11-3-6.2"/><path d="M20 4v5h-5"/>',
  html: '<path d="M8 8l-4 4 4 4M16 8l4 4-4 4M13.5 6l-3 12"/>',
  unlock: '<rect x="5" y="11" width="14" height="9" rx="2"/><path d="M8 11V8a4 4 0 017.6-1.7"/>',
  protect: '<path d="M12 3l7 3v5c0 5-3 8-7 10-4-2-7-5-7-10V6z"/><path d="M9.5 12l2 2 3.5-4"/>',
  organize: '<rect x="4" y="4" width="7" height="7" rx="1.5"/><rect x="13" y="4" width="7" height="7" rx="1.5"/><rect x="4" y="13" width="7" height="7" rx="1.5"/><rect x="13" y="13" width="7" height="7" rx="1.5"/>',
  pdfa: '<rect x="3" y="4" width="18" height="5" rx="1"/><path d="M5 9v10h14V9M10 13h4"/>',
  repair: '<path d="M14.5 6.5a4 4 0 00-5.2 5.2L4 17l3 3 5.3-5.3a4 4 0 005.2-5.2l-2.7 2.7-2.3-.6-.6-2.3z"/>',
  pagenums: '<path d="M9 4L7 20M17 4l-2 16M5 9h15M4 15h15"/>',
  scan: '<path d="M4 8V5a1 1 0 011-1h3M16 4h3a1 1 0 011 1v3M20 16v3a1 1 0 01-1 1h-3M8 20H5a1 1 0 01-1-1v-3"/><path d="M4 12h16"/>',
  ocr: '<path d="M4 8V5h3M17 5h3v3M20 16v3h-3M7 19H4v-3"/><path d="M8.5 16l2.5-7 2.5 7M9.3 14h3.4M16 9v7"/>',
  compare: '<rect x="3" y="5" width="8" height="14" rx="1.5"/><rect x="13" y="5" width="8" height="14" rx="1.5"/><path d="M6 10h2M6 13h2M16 10h2M16 13h2"/>',
  redact: '<rect x="4" y="4" width="16" height="16" rx="2"/><rect x="7" y="10" width="10" height="4" fill="currentColor"/>',
  crop: '<path d="M7 3v14h14M3 7h14v14"/>',
  forms: '<rect x="3" y="7" width="18" height="10" rx="2"/><path d="M7 12h6"/>',
  ai: '<path d="M12 3l1.8 5.2L19 10l-5.2 1.8L12 17l-1.8-5.2L5 10l5.2-1.8z"/><path d="M18 16l.8 2.2L21 19l-2.2.8L18 22l-.8-2.2L15 19l2.2-.8z"/>',
  translate: '<path d="M4 6h9M8.5 4v2M6 6c0 4 3 7 6.5 8M12 6c0 3-2.5 6.5-6.5 8"/><path d="M13 20l4-9 4 9M14.5 17h5"/>',
  image: '<rect x="3" y="5" width="18" height="14" rx="2"/><circle cx="9" cy="10" r="1.6"/><path d="M4 18l5-5 4 4 3-3 4 4"/>',
  upload: '<path d="M12 16V5M7.5 9.5L12 5l4.5 4.5M5 19h14"/>',
  back: '<path d="M15 6l-6 6 6 6"/>',
  search: '<circle cx="11" cy="11" r="6.5"/><path d="M16 16l4.5 4.5"/>',
  x: '<path d="M6 6l12 12M18 6L6 18"/>',
  up: '<path d="M6 14l6-6 6 6"/>', down: '<path d="M6 10l6 6 6-6"/>', left: '<path d="M14 6l-6 6 6 6"/>', right: '<path d="M10 6l6 6-6 6"/>',
  rotl: '<path d="M4 12a8 8 0 103-6.2"/><path d="M4 4v5h5"/>', rotr: '<path d="M20 12a8 8 0 11-3-6.2"/><path d="M20 4v5h-5"/>',
  trash: '<path d="M5 7h14M10 7V4h4v3M7 7l1 13h8l1-13M10 11v6M14 11v6"/>',
  copy: '<rect x="8" y="8" width="12" height="12" rx="2"/><path d="M16 8V6a2 2 0 00-2-2H6a2 2 0 00-2 2v8a2 2 0 002 2h2"/>',
  plus: '<path d="M12 5v14M5 12h14"/>', check: '<path d="M5 12.5l5 5L19 7"/>',
  download: '<path d="M12 4v11M7 11l5 5 5-5M5 20h14"/>',
  open: '<path d="M4 8V6a1 1 0 011-1h4l2 2h8a1 1 0 011 1v2"/><path d="M3 10h18l-2 9H5z"/>'
};
const svg = (n, s = 22, sw = 1.7) => `<svg width="${s}" height="${s}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="${sw}" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${G[n] || ''}</svg>`;
const ico = (n, s) => h('span', { html: svg(n, s), style: { display: 'inline-grid', placeItems: 'center' } });
const FMT = { W: 'DOC', P: 'PPT', X: 'XLS', JPG: 'JPG' };
function tileEl(t, small) {
  const cls = 'tile' + (t.pluma ? ' pl' : '') + (small ? ' sm' : '');
  if (t.from || t.to) {
    const l = FMT[t.from || t.to] || (t.from || t.to), fromFmt = !!t.from;
    return h('span', { class: cls + ' fmt' },
      h('b', { text: fromFmt ? 'PDF' : l }), h('em', { html: svg('right', small ? 10 : 12, 2.4) }), h('b', { text: fromFmt ? l : 'PDF' }));
  }
  return h('span', { class: cls, html: svg(t.g, small ? 20 : 26, 1.6) });
}

/* ---------- Registro y enrutado ---------- */
const S = window.Suite = { tools: [], byId: {}, register(t) { this.tools.push(t); this.byId[t.id] = t; } };
const views = { home: $('#view-home'), tool: $('#view-tool'), edit: $('#view-edit') };
let current = null, pendingPluma = null;
function showView(n) { for (const k in views) views[k].hidden = k !== n; }
S.go = (id) => { const want = id === 'inicio' ? 'inicio' : id; if (location.hash.slice(1) === want) route(); else location.hash = want; };
S.reopen = () => route(true);
S.openInPluma = (bytes, name, sign) => { pendingPluma = { bytes, name }; S.go(sign ? 'sign' : 'edit'); };
function route() {
  const id = location.hash.slice(1) || 'inicio', t = S.byId[id];
  if (current && current.cleanup) { try { current.cleanup(); } catch (e) {} }
  current = null;
  if (!t) { document.body.dataset.view = 'home'; showView('home'); return; }
  document.body.dataset.view = id;
  if (t.pluma) {
    showView('edit'); requestAnimationFrame(() => { if (window.PlumaApp) PlumaApp.refit(); });
    if (pendingPluma) { const p = pendingPluma; pendingPluma = null; PlumaApp.openBytes(p.bytes, p.name).then(() => { if (id === 'sign') PlumaApp.sign(); }); }
    else if (id === 'sign') { if (PlumaApp.hasDoc()) PlumaApp.sign(); else toast('Abre el PDF que quieres firmar con el botón verde'); }
    return;
  }
  showView('tool'); openTool(t);
}
window.addEventListener('hashchange', route);

/* ---------- Mensajes ---------- */
let toastT;
function toast(msg, ms = 3200) {
  const t = $('#stoast'); t.replaceChildren(h('span', { text: msg }), h('button', { class: 'tclose', type: 'button', 'aria-label': 'Cerrar', text: '×', onclick: () => { t.hidden = true; clearTimeout(toastT); } }));
  t.hidden = false; clearTimeout(toastT); toastT = setTimeout(() => t.hidden = true, Math.max(ms, 4500));
}
S.toast = toast;
function friendly(e) {
  const m = String((e && e.message) || e || '');
  if (e && e.name === 'PasswordException') return 'El PDF está protegido con contraseña. Usa «Desbloquear PDF» primero.';
  if (/encrypt/i.test(m)) return 'Este PDF está protegido. Desbloquéalo primero con «Desbloquear PDF».';
  if (/Invalid PDF|No PDF header|InvalidPDF|Failed to parse|trailer|xref/i.test(m) || (e && e.name === 'InvalidPDFException')) return 'El archivo no es un PDF válido o está dañado. Prueba con «Reparar PDF».';
  if (/cancelado/.test(m)) return 'Cancelado.';
  return m || 'Ocurrió un error inesperado.';
}
S.friendly = friendly;

/* ---------- Archivos y descargas ---------- */
let dlP = null;
const getDl = () => dlP || (dlP = (async () => { try { return (window.claude && claude.use) ? await claude.use('downloads') : null; } catch (e) { return null; } })());
const MIME = { pdf: 'application/pdf', jpg: 'image/jpeg', jpeg: 'image/jpeg', png: 'image/png', zip: 'application/zip', txt: 'text/plain', docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', pptx: 'application/vnd.openxmlformats-officedocument.presentationml.presentation', xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' };
const mimeOf = (n) => MIME[(String(n).split('.').pop() || '').toLowerCase()] || 'application/octet-stream';
async function toU8(d) { return d instanceof Blob ? new Uint8Array(await d.arrayBuffer()) : d instanceof ArrayBuffer ? new Uint8Array(d) : d; }
async function save(name, data) {
  const u8 = await toU8(data), dl = await getDl();
  if (dl) {
    try { await dl.save({ filename: name, data: u8 }); return true; }
    catch (e) { if (e && e.code === 'declined') return false; try { await dl.save({ filename: name, data: new Blob([u8], { type: mimeOf(name) }) }); return true; } catch (e2) { if (e2 && e2.code === 'declined') return false; toast('No se pudo guardar el archivo. Inténtalo de nuevo.'); return false; } }
  }
  if (esIOS()) { const r = await iosShare(name, u8); if (r !== null) return r; }
  const url = URL.createObjectURL(new Blob([u8], { type: mimeOf(name) })), a = h('a', { href: url, download: name }); document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(url), 8000); return true;
}
/* KTMEX: en iPhone/iPad la descarga con enlace abre el archivo fuera del sistema y, al regresar,
   el sistema se recarga y la suite se cierra. Ahí se usa la hoja de compartir («Guardar en Archivos»). */
function esIOS() { return /iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1); }
function iosShare(name, u8) {
  let file; try { file = new File([u8], name, { type: mimeOf(name) }); } catch (e) { return Promise.resolve(null); }
  if (!(navigator.share && navigator.canShare && navigator.canShare({ files: [file] }))) return Promise.resolve(null);
  return new Promise((res) => {
    const close = (v) => { veil.remove(); res(v); };
    const go = h('button', { class: 'btn primary', type: 'button', text: 'Guardar archivo', onclick: async () => {
      try { await navigator.share({ files: [file], title: name }); close(true); toast('Archivo listo'); }
      catch (e) { close(false); toast(e && e.name === 'AbortError' ? 'No se guardó: puedes volver a intentarlo' : 'No se pudo compartir: ' + ((e && e.message) || 'error')); }
    } });
    const veil = h('div', { class: 'ios-share', role: 'dialog', 'aria-modal': 'true' },
      h('div', { class: 'ios-share-box' },
        h('b', { text: 'Tu archivo está listo' }),
        h('p', { text: 'Toca «Guardar archivo» y elige «Guardar en Archivos» (o compártelo por correo o WhatsApp). La suite sigue abierta con tu trabajo.' }),
        h('div', { class: 'ios-share-acts' }, h('button', { class: 'btn', type: 'button', text: 'Cancelar', onclick: () => close(false) }), go)));
    document.body.appendChild(veil); setTimeout(() => go.focus(), 30);
  });
}
async function zipFiles(files) {
  const z = new JSZip(); for (const f of files) z.file(f.name, await toU8(f.data));
  return z.generateAsync({ type: 'uint8array', compression: 'DEFLATE', compressionOptions: { level: 3 } });
}
const readBytes = async (f) => new Uint8Array(await f.arrayBuffer());
const matches = (f, accept) => { if (!accept) return true; return accept.split(',').some(a => { a = a.trim().toLowerCase(); if (a.startsWith('.')) return f.name.toLowerCase().endsWith(a); if (a.endsWith('/*')) return (f.type || '').startsWith(a.slice(0, -1)); return (f.type || '').toLowerCase() === a; }); };

/* ---------- PDF: apertura, render, texto ---------- */
pdfjsLib.GlobalWorkerOptions.workerSrc = 'js/lib/pdf.worker.min.js';
function askPassword(name, wrong) {
  return new Promise(res => {
    const inp = h('input', { class: 'inp', type: 'password', placeholder: 'Contraseña', autocomplete: 'off' });
    const done = (v) => { m.remove(); res(v); };
    const m = h('div', { class: 'modal', role: 'dialog', 'aria-modal': 'true' }, h('div', { class: 'dlg', style: { width: 'min(440px,100%)' } },
      h('button', { class: 'dclose', type: 'button', 'aria-label': 'Cerrar', text: '×', onclick: () => done(null) }), h('h2', { text: 'PDF protegido' }), h('p', { text: (wrong ? 'Contraseña incorrecta. ' : '') + 'Escribe la contraseña para abrir «' + name + '».' }), inp,
      h('div', { class: 'actions' }, h('button', { class: 'btn', type: 'button', text: 'Cancelar', onclick: () => done(null) }), h('button', { class: 'btn primary', type: 'button', text: 'Abrir', onclick: () => done(inp.value) }))));
    inp.addEventListener('keydown', e => { if (e.key === 'Enter') done(inp.value); });
    document.body.append(m); inp.focus();
  });
}
async function openPdfjs(bytes, name, password) {
  for (;;) {
    try { return await pdfjsLib.getDocument({ data: bytes.slice(), password, isEvalSupported: false }).promise; }
    catch (e) { if (e && e.name === 'PasswordException') { password = await askPassword(name || 'documento.pdf', e.code === 2); if (password == null) throw new Error('cancelado'); continue; } throw e; }
  }
}
async function lib(bytes, opts) {
  try { return await PDFLib.PDFDocument.load(bytes, Object.assign({ updateMetadata: false }, opts)); }
  catch (e) { if (/encrypt/i.test(e.message || '') || e.name === 'EncryptedPDFError') throw new Error('Este PDF está protegido. Desbloquéalo primero con «Desbloquear PDF».'); throw e; }
}
let rq = Promise.resolve();
const enqueue = (fn) => { const r = rq.then(fn, fn); rq = r.catch(() => {}); return r; };
async function renderCanvas(pdf, n, scale) {
  const page = await pdf.getPage(n); const base = page.getViewport({ scale: 1 });
  let s = scale; const px = base.width * base.height * s * s; if (px > 16e6) s *= Math.sqrt(16e6 / px);
  const vp = page.getViewport({ scale: s }), c = document.createElement('canvas');
  c.width = Math.max(1, Math.ceil(vp.width)); c.height = Math.max(1, Math.ceil(vp.height));
  const x = c.getContext('2d'); x.fillStyle = '#fff'; x.fillRect(0, 0, c.width, c.height);
  await page.render({ canvasContext: x, viewport: vp }).promise; page.cleanup(); return c;
}
const tcache = new WeakMap();
const tkey = (n, w) => n + ':' + w;
function thumbSync(pdf, n, w) { const m = tcache.get(pdf); return m ? m.get(tkey(n, w)) : null; }
function thumbURL(pdf, n, w = 220) {
  let m = tcache.get(pdf); if (!m) tcache.set(pdf, m = new Map());
  const k = tkey(n, w); if (m.has(k)) return Promise.resolve(m.get(k));
  return enqueue(async () => { if (m.has(k)) return m.get(k); const page = await pdf.getPage(n), b = page.getViewport({ scale: 1 }); const c = await renderCanvas(pdf, n, w / Math.max(b.width, b.height)); const u = c.toDataURL('image/jpeg', 0.72); m.set(k, u); return u; });
}
const jpegOf = (canvas, q) => new Promise(r => canvas.toBlob(b => b.arrayBuffer().then(a => r(new Uint8Array(a))), 'image/jpeg', q));
async function textLines(pdf, n) {
  const page = await pdf.getPage(n), vp = page.getViewport({ scale: 1 }), tc = await page.getTextContent(), items = [];
  for (const i of tc.items) {
    if (i.str == null || !i.str.length) continue;
    const t = pdfjsLib.Util.transform(vp.transform, i.transform), size = Math.hypot(t[0], t[1]) || 10;
    items.push({ s: i.str, x: t[4], y: t[5], w: i.width, size });
  }
  items.sort((a, b) => a.y - b.y || a.x - b.x);
  const lines = [];
  for (const it of items) {
    let ln = lines[lines.length - 1];
    if (!ln || Math.abs(it.y - ln.y) > Math.max(2, 0.45 * Math.max(it.size, ln.size))) { ln = { y: it.y, size: it.size, items: [] }; lines.push(ln); }
    ln.items.push(it); ln.size = Math.max(ln.size, it.size);
  }
  const out = [];
  for (const ln of lines) {
    ln.items.sort((a, b) => a.x - b.x);
    const cells = []; let cur = null, prev = null;
    for (const it of ln.items) {
      if (!prev) { cur = { x: it.x, text: it.s, end: it.x + it.w }; cells.push(cur); }
      else {
        const gap = it.x - prev.end;
        if (gap > it.size * 1.4) { cur = { x: it.x, text: it.s, end: it.x + it.w }; cells.push(cur); }
        else { const sp = gap > it.size * 0.12 && !/\s$/.test(cur.text) && !/^\s/.test(it.s) ? ' ' : ''; cur.text += sp + it.s; cur.end = it.x + it.w; }
      }
      prev = { end: it.x + it.w };
    }
    const text = cells.map(c => c.text).join('  ').replace(/\s+$/, '');
    if (text.trim()) out.push({ y: ln.y, x: cells[0].x, size: ln.size, text, cells: cells.map(c => ({ x: c.x, text: c.text.trim() })).filter(c => c.text) });
  }
  return { lines: out, width: vp.width, height: vp.height };
}
async function allText(pdf, onProg) {
  const out = [];
  for (let i = 1; i <= pdf.numPages; i++) { const { lines } = await textLines(pdf, i); out.push(lines.map(l => l.text).join('\n')); if (onProg) onProg(i / pdf.numPages); }
  return out;
}
function mapper(page) {
  const b = page.getCropBox ? page.getCropBox() : page.getMediaBox(), r = ((page.getRotation().angle % 360) + 360) % 360, W = b.width, H = b.height;
  const map = (sx, sy) => r === 90 ? [b.x + sy, b.y + sx] : r === 180 ? [b.x + (W - sx), b.y + sy] : r === 270 ? [b.x + (W - sy), b.y + (H - sx)] : [b.x + sx, b.y + (H - sy)];
  const ang = (sx, sy, dx, dy) => { const a = map(sx, sy), c = map(sx + dx, sy + dy); return Math.atan2(c[1] - a[1], c[0] - a[0]) * 180 / Math.PI; };
  return { map, ang, vw: r % 180 ? H : W, vh: r % 180 ? W : H, r };
}
function parseRanges(str, total) {
  const out = [];
  for (const raw of String(str).split(/[,;\s]+/).filter(Boolean)) {
    const m = raw.match(/^(\d*)-(\d*)$/) || raw.match(/^(\d+)$/);
    if (!m) throw new Error('Rango no válido: «' + raw + '». Usa por ejemplo 1-3, 5, 8-');
    let a, b;
    if (m.length === 2) a = b = +m[1]; else { a = m[1] ? +m[1] : 1; b = m[2] ? +m[2] : total; }
    if (a < 1 || b < 1 || a > total || b > total || a > b) throw new Error('El rango «' + raw + '» está fuera del documento (1 a ' + total + ').');
    out.push([a, b]);
  }
  if (!out.length) throw new Error('Escribe al menos una página o rango.');
  return out;
}
const rangeIdx = (ranges) => ranges.flatMap(([a, b]) => Array.from({ length: b - a + 1 }, (_, i) => a - 1 + i));

/* ---------- Componentes de interfaz ---------- */
const ui = {};
ui.dropzone = ({ accept, multiple, title, hint, onFiles, compact, label = 'Elegir archivos', capture }) => {
  const input = h('input', { type: 'file', accept, multiple: multiple || null, capture: capture || null });
  const el = h('label', { class: 'dz' + (compact ? ' compact' : ''), tabindex: '0' }, h('span', { html: svg('upload', compact ? 24 : 44, 1.5) }), h('strong', { text: title }), hint ? h('span', { text: hint }) : null, h('span', { class: 'btn primary', text: label }), input);
  const take = (fs) => { fs = fs.filter(f => matches(f, accept)); if (!fs.length) { toast('Ese tipo de archivo no es compatible aquí.'); return; } onFiles(multiple ? fs : [fs[0]]); };
  input.addEventListener('change', () => { const fs = [...input.files]; input.value = ''; if (fs.length) take(fs); });
  el.addEventListener('dragover', e => { e.preventDefault(); el.classList.add('over'); });
  el.addEventListener('dragleave', () => el.classList.remove('over'));
  el.addEventListener('drop', e => { e.preventDefault(); el.classList.remove('over'); const fs = [...(e.dataTransfer.files || [])]; if (fs.length) take(fs); });
  el.addEventListener('keydown', e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); input.click(); } });
  return el;
};
ui.field = (label, control, hint) => h('div', { class: 'of' }, label ? h('label', { text: label }) : null, control, hint ? h('small', { text: hint }) : null);
ui.seg = (options, value, onChange) => {
  let v = value; const el = h('div', { class: 'seg', role: 'group' });
  const draw = () => { el.textContent = ''; for (const [val, lab] of options) el.append(h('button', { type: 'button', 'aria-pressed': String(val === v), text: lab, onclick: () => { if (v === val) return; v = val; draw(); onChange && onChange(v); } })); };
  draw(); return { el, get: () => v, set: (x) => { v = x; draw(); } };
};
ui.range = ({ label, min, max, step = 1, value, show = (x) => x, onInput }) => {
  const out = h('output', { text: show(value) }), inp = h('input', { type: 'range', min, max, step, value });
  inp.addEventListener('input', () => { out.textContent = show(+inp.value); onInput && onInput(+inp.value); });
  return { el: h('div', { class: 'of' }, h('label', null, h('span', { text: label }), out), inp), get: () => +inp.value, set: (v) => { inp.value = v; out.textContent = show(+v); } };
};
ui.select = (options, value, onChange) => { const s = h('select', { class: 'sel' }, options.map(([v, l]) => h('option', { value: v, text: l, selected: v === value ? true : null }))); s.addEventListener('change', () => onChange && onChange(s.value)); return { el: s, get: () => s.value, set: (v) => { s.value = v; } }; };
ui.check = (label, checked, onChange) => { const i = h('input', { type: 'checkbox', checked: checked ? true : null }); i.addEventListener('change', () => onChange && onChange(i.checked)); return { el: h('label', { class: 'sw' }, i, h('span', { text: label })), get: () => i.checked, set: (v) => { i.checked = v; } }; };
ui.text = ({ placeholder, value = '', type = 'text', multiline, rows }) => { const i = multiline ? h('textarea', { class: 'inp', placeholder, rows: rows || 6 }) : h('input', { class: 'inp', type, placeholder, autocomplete: 'off' }); i.value = value; return { el: i, get: () => i.value, set: (v) => { i.value = v; } }; };
ui.note = (text, kind) => h('div', { class: 'note' + (kind ? ' ' + kind : ''), text });
ui.opts = (title) => h('div', { class: 'of' }, title ? h('h4', { text: title }) : null);
ui.ibtn = (icon, label, onclick, cls) => h('button', { class: 'ibtn' + (cls ? ' ' + cls : ''), type: 'button', title: label, 'aria-label': label, html: svg(icon, 20), onclick });
ui.btn = (label, onclick, cls, icon) => h('button', { class: 'btn' + (cls ? ' ' + cls : ''), type: 'button', onclick }, icon ? ico(icon, 18) : null, h('span', { text: label }));
ui.progress = (host) => {
  const bar = h('i'), tx = h('div', { class: 'tx', text: 'Preparando…' }), el = h('div', { class: 'prog' }, h('div', { class: 'bar' }, bar), tx);
  host.append(el); el.scrollIntoView && el.scrollIntoView({ block: 'nearest' });
  return { set(f, msg) { bar.style.width = Math.round(clamp(f, 0, 1) * 100) + '%'; if (msg) tx.textContent = msg; }, remove() { el.remove(); } };
};
ui.fhead = (info, onChange) => h('div', { class: 'fhead' }, h('span', { class: 'fn', text: info.name }), h('span', { class: 'fm', text: (info.count ? info.count + (info.count === 1 ? ' página · ' : ' páginas · ') : '') + fmt(info.size) }), onChange ? ui.btn('Cambiar archivo', onChange, 'sm') : null);
ui.results = (host, items, o = {}) => {
  host.querySelectorAll('.res').forEach(n => n.remove());
  const el = h('div', { class: 'res' }, h('h4', { text: o.title || (items.length === 1 ? 'Listo' : 'Listo: ' + items.length + ' archivos') }));
  const shown = items.length > 12 ? items.slice(0, 3) : items;
  for (const it of shown) {
    const sz = it.data.size != null ? it.data.size : it.data.length;
    const row = h('div', { class: 'rrow' }, h('span', { class: 'rn', text: it.name }), h('span', { class: 'rm', text: fmt(sz) }));
    if (it.orig) { const pct = Math.round((1 - sz / it.orig) * 100); row.append(h('span', { class: pct > 0 ? 'gain' : 'loss', text: pct > 0 ? '−' + pct + '%' : 'sin ahorro' })); }
    if (it.note) row.append(h('span', { class: 'rm', text: it.note }));
    row.append(ui.btn('Guardar', async () => { await save(it.name, it.data); }, 'primary', 'download'));
    if (/\.pdf$/i.test(it.name) && !o.noPluma) row.append(ui.btn('Editar o firmar', async () => S.openInPluma(await toU8(it.data), it.name), null, 'edit'));
    el.append(row);
  }
  if (items.length > shown.length) el.append(h('div', { class: 'hintx', text: '… y ' + (items.length - shown.length) + ' archivos más dentro del ZIP.' }));
  if (items.length > 1) el.append(ui.btn('Guardar todo en un ZIP', async () => { const z = await zipFiles(items); await save((o.zipName || 'archivos') + '.zip', z); }, 'primary', 'download'));
  if (o.extra) el.append(o.extra);
  host.append(el); el.scrollIntoView({ behavior: 'smooth', block: 'nearest' }); return el;
};
/* Cuadrícula de páginas con miniaturas diferidas. items: [{src (0-based) | blank, rot, sel, gone}] */
ui.pageGrid = (host, pdf, items, o = {}) => {
  host.className = 'pgrid'; host.textContent = '';
  const root = o.root || host.closest('.sstage'), w = o.w || 200;
  const io = new IntersectionObserver(es => es.forEach(en => { if (!en.isIntersecting) return; io.unobserve(en.target); thumbURL(pdf, +en.target.dataset.src + 1, w).then(u => { en.target.src = u; }); }), { root, rootMargin: '500px' });
  items.forEach((it, i) => {
    const th = h('div', { class: 'th' });
    if (it.blank) th.append(h('span', { style: { color: '#9aa', fontSize: '12px' }, text: 'En blanco' }));
    else { const img = h('img', { alt: 'Página ' + (it.src + 1), draggable: 'false', 'data-src': it.src }); const c = thumbSync(pdf, it.src + 1, w); if (c) img.src = c; else io.observe(img); th.append(img); }
    if (it.rot) th.firstChild.style.transform = 'rotate(' + it.rot + 'deg)';
    const card = h('div', { class: 'pc' + (it.sel ? ' sel' : '') + (it.gone ? ' gone' : ''), role: 'button', tabindex: '0', onclick: (e) => o.onTap && o.onTap(i, it, e) }, th, h('div', { class: 'no', text: o.label ? o.label(it, i) : String(i + 1) }), h('span', { class: 'mark', text: '✓' }));
    card.addEventListener('keydown', e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); o.onTap && o.onTap(i, it, e); } });
    if (o.decorate) o.decorate(card, it, i);
    host.append(card);
  });
};
S.ui = ui; S.h = h; S.svg = svg; S.ico = ico;
S.pdf = { open: openPdfjs, lib, renderCanvas, thumbURL, jpegOf, textLines, allText, mapper, parseRanges, rangeIdx };
S.util = { fmt, baseName, readBytes, save, zipFiles, esIOS, toU8, clamp, sleep, tick, h, $, norm, friendly };
S.ai = async () => { try { return (window.claude && claude.use) ? await claude.use('sample') : null; } catch (e) { return null; } };

/* ---------- Marco de herramienta ---------- */
function openTool(t) {
  const v = views.tool; v.textContent = '';
  const primary = h('button', { class: 'btn primary lg', type: 'button', disabled: true, style: { display: 'none' } });
  const stage = h('div', { class: 'sstage' }), opts = h('aside', { class: 'sopts', 'aria-label': 'Opciones' });
  v.append(h('header', { class: 'sbar' }, ui.ibtn('back', 'Volver al inicio', () => S.go('inicio')), tileEl(t, true), h('div', { class: 'stitle' }, h('b', { text: t.title }), h('span', { text: t.desc })), h('div', { style: { flex: 1 } }), primary), h('div', { class: 'smain' }, stage, opts));
  let handler = null, label = '';
  const ctx = current = {
    tool: t, stage, opts, hooks: [],
    primary(l, fn, o = {}) { label = l; handler = fn; primary.style.display = ''; primary.textContent = l; primary.disabled = !!o.disabled; },
    enable(on) { primary.disabled = !on; },
    label(l) { label = l; primary.textContent = l; },
    toast,
    async run(fn) {
      primary.disabled = true; primary.innerHTML = '<span class="spin"></span> Procesando…';
      try { await fn(); } catch (e) { console.error(e); if (!/cancelado/.test(String(e && e.message))) toast(friendly(e), 5200); }
      primary.textContent = label; primary.disabled = false;
    },
    progress: () => ui.progress(stage),
    results: (items, o) => ui.results(stage, items, o),
    pdfInput({ title = 'Suelta tu PDF aquí', hint = 'o toca para elegirlo desde Archivos', onLoad }) {
      const dz = ui.dropzone({ accept: 'application/pdf,.pdf', title, hint, label: 'Elegir PDF', onFiles: async ([f]) => {
        dz.style.opacity = '.5';
        try {
          const bytes = await readBytes(f), pdf = await openPdfjs(bytes, f.name);
          const info = { file: f, name: f.name, bytes, pdf, count: pdf.numPages, size: f.size };
          dz.replaceWith(ui.fhead(info, () => S.reopen()));
          await onLoad(info);
        } catch (e) { dz.style.opacity = ''; toast(friendly(e), 5200); }
      } });
      stage.append(dz); return dz;
    }
  };
  primary.addEventListener('click', () => { if (handler) ctx.run(handler); });
  t.open(ctx);
}

/* ---------- Pantalla principal ---------- */
const CATS = [['todos', 'Todos'], ['organizar', 'Organizar y optimizar'], ['desde', 'Convertir desde PDF'], ['hacia', 'Convertir a PDF'], ['editar', 'Editar y firmar'], ['seguridad', 'Seguridad']];
function buildHome() {
  const home = views.home; let cat = 'todos', q = '';
  const grid = h('div', { class: 'hgrid' });
  const chips = h('div', { class: 'chips', role: 'group', 'aria-label': 'Categorías' });
  const search = h('input', { type: 'search', placeholder: 'Buscar herramienta', 'aria-label': 'Buscar herramienta', autocomplete: 'off' });
  const draw = () => {
    chips.textContent = ''; for (const [k, l] of CATS) chips.append(h('button', { class: 'chip', type: 'button', 'aria-pressed': String(k === cat), text: l, onclick: () => { cat = k; draw(); } }));
    grid.textContent = ''; const list = S.tools.filter(t => (cat === 'todos' || t.cat === cat) && (!q || norm(t.title + ' ' + t.desc + ' ' + (t.kw || '')).includes(q)));
    for (const t of list) grid.append(h('button', { class: 'hc', type: 'button', onclick: () => S.go(t.id) }, t.isNew ? h('span', { class: 'new', text: 'Nuevo' }) : null, tileEl(t), h('h3', { text: t.title }), h('p', { text: t.desc })));
    if (!list.length) grid.append(h('div', { class: 'hnone', text: 'No encontré ninguna herramienta con ese nombre.' }));
  };
  search.addEventListener('input', () => { q = norm(search.value.trim()); draw(); });
  home.append(h('div', { class: 'hwrap' },
    h('div', { class: 'htop' }, h('div', { class: 'hbrand' }, h('span', { html: '<svg width="30" height="30" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 21l-2-6 2-12 2 12z"/><path d="M12 15v-2"/><circle cx="12" cy="11.5" r=".9" fill="currentColor"/><path d="M8 21h8"/></svg>' }), h('span', { text: 'Pluma' }), h('small', { text: 'SUITE PDF' })),
      h('div', { class: 'hsearch' }, h('span', { html: svg('search', 20) }), search)),
    h('p', { class: 'hlead', text: 'Todo lo que necesitas para trabajar con documentos PDF, en un solo lugar y pensado para tu iPad.' }),
    chips, grid,
    h('p', { class: 'hfoot', text: 'Tus archivos se procesan en este dispositivo y no se suben a ningún servidor.' })));
  draw();
}
S.start = () => {
  if (typeof pdfjsLib === 'undefined' || typeof PDFLib === 'undefined') { views.home.textContent = 'No se pudieron cargar las librerías de PDF. Revisa tu conexión y recarga la página.'; return; }
  const ORDER = ['sign','edit','merge','split','compress','pdf-word','pdf-ppt','pdf-excel','word-pdf','ppt-pdf','excel-pdf','pdf-jpg','jpg-pdf','watermark','rotate','protect','organize','repair','pagenums','scan','ocr','redact','crop'];
  S.tools.sort((a, b) => ORDER.indexOf(a.id) - ORDER.indexOf(b.id));
  buildHome(); route();
};
})();

/* Cierre genérico de diálogos: botón ✕ y tecla Esc */
document.addEventListener('click', (e) => {
  const b = e.target.closest && e.target.closest('.dclose'); if (!b || b.onclick) return;
  const m = b.closest('.modal'), c = m && m.querySelector('#sigCancel,#cfNo'); if (c) c.click();
});
document.addEventListener('keydown', (e) => {
  if (e.key !== 'Escape') return;
  const ms = [...document.querySelectorAll('.modal')].filter(m => !m.hidden); const m = ms[ms.length - 1]; if (!m) return;
  const x = m.querySelector('.dclose'); if (x) { e.stopPropagation(); x.click(); }
}, true);

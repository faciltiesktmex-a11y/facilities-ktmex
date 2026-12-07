'use strict';
/* Convertir: PDF ↔ imágenes, Word, PowerPoint, Excel y HTML. Incluye el motor de maquetación de texto compartido. */
(() => {
const S = window.Suite, { h, ui, pdf: P, util: U } = S, { fmt, baseName, readBytes } = U;
const { PDFDocument, StandardFonts, rgb, degrees } = PDFLib;
const COL = { w: '#4a6fc0', p: '#e5603a', x: '#3f9a5f', jpg: '#d4b21f', html: '#c9a916', scan: '#e8613f' };
const accept = 'application/pdf,.pdf';
const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const b64 = (u8) => { let s = ''; for (let i = 0; i < u8.length; i += 0x8000) s += String.fromCharCode.apply(null, u8.subarray(i, i + 0x8000)); return btoa(s); };
const fromB64 = (s) => { const bin = atob(s), u = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) u[i] = bin.charCodeAt(i); return u; };

/* ====== Motor de texto: fuentes estándar, ajuste de líneas y dibujo ====== */
const SUBS = { '‑': '-', '‒': '-', '―': '-', '−': '-', '→': '->', '←': '<-', '✓': 'v', '✔': 'v', ' ': ' ', ' ': ' ', ' ': ' ', '​': '', '•': '•', '': '•', '●': '•', '▪': '•' };
async function makeKit(doc) {
  const fonts = {}; for (const k of ['Helvetica', 'HelveticaBold', 'HelveticaOblique', 'HelveticaBoldOblique', 'Courier', 'CourierBold']) fonts[k] = await doc.embedFont(StandardFonts[k]);
  const ok = {};
  const san = (k, t) => { const f = fonts[k], m = ok[k] || (ok[k] = new Map()); let o = ''; for (const ch of String(t).replace(/\t/g, '    ')) { let r = m.get(ch); if (r === undefined) { let c = SUBS[ch] != null ? SUBS[ch] : ch; try { if (c) f.encodeText(c); } catch (e) { c = '?'; } r = c; m.set(ch, r); } o += r; } return o; };
  const key = (s) => s.mono ? (s.b ? 'CourierBold' : 'Courier') : s.b && s.i ? 'HelveticaBoldOblique' : s.b ? 'HelveticaBold' : s.i ? 'HelveticaOblique' : 'Helvetica';
  const width = (s, t) => fonts[key(s)].widthOfTextAtSize(san(key(s), t), s.size);
  function layout(runs, maxW, o = {}) {
    const lines = []; let cur = { segs: [], w: 0, h: 0 };
    const push = () => { while (cur.segs.length) { const l = cur.segs[cur.segs.length - 1]; if (/\s$/.test(l.text)) { const sw = fonts[l.fk].widthOfTextAtSize(' ', l.size); l.text = l.text.replace(/\s+$/, m => { cur.w -= sw * m.length; return ''; }); if (!l.text) cur.segs.pop(); else break; } else break; } lines.push(cur); cur = { segs: [], w: 0, h: 0 }; };
    const add = (s, text, w) => { const k = key(s), pv = cur.segs[cur.segs.length - 1], t = san(k, text); if (pv && pv.fk === k && pv.size === s.size && pv.color === s.color) { pv.text += t; pv.w += w; } else cur.segs.push({ text: t, fk: k, size: s.size, color: s.color, w }); cur.w += w; cur.h = Math.max(cur.h, s.size * 1.28); };
    for (const r of runs) {
      if (r.t === '\n') { if (!cur.h) cur.h = (r.size || 11) * 1.28; push(); continue; }
      for (const tok of String(r.t).split(/(\s+)/)) {
        if (!tok) continue; const sp = /^\s+$/.test(tok);
        if (sp) { if (cur.w === 0 && !o.pre) continue; const w = width(r, o.pre ? tok : ' '); if (cur.w + w <= maxW || o.pre) add(r, o.pre ? tok : ' ', w); continue; }
        let w = width(r, tok);
        if (cur.w + w > maxW && cur.w > 0) { push(); }
        if (w > maxW) { let rest = tok; while (rest) { let k = rest.length; while (k > 1 && width(r, rest.slice(0, k)) > maxW - cur.w) k--; const part = rest.slice(0, k); add(r, part, width(r, part)); rest = rest.slice(k); if (rest) push(); } continue; }
        add(r, tok, w);
      }
    }
    if (cur.segs.length) push(); return lines;
  }
  function drawLine(page, line, x, top, PH, maxW, align) {
    let px = x + (align === 'center' ? (maxW - line.w) / 2 : align === 'right' ? maxW - line.w : 0);
    for (const sg of line.segs) { if (sg.text) page.drawText(sg.text, { x: px, y: PH - top - sg.size * 0.98, size: sg.size, font: fonts[sg.fk], color: sg.color || rgb(0.07, 0.07, 0.1) }); px += sg.w; }
  }
  return { fonts, san, key, width, layout, drawLine };
}
S.makeKit = makeKit;

/* ====== HTML → PDF ====== */
const BLOCK = new Set(['P', 'DIV', 'H1', 'H2', 'H3', 'H4', 'H5', 'H6', 'UL', 'OL', 'LI', 'TABLE', 'BLOCKQUOTE', 'PRE', 'HR', 'SECTION', 'ARTICLE', 'HEADER', 'FOOTER', 'MAIN', 'NAV', 'ASIDE', 'FIGURE', 'FIGCAPTION', 'FORM', 'DL', 'DT', 'DD', 'ADDRESS', 'BODY', 'CENTER']);
const SKIP = new Set(['SCRIPT', 'STYLE', 'NOSCRIPT', 'HEAD', 'TITLE', 'META', 'LINK', 'SVG', 'CANVAS', 'IFRAME', 'OBJECT']);
const hexCol = (c) => { const m = /^#?([0-9a-f]{6})$/i.exec(c || ''); if (!m) return null; const n = parseInt(m[1], 16); return rgb((n >> 16 & 255) / 255, (n >> 8 & 255) / 255, (n & 255) / 255); };
async function htmlToPdf(html, o = {}) {
  let [PW, PH] = o.size === 'a4' ? [595.28, 841.89] : [612, 792]; if (o.landscape) [PW, PH] = [PH, PW];
  const M = o.margin != null ? o.margin : 54, base = o.fontSize || 11, doc = await PDFDocument.create(), kit = await makeKit(doc);
  const dom = new DOMParser().parseFromString(html, 'text/html'); let page, y; const imgs = new Map();
  const newPage = () => { page = doc.addPage([PW, PH]); y = M; }; newPage();
  const ensure = (hh) => { if (y + hh > PH - M && y > M + 1) newPage(); };
  const LINK = rgb(0.1, 0.34, 0.77);
  function inline(node, st, out) {
    if (node.nodeType === 3) { const t = st.pre ? node.nodeValue : node.nodeValue.replace(/\s+/g, ' '); if (t) out.push({ t, ...st }); return; }
    if (node.nodeType !== 1 || SKIP.has(node.tagName)) return; const tg = node.tagName; let s = { ...st };
    if (tg === 'BR') { out.push({ t: '\n', size: st.size }); return; }
    if (tg === 'IMG') { out.push({ img: node.getAttribute('src') || '', alt: node.getAttribute('alt') || '', size: st.size }); return; }
    if (tg === 'B' || tg === 'STRONG' || /^H[1-6]$/.test(tg)) s.b = true; if (tg === 'I' || tg === 'EM' || tg === 'CITE') s.i = true; if (tg === 'CODE' || tg === 'KBD' || tg === 'TT' || tg === 'SAMP') s.mono = true;
    if (tg === 'A') s.color = LINK;
    const sty = (node.getAttribute('style') || '').toLowerCase(); if (/font-weight:\s*(bold|[6-9]00)/.test(sty)) s.b = true; if (/font-style:\s*italic/.test(sty)) s.i = true; const cm = /(?:^|;)\s*color:\s*(#[0-9a-f]{6})/.exec(sty); if (cm) s.color = hexCol(cm[1]) || s.color;
    for (const c of node.childNodes) { if (c.nodeType === 1 && BLOCK.has(c.tagName) && c.tagName !== 'LI') { out.push({ t: '\n', size: s.size }); inline(c, s, out); out.push({ t: '\n', size: s.size }); } else inline(c, s, out); }
  }
  async function image(src, maxW, indent) {
    try {
      let img = imgs.get(src); if (!img) { const m = /^data:image\/(png|jpe?g);base64,(.*)$/i.exec(src); if (!m) return false; const u = fromB64(m[2]); img = /png/i.test(m[1]) ? await doc.embedPng(u) : await doc.embedJpg(u); imgs.set(src, img); }
      let w = img.width * 0.75, hh = img.height * 0.75; const k = Math.min(1, maxW / w, (PH - 2 * M) / hh); w *= k; hh *= k; ensure(hh + 6); page.drawImage(img, { x: M + indent, y: PH - y - hh, width: w, height: hh }); y += hh + 6; return true;
    } catch (e) { return false; }
  }
  async function paragraph(runs, st, o2 = {}) {
    const maxW = PW - 2 * M - st.indent; let buf = [];
    const flush = async () => {
      if (!buf.length) return; const lines = kit.layout(buf, maxW - (st.marker ? 0 : 0), { pre: o2.pre }); buf = [];
      let first = true;
      for (const ln of lines) {
        if (!ln.segs.length && !ln.h) continue; ensure(ln.h || base * 1.3);
        if (first && st.marker) { const mk = st.marker; st.marker = null; const f = kit.fonts.Helvetica; page.drawText(kit.san('Helvetica', mk), { x: M + st.indent - 16, y: PH - y - base * 0.98, size: base, font: f, color: rgb(0.1, 0.1, 0.12) }); }
        kit.drawLine(page, ln, M + st.indent, y, PH, maxW, st.align); y += ln.h || base * 1.28; first = false;
      }
    };
    for (const r of runs) { if (r.img != null) { await flush(); if (!(await image(r.img, maxW, st.indent))) { buf.push({ t: '[imagen' + (r.alt ? ': ' + r.alt : '') + ']', size: base, i: true }); await flush(); } } else buf.push(r); }
    await flush(); y += o2.after != null ? o2.after : base * 0.55;
  }
  const alignOf = (el, d) => { const s = (el.getAttribute('style') || '').toLowerCase(), m = /text-align:\s*(center|right|left)/.exec(s) || (el.getAttribute('align') ? [0, el.getAttribute('align').toLowerCase()] : null); return m ? m[1] : d; };
  const flatCell = (td, st) => { const out = []; for (const c of td.childNodes) { if (c.nodeType === 1 && BLOCK.has(c.tagName)) { if (out.length) out.push({ t: '\n', size: st.size }); inline(c, st, out); } else inline(c, st, out); } return out; };
  async function table(el, st) {
    const rows = [...el.querySelectorAll('tr')].filter(tr => tr.closest('table') === el).map(tr => [...tr.children].filter(c => /^(TD|TH)$/.test(c.tagName)).map(c => ({ el: c, th: c.tagName === 'TH', span: Math.max(1, parseInt(c.getAttribute('colspan'), 10) || 1) })));
    const nc = Math.max(1, ...rows.map(r => r.reduce((a, c) => a + c.span, 0))); if (!rows.length) return;
    const avail = PW - 2 * M - st.indent, pad = 4, fs = Math.max(7, Math.min(base, nc > 8 ? base - 3 : nc > 5 ? base - 1.5 : base));
    const cs = { size: fs }, nat = new Array(nc).fill(24), minw = new Array(nc).fill(20);
    const cellRuns = rows.map(r => r.map(c => { const runs = flatCell(c.el, { ...cs, b: c.th }); return runs; }));
    rows.forEach((r, ri) => { let ci = 0; r.forEach((c, k) => { const runs = cellRuns[ri][k]; if (c.span === 1) { const txt = runs.map(x => x.t || '').join(''); nat[ci] = Math.max(nat[ci], kit.width({ size: fs, b: c.th }, txt.replace(/\n/g, ' ')) + 2 * pad); const longest = Math.max(...txt.split(/\s+/).map(w => kit.width({ size: fs, b: c.th }, w)), 0) + 2 * pad; minw[ci] = Math.max(minw[ci], longest); } ci += c.span; }); });
    let W = nat.slice(); const sum = (a) => a.reduce((x, y2) => x + y2, 0);
    if (sum(W) > avail) { const extra = W.map((w, i) => w - minw[i]), need = sum(W) - avail, tot = sum(extra) || 1; W = W.map((w, i) => Math.max(minw[i] > avail / nc ? avail / nc : minw[i], w - need * extra[i] / tot)); const s2 = sum(W); if (s2 > avail) W = W.map(w => w * avail / s2); }
    else if (sum(W) < avail * 0.98) { const f = Math.min(avail / sum(W), 1.6); W = W.map(w => w * f); }
    const x0 = M + st.indent;
    for (let ri = 0; ri < rows.length; ri++) {
      let ci = 0, rh = 0; const cells = [];
      rows[ri].forEach((c, k) => { const w = sum(W.slice(ci, ci + c.span)), lines = kit.layout(cellRuns[ri][k], w - 2 * pad); const hh = lines.reduce((a, l) => a + (l.h || fs * 1.28), 0) + 2 * pad; rh = Math.max(rh, hh); cells.push({ c, x: x0 + sum(W.slice(0, ci)), w, lines }); ci += c.span; });
      ensure(Math.min(rh, PH - 2 * M));
      for (const cl of cells) {
        page.drawRectangle({ x: cl.x, y: PH - y - rh, width: cl.w, height: rh, borderColor: rgb(0.7, 0.72, 0.78), borderWidth: 0.5, color: cl.c.th ? rgb(0.94, 0.95, 0.97) : undefined });
        let ty = y + pad; for (const ln of cl.lines) { kit.drawLine(page, ln, cl.x + pad, ty, PH, cl.w - 2 * pad, 'left'); ty += ln.h || fs * 1.28; }
      }
      y += rh;
    }
    y += base * 0.8;
  }
  async function flow(node, st) {
    let pend = [];
    const flushP = async () => { if (pend.some(r => r.img != null || (r.t && r.t.trim()) || r.t === '\n')) { while (pend.length && pend[0].t === ' ') pend.shift(); await paragraph(pend, st); } pend = []; };
    for (const c of node.childNodes) {
      if (c.nodeType === 3) { inline(c, { size: base, b: st.b, i: st.i, mono: st.mono }, pend); continue; }
      if (c.nodeType !== 1 || SKIP.has(c.tagName)) continue; const tg = c.tagName;
      if (!BLOCK.has(tg)) { inline(c, { size: base, b: st.b, i: st.i, mono: st.mono }, pend); continue; }
      await flushP();
      if (/^H[1-6]$/.test(tg)) { const sz = { H1: 1.9, H2: 1.55, H3: 1.3, H4: 1.15, H5: 1, H6: 0.95 }[tg] * base, out = []; inline(c, { size: sz, b: true }, out); y += sz * 0.35; ensure(sz * 2.6); await paragraph(out, { ...st, align: alignOf(c, st.align) }, { after: sz * 0.35 }); }
      else if (tg === 'P' || tg === 'DT' || tg === 'DD' || tg === 'ADDRESS' || tg === 'FIGCAPTION') { const out = []; inline(c, { size: base, b: tg === 'DT' }, out); await paragraph(out, { ...st, indent: st.indent + (tg === 'DD' ? 18 : 0), align: alignOf(c, st.align) }); }
      else if (tg === 'UL' || tg === 'OL') { let n = 0; for (const li of c.children) { if (li.tagName !== 'LI') continue; n++; const s2 = { ...st, indent: st.indent + 20, marker: tg === 'UL' ? '•' : n + '.' }; await flow(li, s2); if (s2.marker) { await paragraph([{ t: ' ', size: base }], s2); } } y += base * 0.3; }
      else if (tg === 'LI') { await flow(c, { ...st, indent: st.indent + 20, marker: '•' }); }
      else if (tg === 'TABLE') await table(c, st);
      else if (tg === 'PRE') { const out = []; inline(c, { size: base - 1, mono: true, pre: true }, out); await paragraph(out, st, { pre: true }); }
      else if (tg === 'HR') { ensure(12); y += 4; page.drawLine({ start: { x: M + st.indent, y: PH - y }, end: { x: PW - M, y: PH - y }, thickness: 0.7, color: rgb(0.75, 0.77, 0.82) }); y += 8; }
      else if (tg === 'BLOCKQUOTE') await flow(c, { ...st, indent: st.indent + 20, i: true });
      else await flow(c, { ...st, align: alignOf(c, st.align) });
    }
    await flushP();
  }
  await flow(dom.body, { indent: 0, align: 'left' });
  if (o.title) doc.setTitle(o.title); doc.setProducer('Pluma PDF');
  return doc.save();
}
S.htmlToPdf = htmlToPdf; S.esc = esc;
S.textToHtml = (blocks) => blocks.map(b => (b.heading ? '<h2>' + esc(b.heading) + '</h2>' : '') + String(b.text || '').split(/\n{2,}/).map(p => '<p>' + esc(p.trim()).replace(/\n/g, '<br>') + '</p>').join('')).join('');

/* ====== PDF → JPG / PNG ====== */
async function bitmapFromPdfImage(o) {
  if (o.bitmap) { const c = document.createElement('canvas'); c.width = o.width; c.height = o.height; c.getContext('2d').drawImage(o.bitmap, 0, 0); return c; }
  const { width: w, height: hh, data, kind } = o; if (!data || !w || !hh) return null;
  const c = document.createElement('canvas'); c.width = w; c.height = hh; const x = c.getContext('2d'), id = x.createImageData(w, hh), d = id.data;
  if (kind === 3 || data.length === w * hh * 4) d.set(data);
  else if (kind === 2 || data.length === w * hh * 3) for (let i = 0, j = 0; i < w * hh; i++, j += 3) { d[i * 4] = data[j]; d[i * 4 + 1] = data[j + 1]; d[i * 4 + 2] = data[j + 2]; d[i * 4 + 3] = 255; }
  else { const rb = (w + 7) >> 3; for (let yy = 0; yy < hh; yy++) for (let xx = 0; xx < w; xx++) { const v = (data[yy * rb + (xx >> 3)] >> (7 - (xx & 7))) & 1 ? 255 : 0, i = (yy * w + xx) * 4; d[i] = d[i + 1] = d[i + 2] = v; d[i + 3] = 255; } }
  x.putImageData(id, 0, 0); return c;
}
S.register({ id: 'pdf-jpg', title: 'PDF a JPG', desc: 'Convierte cada página en imagen o extrae las imágenes que contiene.', cat: 'desde', color: COL.jpg, from: 'JPG', open(ctx) {
  ctx.pdfInput({ onLoad(info) {
    let mode = 'pages'; const fmtSel = ui.seg([['jpg', 'JPG'], ['png', 'PNG']], 'jpg'), dpi = ui.range({ label: 'Resolución', min: 72, max: 300, step: 6, value: 150, show: v => v + ' ppp' }), q = ui.range({ label: 'Calidad JPG', min: 40, max: 100, step: 5, value: 88 }), pages = ui.text({ placeholder: 'Todas. O escribe 1-3, 5' });
    const box = h('div', { style: { display: 'flex', flexDirection: 'column', gap: '14px' } }, ui.field('Formato', fmtSel.el), dpi.el, q.el, ui.field('Páginas', pages.el));
    const seg = ui.seg([['pages', 'Páginas'], ['images', 'Imágenes del PDF']], 'pages', v => { mode = v; box.style.display = v === 'pages' ? 'flex' : 'none'; note.textContent = v === 'pages' ? 'Cada página se guarda como una imagen.' : 'Se extraen las fotos e imágenes incrustadas en el documento, en su resolución original.'; });
    const note = h('div', { class: 'note', text: 'Cada página se guarda como una imagen.' });
    ctx.opts.append(ui.opts('Qué convertir'), seg.el, note, box);
    ctx.primary('Convertir', async () => {
      const base = baseName(info.name), pr = ctx.progress(), files = [];
      if (mode === 'pages') {
        const list = pages.get().trim() ? P.rangeIdx(P.parseRanges(pages.get(), info.count)).map(i => i + 1) : Array.from({ length: info.count }, (_, i) => i + 1), png = fmtSel.get() === 'png';
        for (let i = 0; i < list.length; i++) { pr.set(i / list.length, 'Página ' + list[i]); const c = await P.renderCanvas(info.pdf, list[i], dpi.get() / 72); const data = png ? new Uint8Array(await (await new Promise(r => c.toBlob(r, 'image/png'))).arrayBuffer()) : await P.jpegOf(c, q.get() / 100); files.push({ name: base + '_p' + list[i] + (png ? '.png' : '.jpg'), data }); c.width = c.height = 1; await U.tick(); }
      } else {
        const OPS = pdfjsLib.OPS; let n = 0;
        for (let p = 1; p <= info.count; p++) {
          pr.set((p - 1) / info.count, 'Buscando imágenes en la página ' + p); const page = await info.pdf.getPage(p), ops = await page.getOperatorList(), seen = new Set();
          for (let k = 0; k < ops.fnArray.length; k++) {
            const fn = ops.fnArray[k]; if (fn !== OPS.paintImageXObject && fn !== OPS.paintJpegXObject) continue; const name = ops.argsArray[k][0]; if (seen.has(name)) continue; seen.add(name);
            try {
              const obj = await Promise.race([new Promise(res => page.objs.get(name, res)), U.sleep(4000).then(() => null)]); if (!obj) continue;
              const c = await bitmapFromPdfImage(obj); if (!c || c.width < 40 || c.height < 40) continue; n++;
              files.push({ name: base + '_img' + n + '.jpg', data: await P.jpegOf(c, 0.92) });
            } catch (e) { /* imagen no extraíble */ }
          }
          page.cleanup(); await U.tick();
        }
        if (!files.length) { pr.remove(); throw new Error('No encontré imágenes incrustadas en este PDF.'); }
      }
      pr.remove(); ctx.results(files, { zipName: base + '_imagenes', noPluma: true });
    });
  } });
} });

/* ====== JPG → PDF y Escanear ====== */
function docFilter(src, bw) {
  const W = src.width, H = src.height, g = document.createElement('canvas'); g.width = W; g.height = H; const gx = g.getContext('2d', { willReadFrequently: true }); gx.filter = 'grayscale(1)'; gx.drawImage(src, 0, 0); gx.filter = 'none';
  const sm = document.createElement('canvas'); sm.width = Math.max(8, Math.round(W / 24)); sm.height = Math.max(8, Math.round(H / 24)); sm.getContext('2d').drawImage(g, 0, 0, sm.width, sm.height);
  const bg = document.createElement('canvas'); bg.width = W; bg.height = H; const bx = bg.getContext('2d', { willReadFrequently: true }); bx.imageSmoothingQuality = 'high'; bx.drawImage(sm, 0, 0, W, H);
  const gd = gx.getImageData(0, 0, W, H), b = bx.getImageData(0, 0, W, H).data, a = gd.data;
  for (let i = 0; i < a.length; i += 4) { const v = Math.min(1, a[i] / Math.max(1, b[i]) * 1.03); const o = bw ? (v > 0.84 ? 255 : 0) : Math.max(0, Math.min(255, (v - 0.5) * 255 / 0.42)); a[i] = a[i + 1] = a[i + 2] = o; }
  gx.putImageData(gd, 0, 0); return g;
}
function imagesTool(scan) {
  return function open(ctx) {
    const items = []; let uid = 1; const grid = h('div', { class: 'fgrid' });
    const dz = ui.dropzone({ accept: 'image/*,.heic,.heif', multiple: true, capture: scan ? 'environment' : null, title: scan ? 'Toca para fotografiar tus documentos' : 'Suelta tus imágenes aquí', hint: scan ? 'Se abre la cámara. También puedes elegir fotos de tu galería.' : 'JPG, PNG, WEBP o HEIC. Puedes ordenarlas después.', label: scan ? 'Abrir cámara' : 'Elegir imágenes', onFiles: add });
    let more = null; ctx.stage.append(dz, grid);
    const size = ui.seg([['letter', 'Carta'], ['a4', 'A4'], ['fit', 'Ajustar']], scan ? 'a4' : 'a4', () => 0), ori = ui.select([['auto', 'Automática'], ['p', 'Vertical'], ['l', 'Horizontal']], 'auto'), mar = ui.select([['0', 'Sin márgenes'], ['18', 'Pequeños'], ['36', 'Normales']], scan ? '0' : '18'), q = ui.range({ label: 'Calidad', min: 50, max: 100, step: 5, value: 85 });
    const filt = ui.seg([['none', 'Original'], ['doc', 'Documento'], ['bw', 'B/N'], ['gray', 'Grises']], scan ? 'doc' : 'none');
    ctx.opts.append(ui.opts('Página'), ui.field('Tamaño', size.el), ui.field('Orientación', ori.el), ui.field('Márgenes', mar.el), q.el);
    if (scan) ctx.opts.append(ui.opts('Mejora de escaneo'), ui.field('Filtro', filt.el, 'Documento aclara el fondo y oscurece el texto.'));
    else ctx.opts.append(ui.opts('Filtro'), ui.field('Aplicar a todas', filt.el));
    ctx.primary(scan ? 'Crear PDF' : 'Convertir a PDF', go, { disabled: true });
    async function add(files) {
      for (const f of files) {
        try {
          const bmp = await createImageBitmap(f), k = Math.min(1, 2600 / Math.max(bmp.width, bmp.height)), c = document.createElement('canvas'); c.width = Math.round(bmp.width * k); c.height = Math.round(bmp.height * k); c.getContext('2d').drawImage(bmp, 0, 0, c.width, c.height); bmp.close && bmp.close();
          const t = document.createElement('canvas'), tk = 220 / Math.max(c.width, c.height); t.width = Math.round(c.width * tk); t.height = Math.round(c.height * tk); t.getContext('2d').drawImage(c, 0, 0, t.width, t.height);
          items.push({ id: uid++, name: f.name, canvas: c, thumb: t.toDataURL('image/jpeg', 0.7), rot: 0 });
        } catch (e) { S.toast('No pude leer «' + f.name + '». Prueba con JPG o PNG.', 4500); }
      }
      draw();
    }
    function draw() {
      grid.textContent = ''; dz.classList.toggle('compact', items.length > 0);
      items.forEach((it, i) => { const img = h('img', { src: it.thumb, alt: '' }); img.style.transform = 'rotate(' + it.rot + 'deg)';
        grid.append(h('div', { class: 'ft' }, h('div', { class: 'th' }, img), h('div', { class: 'nm', text: (i + 1) + '. ' + it.name }), h('div', { class: 'ab' },
          ui.ibtn('left', 'Mover antes', () => { if (i > 0) { items.splice(i - 1, 0, items.splice(i, 1)[0]); draw(); } }), ui.ibtn('right', 'Mover después', () => { if (i < items.length - 1) { items.splice(i + 1, 0, items.splice(i, 1)[0]); draw(); } }), ui.ibtn('rotr', 'Girar', () => { it.rot = (it.rot + 90) % 360; draw(); }), ui.ibtn('trash', 'Quitar', () => { items.splice(i, 1); draw(); })))); });
      ctx.enable(items.length > 0);
    }
    async function go() {
      const doc = await PDFDocument.create(), pr = ctx.progress(), margin = +mar.get();
      for (let i = 0; i < items.length; i++) {
        pr.set(i / items.length, 'Imagen ' + (i + 1) + ' de ' + items.length); const it = items[i]; let c = it.canvas;
        if (it.rot) { const r = document.createElement('canvas'), sw = it.rot % 180; r.width = sw ? c.height : c.width; r.height = sw ? c.width : c.height; const x = r.getContext('2d'); x.translate(r.width / 2, r.height / 2); x.rotate(it.rot * Math.PI / 180); x.drawImage(c, -c.width / 2, -c.height / 2); c = r; }
        const f = filt.get(); if (f === 'doc' || f === 'bw') c = docFilter(c, f === 'bw'); else if (f === 'gray') { const g = document.createElement('canvas'); g.width = c.width; g.height = c.height; const x = g.getContext('2d'); x.filter = 'grayscale(1)'; x.drawImage(c, 0, 0); c = g; }
        const img = await doc.embedJpg(await P.jpegOf(c, q.get() / 100));
        let pw, ph; if (size.get() === 'fit') { pw = c.width * 0.48; ph = c.height * 0.48; } else { [pw, ph] = size.get() === 'a4' ? [595.28, 841.89] : [612, 792]; const land = ori.get() === 'l' || (ori.get() === 'auto' && c.width > c.height); if (land) [pw, ph] = [ph, pw]; }
        const page = doc.addPage([pw, ph]), mw = pw - 2 * margin, mh = ph - 2 * margin, k = Math.min(mw / c.width, mh / c.height), w = c.width * k, hh = c.height * k;
        page.drawImage(img, { x: (pw - w) / 2, y: (ph - hh) / 2, width: w, height: hh }); await U.tick();
      }
      pr.remove(); ctx.results([{ name: scan ? 'escaneo.pdf' : 'imagenes.pdf', data: await doc.save() }]);
    }
  };
}
S.register({ id: 'jpg-pdf', title: 'JPG a PDF', desc: 'Convierte imágenes en un PDF. Ajusta orientación y márgenes.', cat: 'hacia', color: COL.jpg, to: 'JPG', open: imagesTool(false) });
S.register({ id: 'scan', title: 'Escanear a PDF', desc: 'Fotografía documentos con la cámara y conviértelos en un PDF limpio.', cat: 'hacia', color: COL.scan, g: 'scan', open: imagesTool(true) });

/* ====== PDF → Word ====== */
const X = (s) => String(s).replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
async function pdfToDocx(pdf, o, onProg) {
  const pagesLines = [], sizes = [];
  for (let n = 1; n <= pdf.numPages; n++) { const t = await P.textLines(pdf, n); pagesLines.push(t); for (const l of t.lines) for (let k = 0; k < l.text.length; k++) sizes.push(l.size); onProg && onProg(n / pdf.numPages * 0.6, 'Leyendo página ' + n); }
  sizes.sort((a, b) => a - b); const body = sizes.length ? sizes[Math.floor(sizes.length / 2)] : 11;
  let rels = '', media = [], rid = 10, docPr = 1, bodyXml = '';
  for (let n = 0; n < pagesLines.length; n++) {
    const { lines, width, height } = pagesLines[n];
    if (!lines.length && o.images) {
      const c = await P.renderCanvas(pdf, n + 1, 1.6), jpg = await P.jpegOf(c, 0.82), id = 'rId' + (rid++); media.push({ name: 'p' + (n + 1) + '.jpg', data: jpg }); rels += '<Relationship Id="' + id + '" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/image" Target="media/p' + (n + 1) + '.jpg"/>';
      const cx = 5943600, cy = Math.round(cx * height / width); docPr++;
      bodyXml += '<w:p><w:r><w:drawing><wp:inline distT="0" distB="0" distL="0" distR="0"><wp:extent cx="' + cx + '" cy="' + cy + '"/><wp:docPr id="' + docPr + '" name="Página ' + (n + 1) + '"/><a:graphic xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main"><a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/picture"><pic:pic xmlns:pic="http://schemas.openxmlformats.org/drawingml/2006/picture"><pic:nvPicPr><pic:cNvPr id="' + docPr + '" name="p' + (n + 1) + '.jpg"/><pic:cNvPicPr/></pic:nvPicPr><pic:blipFill><a:blip r:embed="' + id + '"/><a:stretch><a:fillRect/></a:stretch></pic:blipFill><pic:spPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="' + cx + '" cy="' + cy + '"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></pic:spPr></pic:pic></a:graphicData></a:graphic></wp:inline></w:drawing></w:r></w:p>';
    } else {
      const paras = []; let cur = null;
      for (const l of lines) {
        const head = l.size >= body * 1.25 && l.text.length < 140, gap = cur ? l.y - cur.lastY : 0, lh = cur ? cur.size * 1.7 : 0;
        const same = cur && !head && !cur.head && Math.abs(l.size - cur.size) < 1.2 && gap <= lh && Math.abs(l.x - cur.x0) < Math.max(14, l.size * 2) && !/^([•\-–·▪]|\d+[.)])\s/.test(l.text);
        if (same) { cur.text += (/-$/.test(cur.text) ? '' : ' ') + l.text; cur.lastY = l.y; } else { cur = { text: l.text, size: l.size, x0: l.x, lastY: l.y, head }; paras.push(cur); }
      }
      for (const p of paras) { const sz = Math.max(16, Math.min(72, Math.round(p.size / body * 22))); bodyXml += '<w:p><w:pPr><w:spacing w:after="' + (p.head ? 160 : 120) + '"/></w:pPr><w:r><w:rPr>' + (p.head ? '<w:b/>' : '') + '<w:sz w:val="' + sz + '"/></w:rPr><w:t xml:space="preserve">' + X(p.text) + '</w:t></w:r></w:p>'; }
    }
    if (o.breaks && n < pagesLines.length - 1) bodyXml += '<w:p><w:r><w:br w:type="page"/></w:r></w:p>';
  }
  if (!bodyXml) bodyXml = '<w:p/>';
  const z = new JSZip();
  z.file('[Content_Types].xml', '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Default Extension="jpg" ContentType="image/jpeg"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/></Types>');
  z.file('_rels/.rels', '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>');
  z.file('word/_rels/document.xml.rels', '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' + rels + '</Relationships>');
  z.file('word/document.xml', '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" xmlns:wp="http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing"><w:body>' + bodyXml + '<w:sectPr><w:pgSz w:w="12240" w:h="15840"/><w:pgMar w:top="1134" w:right="1134" w:bottom="1134" w:left="1134" w:header="708" w:footer="708" w:gutter="0"/></w:sectPr></w:body></w:document>');
  for (const m of media) z.file('word/media/' + m.name, m.data);
  return z.generateAsync({ type: 'uint8array', compression: 'DEFLATE' });
}
S.register({ id: 'pdf-word', title: 'PDF a Word', desc: 'Convierte tus PDF en documentos DOCX que puedes editar.', cat: 'desde', color: COL.w, from: 'W', open(ctx) {
  ctx.pdfInput({ onLoad(info) {
    const brk = ui.check('Mantener los saltos de página', true), img = ui.check('Insertar como imagen las páginas sin texto (escaneadas)', true);
    ctx.opts.append(ui.opts('Opciones'), brk.el, img.el, ui.note('Se recupera el texto y los títulos. Tablas, columnas y gráficos complejos pueden requerir ajustes. Si el PDF es un escaneo, usa antes «OCR PDF».'));
    ctx.primary('Convertir a Word', async () => { const pr = ctx.progress(); const bytes = await pdfToDocx(info.pdf, { breaks: brk.get(), images: img.get() }, (f, m) => pr.set(f, m)); pr.remove(); ctx.results([{ name: baseName(info.name) + '.docx', data: bytes }], { noPluma: true }); });
  } });
} });

/* ====== PDF → PowerPoint ====== */
S.register({ id: 'pdf-ppt', title: 'PDF a PowerPoint', desc: 'Convierte cada página en una diapositiva.', cat: 'desde', color: COL.p, from: 'P', open(ctx) {
  ctx.pdfInput({ onLoad(info) {
    const mode = ui.seg([['img', 'Imagen fiel'], ['txt', 'Texto editable']], 'img'), q = ui.range({ label: 'Calidad de imagen', min: 50, max: 100, step: 5, value: 80 });
    ctx.opts.append(ui.opts('Estilo'), mode.el, q.el, ui.note('«Imagen fiel» conserva el diseño exacto. «Texto editable» crea cuadros de texto en su posición para que puedas modificarlos; no incluye imágenes ni gráficos.'));
    ctx.primary('Convertir a PowerPoint', async () => {
      const pr = ctx.progress(), first = await info.pdf.getPage(1), vp = first.getViewport({ scale: 1 }), W = vp.width / 72, H = vp.height / 72, pptx = new PptxGenJS();
      pptx.defineLayout({ name: 'PDF', width: W, height: H }); pptx.layout = 'PDF';
      for (let n = 1; n <= info.count; n++) {
        pr.set((n - 1) / info.count, 'Diapositiva ' + n + ' de ' + info.count); const slide = pptx.addSlide();
        if (mode.get() === 'img') { const c = await P.renderCanvas(info.pdf, n, 2), jpg = await P.jpegOf(c, q.get() / 100); slide.addImage({ data: 'image/jpeg;base64,' + b64(jpg), x: 0, y: 0, w: W, h: H }); c.width = c.height = 1; }
        else { const { lines, width } = await P.textLines(info.pdf, n); for (const l of lines) slide.addText(l.text, { x: l.x / 72, y: Math.max(0, (l.y - l.size * 0.9) / 72), w: Math.max(0.5, (width - l.x) / 72 + 0.1), h: l.size * 1.3 / 72, fontSize: Math.max(6, Math.round(l.size * 10) / 10), fontFace: 'Arial', color: '000000', margin: 0, valign: 'top', fit: 'none', wrap: false }); }
        await U.tick();
      }
      const out = new Uint8Array(await pptx.write({ outputType: 'arraybuffer' })); pr.remove(); ctx.results([{ name: baseName(info.name) + '.pptx', data: out }], { noPluma: true });
    });
  } });
} });

/* ====== PDF → Excel ====== */
const toNum = (s) => { const t = s.trim(); if (/^-?\d{1,3}(,\d{3})+(\.\d+)?$/.test(t)) return parseFloat(t.replace(/,/g, '')); if (/^-?\d+(\.\d+)?$/.test(t)) return parseFloat(t); if (/^-?\d+(\.\d+)?%$/.test(t)) return parseFloat(t) / 100; return s; };
function rowsFromLines(lines) {
  const xs = [...new Set(lines.flatMap(l => l.cells.map(c => Math.round(c.x))))].sort((a, b) => a - b), starts = [];
  for (const x of xs) { if (!starts.length || x - starts[starts.length - 1] > 14) starts.push(x); }
  return lines.map(l => { const row = []; for (const c of l.cells) { let k = 0; for (let i = 0; i < starts.length; i++) if (starts[i] <= c.x + 8) k = i; row[k] = row[k] ? row[k] + ' ' + c.text : c.text; } return Array.from(row, v => v == null ? '' : toNum(v)); });
}
S.register({ id: 'pdf-excel', title: 'PDF a Excel', desc: 'Pasa los datos de tus PDF a hojas de cálculo en segundos.', cat: 'desde', color: COL.x, from: 'X', open(ctx) {
  ctx.pdfInput({ onLoad(info) {
    const mode = ui.seg([['sheets', 'Una hoja por página'], ['one', 'Todo en una hoja']], 'sheets');
    ctx.opts.append(ui.opts('Organización'), mode.el, ui.note('Las filas y columnas se detectan por la posición del texto. Funciona mejor con tablas sencillas de PDF con texto (no escaneados).'));
    ctx.primary('Convertir a Excel', async () => {
      const wb = XLSX.utils.book_new(), pr = ctx.progress(), all = []; let any = false;
      for (let n = 1; n <= info.count; n++) {
        pr.set((n - 1) / info.count, 'Página ' + n); const { lines } = await P.textLines(info.pdf, n), rows = rowsFromLines(lines); if (rows.length) any = true;
        if (mode.get() === 'sheets') XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(rows.length ? rows : [['']]), 'Página ' + n); else { if (all.length) all.push([]); all.push(['— Página ' + n + ' —']); all.push(...rows); }
        await U.tick();
      }
      if (!any) { pr.remove(); throw new Error('No encontré texto en este PDF. Si es un escaneo, usa antes «OCR PDF».'); }
      if (mode.get() === 'one') XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(all), 'Datos');
      const out = new Uint8Array(XLSX.write(wb, { type: 'array', bookType: 'xlsx' })); pr.remove(); ctx.results([{ name: baseName(info.name) + '.xlsx', data: out }], { noPluma: true });
    });
  } });
} });

/* ====== Word → PDF ====== */
function docTool(kind) {
  return function open(ctx) {
    const isW = kind === 'word';
    const dz = ui.dropzone({ accept: isW ? '.docx' : '.xlsx,.xls,.csv,.ods', title: isW ? 'Suelta tu documento de Word aquí' : 'Suelta tu hoja de cálculo aquí', hint: isW ? 'Formato .docx' : 'Formatos .xlsx, .xls, .csv', label: 'Elegir archivo', onFiles: async ([f]) => { file = f; dz.replaceWith(ui.fhead({ name: f.name, size: f.size }, () => S.reopen())); ctx.enable(true); } });
    let file = null; ctx.stage.append(dz);
    const size = ui.seg([['letter', 'Carta'], ['a4', 'A4']], 'letter'), land = ui.check('Horizontal', !isW);
    ctx.opts.append(ui.opts('Página'), ui.field('Tamaño', size.el), land.el, ui.note(isW ? 'Se conservan títulos, párrafos, listas, tablas e imágenes. Los estilos avanzados (columnas, cuadros de texto, fuentes especiales) se simplifican.' : 'Cada hoja se convierte en una tabla. Se respetan los textos y números tal como se muestran.'));
    ctx.primary('Convertir a PDF', async () => {
      const bytes = await readBytes(file), pr = ctx.progress(); pr.set(0.2, 'Leyendo el archivo…'); let html = '';
      if (isW) { const r = await mammoth.convertToHtml({ arrayBuffer: bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) }); html = r.value; }
      else {
        const wb = XLSX.read(bytes, { type: 'array' });
        for (const nm of wb.SheetNames) { const rows = XLSX.utils.sheet_to_json(wb.Sheets[nm], { header: 1, raw: false, defval: '' }).filter(r => r.some(c => String(c).trim() !== '')); if (!rows.length) continue; const w = Math.max(...rows.map(r => r.length)); html += '<h2>' + esc(nm) + '</h2><table>' + rows.map((r, i) => '<tr>' + Array.from({ length: w }, (_, k) => '<' + (i === 0 ? 'th' : 'td') + '>' + esc(r[k] == null ? '' : r[k]) + '</' + (i === 0 ? 'th' : 'td') + '>').join('') + '</tr>').join('') + '</table>'; }
        if (!html) { pr.remove(); throw new Error('La hoja de cálculo no tiene datos.'); }
      }
      pr.set(0.6, 'Creando el PDF…'); const out = await htmlToPdf(html, { size: size.get(), landscape: land.get(), margin: isW ? 56 : 36, fontSize: isW ? 11 : 10 });
      pr.remove(); ctx.results([{ name: baseName(file.name) + '.pdf', data: out }]);
    }, { disabled: true });
  };
}
S.register({ id: 'word-pdf', title: 'Word a PDF', desc: 'Convierte documentos DOCX en PDF fáciles de compartir.', cat: 'hacia', color: COL.w, to: 'W', open: docTool('word') });
S.register({ id: 'excel-pdf', title: 'Excel a PDF', desc: 'Convierte hojas de cálculo en PDF fáciles de leer.', cat: 'hacia', color: COL.x, to: 'X', open: docTool('excel') });

/* ====== PowerPoint → PDF ====== */
async function pptxToPdf(bytes, onProg) {
  const z = await JSZip.loadAsync(bytes), E = 12700;
  const xml = async (p) => { const f = z.file(p); return f ? new DOMParser().parseFromString(await f.async('string'), 'application/xml') : null; };
  const resolve = (base, t) => new URL(t, 'http://x/' + base).pathname.slice(1);
  const relsOf = async (p) => { const d = await xml(p.replace(/([^/]+)$/, '_rels/$1.rels')), m = {}; if (d) for (const r of d.getElementsByTagName('Relationship')) m[r.getAttribute('Id')] = { t: resolve(p, r.getAttribute('Target')), type: r.getAttribute('Type') }; return m; };
  const pres = await xml('ppt/presentation.xml'); if (!pres) throw new Error('El archivo no parece una presentación .pptx válida.');
  const sz = pres.getElementsByTagName('p:sldSz')[0], W = +sz.getAttribute('cx') / E, H = +sz.getAttribute('cy') / E, prels = await relsOf('ppt/presentation.xml');
  const slides = [...pres.getElementsByTagName('p:sldId')].map(s => prels[s.getAttribute('r:id')]).filter(Boolean).map(r => r.t);
  const doc = await PDFDocument.create(), kit = await makeKit(doc), imgs = new Map();
  const xfrm = (el) => { const sp = el.getElementsByTagName('p:spPr')[0]; const x = sp && sp.getElementsByTagName('a:xfrm')[0]; if (!x) return null; const o = x.getElementsByTagName('a:off')[0], e = x.getElementsByTagName('a:ext')[0]; return o && e ? { x: +o.getAttribute('x') / E, y: +o.getAttribute('y') / E, w: +e.getAttribute('cx') / E, h: +e.getAttribute('cy') / E } : null; };
  const phOf = (el) => { const p = el.getElementsByTagName('p:ph')[0]; return p ? { type: p.getAttribute('type') || 'body', idx: p.getAttribute('idx') } : null; };
  const inherit = (ph, docs) => { for (const d of docs) { if (!d) continue; for (const sp of d.getElementsByTagName('p:sp')) { const q = phOf(sp); if (q && ((ph.idx && q.idx === ph.idx) || (!ph.idx && q.type === ph.type) || (ph.type === 'ctrTitle' && q.type === 'title'))) { const x = xfrm(sp); if (x) return x; } } } return null; };
  const rgbOf = (el) => { const c = el.getElementsByTagName('a:srgbClr')[0]; return c ? hexCol('#' + c.getAttribute('val')) : null; };
  for (let si = 0; si < slides.length; si++) {
    onProg && onProg(si / slides.length, 'Diapositiva ' + (si + 1) + ' de ' + slides.length);
    const sd = await xml(slides[si]); if (!sd) continue; const rels = await relsOf(slides[si]), lay = Object.values(rels).find(r => /slideLayout$/.test(r.type)), layDoc = lay ? await xml(lay.t) : null;
    const lrels = lay ? await relsOf(lay.t) : {}, mas = Object.values(lrels).find(r => /slideMaster$/.test(r.type)), masDoc = mas ? await xml(mas.t) : null;
    const page = doc.addPage([W, H]), tree = sd.getElementsByTagName('p:spTree')[0]; if (!tree) continue;
    const bg = sd.getElementsByTagName('p:bg')[0]; const bgc = bg && rgbOf(bg); if (bgc) page.drawRectangle({ x: 0, y: 0, width: W, height: H, color: bgc });
    for (const el of tree.getElementsByTagName('*')) {
      const tg = el.tagName; if (tg !== 'p:sp' && tg !== 'p:pic') continue;
      let b = xfrm(el); const ph = phOf(el); if (!b && ph) b = inherit(ph, [layDoc, masDoc]); if (!b) continue;
      if (tg === 'p:pic') {
        const bl = el.getElementsByTagName('a:blip')[0], r = bl && rels[bl.getAttribute('r:embed')]; if (!r) continue;
        try { let img = imgs.get(r.t); if (!img) { const f = z.file(r.t); if (!f) continue; const u = await f.async('uint8array'); img = /\.png$/i.test(r.t) ? await doc.embedPng(u) : await doc.embedJpg(u); imgs.set(r.t, img); } page.drawImage(img, { x: b.x, y: H - b.y - b.h, width: b.w, height: b.h }); } catch (e) { /* formato de imagen no compatible */ }
        continue;
      }
      const spPr = el.getElementsByTagName('p:spPr')[0], fill = spPr && [...spPr.children].find(c => c.tagName === 'a:solidFill'), fc = fill && rgbOf(fill);
      if (fc) page.drawRectangle({ x: b.x, y: H - b.y - b.h, width: b.w, height: b.h, color: fc });
      const tb = el.getElementsByTagName('p:txBody')[0]; if (!tb) continue;
      const defSz = ph && /title/i.test(ph.type) ? 32 : 18, inset = 5; const paras = [];
      for (const p of tb.getElementsByTagName('a:p')) {
        const runs = [], ppr = p.getElementsByTagName('a:pPr')[0], bullet = ppr && ppr.getElementsByTagName('a:buChar')[0], algn = ppr && ppr.getAttribute('algn');
        for (const n of p.children) {
          if (n.tagName === 'a:br') runs.push({ t: '\n', size: defSz }); if (n.tagName !== 'a:r') continue; const rp = n.getElementsByTagName('a:rPr')[0], t = n.getElementsByTagName('a:t')[0]; if (!t) continue;
          runs.push({ t: t.textContent, size: rp && rp.getAttribute('sz') ? +rp.getAttribute('sz') / 100 : defSz, b: !!rp && rp.getAttribute('b') === '1' || (ph && /title/i.test(ph.type)), i: !!rp && rp.getAttribute('i') === '1', color: (rp && rgbOf(rp)) || undefined });
        }
        if (bullet && runs.length) runs.unshift({ t: '• ', size: runs[0].size });
        paras.push({ runs, align: algn === 'ctr' ? 'center' : algn === 'r' ? 'right' : 'left' });
      }
      let scale = 1; const lay2 = () => paras.map(p => ({ al: p.align, lines: kit.layout(p.runs.map(r => ({ ...r, size: r.size * scale })), Math.max(10, b.w - 2 * inset)) }));
      let L = lay2(); const total = (L2) => L2.reduce((a, p) => a + p.lines.reduce((s, l) => s + (l.h || 14), 0) + 2, 0);
      for (let k = 0; k < 6 && total(L) > b.h - 2 * inset && scale > 0.45; k++) { scale *= 0.88; L = lay2(); }
      let ty = b.y + inset; if (ph && /ctrTitle|title/i.test(ph.type) && total(L) < b.h) ty = b.y + (b.h - total(L)) / 2;
      for (const p of L) { for (const ln of p.lines) { kit.drawLine(page, ln, b.x + inset, ty, H, b.w - 2 * inset, p.al); ty += ln.h || 14; } ty += 2; }
    }
    await U.tick();
  }
  if (!doc.getPageCount()) throw new Error('No encontré diapositivas en el archivo.');
  doc.setProducer('Pluma PDF'); return doc.save();
}
S.register({ id: 'ppt-pdf', title: 'PowerPoint a PDF', desc: 'Convierte presentaciones PPTX en PDF fáciles de ver.', cat: 'hacia', color: COL.p, to: 'P', open(ctx) {
  let file = null; const dz = ui.dropzone({ accept: '.pptx', title: 'Suelta tu presentación aquí', hint: 'Formato .pptx', label: 'Elegir archivo', onFiles: ([f]) => { file = f; dz.replaceWith(ui.fhead({ name: f.name, size: f.size }, () => S.reopen())); ctx.enable(true); } });
  ctx.stage.append(dz); ctx.opts.append(ui.opts('Conversión'), ui.note('Se convierten textos, imágenes y formas con relleno liso. Los fondos con degradado, animaciones, gráficos y tablas no se incluyen: revisa el resultado.', 'warnb'));
  ctx.primary('Convertir a PDF', async () => { const pr = ctx.progress(), out = await pptxToPdf(await readBytes(file), (f, m) => pr.set(f, m)); pr.remove(); ctx.results([{ name: baseName(file.name) + '.pdf', data: out }]); }, { disabled: true });
} });
})();

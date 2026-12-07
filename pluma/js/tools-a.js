'use strict';
/* Organizar y optimizar: unir, dividir, comprimir, organizar, rotar, recortar, números de página, reparar. Más marca de agua. */
(() => {
const S = window.Suite, { h, ui, pdf: P, util: U } = S, { fmt, baseName, readBytes } = U;
const { PDFDocument, degrees, rgb, StandardFonts } = PDFLib;
const C = { org: '#e8613f', cmp: '#6aa843', rep: '#2f9e8f', wm: '#a65b98' };
const rotOf = (page) => ((page.getRotation().angle % 360) + 360) % 360;
const accept = 'application/pdf,.pdf';

/* Vista previa de la primera página con un efecto aplicado (se genera un PDF de una página y se dibuja) */
function makePreviewer(host, info, getIdx) {
  const cv = h('canvas'), wrap = h('div', { class: 'viewer' }, cv), cap = h('div', { class: 'hintx', style: { textAlign: 'center' } });
  host.append(wrap, cap); let tok = 0, src = null, timer = null;
  const run = async (fn) => {
    const my = ++tok;
    try {
      src = src || await P.lib(info.bytes); const idx = getIdx();
      const d = await PDFDocument.create(); const [p] = await d.copyPages(src, [idx]); d.addPage(p); await fn(d, d.getPage(0), idx);
      const bytes = await d.save(); if (my !== tok) return;
      const doc = await pdfjsLib.getDocument({ data: bytes }).promise, pg = await doc.getPage(1), w = pg.getViewport({ scale: 1 }).width;
      const c = await P.renderCanvas(doc, 1, Math.min(2, 640 / w)); doc.destroy(); if (my !== tok) return;
      cv.width = c.width; cv.height = c.height; cv.getContext('2d').drawImage(c, 0, 0); cap.textContent = 'Vista previa de la página ' + (idx + 1);
    } catch (e) { console.error(e); cap.textContent = 'No se pudo generar la vista previa.'; }
  };
  return (fn) => { clearTimeout(timer); timer = setTimeout(() => run(fn), 180); };
}
const hexToRgb = (hx) => { const n = parseInt(hx.slice(1), 16); return rgb((n >> 16 & 255) / 255, (n >> 8 & 255) / 255, (n & 255) / 255); };

/* ============ Unir ============ */
S.register({ id: 'merge', title: 'Unir PDF', desc: 'Combina varios PDF en el orden que quieras.', cat: 'organizar', color: C.org, g: 'merge', open(ctx) {
  const items = [], grid = h('div', { class: 'fgrid' });
  const dz = ui.dropzone({ accept, multiple: true, title: 'Suelta tus PDF aquí', hint: 'Añade varios y ordénalos con las flechas', label: 'Elegir PDF', onFiles: add });
  ctx.stage.append(dz, grid);
  const info = h('div', { class: 'note', text: 'Añade al menos dos PDF.' });
  const sortBtn = ui.btn('Ordenar por nombre', () => { items.sort((a, b) => a.name.localeCompare(b.name, 'es', { numeric: true })); draw(); }, 'ghostb');
  ctx.opts.append(ui.opts('Orden'), info, sortBtn);
  ctx.primary('Unir PDF', go, { disabled: true });
  async function add(files) {
    for (const f of files) {
      try { const bytes = await readBytes(f), pdf = await P.open(bytes, f.name); items.push({ f, name: f.name, bytes, pdf, count: pdf.numPages, size: f.size }); draw(); }
      catch (e) { S.toast(f.name + ': ' + S.friendly(e), 5000); }
    }
  }
  function draw() {
    grid.textContent = ''; dz.classList.toggle('compact', items.length > 0);
    items.forEach((it, i) => {
      const img = h('img', { alt: '' }); P.thumbURL(it.pdf, 1, 220).then(u => img.src = u);
      grid.append(h('div', { class: 'ft' }, h('div', { class: 'th' }, img), h('div', { class: 'nm', text: (i + 1) + '. ' + it.name }), h('div', { class: 'mt', text: it.count + ' pág · ' + fmt(it.size) }),
        h('div', { class: 'ab' }, ui.ibtn('left', 'Mover antes', () => { if (i > 0) { items.splice(i - 1, 0, items.splice(i, 1)[0]); draw(); } }), ui.ibtn('right', 'Mover después', () => { if (i < items.length - 1) { items.splice(i + 1, 0, items.splice(i, 1)[0]); draw(); } }), ui.ibtn('trash', 'Quitar', () => { items.splice(i, 1); draw(); }))));
    });
    const pages = items.reduce((a, b) => a + b.count, 0);
    info.textContent = items.length < 2 ? 'Añade al menos dos PDF.' : items.length + ' archivos · ' + pages + ' páginas en total.';
    ctx.enable(items.length >= 2);
  }
  async function go() {
    const pr = ctx.progress(), out = await PDFDocument.create();
    for (let i = 0; i < items.length; i++) {
      pr.set(i / items.length, 'Uniendo ' + items[i].name + '…'); const src = await P.lib(items[i].bytes);
      (await out.copyPages(src, src.getPageIndices())).forEach(p => out.addPage(p)); await U.tick();
    }
    const bytes = await out.save(); pr.remove(); ctx.results([{ name: 'unido.pdf', data: bytes }]);
  }
} });

/* ============ Dividir ============ */
S.register({ id: 'split', title: 'Dividir PDF', desc: 'Separa una página o un conjunto en archivos independientes.', cat: 'organizar', color: C.org, g: 'split', open(ctx) {
  ctx.pdfInput({ onLoad(info) {
    let mode = 'select'; const sel = new Set(), host = h('div'), bar = h('div', { class: 'tbar' });
    const ranges = ui.text({ placeholder: 'Ej. 1-3, 5, 8-' }), merge = ui.check('Unir todos los rangos en un solo PDF', false), every = ui.text({ value: '2', type: 'number' }), eachSel = ui.check('Cada página seleccionada en su propio archivo', false);
    const optHost = h('div', { style: { display: 'flex', flexDirection: 'column', gap: '14px' } });
    const seg = ui.seg([['select', 'Elegir'], ['ranges', 'Rangos'], ['every', 'Cada N'], ['each', 'Todas']], mode, v => { mode = v; opts(); drawBar(); grid(); });
    ctx.opts.append(ui.opts('Modo de división'), seg.el, optHost);
    ctx.stage.append(bar, host);
    function opts() {
      optHost.textContent = '';
      if (mode === 'select') optHost.append(ui.note('Toca las páginas que quieres extraer.'), eachSel.el);
      if (mode === 'ranges') optHost.append(ui.field('Páginas o rangos', ranges.el, 'Cada rango genera un archivo.'), merge.el);
      if (mode === 'every') optHost.append(ui.field('Páginas por archivo', every.el));
      if (mode === 'each') optHost.append(ui.note('Se creará un PDF por cada página (' + info.count + ' archivos).'));
    }
    function drawBar() {
      bar.textContent = ''; if (mode !== 'select') { bar.style.display = 'none'; return; } bar.style.display = '';
      bar.append(ui.btn('Seleccionar todas', () => { for (let i = 0; i < info.count; i++) sel.add(i); grid(); drawBar(); }, 'sm'), ui.btn('Ninguna', () => { sel.clear(); grid(); drawBar(); }, 'sm'), h('span', { class: 'sp' }), h('span', { class: 'hintx', text: sel.size + ' seleccionadas' }));
    }
    function grid() { ui.pageGrid(host, info.pdf, Array.from({ length: info.count }, (_, i) => ({ src: i, sel: mode === 'select' && sel.has(i) })), { onTap: (i) => { if (mode !== 'select') return; sel.has(i) ? sel.delete(i) : sel.add(i); grid(); drawBar(); } }); }
    opts(); drawBar(); grid();
    ctx.primary('Dividir', async () => {
      const src = await P.lib(info.bytes), base = baseName(info.name), files = [];
      const extract = async (idx) => { const d = await PDFDocument.create(); (await d.copyPages(src, idx)).forEach(p => d.addPage(p)); return d.save(); };
      const one = (i) => ({ name: base + '_p' + (i + 1) + '.pdf', idx: [i] });
      let jobs = [];
      if (mode === 'select') { if (!sel.size) throw new Error('Toca al menos una página.'); const idx = [...sel].sort((a, b) => a - b); jobs = eachSel.get() ? idx.map(one) : [{ name: base + '_seleccion.pdf', idx }]; }
      else if (mode === 'ranges') { const r = P.parseRanges(ranges.get(), info.count); jobs = merge.get() ? [{ name: base + '_rangos.pdf', idx: P.rangeIdx(r) }] : r.map(([a, b]) => ({ name: base + (a === b ? '_p' + a : '_p' + a + '-' + b) + '.pdf', idx: P.rangeIdx([[a, b]]) })); }
      else if (mode === 'every') { const n = Math.max(1, parseInt(every.get(), 10) || 1); for (let a = 1; a <= info.count; a += n) { const b = Math.min(info.count, a + n - 1); jobs.push({ name: base + '_p' + a + (b > a ? '-' + b : '') + '.pdf', idx: P.rangeIdx([[a, b]]) }); } }
      else jobs = Array.from({ length: info.count }, (_, i) => one(i));
      const pr = ctx.progress();
      for (let i = 0; i < jobs.length; i++) { pr.set(i / jobs.length, 'Creando ' + jobs[i].name); files.push({ name: jobs[i].name, data: await extract(jobs[i].idx) }); await U.tick(); }
      pr.remove(); ctx.results(files, { zipName: base + '_dividido' });
    });
  } });
} });

/* ============ Comprimir ============ */
async function recompressImages(bytes, q, maxPx, onProg) {
  const doc = await P.lib(bytes), cx = doc.context, N = PDFLib.PDFName, refs = []; let saved = 0;
  const filtersOf = (d) => { const f = d.get(N.of('Filter')); if (!f) return []; if (f instanceof PDFLib.PDFArray) return f.asArray().map(x => x.asString ? x.asString().replace(/^\//, '') : String(x).replace(/^\//, '')); return [String(f).replace(/^\//, '')]; };
  const numOf = (d, k) => { const v = d.get(N.of(k)); return v && v.asNumber ? v.asNumber() : null; };
  for (const [ref, obj] of cx.enumerateIndirectObjects()) {
    if (!(obj instanceof PDFLib.PDFRawStream)) continue; const d = obj.dict;
    if (d.get(N.of('Subtype')) !== N.of('Image')) continue;
    const fl = filtersOf(d); if (fl.some(f => /^(JPXDecode|CCITTFaxDecode|JBIG2Decode)$/.test(f))) continue;
    if (d.get(N.of('ImageMask')) && String(d.get(N.of('ImageMask'))) === 'true') continue;
    refs.push([ref, obj, fl]);
  }
  let n = 0;
  for (const [ref, obj, fl] of refs) {
    n++; onProg && onProg(n / refs.length);
    try {
      const d = obj.dict, isDct = fl[fl.length - 1] === 'DCTDecode'; let bmp, orig = obj.contents.length;
      if (isDct) {
        let src = obj.contents; if (fl.length > 1) { const d2 = d.clone(cx); d2.set(N.of('Filter'), cx.obj(fl.slice(0, -1).map(f => N.of(f)))); src = PDFLib.decodePDFRawStream(PDFLib.PDFRawStream.of(d2, obj.contents)).decode(); }
        bmp = await createImageBitmap(new Blob([src], { type: 'image/jpeg' }));
      } else {
        const cs = d.get(N.of('ColorSpace')), bpc = numOf(d, 'BitsPerComponent'), w0 = numOf(d, 'Width'), h0 = numOf(d, 'Height'), isRGB = cs === N.of('DeviceRGB'), isGray = cs === N.of('DeviceGray');
        if (!(isRGB || isGray) || bpc !== 8 || !w0 || !h0 || d.get(N.of('Mask')) || d.get(N.of('Decode')) || orig < 30000) continue;
        const raw = PDFLib.decodePDFRawStream(obj).decode(), comp = isRGB ? 3 : 1; if (raw.length < w0 * h0 * comp) continue;
        const id = new ImageData(w0, h0), px = id.data; for (let i = 0, j = 0; i < w0 * h0; i++) { if (isRGB) { px[i * 4] = raw[j++]; px[i * 4 + 1] = raw[j++]; px[i * 4 + 2] = raw[j++]; } else { px[i * 4] = px[i * 4 + 1] = px[i * 4 + 2] = raw[j++]; } px[i * 4 + 3] = 255; }
        bmp = await createImageBitmap(id);
      }
      const k = Math.min(1, maxPx / Math.max(bmp.width, bmp.height)), w = Math.max(1, Math.round(bmp.width * k)), hh = Math.max(1, Math.round(bmp.height * k));
      const c = document.createElement('canvas'); c.width = w; c.height = hh; const x = c.getContext('2d'); x.fillStyle = '#fff'; x.fillRect(0, 0, w, hh); x.drawImage(bmp, 0, 0, w, hh); bmp.close && bmp.close();
      const out = await P.jpegOf(c, q); if (out.length >= orig * 0.92) continue;
      const dict = d.clone(cx); dict.set(N.of('Width'), PDFLib.PDFNumber.of(w)); dict.set(N.of('Height'), PDFLib.PDFNumber.of(hh)); dict.set(N.of('Filter'), N.of('DCTDecode'));
      dict.set(N.of('ColorSpace'), N.of('DeviceRGB')); dict.set(N.of('BitsPerComponent'), PDFLib.PDFNumber.of(8));
      for (const key of ['Decode', 'Length', 'DecodeParms', 'DP']) dict.delete(N.of(key));
      cx.assign(ref, PDFLib.PDFRawStream.of(dict, out)); saved += orig - out.length;
    } catch (e) { /* imagen no compatible: se deja igual */ }
    await U.tick();
  }
  return { bytes: await doc.save({ useObjectStreams: true }), images: refs.length, saved };
}
async function rasterize(pdfjsDoc, { dpi, q, gray, onProg, pages }) {
  const out = await PDFDocument.create(), list = pages || Array.from({ length: pdfjsDoc.numPages }, (_, i) => i + 1);
  for (let i = 0; i < list.length; i++) {
    const n = list[i], pg = await pdfjsDoc.getPage(n), base = pg.getViewport({ scale: 1 });
    const c = await P.renderCanvas(pdfjsDoc, n, dpi / 72); let src = c;
    if (gray) { src = document.createElement('canvas'); src.width = c.width; src.height = c.height; const g = src.getContext('2d'); g.filter = 'grayscale(1)'; g.drawImage(c, 0, 0); }
    const img = await out.embedJpg(await P.jpegOf(src, q)), page = out.addPage([base.width, base.height]);
    page.drawImage(img, { x: 0, y: 0, width: base.width, height: base.height }); c.width = c.height = 1;
    onProg && onProg((i + 1) / list.length, i + 1, list.length); await U.tick();
  }
  out.setProducer('Pluma PDF'); return out.save({ useObjectStreams: true });
}
S.rasterize = rasterize;
S.register({ id: 'compress', title: 'Comprimir PDF', desc: 'Reduce el tamaño del archivo cuidando la calidad.', cat: 'organizar', color: C.cmp, g: 'compress', open(ctx) {
  const files = [], list = h('div', { style: { display: 'flex', flexDirection: 'column', gap: '10px' } });
  let mode = 'smart';
  const dz = ui.dropzone({ accept, multiple: true, title: 'Suelta tus PDF aquí', hint: 'Puedes comprimir varios a la vez', label: 'Elegir PDF', onFiles: (fs) => { fs.forEach(f => files.push({ f, status: 'espera' })); draw(); } });
  ctx.stage.append(dz, list);
  const presets = [['hi', 'Alta calidad', 150, 80], ['mid', 'Equilibrada', 110, 62], ['lo', 'Máxima compresión', 72, 42]];
  const dpi = ui.range({ label: 'Resolución', min: 50, max: 200, step: 5, value: 110, show: v => v + ' ppp' }), q = ui.range({ label: 'Calidad JPEG', min: 20, max: 95, step: 5, value: 62 }), gray = ui.check('Convertir a escala de grises', false);
  const seg = ui.seg(presets.map(p => [p[0], p[1]]), 'mid', v => { const p = presets.find(x => x[0] === v); dpi.set(p[2]); q.set(p[3]); });
  const modeSeg = ui.seg([['smart', 'Inteligente'], ['raster', 'Máxima'], ['light', 'Ligera']], mode, v => { mode = v; hint.textContent = HINTS[v]; adv.style.display = v === 'light' ? 'none' : ''; dpi.el.style.display = v === 'smart' || v === 'raster' ? '' : 'none'; gray.el.style.display = v === 'raster' ? '' : 'none'; });
  const HINTS = { smart: 'Reduce las imágenes dentro del PDF y conserva texto, enlaces y vectores.', raster: 'Mayor reducción. Convierte cada página en imagen: el texto deja de ser seleccionable.', light: 'Solo reorganiza el archivo. Conserva todo, pero el ahorro suele ser pequeño.' };
  const hint = h('div', { class: 'note', text: HINTS.smart }), adv = h('div', { style: { display: 'flex', flexDirection: 'column', gap: '14px' } }, ui.field('Nivel', seg.el), dpi.el, q.el, gray.el);
  gray.el.style.display = 'none';
  ctx.opts.append(ui.opts('Método'), modeSeg.el, hint, adv);
  ctx.primary('Comprimir', go, { disabled: true });
  function draw() {
    list.textContent = ''; dz.classList.toggle('compact', files.length > 0);
    files.forEach((it, i) => list.append(h('div', { class: 'fhead' }, h('span', { class: 'fn', text: it.f.name }), h('span', { class: 'fm', text: fmt(it.f.size) + (it.out ? ' → ' + fmt(it.out.length) : '') }), ui.ibtn('x', 'Quitar', () => { files.splice(i, 1); draw(); }))));
    ctx.enable(files.length > 0);
  }
  async function go() {
    const done = [], pr = ctx.progress();
    for (let i = 0; i < files.length; i++) {
      const it = files[i], bytes = await readBytes(it.f), base = i / files.length, span = 1 / files.length;
      const tick = (f, m) => pr.set(base + f * span, (m || 'Comprimiendo') + ' · ' + it.f.name);
      let out;
      try {
        if (mode === 'light') { const d = await P.lib(bytes); out = await d.save({ useObjectStreams: true }); }
        else if (mode === 'smart') { const maxPx = Math.round(dpi.get() * 11); out = (await recompressImages(bytes, q.get() / 100, maxPx, f => tick(f, 'Reduciendo imágenes'))).bytes; }
        else { const doc = await P.open(bytes, it.f.name); out = await rasterize(doc, { dpi: dpi.get(), q: q.get() / 100, gray: gray.get(), onProg: (f, a, b) => tick(f, 'Página ' + a + ' de ' + b) }); doc.destroy(); }
      } catch (e) { S.toast(it.f.name + ': ' + S.friendly(e), 5000); continue; }
      const keep = out.length < bytes.length ? out : bytes; it.out = keep;
      done.push({ name: baseName(it.f.name) + '-comprimido.pdf', data: keep, orig: bytes.length, note: out.length < bytes.length ? '' : 'se conserva el original' });
    }
    pr.remove(); draw(); if (done.length) ctx.results(done, { zipName: 'comprimidos' });
  }
} });

/* ============ Organizar ============ */
S.register({ id: 'organize', title: 'Organizar PDF', desc: 'Ordena, gira, duplica o elimina páginas y añade hojas en blanco.', cat: 'organizar', color: C.org, g: 'organize', open(ctx) {
  ctx.pdfInput({ onLoad(info) {
    let items = Array.from({ length: info.count }, (_, i) => ({ src: i, rot: 0 })); const host = h('div'), bar = h('div', { class: 'tbar' });
    ctx.stage.append(bar, host);
    const sels = () => items.map((it, i) => it.sel ? i : -1).filter(i => i >= 0);
    const act = (fn) => () => { fn(); draw(); };
    function move(d) { const s = sels(); if (!s.length) return; const set = new Set(s); if (d < 0) { for (let i = 1; i < items.length; i++) if (set.has(i) && !set.has(i - 1)) { [items[i - 1], items[i]] = [items[i], items[i - 1]]; set.delete(i); set.add(i - 1); } } else { for (let i = items.length - 2; i >= 0; i--) if (set.has(i) && !set.has(i + 1)) { [items[i + 1], items[i]] = [items[i], items[i + 1]]; set.delete(i); set.add(i + 1); } } }
    function draw() {
      bar.textContent = ''; const n = sels().length;
      bar.append(ui.btn('Todas', act(() => items.forEach(i => i.sel = true)), 'sm'), ui.btn('Ninguna', act(() => items.forEach(i => i.sel = false)), 'sm'), ui.ibtn('left', 'Mover antes', act(() => move(-1))), ui.ibtn('right', 'Mover después', act(() => move(1))), ui.ibtn('rotl', 'Girar a la izquierda', act(() => items.forEach(i => { if (i.sel) i.rot = (i.rot + 270) % 360; }))), ui.ibtn('rotr', 'Girar a la derecha', act(() => items.forEach(i => { if (i.sel) i.rot = (i.rot + 90) % 360; }))),
        ui.ibtn('copy', 'Duplicar', act(() => { const out = []; items.forEach(i => { out.push(i); if (i.sel) out.push({ ...i, sel: false }); }); items = out; })), ui.ibtn('plus', 'Insertar hoja en blanco después', act(() => { const out = []; let did = false; items.forEach(i => { out.push(i); if (i.sel) { out.push({ blank: true }); did = true; } }); if (!did) out.push({ blank: true }); items = out; })), ui.ibtn('trash', 'Eliminar', act(() => { items = items.filter(i => !i.sel); })),
        h('span', { class: 'sp' }), h('span', { class: 'hintx', text: n + ' de ' + items.length + ' seleccionadas' }));
      ui.pageGrid(host, info.pdf, items.map(i => ({ ...i })), { label: (it, i) => (i + 1) + (it.blank ? '' : ' · pág. ' + (it.src + 1)), onTap: (i) => { items[i].sel = !items[i].sel; draw(); } });
      ctx.enable(items.length > 0);
    }
    ctx.opts.append(ui.opts('Cómo se usa'), ui.note('Toca las páginas para seleccionarlas y usa la barra para moverlas, girarlas, duplicarlas o eliminarlas. Al terminar, pulsa «Guardar PDF».'), ui.btn('Restablecer', () => { items = Array.from({ length: info.count }, (_, i) => ({ src: i, rot: 0 })); draw(); }, 'ghostb'));
    draw();
    ctx.primary('Guardar PDF', async () => {
      if (!items.length) throw new Error('El documento no puede quedar sin páginas.');
      const src = await P.lib(info.bytes), out = await PDFDocument.create(), first = src.getPage(0).getSize();
      for (const it of items) {
        if (it.blank) { out.addPage([first.width, first.height]); continue; }
        const [p] = await out.copyPages(src, [it.src]); out.addPage(p); if (it.rot) p.setRotation(degrees((rotOf(p) + it.rot) % 360));
      }
      ctx.results([{ name: baseName(info.name) + '-organizado.pdf', data: await out.save() }]);
    });
  } });
} });

/* ============ Rotar ============ */
S.register({ id: 'rotate', title: 'Rotar PDF', desc: 'Gira todas las páginas o solo las que elijas.', cat: 'organizar', color: C.org, g: 'rotate', open(ctx) {
  ctx.pdfInput({ onLoad(info) {
    const rot = new Array(info.count).fill(0), host = h('div'), bar = h('div', { class: 'tbar' });
    bar.append(ui.btn('Girar todas a la izquierda', () => { for (let i = 0; i < rot.length; i++) rot[i] = (rot[i] + 270) % 360; draw(); }, 'sm', 'rotl'), ui.btn('Girar todas a la derecha', () => { for (let i = 0; i < rot.length; i++) rot[i] = (rot[i] + 90) % 360; draw(); }, 'sm', 'rotr'), ui.btn('Restablecer', () => { rot.fill(0); draw(); }, 'sm ghostb'));
    ctx.stage.append(bar, host);
    function draw() { ui.pageGrid(host, info.pdf, rot.map((r, i) => ({ src: i, rot: r })), { decorate: (card, it, i) => card.append(h('div', { class: 'ab', style: { display: 'flex', gap: '4px' } }, ui.ibtn('rotl', 'Girar a la izquierda', (e) => { e.stopPropagation(); rot[i] = (rot[i] + 270) % 360; draw(); }), ui.ibtn('rotr', 'Girar a la derecha', (e) => { e.stopPropagation(); rot[i] = (rot[i] + 90) % 360; draw(); }))) }); }
    draw(); ctx.opts.append(ui.opts('Rotar'), ui.note('Usa los botones de cada página o gira todo el documento con la barra superior.'));
    ctx.primary('Guardar PDF', async () => {
      if (!rot.some(r => r)) throw new Error('Gira al menos una página.');
      const d = await P.lib(info.bytes); d.getPages().forEach((p, i) => { if (rot[i]) p.setRotation(degrees((rotOf(p) + rot[i]) % 360)); });
      ctx.results([{ name: baseName(info.name) + '-girado.pdf', data: await d.save() }]);
    });
  } });
} });

/* ============ Recortar ============ */
S.register({ id: 'crop', title: 'Recortar PDF', desc: 'Recorta los márgenes de una página o de todo el documento.', cat: 'organizar', color: C.org, g: 'crop', open(ctx) {
  ctx.pdfInput({ onLoad(info) {
    const m = { l: 0.05, t: 0.05, r: 0.05, b: 0.05 }; let cur = 0, cv = h('canvas');
    const view = h('div', { class: 'viewer' }), box = h('div', { class: 'cropbox' }), nav = h('div', { class: 'pagenav' });
    const num = h('input', { type: 'number', min: 1, max: info.count, value: 1, 'aria-label': 'Página' });
    nav.append(ui.ibtn('left', 'Anterior', () => go(cur - 1)), num, h('span', { text: '/ ' + info.count }), ui.ibtn('right', 'Siguiente', () => go(cur + 1)));
    num.addEventListener('change', () => go((parseInt(num.value, 10) || 1) - 1));
    view.append(cv, h('div', { class: 'ov2' }, box)); ctx.stage.append(nav, view);
    const hs = [['nw', 0, 0], ['n', .5, 0], ['ne', 1, 0], ['e', 1, .5], ['se', 1, 1], ['s', .5, 1], ['sw', 0, 1], ['w', 0, .5]];
    const sliders = {}; const apply = ui.seg([['all', 'Todas'], ['one', 'Esta'], ['even', 'Pares'], ['odd', 'Impares']], 'all');
    function layout() { box.style.left = m.l * 100 + '%'; box.style.top = m.t * 100 + '%'; box.style.right = m.r * 100 + '%'; box.style.bottom = m.b * 100 + '%'; for (const k in sliders) sliders[k].set(Math.round(m[k] * 100)); }
    for (const [d, fx, fy] of hs) {
      const el = h('i', { style: { left: fx * 100 + '%', top: fy * 100 + '%' }, 'aria-label': 'Ajustar borde ' + d });
      el.addEventListener('pointerdown', e => {
        e.preventDefault(); e.stopPropagation(); el.setPointerCapture(e.pointerId);
        const mv = (ev) => { const r = cv.getBoundingClientRect(), x = clamp((ev.clientX - r.left) / r.width), y = clamp((ev.clientY - r.top) / r.height); if (d.includes('w')) m.l = Math.min(x, 1 - m.r - 0.05); if (d.includes('e')) m.r = Math.min(1 - x, 1 - m.l - 0.05); if (d.includes('n')) m.t = Math.min(y, 1 - m.b - 0.05); if (d.includes('s')) m.b = Math.min(1 - y, 1 - m.t - 0.05); layout(); };
        const up = () => { el.removeEventListener('pointermove', mv); el.removeEventListener('pointerup', up); el.removeEventListener('pointercancel', up); };
        el.addEventListener('pointermove', mv); el.addEventListener('pointerup', up); el.addEventListener('pointercancel', up);
      });
      box.append(el);
    }
    const clamp = (v) => Math.max(0, Math.min(1, v));
    for (const [k, lab] of [['t', 'Arriba'], ['b', 'Abajo'], ['l', 'Izquierda'], ['r', 'Derecha']]) sliders[k] = ui.range({ label: lab, min: 0, max: 45, step: 1, value: 5, show: v => v + '%', onInput: v => { m[k] = v / 100; layout(); } });
    ctx.opts.append(ui.opts('Márgenes a recortar'), sliders.t.el, sliders.b.el, sliders.l.el, sliders.r.el, ui.btn('Detectar márgenes automáticamente', autoDetect, 'ghostb'), ui.field('Aplicar a', apply.el));
    async function go(i) {
      cur = Math.max(0, Math.min(info.count - 1, i)); num.value = cur + 1;
      const pg = await info.pdf.getPage(cur + 1), w = pg.getViewport({ scale: 1 }).width, c = await P.renderCanvas(info.pdf, cur + 1, Math.min(2, 620 / w));
      cv.width = c.width; cv.height = c.height; cv.getContext('2d').drawImage(c, 0, 0); layout();
    }
    function autoDetect() {
      const x = cv.getContext('2d'), W = cv.width, H = cv.height, d = x.getImageData(0, 0, W, H).data; let x0 = W, y0 = H, x1 = 0, y1 = 0;
      for (let y = 0; y < H; y++) for (let xx = 0; xx < W; xx++) { const i = (y * W + xx) * 4; if (d[i] < 242 || d[i + 1] < 242 || d[i + 2] < 242) { if (xx < x0) x0 = xx; if (xx > x1) x1 = xx; if (y < y0) y0 = y; if (y > y1) y1 = y; } }
      if (x1 <= x0) { S.toast('La página parece estar en blanco.'); return; }
      const pad = 0.012; m.l = Math.max(0, x0 / W - pad); m.r = Math.max(0, 1 - x1 / W - pad); m.t = Math.max(0, y0 / H - pad); m.b = Math.max(0, 1 - y1 / H - pad); layout();
    }
    go(0);
    ctx.primary('Recortar y guardar', async () => {
      const d = await P.lib(info.bytes), mode = apply.get();
      d.getPages().forEach((p, i) => {
        if ((mode === 'one' && i !== cur) || (mode === 'even' && i % 2 === 0) || (mode === 'odd' && i % 2 === 1)) return;
        const mb = p.getCropBox(), r = rotOf(p), W = mb.width, H = mb.height; let ul, ur, ut, ub;
        if (r === 0) { ul = m.l; ur = m.r; ut = m.t; ub = m.b; } else if (r === 90) { ub = m.l; ul = m.t; ut = m.r; ur = m.b; } else if (r === 180) { ul = m.r; ur = m.l; ut = m.b; ub = m.t; } else { ut = m.l; ur = m.t; ub = m.r; ul = m.b; }
        const x = mb.x + ul * W, y = mb.y + ub * H, w = W * (1 - ul - ur), hh = H * (1 - ut - ub);
        p.setCropBox(x, y, w, hh); p.setMediaBox(x, y, w, hh);
      });
      ctx.results([{ name: baseName(info.name) + '-recortado.pdf', data: await d.save() }]);
    });
  } });
} });

/* ============ Números de página ============ */
S.register({ id: 'pagenums', title: 'Números de página', desc: 'Añade la numeración con la posición y el formato que prefieras.', cat: 'organizar', color: C.org, g: 'pagenums', open(ctx) {
  ctx.pdfInput({ onLoad(info) {
    const o = { pos: 'bc', fmt: 'n', start: 1, from: 1, size: 11, margin: 28, color: '#222222' };
    const text = (n, last) => ({ n: String(n), pn: 'Página ' + n, pnn: 'Página ' + n + ' de ' + last, sl: n + ' / ' + last, dash: '– ' + n + ' –' }[o.fmt]);
    const prev = makePreviewer(ctx.stage, info, () => Math.min(info.count - 1, Math.max(0, o.from - 1)));
    const total = () => o.start + (info.count - 1 - (o.from - 1));
    async function draw(doc, page, idx) {
      const font = await doc.embedFont(StandardFonts.Helvetica), mp = P.mapper(page), t = text(o.start + idx - (o.from - 1), total()), w = font.widthOfTextAtSize(t, o.size);
      const sx = o.pos[1] === 'l' ? o.margin : o.pos[1] === 'r' ? mp.vw - o.margin - w : (mp.vw - w) / 2, sy = o.pos[0] === 't' ? o.margin + o.size * 0.8 : mp.vh - o.margin;
      const [x, y] = mp.map(sx, sy); page.drawText(t, { x, y, size: o.size, font, color: hexToRgb(o.color), rotate: degrees(mp.ang(sx, sy, 1, 0)) });
    }
    const upd = () => prev(draw);
    const pos = ui.select([['bc', 'Abajo, centro'], ['br', 'Abajo, derecha'], ['bl', 'Abajo, izquierda'], ['tc', 'Arriba, centro'], ['tr', 'Arriba, derecha'], ['tl', 'Arriba, izquierda']], 'bc', v => { o.pos = v; upd(); });
    const fm = ui.select([['n', '1'], ['pn', 'Página 1'], ['pnn', 'Página 1 de N'], ['sl', '1 / N'], ['dash', '– 1 –']], 'n', v => { o.fmt = v; upd(); });
    const start = ui.text({ type: 'number', value: '1' }), from = ui.text({ type: 'number', value: '1' });
    start.el.addEventListener('input', () => { o.start = parseInt(start.get(), 10) || 1; upd(); }); from.el.addEventListener('input', () => { o.from = Math.min(info.count, Math.max(1, parseInt(from.get(), 10) || 1)); upd(); });
    const size = ui.range({ label: 'Tamaño', min: 7, max: 28, value: 11, show: v => v + ' pt', onInput: v => { o.size = v; upd(); } }), margin = ui.range({ label: 'Distancia al borde', min: 12, max: 90, value: 28, show: v => v + ' pt', onInput: v => { o.margin = v; upd(); } });
    const col = ui.select([['#222222', 'Negro'], ['#666666', 'Gris'], ['#2236c9', 'Azul'], ['#b3261e', 'Rojo']], '#222222', v => { o.color = v; upd(); });
    ctx.opts.append(ui.opts('Numeración'), ui.field('Posición', pos.el), ui.field('Formato', fm.el), ui.field('Empezar a numerar en la página', from.el, 'Pon 2 para dejar la portada sin número.'), ui.field('Primer número', start.el), size.el, margin.el, ui.field('Color', col.el));
    upd();
    ctx.primary('Numerar y guardar', async () => {
      const d = await P.lib(info.bytes), font = await d.embedFont(StandardFonts.Helvetica), last = total();
      d.getPages().forEach((p, i) => {
        if (i < o.from - 1) return; const mp = P.mapper(p), t = text(o.start + i - (o.from - 1), last), w = font.widthOfTextAtSize(t, o.size);
        const sx = o.pos[1] === 'l' ? o.margin : o.pos[1] === 'r' ? mp.vw - o.margin - w : (mp.vw - w) / 2, sy = o.pos[0] === 't' ? o.margin + o.size * 0.8 : mp.vh - o.margin;
        const [x, y] = mp.map(sx, sy); p.drawText(t, { x, y, size: o.size, font, color: hexToRgb(o.color), rotate: degrees(mp.ang(sx, sy, 1, 0)) });
      });
      ctx.results([{ name: baseName(info.name) + '-numerado.pdf', data: await d.save() }]);
    });
  } });
} });

/* ============ Marca de agua ============ */
S.register({ id: 'watermark', title: 'Marca de agua', desc: 'Estampa texto o una imagen sobre tu PDF con la transparencia que elijas.', cat: 'editar', color: C.wm, g: 'watermark', open(ctx) {
  ctx.pdfInput({ onLoad(info) {
    const o = { kind: 'text', text: 'CONFIDENCIAL', font: 'HelveticaBold', size: 64, color: '#b3261e', op: 25, rot: 45, tile: false, scale: 40, img: null, imgBytes: null, imgType: null };
    const prev = makePreviewer(ctx.stage, info, () => 0); let imgCache = null;
    async function apply(doc, page, idx, forAll) {
      const mp = P.mapper(page);
      const place = async (cx, cy) => {
        const th = o.rot; const dx = Math.cos(th * Math.PI / 180), dy = -Math.sin(th * Math.PI / 180), upx = -Math.sin(th * Math.PI / 180), upy = -Math.cos(th * Math.PI / 180);
        if (o.kind === 'text') {
          const font = forAll.font, w = font.widthOfTextAtSize(o.text, o.size), cap = o.size * 0.7;
          const bx = cx - dx * w / 2 - upx * cap / 2, by = cy - dy * w / 2 - upy * cap / 2, [x, y] = mp.map(bx, by);
          page.drawText(o.text, { x, y, size: o.size, font, color: hexToRgb(o.color), opacity: o.op / 100, rotate: degrees(mp.ang(bx, by, dx, dy)) });
        } else if (forAll.img) {
          const w = mp.vw * o.scale / 100, hh = w * forAll.img.height / forAll.img.width, bx = cx - dx * w / 2 - upx * hh / 2, by = cy - dy * w / 2 - upy * hh / 2, [x, y] = mp.map(bx, by);
          page.drawImage(forAll.img, { x, y, width: w, height: hh, opacity: o.op / 100, rotate: degrees(mp.ang(bx, by, dx, dy)) });
        }
      };
      if (!o.tile) await place(mp.vw / 2, mp.vh / 2);
      else { const stepx = (o.kind === 'text' ? forAll.font.widthOfTextAtSize(o.text, o.size) : mp.vw * o.scale / 100) * 1.35, stepy = (o.kind === 'text' ? o.size : mp.vw * o.scale / 100) * 2.6; for (let y = stepy / 2; y < mp.vh + stepy; y += stepy) for (let x = stepx / 2 - ((Math.round(y / stepy) % 2) ? stepx / 2 : 0); x < mp.vw + stepx; x += stepx) await place(x, y); }
    }
    async function prep(doc) {
      const r = {}; if (o.kind === 'text') r.font = await doc.embedFont(StandardFonts[o.font]); else if (o.imgBytes) r.img = o.imgType === 'png' ? await doc.embedPng(o.imgBytes) : await doc.embedJpg(o.imgBytes); return r;
    }
    const upd = () => prev(async (d, p, i) => apply(d, p, i, await prep(d)));
    const kind = ui.seg([['text', 'Texto'], ['image', 'Imagen']], 'text', v => { o.kind = v; show(); upd(); });
    const text = ui.text({ value: o.text, placeholder: 'Texto' }); text.el.addEventListener('input', () => { o.text = text.get() || ' '; upd(); });
    const font = ui.select([['HelveticaBold', 'Sans negrita'], ['TimesRomanBold', 'Serif negrita'], ['CourierBold', 'Monoespaciada']], 'HelveticaBold', v => { o.font = v; upd(); });
    const col = ui.select([['#b3261e', 'Rojo'], ['#666666', 'Gris'], ['#222222', 'Negro'], ['#2236c9', 'Azul']], '#b3261e', v => { o.color = v; upd(); });
    const size = ui.range({ label: 'Tamaño', min: 12, max: 200, value: 64, show: v => v + ' pt', onInput: v => { o.size = v; upd(); } });
    const scale = ui.range({ label: 'Ancho de la imagen', min: 10, max: 100, value: 40, show: v => v + '%', onInput: v => { o.scale = v; upd(); } });
    const op = ui.range({ label: 'Opacidad', min: 5, max: 100, step: 5, value: 25, show: v => v + '%', onInput: v => { o.op = v; upd(); } });
    const rot = ui.range({ label: 'Giro', min: -90, max: 90, step: 5, value: 45, show: v => v + '°', onInput: v => { o.rot = v; upd(); } });
    const lay = ui.seg([['one', 'Centrada'], ['tile', 'En mosaico']], 'one', v => { o.tile = v === 'tile'; upd(); });
    const pages = ui.text({ placeholder: 'Todas. O escribe 1-3, 5' });
    const imgIn = ui.dropzone({ accept: 'image/png,image/jpeg,.png,.jpg,.jpeg', title: 'Elige una imagen PNG o JPG', label: 'Elegir imagen', compact: true, onFiles: async ([f]) => { o.imgBytes = await readBytes(f); o.imgType = /png/i.test(f.type) || /\.png$/i.test(f.name) ? 'png' : 'jpg'; imgNote.textContent = f.name; upd(); } });
    const imgNote = h('div', { class: 'hintx', text: 'Aún no has elegido una imagen.' });
    const tBox = h('div', { style: { display: 'flex', flexDirection: 'column', gap: '14px' } }, ui.field('Texto', text.el), ui.field('Fuente', font.el), ui.field('Color', col.el), size.el);
    const iBox = h('div', { style: { display: 'none', flexDirection: 'column', gap: '14px' } }, imgIn, imgNote, scale.el);
    function show() { tBox.style.display = o.kind === 'text' ? 'flex' : 'none'; iBox.style.display = o.kind === 'image' ? 'flex' : 'none'; }
    ctx.opts.append(ui.opts('Tipo'), kind.el, tBox, iBox, op.el, rot.el, ui.field('Distribución', lay.el), ui.field('Páginas', pages.el));
    upd();
    ctx.primary('Aplicar marca de agua', async () => {
      if (o.kind === 'image' && !o.imgBytes) throw new Error('Elige primero una imagen.');
      const d = await P.lib(info.bytes), idx = pages.get().trim() ? new Set(P.rangeIdx(P.parseRanges(pages.get(), info.count))) : null, pre = await prep(d), pr = ctx.progress(), ps = d.getPages();
      for (let i = 0; i < ps.length; i++) { if (!idx || idx.has(i)) await apply(d, ps[i], i, pre); pr.set((i + 1) / ps.length, 'Página ' + (i + 1)); await U.tick(); }
      pr.remove(); ctx.results([{ name: baseName(info.name) + '-marca.pdf', data: await d.save() }]);
    });
  } });
} });

/* ============ Reparar ============ */
S.register({ id: 'repair', title: 'Reparar PDF', desc: 'Recupera el contenido de un PDF dañado o que no abre.', cat: 'organizar', color: C.rep, g: 'repair', open(ctx) {
  const dz = ui.dropzone({ accept, title: 'Suelta el PDF dañado aquí', hint: 'Intentaré recuperar todas las páginas posibles', label: 'Elegir PDF', onFiles: async ([f]) => {
    dz.replaceWith(ui.fhead({ name: f.name, size: f.size }, () => S.reopen()));
    await ctx.run(async () => {
      const bytes = await readBytes(f), pr = ctx.progress(); let js = null;
      try { js = await pdfjsLib.getDocument({ data: bytes.slice(), isEvalSupported: false }).promise; } catch (e) { if (e && e.name === 'PasswordException') { pr.remove(); throw e; } }
      let src = null; try { src = await PDFDocument.load(bytes, { throwOnInvalidObject: false, ignoreEncryption: false }); } catch (e) {}
      const n = js ? js.numPages : src ? src.getPageCount() : 0;
      if (!n) { pr.remove(); ctx.stage.append(ui.note('No pude recuperar páginas de este archivo. Puede estar demasiado dañado o no ser un PDF.', 'err')); return; }
      const out = await PDFDocument.create(); let vect = 0, rast = 0, lost = 0;
      for (let i = 0; i < n; i++) {
        pr.set(i / n, 'Recuperando página ' + (i + 1) + ' de ' + n); let ok = false;
        if (src) { try { const [p] = await out.copyPages(src, [i]); out.addPage(p); vect++; ok = true; } catch (e) {} }
        if (!ok && js) { try { const pg = await js.getPage(i + 1), b = pg.getViewport({ scale: 1 }), c = await P.renderCanvas(js, i + 1, 2), img = await out.embedJpg(await P.jpegOf(c, 0.9)), p = out.addPage([b.width, b.height]); p.drawImage(img, { x: 0, y: 0, width: b.width, height: b.height }); rast++; ok = true; } catch (e) {} }
        if (!ok) lost++; await U.tick();
      }
      pr.remove(); if (!out.getPageCount()) { ctx.stage.append(ui.note('No se pudo recuperar ninguna página.', 'err')); return; }
      ctx.results([{ name: baseName(f.name) + '-reparado.pdf', data: await out.save() }], { title: 'Se recuperaron ' + out.getPageCount() + ' de ' + n + ' páginas' });
      if (rast || lost) ctx.stage.append(ui.note(vect + ' páginas conservaron su contenido original. ' + (rast ? rast + ' se reconstruyeron como imagen (el texto no es seleccionable). ' : '') + (lost ? lost + ' no se pudieron recuperar.' : '')));
    });
  } });
  ctx.stage.append(dz); ctx.opts.append(ui.opts('Cómo funciona'), ui.note('Se lee el archivo de forma tolerante, se reconstruye su estructura y se copia página por página. Si una página no se puede copiar, se redibuja como imagen.'));
} });
})();

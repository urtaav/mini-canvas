// @ts-check
// Export: draw the design on a <canvas> (PNG/JPG/PDF image) or print the page (vector PDF).
import { getElements, getPage } from './state.js';
import { getNode, imageOf, toTransform } from './render.js';
import { baselineY, lineX, placeImage, shapePaint, splitLines } from './paint.js';
import { scalePath, shapeDef } from './shapes.js';
import { buildPdf } from './pdf.js';
import { safeLink } from './doc.js';

/** @typedef {import('./state.js').El} El */
/** @typedef {{ w: number, h: number, background?: string }} Page */

/** 1 CSS px = 0.75 pt, the usual px -> PDF unit */
const PX_TO_PT = 0.75;
/** PDF image at 2x so it stays sharp when zoomed or printed */
const PDF_SCALE = 2;
const JPEG_QUALITY = 0.92;

/**
 * Paint every element in z-order, reading the live DOM nodes so images are
 * already decoded and text wraps exactly as on screen.
 * @param {Page} page
 * @param {number} [scale]
 */
export async function renderDesign(page, scale = 1) {
  // A font still downloading would be drawn with the fallback on the canvas
  await document.fonts.ready;
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(page.w * scale);
  canvas.height = Math.round(page.h * scale);
  const ctx = /** @type {CanvasRenderingContext2D} */ (canvas.getContext('2d'));
  ctx.scale(scale, scale);
  ctx.fillStyle = page.background ?? '#ffffff';
  ctx.fillRect(0, 0, page.w, page.h);

  for (const el of getElements()) {
    const node = getNode(el.id);
    if (!node) continue;
    // Text height comes from its content; the DOM rotates around that real box
    const h = el.type === 'text' ? node.offsetHeight : el.h;
    ctx.save();
    ctx.globalAlpha = el.opacity ?? 1;
    ctx.translate(el.x + el.w / 2, el.y + h / 2);
    ctx.rotate((el.rotation * Math.PI) / 180);
    ctx.translate(-el.w / 2, -h / 2);
    if (el.type === 'rect') {
      ctx.fillStyle = el.fill ?? '#ccc';
      ctx.beginPath();
      // Same clamp as CSS border-radius: never more than half a side
      ctx.roundRect(0, 0, el.w, el.h, Math.min(el.radius ?? 0, el.w / 2, el.h / 2));
      ctx.fill();
    } else if (el.type === 'image') {
      const img = imageOf(node);
      await img?.decode().catch(() => {});
      if (img?.naturalWidth) {
        const c = placeImage(img.naturalWidth, img.naturalHeight, el.w, el.h, el.crop);
        ctx.beginPath();
        ctx.roundRect(0, 0, el.w, el.h, Math.min(el.radius ?? 0, el.w / 2, el.h / 2));
        ctx.clip();
        // Same as the CSS scale on the <img>: mirror around the box center
        ctx.translate(el.flipX ? el.w : 0, el.flipY ? el.h : 0);
        ctx.scale(el.flipX ? -1 : 1, el.flipY ? -1 : 1);
        ctx.drawImage(img, c.dx, c.dy, c.dw, c.dh);
      }
    } else if (el.type === 'text') {
      drawText(ctx, node, el);
    } else if (el.type === 'shape') {
      drawShape(ctx, el);
    }
    ctx.restore();
  }
  return canvas;
}

/**
 * Same path as the SVG (stretched to the box in page px), same paint.
 * @param {CanvasRenderingContext2D} ctx
 * @param {El} el
 */
function drawShape(ctx, el) {
  const def = shapeDef(el.shape ?? '');
  if (!def) return;
  const path = new Path2D(scalePath(def.d, el.w / def.vb, el.h / def.vb));
  const p = shapePaint(def, el);
  if (p.fill) {
    ctx.fillStyle = p.fill;
    ctx.fill(path, def.rule ?? 'nonzero');
  }
  if (p.stroke && p.width > 0) {
    ctx.strokeStyle = p.stroke;
    ctx.lineWidth = p.width;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.setLineDash(p.dash ?? []);
    ctx.stroke(path);
  }
}

/**
 * @param {CanvasRenderingContext2D} ctx
 * @param {HTMLElement} node
 * @param {El} el
 */
function drawText(ctx, node, el) {
  // Unrotated hidden copy: read where the browser broke each line
  const clone = /** @type {HTMLElement} */ (node.cloneNode(true));
  clone.style.transform = 'none';
  clone.style.visibility = 'hidden';
  clone.removeAttribute('contenteditable');
  node.after(clone);
  const cs = getComputedStyle(clone);
  const lineHeight = parseFloat(cs.lineHeight);
  // Rects are in screen px (page zoom applies); a new line = jump of ~1 line height
  const screenScale = clone.getBoundingClientRect().width / el.w || 1;
  const chars = [];
  const tn = clone.firstChild;
  if (tn && tn.nodeType === Node.TEXT_NODE) {
    const text = /** @type {Text} */ (tn).data;
    const range = document.createRange();
    for (let i = 0; i < text.length; i++) {
      range.setStart(tn, i);
      range.setEnd(tn, i + 1);
      const r = range.getClientRects()[0] ?? range.getBoundingClientRect();
      chars.push({ ch: text[i], top: r.top / screenScale });
    }
  }
  const font = `${cs.fontStyle} ${cs.fontWeight} ${cs.fontSize} ${cs.fontFamily}`;
  const color = cs.color;
  const align = cs.textAlign;
  clone.remove();

  ctx.font = font;
  ctx.fillStyle = color;
  ctx.textBaseline = 'alphabetic';
  const m = ctx.measureText('Hg');
  splitLines(chars, lineHeight / 2).forEach((line, i) => {
    const x = lineX(align, el.w, ctx.measureText(line).width);
    ctx.fillText(line, x, baselineY(i, lineHeight, m.fontBoundingBoxAscent, m.fontBoundingBoxDescent));
  });
}

/**
 * @param {HTMLCanvasElement} canvas
 * @param {string} type
 * @returns {Promise<Blob>}
 */
function toBlob(canvas, type) {
  return new Promise((resolve, reject) =>
    canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('No se pudo generar la imagen'))), type, JPEG_QUALITY),
  );
}

/**
 * @param {Blob} blob
 * @param {string} name
 */
function download(blob, name) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  a.click();
  // Give the browser time to start the download before freeing the blob
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

/**
 * @param {Page} page
 * @param {'png' | 'jpg'} format
 * @param {number} scale
 */
export async function exportImage(page, format, scale) {
  const canvas = await renderDesign(page, scale);
  download(await toBlob(canvas, format === 'png' ? 'image/png' : 'image/jpeg'), `diseno.${format}`);
}

/**
 * PDF with the design as one JPEG page: identical to the image export.
 * @param {Page} page
 */
export async function pdfBytes(page) {
  const canvas = await renderDesign(page, PDF_SCALE);
  const jpeg = new Uint8Array(await (await toBlob(canvas, 'image/jpeg')).arrayBuffer());
  return buildPdf(jpeg, { imgW: canvas.width, imgH: canvas.height, pageW: page.w * PX_TO_PT, pageH: page.h * PX_TO_PT });
}

/**
 * @param {{ onBusy: (busy: boolean) => void }} opts
 */
export function mountExport({ onBusy }) {
  const menu = /** @type {HTMLDetailsElement} */ (document.getElementById('export'));
  const scaleSel = /** @type {HTMLSelectElement} */ (document.getElementById('export-scale'));

  /** @type {Record<string, () => Promise<void> | void>} */
  const actions = {
    png: () => exportImage(getPage(), 'png', Number(scaleSel.value)),
    jpg: () => exportImage(getPage(), 'jpg', Number(scaleSel.value)),
    pdf: async () => download(new Blob([await pdfBytes(getPage())], { type: 'application/pdf' }), 'diseno.pdf'),
    // The print stylesheet leaves only the page at real size (styles.css, @media print)
    print: () => window.print(),
  };

  // Links only exist in the print PDF: a layer of <a> over the linked
  // elements, built right before printing (Ctrl+P too) and removed after
  const pageNode = /** @type {HTMLElement} */ (document.getElementById('page'));
  /** @type {HTMLElement | null} */
  let links = null;
  window.addEventListener('beforeprint', () => {
    links = document.createElement('div');
    links.className = 'layer print-links';
    for (const el of getElements()) {
      const href = safeLink(el.link);
      const node = getNode(el.id);
      if (!href || !node) continue;
      const a = document.createElement('a');
      a.href = href;
      a.style.width = `${el.w}px`;
      a.style.height = `${node.offsetHeight}px`;
      a.style.transform = toTransform(el);
      links.append(a);
    }
    pageNode.append(links);
  });
  window.addEventListener('afterprint', () => {
    links?.remove();
    links = null;
  });

  for (const btn of /** @type {NodeListOf<HTMLButtonElement>} */ (menu.querySelectorAll('[data-export]'))) {
    btn.addEventListener('click', async () => {
      const run = actions[/** @type {string} */ (btn.dataset.export)];
      menu.open = false;
      onBusy(true);
      try {
        await run();
      } catch (e) {
        console.error('Falló la exportación', e);
        alert('No se pudo exportar el diseño. Revisa la consola para más detalle.');
      } finally {
        onBusy(false);
      }
    });
  }
}

// @ts-check
// Minimal PDF writer: one page with one JPEG on it. No dependencies.
// PDF can embed JPEG bytes as they are (/DCTDecode), so no image encoding here.

/**
 * @param {Uint8Array} jpeg
 * @param {{ imgW: number, imgH: number, pageW: number, pageH: number }} size
 *   image in pixels, page in points (1 px of the design = 0.75 pt)
 * @returns {Uint8Array}
 */
export function buildPdf(jpeg, { imgW, imgH, pageW, pageH }) {
  const enc = new TextEncoder();
  /** @type {Uint8Array[]} */
  const parts = [];
  /** @type {number[]} */
  const offsets = [];
  let length = 0;
  /** @param {string | Uint8Array} p */
  const push = (p) => {
    const bytes = typeof p === 'string' ? enc.encode(p) : p;
    parts.push(bytes);
    length += bytes.length;
  };
  /** @param {string} body */
  const obj = (body) => {
    offsets.push(length);
    push(`${offsets.length} 0 obj\n${body}\nendobj\n`);
  };

  const draw = `q ${pageW} 0 0 ${pageH} 0 0 cm /Im0 Do Q`;

  push('%PDF-1.4\n');
  obj('<< /Type /Catalog /Pages 2 0 R >>');
  obj('<< /Type /Pages /Kids [3 0 R] /Count 1 >>');
  obj(`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${pageW} ${pageH}] /Resources << /XObject << /Im0 4 0 R >> >> /Contents 5 0 R >>`);
  // Image object written in pieces: its stream is raw binary
  offsets.push(length);
  push(`4 0 obj\n<< /Type /XObject /Subtype /Image /Width ${imgW} /Height ${imgH} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${jpeg.length} >>\nstream\n`);
  push(jpeg);
  push('\nendstream\nendobj\n');
  obj(`<< /Length ${draw.length} >>\nstream\n${draw}\nendstream`);

  // Cross-reference table: every entry exactly 20 bytes
  const xref = length;
  const pad = (/** @type {number} */ n) => String(n).padStart(10, '0');
  push(`xref\n0 ${offsets.length + 1}\n0000000000 65535 f \n`);
  for (const off of offsets) push(`${pad(off)} 00000 n \n`);
  push(`trailer\n<< /Size ${offsets.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`);

  const out = new Uint8Array(length);
  let at = 0;
  for (const p of parts) {
    out.set(p, at);
    at += p.length;
  }
  return out;
}

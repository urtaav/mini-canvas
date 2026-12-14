// @ts-check
// Catalog of shapes, lines and icons (pure, no DOM). A design stores only the
// key ("heart"); the path always comes from here, so a saved or pasted design
// can't inject its own SVG.

/**
 * @typedef {{
 *   name: string, keys: string, group: 'shape' | 'line' | 'icon',
 *   mode: 'fill' | 'stroke', vb: number, d: string,
 *   rule?: 'evenodd', dash?: boolean, w?: number, h?: number
 * }} ShapeDef
 */

/** @param {number} v */
const fmt = (v) => String(Math.round(v * 100) / 100);

/**
 * Closed path through the points, stretched to fill the 0..100 box
 * (Canva's shapes touch all four sides of their box).
 * @param {[number, number][]} pts
 */
function fitPath(pts) {
  const xs = pts.map((p) => p[0]);
  const ys = pts.map((p) => p[1]);
  const minX = Math.min(...xs);
  const minY = Math.min(...ys);
  const kx = 100 / (Math.max(...xs) - minX);
  const ky = 100 / (Math.max(...ys) - minY);
  return pts.map(([x, y], i) => `${i ? 'L' : 'M'}${fmt((x - minX) * kx)} ${fmt((y - minY) * ky)}`).join(' ') + ' Z';
}

/**
 * Regular polygon with a corner on top.
 * @param {number} n corners
 */
export function polygonPath(n) {
  /** @type {[number, number][]} */
  const pts = [];
  for (let i = 0; i < n; i++) {
    const a = -Math.PI / 2 + (i * 2 * Math.PI) / n;
    pts.push([Math.cos(a), Math.sin(a)]);
  }
  return fitPath(pts);
}

/**
 * Star: arms alternate between the outer and an inner radius.
 * @param {number} arms
 * @param {number} inner inner radius as a share of the outer one
 */
export function starPath(arms, inner) {
  /** @type {[number, number][]} */
  const pts = [];
  for (let i = 0; i < arms * 2; i++) {
    const a = -Math.PI / 2 + (i * Math.PI) / arms;
    const r = i % 2 ? inner : 1;
    pts.push([Math.cos(a) * r, Math.sin(a) * r]);
  }
  return fitPath(pts);
}

/**
 * @param {string} name
 * @param {string} keys
 * @param {string} d
 * @param {Partial<ShapeDef>} [extra]
 * @returns {ShapeDef}
 */
const shape = (name, keys, d, extra) => ({ name, keys, group: 'shape', mode: 'fill', vb: 100, d, ...extra });
/**
 * Lines are 400 x 40 by default; their arrow heads are drawn for that ratio.
 * @param {string} name
 * @param {string} keys
 * @param {string} d
 * @param {Partial<ShapeDef>} [extra]
 * @returns {ShapeDef}
 */
const line = (name, keys, d, extra) => ({ name, keys, group: 'line', mode: 'stroke', vb: 100, d, w: 400, h: 40, ...extra });
/**
 * Icons are drawn on a 24 grid (like most icon sets) with round strokes.
 * @param {string} name
 * @param {string} keys
 * @param {string} d
 * @returns {ShapeDef}
 */
const icon = (name, keys, d) => ({ name, keys, group: 'icon', mode: 'stroke', vb: 24, d });

/** @type {Record<string, ShapeDef>} */
export const SHAPES = {
  // ---- Figuras (filled) ----
  triangle: shape('Triángulo', 'triangulo', 'M50 0 L100 100 L0 100 Z'),
  'triangle-right': shape('Triángulo rectángulo', 'triangulo rectangulo', 'M0 0 L100 100 L0 100 Z'),
  diamond: shape('Rombo', 'rombo diamante', 'M50 0 L100 50 L50 100 L0 50 Z'),
  pentagon: shape('Pentágono', 'pentagono poligono', polygonPath(5)),
  hexagon: shape('Hexágono', 'hexagono poligono', polygonPath(6)),
  octagon: shape('Octágono', 'octagono poligono alto', polygonPath(8)),
  star5: shape('Estrella', 'estrella favorito', starPath(5, 0.42)),
  star4: shape('Destello', 'estrella brillo destello', starPath(4, 0.32)),
  burst: shape('Sello', 'sello oferta estrella insignia', starPath(14, 0.8)),
  heart: shape('Corazón', 'corazon amor me gusta',
    'M50 92 C20 70 0 52 0 30 C0 13 13 2 28 2 C38 2 46 8 50 16 C54 8 62 2 72 2 C87 2 100 13 100 30 C100 52 80 70 50 92 Z'),
  'arrow-block': shape('Flecha gruesa', 'flecha derecha', 'M0 30 H60 V5 L100 50 L60 95 V70 H0 Z'),
  chevron: shape('Cheurón', 'flecha cheuron chevron', 'M0 0 H65 L100 50 L65 100 H0 L35 50 Z'),
  cross: shape('Cruz', 'cruz mas suma', 'M35 0 H65 V35 H100 V65 H65 V100 H35 V65 H0 V35 H35 Z'),
  bubble: shape('Globo de diálogo', 'globo dialogo chat mensaje',
    'M10 0 H90 Q100 0 100 10 V60 Q100 70 90 70 H42 L18 98 L24 70 H10 Q0 70 0 60 V10 Q0 0 10 0 Z'),
  parallelogram: shape('Paralelogramo', 'paralelogramo', 'M25 0 H100 L75 100 H0 Z'),
  trapezoid: shape('Trapecio', 'trapecio', 'M20 0 H80 L100 100 H0 Z'),
  'half-circle': shape('Semicírculo', 'semicirculo medio circulo arco', 'M0 100 A50 100 0 0 1 100 100 Z'),
  ring: shape('Anillo', 'anillo dona circulo', 'M50 0 A50 50 0 1 1 49.99 0 Z M50 22 A28 28 0 1 0 50.01 22 Z', { rule: 'evenodd' }),

  // ---- Líneas (stroke, thickness in screen px) ----
  line: line('Línea', 'linea recta', 'M0 50 H100'),
  'line-dashed': line('Línea punteada', 'linea punteada discontinua', 'M0 50 H100', { dash: true }),
  arrow: line('Flecha', 'flecha linea', 'M0 50 H99 M90 15 L99 50 L90 85'),
  'arrow-double': line('Flecha doble', 'flecha doble linea', 'M1 50 H99 M90 15 L99 50 L90 85 M10 15 L1 50 L10 85'),

  // ---- Íconos (24 grid) ----
  check: icon('Palomita', 'check listo correcto', 'M5 12.5 L9.5 17 L19 7.5'),
  close: icon('Tache', 'x cerrar cancelar', 'M6 6 L18 18 M18 6 L6 18'),
  plus: icon('Más', 'mas agregar suma', 'M12 5 V19 M5 12 H19'),
  'arrow-right': icon('Flecha a la derecha', 'flecha derecha siguiente', 'M4 12 H20 M14 6 L20 12 L14 18'),
  'arrow-up': icon('Flecha hacia arriba', 'flecha arriba subir', 'M12 20 V4 M6 10 L12 4 L18 10'),
  'heart-line': icon('Corazón (contorno)', 'corazon amor me gusta', 'M12 20 C12 20 5 15.6 5 10 A4 4 0 0 1 12 7.4 A4 4 0 0 1 19 10 C19 15.6 12 20 12 20 Z'),
  'star-line': icon('Estrella (contorno)', 'estrella favorito', 'M12 3 L14.7 8.6 L20.8 9.5 L16.4 13.8 L17.4 19.9 L12 17 L6.6 19.9 L7.6 13.8 L3.2 9.5 L9.3 8.6 Z'),
  home: icon('Casa', 'casa inicio hogar', 'M3 11 L12 4 L21 11 M5 10 V20 H19 V10 M10 20 V14 H14 V20'),
  bell: icon('Campana', 'campana aviso notificacion', 'M6 17 V11 A6 6 0 0 1 18 11 V17 L20 19 H4 Z M10 21 H14'),
  mail: icon('Correo', 'correo sobre email mensaje', 'M3 6 H21 V18 H3 Z M3 7 L12 13 L21 7'),
  pin: icon('Ubicación', 'ubicacion mapa lugar pin', 'M12 21 C12 21 5 14.9 5 10 A7 7 0 0 1 19 10 C19 14.9 12 21 12 21 Z M12 12.5 A2.5 2.5 0 1 0 12 7.5 A2.5 2.5 0 0 0 12 12.5 Z'),
  calendar: icon('Calendario', 'calendario fecha evento', 'M4 6 H20 V20 H4 Z M4 10 H20 M8 3 V7 M16 3 V7'),
  clock: icon('Reloj', 'reloj hora tiempo', 'M12 21 A9 9 0 1 0 12 3 A9 9 0 0 0 12 21 Z M12 7 V12 L15 14'),
  cart: icon('Carrito', 'carrito compra tienda', 'M3 4 H5 L7.5 15 H18.5 L21 8 H6.5 M9 20 A1 1 0 1 0 9 18 A1 1 0 0 0 9 20 Z M17 20 A1 1 0 1 0 17 18 A1 1 0 0 0 17 20 Z'),
  tag: icon('Etiqueta', 'etiqueta precio oferta', 'M3 12 V4 H11 L21 14 L13 22 Z M7.5 8.5 H7.51'),
  percent: icon('Por ciento', 'porcentaje descuento oferta promocion', 'M19 5 L5 19 M7 9 A2 2 0 1 0 7 5 A2 2 0 0 0 7 9 Z M17 19 A2 2 0 1 0 17 15 A2 2 0 0 0 17 19 Z'),
  bolt: icon('Rayo', 'rayo energia rapido', 'M13 2 L4 14 H11 L10 22 L19 10 H12 Z'),
  sun: icon('Sol', 'sol dia verano clima', 'M12 16 A4 4 0 1 0 12 8 A4 4 0 0 0 12 16 Z M12 2 V4 M12 20 V22 M4.9 4.9 L6.3 6.3 M17.7 17.7 L19.1 19.1 M2 12 H4 M20 12 H22 M4.9 19.1 L6.3 17.7 M17.7 6.3 L19.1 4.9'),
  moon: icon('Luna', 'luna noche', 'M20 14.5 A8 8 0 1 1 9.5 4 A6.5 6.5 0 0 0 20 14.5 Z'),
  cloud: icon('Nube', 'nube clima', 'M7 18 H17 A4 4 0 0 0 17.5 10 A6 6 0 0 0 6 9.5 A4.3 4.3 0 0 0 7 18 Z'),
  drop: icon('Gota', 'gota agua', 'M12 3 C12 3 18 9.5 18 14 A6 6 0 0 1 6 14 C6 9.5 12 3 12 3 Z'),
  music: icon('Música', 'musica nota cancion', 'M9 18 V5 L20 3 V16 M9 18 A3 3 0 1 1 3 18 A3 3 0 0 1 9 18 Z M20 16 A3 3 0 1 1 14 16 A3 3 0 0 1 20 16 Z'),
  camera: icon('Cámara', 'camara foto', 'M4 7 H7 L9 4 H15 L17 7 H20 V20 H4 Z M12 17 A4 4 0 1 0 12 9 A4 4 0 0 0 12 17 Z'),
  user: icon('Persona', 'persona usuario perfil', 'M12 12 A4 4 0 1 0 12 4 A4 4 0 0 0 12 12 Z M4 21 A8 8 0 0 1 20 21'),
  chat: icon('Mensaje', 'mensaje chat globo comentario', 'M4 5 H20 V16 H9 L4 20 Z'),
  search: icon('Lupa', 'lupa buscar', 'M11 18 A7 7 0 1 0 11 4 A7 7 0 0 0 11 18 Z M20 20 L16 16'),
  lock: icon('Candado', 'candado seguro privado', 'M5 11 H19 V21 H5 Z M8 11 V7 A4 4 0 0 1 16 7 V11'),
  gift: icon('Regalo', 'regalo sorpresa cumpleanos', 'M3 8 H21 V12 H3 Z M5 12 V21 H19 V12 M12 8 V21 M12 8 C12 8 10 3 7.5 4.5 C5 6 9 8 12 8 Z M12 8 C12 8 14 3 16.5 4.5 C19 6 15 8 12 8 Z'),
  flag: icon('Bandera', 'bandera meta', 'M5 21 V4 M5 4 H17 L15 8 L17 12 H5'),
  trophy: icon('Trofeo', 'trofeo premio ganador', 'M7 4 H17 V9 A5 5 0 0 1 7 9 Z M7 6 H4 A3 3 0 0 0 7 10 M17 6 H20 A3 3 0 0 1 17 10 M12 14 V18 M8 21 H16 M9 18 H15'),
  phone: icon('Teléfono', 'telefono llamar contacto', 'M5 3 H9 L11 8 L8.5 9.5 A11 11 0 0 0 14.5 15.5 L16 13 L21 15 V19 A2 2 0 0 1 19 21 A16 16 0 0 1 3 5 A2 2 0 0 1 5 3 Z'),
  sparkle: icon('Brillo', 'brillo destello estrella', 'M12 3 V7 M12 17 V21 M3 12 H7 M17 12 H21 M6 6 L8.5 8.5 M15.5 15.5 L18 18 M6 18 L8.5 15.5 M15.5 8.5 L18 6'),
};

/** @param {string} key */
export function shapeDef(key) {
  return Object.hasOwn(SHAPES, key) ? SHAPES[key] : undefined;
}

/** @param {string} s */
const norm = (s) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim();

/**
 * Panel search: by name or keyword, accents and case ignored.
 * @param {string} query
 */
export function findShapes(query) {
  const q = norm(query);
  return Object.entries(SHAPES)
    .filter(([, s]) => !q || norm(`${s.name} ${s.keys}`).includes(q))
    .map(([key, s]) => ({ key, ...s }));
}

/** How many numbers each command takes (absolute commands only) */
const ARITY = /** @type {Record<string, number>} */ ({ M: 2, L: 2, H: 1, V: 1, C: 6, Q: 4, A: 7, Z: 0 });

/**
 * The catalog path stretched to a w x h box in page px. Done on the numbers
 * (not with an SVG/canvas transform) so a stroke keeps the same thickness on
 * both axes and still follows the page zoom.
 * @param {string} d path in the shape's viewBox
 * @param {number} sx box width / viewBox
 * @param {number} sy box height / viewBox
 */
export function scalePath(d, sx, sy) {
  const tokens = d.match(/[MLHVCQAZ]|-?\d*\.?\d+(?:e-?\d+)?/g) ?? [];
  const out = [];
  let i = 0;
  while (i < tokens.length) {
    const cmd = tokens[i++];
    const n = ARITY[cmd];
    const args = tokens.slice(i, i + n).map(Number);
    i += n;
    /** @type {number[]} */
    let scaled;
    if (cmd === 'H') scaled = [args[0] * sx];
    else if (cmd === 'V') scaled = [args[0] * sy];
    // rx ry rotation large-arc sweep x y: flags and rotation stay as they are
    else if (cmd === 'A') scaled = [args[0] * sx, args[1] * sy, args[2], args[3], args[4], args[5] * sx, args[6] * sy];
    else scaled = args.map((v, k) => v * (k % 2 ? sy : sx));
    out.push(n ? `${cmd}${scaled.map(fmt).join(' ')}` : cmd);
  }
  return out.join(' ');
}

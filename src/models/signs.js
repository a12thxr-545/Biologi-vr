import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { drawIcon, hasIcon } from '../icons.js';
import { mat, chrome, darkSteel, put, rbox, cylinder } from './kit.js';

/**
 * Every sign in the building: a thin rounded board with a printed face. The
 * print always has the board's own proportions and text shrinks to fit, so
 * nothing is stretched or cut off. Boards face +z, origin at the centre.
 */
export const SIGN_FONT = "'IBM Plex Sans Thai', 'Noto Sans Thai', 'Sukhumvit Set', 'Leelawadee UI', Thonburi, sans-serif";

export const TONES = {
  teal: '#0f766e',
  navy: '#1e3a5f',
  blue: '#1d4ed8',
  green: '#15803d',
  red: '#b91c1c',
  amber: '#b45309',
  grey: '#475569'
};
const PAPER = '#fbfcfd';
const INK = '#16202e';
const SOFT = '#55636f';

/** Largest font up to `size` at which the text fits; leaves it set on ctx. */
function fit(ctx, text, size, width, weight) {
  ctx.font = `${weight} ${size}px ${SIGN_FONT}`;
  const wide = ctx.measureText(text).width;
  const px = wide > width ? (size * width) / wide : size;
  ctx.font = `${weight} ${px}px ${SIGN_FONT}`;
  return px;
}

function twoLines(ctx, title, sub, x, y, width, room, colors, align) {
  ctx.textAlign = align;
  ctx.textBaseline = 'middle';
  const big = fit(ctx, title, room * (sub ? 0.4 : 0.5), width, 700);
  const gap = sub ? room * 0.23 : 0;
  ctx.fillStyle = colors[0];
  // Thai vowels and tone marks rise above the letters, so the words sit a little low
  y += big * 0.09;
  ctx.fillText(title, x, y - gap * 0.8);
  if (!sub) return;
  fit(ctx, sub, Math.min(big * 0.7, room * 0.25), width, 500);
  ctx.fillStyle = colors[1];
  ctx.fillText(sub, x, y + gap * 1.05);
}

/** Icon in a coloured block at the left, words beside it. */
function drawRow(ctx, w, h, { title, sub, icon, color, solid }) {
  ctx.fillStyle = solid ? color : PAPER;
  ctx.fillRect(0, 0, w, h);
  const block = icon ? Math.min(h, w * 0.3) : h * 0.1;
  if (!solid) {
    ctx.fillStyle = color;
    ctx.fillRect(0, 0, block, h);
  }
  if (icon) drawIcon(ctx, icon, block * (solid ? 0.56 : 0.5), h / 2, block * (solid ? 0.66 : 0.6), '#fff');
  const left = block + h * (solid ? 0.1 : 0.2);
  twoLines(ctx, title, sub, left, h / 2, w - left - h * 0.2, h, solid ? ['#fff', 'rgba(255,255,255,.86)'] : [INK, SOFT], 'left');
}

/** Icon above, words centred below, for square and upright boards. */
function drawStack(ctx, w, h, { title, sub, icon, color, solid }) {
  ctx.fillStyle = solid ? color : PAPER;
  ctx.fillRect(0, 0, w, h);
  const top = h * 0.52;
  if (!solid) {
    ctx.fillStyle = color;
    ctx.fillRect(0, 0, w, top);
  }
  if (icon) drawIcon(ctx, icon, w / 2, top * (solid ? 0.58 : 0.5), Math.min(top * 0.7, w * 0.6), '#fff');
  twoLines(ctx, title, sub, w / 2, top + (h - top) * 0.48, w * 0.86, (h - top) * 1.15, solid ? ['#fff', 'rgba(255,255,255,.86)'] : [INK, SOFT], 'center');
}

/** A heading and a row of rules, each with its picture. */
function drawRules(ctx, w, h, { title, sub, color, rules }) {
  ctx.fillStyle = PAPER;
  ctx.fillRect(0, 0, w, h);
  const head = h * 0.3;
  ctx.fillStyle = color;
  ctx.fillRect(0, 0, w, head);
  twoLines(ctx, title, sub, w / 2, head / 2, w * 0.9, head * 1.05, ['#fff', 'rgba(255,255,255,.86)'], 'center');
  const cell = w / rules.length;
  rules.forEach(([icon, line, note], i) => {
    const x = cell * (i + 0.5);
    const r = Math.min(cell * 0.27, h * 0.17);
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.arc(x, h * 0.52, r, 0, Math.PI * 2);
    ctx.fill();
    drawIcon(ctx, icon, x, h * 0.52, r * 1.25, '#fff');
    twoLines(ctx, line, note, x, h * 0.835, cell * 0.88, h * 0.24, [INK, SOFT], 'center');
    if (!i) return;
    ctx.fillStyle = '#dde3e8';
    ctx.fillRect(cell * i - 1, h * 0.38, 2, h * 0.54);
  });
}

function outline(w, h, r) {
  const s = new THREE.Shape();
  const [x, y] = [w / 2, h / 2];
  s.moveTo(-x + r, -y);
  s.lineTo(x - r, -y).absarc(x - r, -y + r, r, -Math.PI / 2, 0);
  s.lineTo(x, y - r).absarc(x - r, y - r, r, 0, Math.PI / 2);
  s.lineTo(-x + r, y).absarc(-x + r, y - r, r, Math.PI / 2, Math.PI);
  s.lineTo(-x, -y + r).absarc(-x + r, -y + r, r, Math.PI, Math.PI * 1.5);
  return s;
}

/**
 * @param {number} w width in metres
 * @param {number} h height in metres
 * @param {object} o title, sub, icon, tone (a TONES name or a colour),
 *   solid (coloured all over, for safety signs), rules, double (print both
 *   sides), screws, depth, stand ('table' for a foot to stand on)
 */
export function signBoard(w, h, o) {
  if (o.icon && !hasIcon(o.icon)) throw new Error(`No icon called ${o.icon}`);
  const color = TONES[o.tone] || o.tone || TONES.teal;
  const depth = o.depth ?? 0.012;
  const g = new THREE.Group();

  // Print at the board's own proportions, about a millimetre to the pixel
  const canvas = document.createElement('canvas');
  const density = Math.min(1400, Math.max(560, w * 900)) / w;
  canvas.width = Math.round(w * density);
  canvas.height = Math.round(h * density);
  const draw = o.rules ? drawRules : w / h > 1.7 ? drawRow : drawStack;
  draw(canvas.getContext('2d'), canvas.width, canvas.height, { ...o, color });
  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = 8;

  const r = Math.min(0.018, h * 0.12);
  const shape = outline(w, h, r);
  const body = put(g, new THREE.ExtrudeGeometry(shape, { depth, bevelEnabled: false, curveSegments: 6 }), mat(0xc9d1d8, 0.4, 0.35), 0, 0, -depth);
  body.castShadow = false;

  const inset = Math.min(0.004, h * 0.03);
  const front = new THREE.ShapeGeometry(outline(w - inset * 2, h - inset * 2, r * 0.85), 6);
  const at = front.attributes.position;
  for (let i = 0; i < at.count; i++) front.attributes.uv.setXY(i, at.getX(i) / w + 0.5, at.getY(i) / h + 0.5);
  front.translate(0, 0, 0.0012);
  const back = o.double && front.clone().rotateY(Math.PI).translate(0, 0, -depth);
  const face = new THREE.Mesh(back ? mergeGeometries([front, back]) : front, new THREE.MeshBasicMaterial({ map, color: 0xeef0f2, toneMapped: false }));
  face.userData.noShadow = true;
  g.add(face);

  if (o.screws) {
    const [x, y] = [w / 2 - 0.022, h / 2 - 0.022];
    [[-x, -y], [x, -y], [-x, y], [x, y]].forEach(([sx, sy]) => {
      const screw = put(g, cylinder(0.007, 0.007, 0.004, 14), chrome(), sx, sy, 0.002);
      screw.rotation.x = Math.PI / 2;
      screw.userData.noShadow = true;
    });
  }
  if (o.stand === 'table') {
    // Two short posts on a weighted foot
    const drop = 0.075;
    [-w * 0.32, w * 0.32].forEach(x => put(g, cylinder(0.006, 0.006, drop + 0.02, 12), chrome(), x, -h / 2 - drop / 2 + 0.01, -depth / 2));
    put(g, rbox(w * 0.78, 0.012, 0.09, 0.005), darkSteel(), 0, -h / 2 - drop, -depth / 2);
  }
  return g;
}

/** Height of the centre of a `stand: 'table'` board above the table. */
export const standHeight = h => h / 2 + 0.081;

import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { put, tube, canvasTexture } from './kit.js';
import { surface } from '../textures.js';
import { bindRoomLight } from '../roomLight.js';

/**
 * A rice-field bullfrog (Hoplobatrachus), the frog of Thai school labs.
 * Trunk and legs are swept surfaces painted point by point, so blotches, leg
 * bars and the pale belly follow the body. The dissection frog shares them.
 */

const smooth = (a, b, v) => THREE.MathUtils.smoothstep(v, a, b);

/** Smooth random field, 0 to 1. */
export function field(x, y, z) {
  const hash = (i, j, k) => {
    const h = Math.sin(i * 127.1 + j * 311.7 + k * 74.7) * 43758.5453;
    return h - Math.floor(h);
  };
  const [i, j, k] = [Math.floor(x), Math.floor(y), Math.floor(z)];
  const f = [x - i, y - j, z - k].map(t => t * t * (3 - 2 * t));
  let sum = 0;
  for (let c = 0; c < 8; c++) {
    const [a, b, d] = [c & 1, (c >> 1) & 1, c >> 2];
    sum += hash(i + a, j + b, k + d) * (a ? f[0] : 1 - f[0]) * (b ? f[1] : 1 - f[1]) * (d ? f[2] : 1 - f[2]);
  }
  return sum;
}

const C = {
  back: new THREE.Color(0x6d6c37), moss: new THREE.Color(0x5b7434), blotch: new THREE.Color(0x272b16),
  belly: new THREE.Color(0xe9e0c4), flank: new THREE.Color(0xb3a873), stripe: new THREE.Color(0xa9a56b), web: new THREE.Color(0x7d744c)
};
const paint = new THREE.Color();

/** Skin colour. `up` is how far the spot faces the sky on a sitting frog; `bar` darkens the leg bands. */
export function skinColour(x, y, z, up, bar = 0) {
  const f = field(x * 60, y * 60, z * 60);
  const grain = field(x * 420, y * 420, z * 420);
  paint.copy(C.back).lerp(C.moss, smooth(0.35, 0.75, f));
  const spot = smooth(0.6, 0.67, field(x * 95 + 7, y * 60, z * 80 + 3));
  paint.lerp(C.blotch, Math.max(spot * 0.82, bar * 0.72));
  paint.lerp(C.flank, 1 - smooth(-0.05, 0.4, up));
  const pale = 1 - smooth(-0.4, -0.02, up + (f - 0.5) * 0.35);
  paint.lerp(C.belly, pale);
  // Faint marbling under the chin and legs
  paint.lerp(C.flank, pale * 0.6 * smooth(0.5, 0.72, field(x * 130 + 3, y * 130 + 60, z * 130 + 9)));
  return paint.multiplyScalar(0.82 + grain * 0.36);
}

/** Closed surface through rings of points; the ends should shrink to almost nothing. */
export function loft(rings, colour, tile = 0.03) {
  const n = rings.length, m = rings[0].length;
  const position = [], normal = [], uv = [], color = [], index = [];
  const across = new THREE.Vector3(), along = new THREE.Vector3(), nor = new THREE.Vector3();
  let run = 0;
  for (let i = 0; i < n; i++) {
    if (i) run += rings[i][0].distanceTo(rings[i - 1][0]);
    let round = 0;
    for (let j = 0; j <= m; j++) {
      const p = rings[i][j % m];
      if (j) round += p.distanceTo(rings[i][j - 1]);
      across.copy(rings[i][(j + 1) % m]).sub(rings[i][(j + m - 1) % m]);
      along.copy(rings[Math.min(n - 1, i + 1)][j % m]).sub(rings[Math.max(0, i - 1)][j % m]);
      nor.crossVectors(across, along).normalize();
      position.push(p.x, p.y, p.z);
      normal.push(nor.x, nor.y, nor.z);
      uv.push(round / tile, run / tile);
      const c = colour(p, nor, i / (n - 1));
      color.push(c.r, c.g, c.b);
      if (i < n - 1 && j < m) {
        const a = i * (m + 1) + j, b = a + m + 1;
        index.push(a, a + 1, b, b, a + 1, b + 1);
      }
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(position, 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(normal, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(color, 3));
  geo.setIndex(index);
  return geo;
}

/** A limb: smooth curve through `points` with its own thickness at each. */
export function limb(points, radii, colour, { seg = 40, radial = 14, tile } = {}) {
  const curve = new THREE.CatmullRomCurve3(points.map(p => new THREE.Vector3(...p)), false, 'centripetal');
  const frames = curve.computeFrenetFrames(seg, false);
  const frame = u => Math.round(u * seg);
  const rings = [];
  const length = curve.getLength();
  const ends = [radii[0], radii.at(-1)].map(r => Math.min(0.3, (r * 0.85) / length));
  for (let i = 0; i <= seg; i++) {
    // Rings crowd together at the ends, which are rounded off
    const s = i / seg;
    const u = s < 0.15 ? ends[0] * (1 - Math.cos((s / 0.15) * Math.PI / 2)) : s > 0.85 ? 1 - ends[1] * (1 - Math.cos(((1 - s) / 0.15) * Math.PI / 2)) : ends[0] + ((s - 0.15) / 0.7) * (1 - ends[0] - ends[1]);
    const cap = Math.min(1, u / ends[0], (1 - u) / ends[1]);
    const at = curve.getPointAt(u);
    // Thickness follows the control points, which are not evenly spaced
    const t = curve.getUtoTmapping(u) * (radii.length - 1);
    const k = Math.min(radii.length - 2, Math.floor(t));
    const r = THREE.MathUtils.lerp(radii[k], radii[k + 1], (1 - Math.cos((t - k) * Math.PI)) / 2) * Math.max(0.01, Math.sqrt(1 - (1 - cap) ** 2));
    rings.push(Array.from({ length: radial }, (_, j) => {
      const a = (j / radial) * Math.PI * 2;
      return at.clone().addScaledVector(frames.normals[frame(u)], Math.cos(a) * r).addScaledVector(frames.binormals[frame(u)], Math.sin(a) * r);
    }));
  }
  return loft(rings, colour, tile);
}

/** Toes with pads, and the web stretched between them. Returns painted geometries. */
export function foot(at, heading, { toes, spread, length, thick, web, ground = 0.0025, colour, webColour = C.web }) {
  const parts = [];
  const end = new THREE.Vector3(...at);
  const toe = [];
  for (let t = 0; t < toes; t++) {
    const a = heading + (t - (toes - 1) / 2) * spread;
    const len = length * (1 - Math.abs(t - toes * 0.55) * 0.14);
    const point = k => [end.x + Math.sin(a) * len * k, ground + (end.y - ground) * (1 - k) ** 2 + (k === 0.55 ? thick * 0.8 : 0), end.z + Math.cos(a) * len * k];
    toe.push(point);
    parts.push(limb([point(0), point(0.55), point(1)], [thick, thick * 0.75, thick * 0.95], colour, { seg: 14, radial: 8 }));
  }
  if (web) {
    const position = [], normal = [], uv = [], color = [], index = [];
    const steps = 5;
    for (let t = 0; t < toes - 1; t++) {
      for (let i = 0; i <= steps; i++) for (let j = 0; j <= 4; j++) {
        const s = j / 4;
        const k = (i / steps) * (web - Math.sin(s * Math.PI) * web * 0.3); // hollowed edge
        const [p, q] = [toe[t](k), toe[t + 1](k)];
        position.push(p[0] + (q[0] - p[0]) * s, ground + (p[1] - ground) * 0.5, p[2] + (q[2] - p[2]) * s);
        normal.push(0, 1, 0);
        uv.push(i / 3, j / 3);
        color.push(webColour.r, webColour.g, webColour.b);
        const base = t * (steps + 1) * 5 + i * 5 + j;
        if (i < steps && j < 4) index.push(base, base + 5, base + 1, base + 1, base + 5, base + 6, base, base + 1, base + 5, base + 1, base + 6, base + 5);
      }
    }
    const geo = new THREE.BufferGeometry();
    [['position', position, 3], ['normal', normal, 3], ['uv', uv, 2], ['color', color, 3]].forEach(([n, d, s]) => geo.setAttribute(n, new THREE.Float32BufferAttribute(d, s)));
    geo.setIndex(index);
    parts.push(geo);
  }
  return parts;
}

let shared;
/** Damp, finely warty skin and glossy eyes, shared by every frog. */
export function frogMaterials() {
  if (shared) return shared;
  const { normalMap } = surface(256, 1, (c, s) => {
    c.fillStyle = '#555';
    c.fillRect(0, 0, s, s);
    for (let i = 0; i < 520; i++) {
      const r = 2 + Math.random() ** 3 * 9;
      const x = Math.random() * s, y = Math.random() * s;
      for (const ox of [-s, 0, s]) for (const oy of [-s, 0, s]) {
        const g = c.createRadialGradient(x + ox, y + oy, 0, x + ox, y + oy, r);
        g.addColorStop(0, 'rgba(255,255,255,0.5)');
        g.addColorStop(1, 'rgba(255,255,255,0)');
        c.fillStyle = g;
        c.fillRect(x + ox - r, y + oy - r, r * 2, r * 2);
      }
    }
  }, 2.2, [1, 1]);
  const skin = new THREE.MeshPhysicalMaterial({
    vertexColors: true, roughness: 0.46, clearcoat: 0.6, clearcoatRoughness: 0.22, normalMap, normalScale: new THREE.Vector2(0.45, 0.45)
  });
  // Unrolled eyeball: the top row is the point the eye looks towards
  const iris = canvasTexture(256, 128, (c, w, h) => {
    const image = c.createImageData(w, h);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const out = (y / h) * Math.PI, a = (x / w) * Math.PI * 2;
      const [px, py] = [Math.cos(a) * out, Math.sin(a) * out];
      const pupil = Math.hypot(px / 0.62, py / 0.36);
      const fleck = field(px * 9 + 40, py * 9 + 40, 1) * 0.6 + field(Math.cos(a) * 14 + 20, Math.sin(a) * 14 + 20, out * 3) * 0.4;
      let rgb = pupil < 1 ? [6, 6, 5] : pupil < 1.14 ? [236, 206, 120] : [176 - fleck * 95, 128 - fleck * 82, 44 - fleck * 26];
      if (out > 1.12) rgb = [30, 27, 15];
      image.data.set([...rgb, 255], (y * w + x) * 4);
    }
    c.putImageData(image, 0, 0);
  });
  const eye = new THREE.MeshPhysicalMaterial({ map: iris, roughness: 0.12, clearcoat: 1, clearcoatRoughness: 0.02 });
  const line = new THREE.MeshStandardMaterial({ color: 0x2c2a18, roughness: 0.6 });
  return (shared = { skin, eye, line });
}

// [z, half-width, top, bottom] of a sitting frog, rump to snout
const PROFILE = [
  [-0.069, 0.001, 0.025, 0.023], [-0.065, 0.011, 0.033, 0.016], [-0.054, 0.022, 0.041, 0.009], [-0.036, 0.030, 0.050, 0.005],
  [-0.014, 0.036, 0.057, 0.004], [0.008, 0.036, 0.060, 0.008], [0.026, 0.0335, 0.061, 0.014], [0.042, 0.034, 0.061, 0.019],
  [0.056, 0.030, 0.0585, 0.0245], [0.067, 0.022, 0.054, 0.029], [0.0755, 0.012, 0.0495, 0.0345], [0.0795, 0.005, 0.046, 0.039], [0.0805, 0.001, 0.043, 0.0415]
];

function profileAt(t) {
  const k = THREE.MathUtils.clamp(Math.floor(t), 0, PROFILE.length - 2);
  const get = i => PROFILE[THREE.MathUtils.clamp(i, 0, PROFILE.length - 1)];
  const f = t - k;
  return [0, 1, 2, 3].map(c => {
    const [a, b, d, e] = [get(k - 1)[c], get(k)[c], get(k + 1)[c], get(k + 2)[c]];
    return b + 0.5 * f * (d - a + f * (2 * a - 5 * b + 4 * d - e + f * (3 * (b - d) + e - a)));
  });
}

/** A point on the trunk: `t` along the profile, `a` round it (0 = the frog's left side, π/2 = back). */
function trunkPoint(t, a) {
  const [z, w, top, bottom] = profileAt(t);
  const mid = bottom + (top - bottom) * 0.44;
  const c = Math.cos(a), s = Math.sin(a);
  // Two folds of skin run down the back, and the flanks are a little slack
  const ridge = 1 + 0.035 * Math.exp(-((Math.abs(c) - 0.62) ** 2) * 160) * Math.max(0, s) * smooth(-0.05, -0.02, z) * (1 - smooth(0.03, 0.045, z));
  const x = Math.sign(c) * Math.abs(c) ** 0.88 * Math.max(w, 0.0006) * ridge;
  const y = mid + Math.sign(s) * Math.abs(s) ** 0.92 * (s > 0 ? top - mid : mid - bottom) * ridge;
  return new THREE.Vector3(x, y, z);
}

function trunk(from = 0, seg = 84, around = 60, up = n => n.y) {
  const last = PROFILE.length - 1;
  const rings = [];
  for (let i = 0; i <= seg; i++) {
    const t = from + ((last - from) * i) / seg;
    rings.push(Array.from({ length: around }, (_, j) => trunkPoint(t, (j / around) * Math.PI * 2 - Math.PI / 2)));
    // Cut short, it is rounded off where it meets the neck
    const k = from ? Math.min(1, i / seg / 0.3) : 1;
    if (k < 1) {
      const middle = trunkPoint(t, 0).setX(0);
      rings.at(-1).forEach(p => p.setX(p.x * Math.sqrt(1 - (1 - k) ** 2) + 1e-5 * Math.sign(p.x)).setY(middle.y + (p.y - middle.y) * Math.max(0.01, Math.sqrt(1 - (1 - k) ** 2))));
    }
  }
  return loft(rings, (p, n) => {
    const c = skinColour(p.x, p.y, p.z, up(n));
    // Pale line down the spine, light upper lip
    c.lerp(C.stripe, Math.exp(-((p.x / 0.0016) ** 2)) * smooth(0.3, 0.8, n.y) * 0.75);
    if (p.z > 0.04 && Math.abs(n.y) < 0.75) c.lerp(C.belly, 0.5 * smooth(0.036, 0.04, p.y) * (1 - smooth(0.0435, 0.047, p.y)));
    return c;
  });
}

/** Eyes, lids, nostrils and the line of the mouth, in the sitting frog's space. */
function face(g) {
  const { skin, eye, line } = frogMaterials();
  const lids = [];
  [-1, 1].forEach(s => {
    const look = new THREE.Vector3(s * 0.86, 0.3, 0.42).normalize();
    const ball = put(g, new THREE.SphereGeometry(0.0098, 28, 20), eye, s * 0.0215, 0.0615, 0.0505);
    ball.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), look);
    // Level the pupil: it lies along the horizon
    const flat = new THREE.Vector3(0, 1, 0).cross(look).normalize();
    const now = new THREE.Vector3(1, 0, 0).applyQuaternion(ball.quaternion);
    const turn = Math.atan2(now.clone().cross(flat).dot(look), now.dot(flat));
    ball.quaternion.premultiply(new THREE.Quaternion().setFromAxisAngle(look, turn));
    // The lid wraps the eye from above and behind
    const lid = new THREE.SphereGeometry(0.0112, 26, 14, 0, Math.PI * 2, 0, 1.45);
    lid.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), new THREE.Vector3(-s * 0.62, 0.72, -0.3).normalize()));
    lid.translate(s * 0.0208, 0.061, 0.0500);
    lids.push(lid, new THREE.TorusGeometry(0.0101, 0.0011, 8, 30)
      .applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 0, 1), look)).translate(s * 0.0225, 0.0619, 0.0510));
    put(g, new THREE.SphereGeometry(0.0011, 8, 6), line, s * 0.0068, 0.0512, 0.0752);
  });
  // Eardrums: thin round plates behind the eyes
  const drums = [-1, 1].map(s => {
    const at = trunkPoint(6.72, s > 0 ? 0.33 : Math.PI - 0.33);
    const out = new THREE.Vector3(s * 0.93, 0.34, -0.1).normalize();
    const plate = new THREE.LatheGeometry([[0, 0.0007], [0.003, 0.0004], [0.0045, 0.0003], [0.0052, 0.0011], [0.006, 0.0008], [0.0064, -0.0016]].map(([x, y]) => new THREE.Vector2(x, y)), 30);
    const p = plate.attributes.position;
    const color = new Float32Array(p.count * 3);
    for (let i = 0; i < p.count; i++) {
      const r = Math.hypot(p.getX(i), p.getZ(i));
      paint.copy(r > 0.0048 ? C.back : C.flank).lerp(C.blotch, r > 0.0042 && r < 0.0054 ? 0.6 : 0.12).toArray(color, i * 3);
    }
    plate.setAttribute('color', new THREE.BufferAttribute(color, 3));
    return plate.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), out)).translate(at.x + out.x * 0.0034, at.y + out.y * 0.0034, at.z);
  });
  const mouth = [];
  for (let i = 0; i <= 30; i++) {
    const u = i / 15 - 1;
    const p = trunkPoint(6.6 + 5.1 * (1 - Math.abs(u) ** 2.2), u < 0 ? Math.PI + 0.1 : -0.1);
    p.y = 0.0385 + 0.0025 * (1 - Math.abs(u));
    p.x *= 1.005;
    mouth.push(p.toArray());
  }
  put(g, tube(mouth, 0.00065, 80, 6), line);
  const painted = lids.map(geo => {
    const p = geo.attributes.position;
    const color = new Float32Array(p.count * 3);
    for (let i = 0; i < p.count; i++) skinColour(p.getX(i), p.getY(i), p.getZ(i), 0.9).toArray(color, i * 3);
    geo.setAttribute('color', new THREE.BufferAttribute(color, 3));
    return geo;
  });
  put(g, mergeGeometries([...painted, ...drums]), skin);
}

/** A small live frog, facing +z, sitting on y = 0. `g.throat` pumps as it breathes. */
export function liveFrog() {
  const g = new THREE.Group();
  const { skin } = frogMaterials();
  const parts = [trunk()];
  const leg = bars => (p, n, u) => skinColour(p.x, p.y, p.z, n.y + 0.12, smooth(0.35, 0.65, Math.sin(u * bars * Math.PI * 2)) * smooth(0, 0.4, n.y));
  const toe = (p, n) => skinColour(p.x, p.y, p.z, n.y * 0.6 + 0.1);
  [-1, 1].forEach(s => {
    // Hind leg folded in a Z: thigh forward, shank back, long foot forward
    parts.push(limb([[s * 0.018, 0.026, -0.05], [s * 0.040, 0.026, -0.034], [s * 0.060, 0.022, -0.004]], [0.013, 0.0155, 0.0078], leg(3)));
    parts.push(limb([[s * 0.061, 0.021, -0.002], [s * 0.060, 0.017, -0.028], [s * 0.052, 0.0075, -0.056]], [0.0078, 0.0102, 0.0046], leg(3)));
    parts.push(limb([[s * 0.052, 0.0075, -0.057], [s * 0.062, 0.0055, -0.04], [s * 0.071, 0.004, -0.018]], [0.0046, 0.0042, 0.0036], leg(2), { seg: 24 }));
    parts.push(...foot([s * 0.071, 0.004, -0.018], s * 0.62, { toes: 5, spread: 0.26, length: 0.038, thick: 0.0021, web: 0.82, colour: toe }));
    // Short arms held under the chest, hands turned in
    parts.push(limb([[s * 0.024, 0.026, 0.03], [s * 0.041, 0.021, 0.024], [s * 0.044, 0.0135, 0.034], [s * 0.040, 0.0045, 0.05]], [0.0085, 0.0078, 0.0062, 0.0038], leg(3)));
    parts.push(...foot([s * 0.040, 0.0045, 0.05], s * 0.12, { toes: 4, spread: 0.5, length: 0.02, thick: 0.0019, colour: toe }));
  });
  const whole = put(g, mergeGeometries(parts), skin);
  parts.forEach(p => p.dispose());
  whole.name = 'body';
  face(g);
  // The floor of the mouth, which goes up and down as a frog breathes
  const sac = new THREE.SphereGeometry(1, 22, 14).scale(0.0205, 0.0072, 0.02);
  const p = sac.attributes.position;
  sac.setAttribute('color', new THREE.BufferAttribute(new Float32Array(Array.from({ length: p.count }, (_, i) =>
    skinColour(p.getX(i), p.getY(i), p.getZ(i), -0.45).toArray()).flat()), 3));
  g.throat = put(g, sac, skin, 0, 0.0305, 0.0515);
  return g;
}

/** The head alone lying on its back, throat up and snout towards -z, sized for the dissection frog. */
export function headOnBack() {
  const g = new THREE.Group();
  const inner = new THREE.Group();
  put(inner, trunk(4.6, 60, 60, n => n.y + 0.4), frogMaterials().skin);
  face(inner);
  inner.scale.set(2.15, 1.5, 2.3);
  inner.rotation.x = Math.PI;
  inner.position.set(0, 0.106, -0.078);
  g.add(inner);
  return g;
}

/** Limbs of the dissection frog, spread on the tray with the pale side up. */
export function limbsOnBack() {
  const parts = [];
  // Painted at under half the size, so the pattern keeps the scale it has on a live frog
  const leg = (bars, pale) => (p, n, u) => skinColour(p.x / 2.4, p.y / 2.4, p.z / 2.4, pale - n.y, smooth(0.3, 0.6, Math.sin(u * bars * Math.PI * 2)) * smooth(0.1, 0.6, -n.y));
  const toe = (p, n) => skinColour(p.x / 2.4, p.y / 2.4, p.z / 2.4, 0.3 - n.y * 0.5);
  const tile = 0.07;
  [-1, 1].forEach(s => {
    parts.push(limb([[s * 0.068, 0.035, -0.115], [s * 0.118, 0.028, -0.1], [s * 0.155, 0.022, -0.085], [s * 0.178, 0.02, -0.12], [s * 0.2, 0.013, -0.158]], [0.022, 0.0235, 0.0155, 0.0165, 0.0085], leg(4, 0.68), { seg: 56, radial: 20, tile }));
    parts.push(...foot([s * 0.2, 0.013, -0.158], Math.PI - s * 0.55, { toes: 4, spread: 0.45, length: 0.048, thick: 0.0046, colour: toe, ground: 0.006 }));
    parts.push(limb([[s * 0.048, 0.034, 0.125], [s * 0.125, 0.036, 0.112], [s * 0.198, 0.027, 0.088]], [0.034, 0.0385, 0.018], leg(3, 0.68), { seg: 48, radial: 24, tile }));
    parts.push(limb([[s * 0.2, 0.026, 0.086], [s * 0.183, 0.028, 0.15], [s * 0.155, 0.016, 0.232]], [0.018, 0.0245, 0.0105], leg(3, 0.68), { seg: 44, radial: 20, tile }));
    parts.push(limb([[s * 0.155, 0.016, 0.234], [s * 0.185, 0.014, 0.256], [s * 0.215, 0.011, 0.276]], [0.0108, 0.0098, 0.0085], leg(2, 0.68), { seg: 24, tile }));
    parts.push(...foot([s * 0.215, 0.011, 0.276], s * 0.94, { toes: 5, spread: 0.27, length: 0.088, thick: 0.0048, web: 0.84, colour: toe, ground: 0.006, webColour: C.flank }));
  });
  const geo = mergeGeometries(parts);
  parts.forEach(p => p.dispose());
  return geo;
}

/** Belly skin of the dissection frog: painted outside, raw pink inside when turned back. */
export function bellySkin(geo, shift) {
  const p = geo.attributes.position, n = geo.attributes.normal;
  const color = new Float32Array(p.count * 3);
  for (let i = 0; i < p.count; i++) skinColour((p.getX(i) + shift) / 2.4, p.getY(i) / 2.4, p.getZ(i) / 2.4, 0.68 - n.getY(i)).toArray(color, i * 3);
  geo.setAttribute('color', new THREE.BufferAttribute(color, 3));
  const material = frogMaterials().skin.clone();
  material.normalScale.set(0.25, 0.25);
  material.side = THREE.DoubleSide;
  material.onBeforeCompile = shader => {
    bindRoomLight(shader);
    shader.fragmentShader = shader.fragmentShader.replace('#include <color_fragment>', '#include <color_fragment>\n  if (!gl_FrontFacing) diffuseColor.rgb = vec3(0.6, 0.27, 0.23) * (0.8 + 0.3 * vColor.g);');
  };
  return material;
}

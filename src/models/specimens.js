import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { canvasTexture } from './kit.js';
import { field, loft } from './frog.js';

/**
 * Preserved animals and plants for the jars in the classroom cabinet.
 * Each is one painted mesh, standing between y = 0.03 and 0.24 within 8 cm of the axis.
 */

/** Name, scientific name, a fact, and the tint of the preserving fluid. */
export const SPECIMENS = [
  { key: 'squid', th: 'หมึกกล้วย', latin: 'Loligo sp.', fact: 'มีหัวใจ 3 ดวง เลือดสีน้ำเงิน แขน 8 เส้นและหนวดยาว 2 เส้น', tint: 0xe9e6cf },
  { key: 'worm', th: 'ไส้เดือนดิน', latin: 'Lumbricus sp.', fact: 'ลำตัวเป็นปล้อง หายใจผ่านผิวหนังที่ชุ่มชื้น', tint: 0xdfe8d6 },
  { key: 'fern', th: 'เฟิน', latin: 'Nephrolepis sp.', fact: 'ไม่มีดอก สืบพันธุ์ด้วยสปอร์ใต้ใบ', tint: 0xdcead8 },
  { key: 'seahorse', th: 'ม้าน้ำ', latin: 'Hippocampus sp.', fact: 'เป็นปลา ตัวผู้อุ้มไข่ในถุงหน้าท้อง', tint: 0xeee3c4 },
  { key: 'starfish', th: 'ดาวทะเล', latin: 'Asterias sp.', fact: 'ไม่มีสมอง เดินด้วยเท้าท่อ และงอกแขนใหม่ได้', tint: 0xdde9ea },
  { key: 'fish', th: 'ปลานิล', latin: 'Oreochromis sp.', fact: 'หายใจด้วยเหงือก ใช้เส้นข้างลำตัวรับแรงสั่นสะเทือน', tint: 0xe6e8d2 },
  { key: 'centipede', th: 'ตะขาบ', latin: 'Scolopendra sp.', fact: 'มีขาปล้องละ 1 คู่ คู่แรกเปลี่ยนเป็นเขี้ยวพิษ', tint: 0xeee0bb },
  { key: 'shrimp', th: 'กุ้งขาว', latin: 'Litopenaeus sp.', fact: 'มีเปลือกแข็งภายนอก ต้องลอกคราบเพื่อโต', tint: 0xe4e9e0 }
];

const V = (x, y, z) => new THREE.Vector3(x, y, z);
const hex = h => new THREE.Color(h);
const smooth = (a, b, v) => THREE.MathUtils.smoothstep(v, a, b);
const out = new THREE.Color();
const shade = (base, other, k) => out.copy(base).lerp(other, k);

/** Body along a curve. `radii` belong to the points; `shape(u, a)` scales them; `flat` squashes the depth (z). */
function sweep(points, radii, colour, { seg = 24, radial = 8, shape = () => 1, flat = 1 } = {}) {
  const curve = new THREE.CatmullRomCurve3(points.map(p => V(...p)), false, 'centripetal');
  const frames = curve.computeFrenetFrames(seg, false);
  const rings = [];
  for (let i = 0; i <= seg; i++) {
    const u = i / seg;
    const at = curve.getPointAt(u);
    const t = curve.getUtoTmapping(u) * (radii.length - 1);
    const k = Math.min(radii.length - 2, Math.floor(t));
    const end = i === 0 || i === seg ? 0.02 : 1;
    const r = THREE.MathUtils.lerp(radii[k], radii[k + 1], t - k) * end;
    rings.push(Array.from({ length: radial }, (_, j) => {
      const a = (j / radial) * Math.PI * 2;
      const s = r * shape(u, a);
      const side = V(0, 0, 0).addScaledVector(frames.normals[i], Math.cos(a) * s).addScaledVector(frames.binormals[i], Math.sin(a) * s);
      side.z *= flat;
      return side.add(at);
    }));
  }
  return loft(rings, colour, 0.05);
}

/** Upright body from rows of [y, half width, half depth, shift in x], top to bottom. */
function upright(rows, colour, { radial = 20, steps = 3, shift = 0 } = {}) {
  const rings = [];
  const cubic = (k, c, t) => {
    const g = i => rows[THREE.MathUtils.clamp(i, 0, rows.length - 1)][c] || 0;
    const [p0, p1, p2, p3] = [g(k - 1), g(k), g(k + 1), g(k + 2)];
    return 0.5 * (2 * p1 + (p2 - p0) * t + (2 * p0 - 5 * p1 + 4 * p2 - p3) * t * t + (3 * p1 - p0 - 3 * p2 + p3) * t ** 3);
  };
  for (let k = 0; k < rows.length - 1; k++) {
    for (let s = 0; s < steps + (k === rows.length - 2 ? 1 : 0); s++) {
      const t = s / steps;
      const [y, w, d, x] = [0, 1, 2, 3].map(c => cubic(k, c, t));
      rings.push(Array.from({ length: radial }, (_, j) => {
        const a = (j / radial) * Math.PI * 2;
        return V(x + Math.cos(a) * Math.max(w, 2e-4), y, shift + Math.sin(a) * Math.max(d, 2e-4));
      }));
    }
  }
  return loft(rings, colour, 0.05);
}

/** Eyeball looking along `dir`: pupil, iris, then skin-coloured rim. */
function eye(r, at, dir, iris, rim) {
  const geo = new THREE.SphereGeometry(r, 14, 14);
  const n = V(...dir).normalize();
  // The pole of the sphere looks out, so pupil and iris come out round
  geo.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(V(0, 1, 0), n));
  const p = geo.attributes.position;
  const color = [];
  for (let i = 0; i < p.count; i++) {
    const c = V(p.getX(i), p.getY(i), p.getZ(i)).normalize().dot(n);
    color.push(...(c > 0.8 ? hex(0x07080a) : c > 0.3 ? iris : rim).toArray());
  }
  geo.setAttribute('color', new THREE.Float32BufferAttribute(color, 3));
  return geo.translate(...at);
}

const speckle = (p, size, from, to, seed = 0) => smooth(from, to, field(p.x * size + seed, p.y * size + 40, p.z * size + 80));

const make = {
  squid(turn) {
    const [cream, rose, spot] = [hex(0xf6e4d4), hex(0xd98d84), hex(0x7e2f33)];
    // Colour cells are thickest along the back and the tip
    const skin = (p, n) => shade(cream, rose, 0.25 + 0.45 * smooth(-0.2, 0.9, -n.z) + 0.25 * smooth(0.19, 0.235, p.y)).lerp(spot, 0.55 * speckle(p, 520, 0.6, 0.72));
    const pale = (p, n) => shade(cream, rose, 0.18 + 0.4 * smooth(0, 1, -n.z)).lerp(spot, 0.4 * speckle(p, 600, 0.62, 0.74, 9));
    const parts = [
      // Mantle, open at the collar
      upright([[0.24, 0.0003, 0.0003], [0.236, 0.003, 0.003], [0.222, 0.0085, 0.008], [0.2, 0.0145, 0.0135], [0.175, 0.0185, 0.017], [0.152, 0.0195, 0.018], [0.137, 0.0185, 0.0172], [0.133, 0.0178, 0.0166], [0.134, 0.0135, 0.0125], [0.139, 0.0004, 0.0004]], skin, { radial: 22 }),
      // Diamond fins on the back of the mantle
      upright([[0.24, 0.0003, 0.0003], [0.232, 0.012, 0.0013], [0.212, 0.034, 0.0016], [0.203, 0.038, 0.0016], [0.192, 0.034, 0.0016], [0.172, 0.018, 0.0015], [0.16, 0.0003, 0.0003]], skin, { radial: 14, shift: -0.006 }),
      upright([[0.141, 0.0004, 0.0004], [0.137, 0.0095, 0.009], [0.129, 0.0118, 0.0105], [0.12, 0.0135, 0.011], [0.111, 0.0115, 0.0098], [0.105, 0.0075, 0.007], [0.103, 0.0004, 0.0004]], pale, { radial: 16 }),
      // Funnel it swims with
      sweep([[0, 0.142, 0.012], [0, 0.132, 0.0155], [0, 0.123, 0.0165]], [0.0055, 0.0042, 0.0032], pale, { seg: 6 })
    ];
    for (const s of [-1, 1]) {
      parts.push(eye(0.0062, [s * 0.0118, 0.1195, 0.0035], [s, 0, 0.55], hex(0xc9d0cf), hex(0xb98a80)));
      // The two long tentacles end in clubs
      parts.push(sweep([[s * 0.004, 0.106, 0.004], [s * 0.014, 0.084, 0.012], [s * 0.034, 0.062, 0.01], [s * 0.054, 0.066, 0.002], [s * 0.059, 0.088, 0], [s * 0.056, 0.106, 0.004], [s * 0.051, 0.118, 0.008]], [0.0017, 0.0015, 0.0013, 0.0013, 0.0018, 0.0036, 0.0006], pale, { seg: 24, radial: 5 }));
      for (let i = 0; i < 5; i++) parts.push(new THREE.SphereGeometry(0.0011, 6, 4).translate(s * (0.0565 - i * 0.0006), 0.093 + i * 0.0045, 0.0036 + i * 0.0012));
    }
    for (let i = 0; i < 8; i++) {
      const a = ((i + 0.5) / 8) * Math.PI * 2;
      const [c, s] = [Math.cos(a), Math.sin(a)];
      const sway = Math.sin(i * 2.4 + turn) * 0.007;
      const len = 0.046 + (i % 3) * 0.006;
      parts.push(sweep([[c * 0.0055, 0.108, s * 0.005], [c * 0.012, 0.108 - len * 0.35, s * 0.011], [c * 0.017 + sway, 0.108 - len * 0.72, s * 0.015], [c * 0.013 + sway * 2, 0.108 - len, s * 0.013 + sway]], [0.0036, 0.003, 0.002, 0.0005], (p, n) => {
        // Paler on the inside, where the suckers are
        const inner = smooth(0.1, 0.8, -(n.x * c + n.z * s));
        return pale(p, n).lerp(cream, inner * 0.8).lerp(rose, inner * (Math.sin(p.y * 2600) > 0.3 ? 0.55 : 0));
      }, { seg: 11, radial: 6 }));
    }
    return parts;
  },

  worm(turn) {
    const [pink, brown, band] = [hex(0xc78674), hex(0x7a443a), hex(0xd9a27c)];
    const points = [];
    for (let i = 0; i <= 16; i++) {
      const u = i / 16, a = u * Math.PI * 4.1 + turn;
      const r = 0.03 + 0.012 * Math.sin(u * 9 + turn);
      points.push([Math.cos(a) * r, 0.045 + u * 0.165 + Math.sin(u * 13) * 0.006, Math.sin(a) * r * 0.8]);
    }
    const ring = u => Math.sin(u * Math.PI * 2 * 62);
    const saddle = u => smooth(0.71, 0.725, u) * (1 - smooth(0.775, 0.79, u));
    const radii = points.map((_, i) => (i === 0 ? 0.0024 : i === 16 ? 0.0022 : i === 1 || i === 15 ? 0.0046 : 0.0056));
    return [sweep(points, radii, (p, n, u) => shade(pink, brown, 0.25 + 0.3 * smooth(-0.4, 0.8, n.y) + 0.3 * smooth(0.8, 1, u) + (ring(u) < -0.45 ? 0.3 : 0) * (1 - saddle(u))).lerp(band, saddle(u) * 0.85),
      { seg: 186, radial: 7, shape: u => 1 + 0.05 * ring(u) * (1 - saddle(u)) + 0.16 * saddle(u) })];
  },

  fern(turn) {
    const [leaf, tip, stem, spore] = [hex(0x4d7a35), hex(0x86a552), hex(0x5d4a2b), hex(0x6b4423)];
    const parts = [];
    for (let f = 0; f < 3; f++) {
      const a = turn + f * 2.1;
      const [c, s] = [Math.cos(a), Math.sin(a)];
      const top = [0.236, 0.212, 0.188][f];
      const path = new THREE.CatmullRomCurve3([V(c * 0.004, 0.024, s * 0.004), V(c * 0.012, 0.09, s * 0.012), V(c * 0.024, top - 0.045, s * 0.024), V(c * 0.047, top, s * 0.047)]);
      parts.push(sweep(path.points.map(p => p.toArray()), [0.0019, 0.0016, 0.0011, 0.0004], () => out.copy(stem), { seg: 16, radial: 5 }));
      const across = V(-s, 0, c);
      for (let i = 0; i < 14; i++) {
        const u = 0.2 + (i / 14) * 0.79;
        const at = path.getPointAt(u), along = path.getTangentAt(u);
        const len = 0.027 * Math.sin(Math.min(1, (1 - u) * 1.5 + 0.1) * Math.PI / 2) * smooth(0.08, 0.3, u);
        for (const side of [-1, 1]) {
          const way = across.clone().multiplyScalar(side).addScaledVector(along, 0.3).normalize();
          const end = at.clone().addScaledVector(way, len);
          end.y -= len * 0.18;
          const half = len * 0.17;
          const up = along.clone().multiplyScalar(half);
          const lift = V(c, 0, s).multiplyScalar(0.0005);
          // A leaflet: thin, pointed, folded a little along its vein
          const rings = [0.02, 0.18, 0.5, 0.8, 1].map(t => {
            const w = [0.35, 1, 0.95, 0.55, 0.03][[0.02, 0.18, 0.5, 0.8, 1].indexOf(t)];
            const m = at.clone().lerp(end, t);
            return [m.clone().addScaledVector(up, w), m.clone().addScaledVector(lift, side), m.clone().addScaledVector(up, -w), m.clone().addScaledVector(lift, -side)];
          });
          parts.push(loft(rings, (p, n, v) => shade(leaf, tip, 0.15 + v * 0.35 + 0.3 * u).lerp(spore, n.x * c + n.z * s > 0.2 && Math.abs(v - 0.5) < 0.3 ? 0.3 : 0), 0.05));
        }
      }
    }
    // A young frond still rolled up
    const curl = [[0, 0.024, 0.006], [0.004, 0.06, 0.02], [0.004, 0.095, 0.03]];
    for (let i = 0; i <= 9; i++) {
      const r = 0.0105 * (1 - i / 11), b = -0.2 + i * 0.85;
      curl.push([0.004 - 0.0105 + Math.cos(b) * r, 0.1 + Math.sin(b) * r, 0.031]);
    }
    parts.push(sweep(curl, curl.map((_, i) => 0.0022 - i * 0.00011), (p, n, u) => shade(tip, stem, 0.35 * (1 - u)), { seg: 48, radial: 6 }));
    return parts;
  },

  seahorse() {
    const [sand, dark, pale] = [hex(0xc9a25e), hex(0x6e4a26), hex(0xe8d3a0)];
    const path = [[0.034, 0.2, 0], [0.024, 0.205, 0], [0.013, 0.211, 0], [0.002, 0.213, 0], [-0.008, 0.203, 0], [-0.009, 0.189, 0], [0.001, 0.171, 0], [0.007, 0.152, 0], [0.003, 0.134, 0], [-0.007, 0.116, 0], [-0.01, 0.096, 0], [-0.003, 0.078, 0], [0.01, 0.073, 0], [0.018, 0.082, 0], [0.013, 0.092, 0], [0.005, 0.089, 0], [0.007, 0.083, 0]];
    const radii = [0.0034, 0.0029, 0.0036, 0.0098, 0.0088, 0.0068, 0.0108, 0.0142, 0.0125, 0.0078, 0.0056, 0.0044, 0.0035, 0.0027, 0.002, 0.0014, 0.0006];
    const plate = u => (u > 0.24 ? Math.sin(u * Math.PI * 2 * 24) : 0);
    const parts = [
      // Bony rings with ridges instead of scales
      sweep(path, radii, (p, n, u) => shade(sand, dark, 0.15 + 0.45 * smooth(0.1, -0.8, plate(u)) + 0.35 * speckle(p, 130, 0.5, 0.7)).lerp(pale, 0.4 * smooth(0.2, 0.9, n.x) * smooth(0.3, 0.4, u)),
        { seg: 98, radial: 12, flat: 0.78, shape: (u, a) => 1 + (u > 0.24 ? 0.06 * plate(u) + 0.07 * Math.cos(a * 6) : 0) }),
      // Fin on the back that drives it
      upright([[0.166, 0.0003, 0.0003], [0.162, 0.006, 0.0006, -0.012], [0.15, 0.0095, 0.0006, -0.0135], [0.139, 0.007, 0.0006, -0.0125], [0.133, 0.0003, 0.0003, -0.008]], p => shade(pale, dark, Math.sin(p.y * 2400) > 0 ? 0.12 : 0.45), { radial: 8 })
    ];
    [[-0.004, 0.226], [0.002, 0.2275], [-0.009, 0.221]].forEach(([x, y]) => parts.push(sweep([[-0.001, 0.215, 0], [x, y, 0]], [0.0032, 0.0008], () => out.copy(dark), { seg: 3, radial: 6 })));
    for (const s of [-1, 1]) {
      parts.push(eye(0.0031, [0.0065, 0.2145, s * 0.0062], [0.25, 0.1, s], hex(0xd8b04a), dark));
      parts.push(upright([[0.204, 0.0003, 0.0003, -0.004], [0.2, 0.0035, 0.0005, -0.006], [0.193, 0.003, 0.0005, -0.006], [0.19, 0.0003, 0.0003, -0.004]], () => out.copy(pale), { radial: 6, shift: s * 0.0068 }));
    }
    return parts;
  },

  starfish(turn) {
    const [orange, deep, bump] = [hex(0xc8642e), hex(0x7c2f17), hex(0xf0cfa0)];
    const parts = [];
    const cy = 0.15;
    for (let i = 0; i < 5; i++) {
      const a = Math.PI / 2 + (i / 5) * Math.PI * 2 + Math.sin(i * 3 + turn) * 0.07;
      const bend = Math.sin(i * 2.3 + turn) * 0.24;
      const at = (r, k) => [Math.cos(a + bend * k) * r, cy + Math.sin(a + bend * k) * r, 0.003 * Math.sin(k * 5 + i)];
      const colour = (p, n) => shade(orange, deep, 0.5 * speckle(p, 190, 0.45, 0.7) + 0.35 * smooth(0.2, -0.4, n.z)).lerp(bump, n.z > -0.1 ? speckle(p, 430, 0.63, 0.7, i) * 0.9 : 0.35);
      parts.push(sweep([at(0, 0), at(0.02, 0.2), at(0.042, 0.55), at(0.062, 0.9), at(0.07, 1)], [0.0165, 0.0135, 0.0092, 0.0055, 0.0015], colour, { seg: 18, radial: 11, flat: 0.62, shape: (u, b) => 1 + 0.05 * Math.sin(u * 95) * Math.cos(b * 5) }));
      // Row of blunt spines down the middle of each arm
      for (let k = 1; k < 9; k++) {
        const [x, y, z] = at(k * 0.0075, k / 9);
        const dot = new THREE.SphereGeometry(0.0014 - k * 0.00008, 6, 4).translate(x, y, z + 0.0098 - k * 0.00078);
        parts.push(dot);
      }
    }
    return parts;
  },

  fish() {
    const [olive, silver, bar, red] = [hex(0x5f6a55), hex(0xc6c9b8), hex(0x2f3830), hex(0xa8604e)];
    const scales = p => (Math.sin(p.y * 1500 + Math.sin(p.x * 900) * 1.2) * Math.sin(p.x * 1500) > 0.35 ? 0.16 : 0);
    const colour = (p, n) => {
      const back = smooth(0.004, 0.024, -p.x); // back to the left, belly to the right
      const stripe = p.y < 0.19 ? smooth(0.55, 0.95, Math.sin(p.y * 330)) * (0.35 + back * 0.5) : 0;
      const gill = Math.abs(Math.hypot(p.x - 0.002, p.y - 0.212) - 0.024) < 0.0014 && p.y < 0.2 ? 0.7 : 0;
      return shade(silver, olive, 0.2 + back * 0.75 + scales(p)).lerp(bar, Math.max(stripe, gill));
    };
    const ray = (p, n, u) => shade(olive, silver, Math.sin(p.x * 2600 + p.y * 900) > 0.1 ? 0.45 : 0.1).lerp(red, 0.35 * u);
    const side = (p, n, u) => shade(silver, olive, Math.sin(p.y * 2600) > 0 ? 0.55 : 0.25).lerp(red, 0.2);
    const parts = [
      upright([[0.24, 0.0004, 0.0004, 0.003], [0.238, 0.0045, 0.0036, 0.0025], [0.228, 0.0125, 0.0078], [0.213, 0.0205, 0.0108, -0.0006], [0.193, 0.0262, 0.0122], [0.17, 0.0262, 0.0115, 0.0008], [0.147, 0.0205, 0.0088], [0.126, 0.0125, 0.0056, -0.001], [0.112, 0.0088, 0.0036, -0.002], [0.103, 0.0098, 0.0022, -0.002], [0.1, 0.0004, 0.0004, -0.002]], colour, { radial: 22, steps: 3 }),
      // Tail
      upright([[0.109, 0.0004, 0.0004, -0.002], [0.105, 0.0095, 0.0013, -0.002], [0.092, 0.0165, 0.0009, -0.002], [0.076, 0.0215, 0.0007, -0.002], [0.072, 0.0205, 0.0006, -0.002], [0.071, 0.0004, 0.0004, -0.002]], ray, { radial: 14 }),
      // Long fin of the back, then the one under the tail
      upright([[0.212, 0.0004, 0.0004, -0.019], [0.204, 0.0075, 0.0008, -0.0265], [0.18, 0.0095, 0.0008, -0.0315], [0.155, 0.0095, 0.0008, -0.0285], [0.134, 0.009, 0.0007, -0.022], [0.12, 0.004, 0.0006, -0.0195], [0.116, 0.0004, 0.0004, -0.0165]], ray, { radial: 10 }),
      upright([[0.152, 0.0004, 0.0004, 0.018], [0.145, 0.0065, 0.0008, 0.0225], [0.132, 0.0075, 0.0007, 0.0195], [0.12, 0.004, 0.0006, 0.017], [0.117, 0.0004, 0.0004, 0.014]], ray, { radial: 10 })
    ];
    for (const s of [-1, 1]) {
      parts.push(eye(0.0042, [-0.0025, 0.2215, s * 0.0068], [0, 0.1, s], hex(0xd2b45c), hex(0x8d927c)));
      parts.push(sweep([[0.007, 0.193, s * 0.0115], [0.01, 0.182, s * 0.0165], [0.0125, 0.168, s * 0.019]], [0.002, 0.0062, 0.0035], side, { seg: 8, radial: 8, flat: 0.16 }));
    }
    // Mouth
    parts.push(sweep([[0.0065, 0.2325, 0.0052], [0.0068, 0.2355, 0], [0.0065, 0.2325, -0.0052]], [0.0005, 0.0009, 0.0005], () => out.copy(bar), { seg: 8, radial: 5 }));
    return parts;
  },

  centipede(turn) {
    const [rust, dark, leg] = [hex(0x8a3a1c), hex(0x35160d), hex(0xd39a3a)];
    const n = 21;
    const path = Array.from({ length: 9 }, (_, i) => {
      const u = i / 8;
      return [Math.sin(u * 7 + turn) * 0.024 * (0.4 + 0.6 * Math.sin(u * Math.PI)), 0.05 + u * 0.172, 0.006 * Math.cos(u * 5)];
    });
    const curve = new THREE.CatmullRomCurve3(path.map(p => V(...p)), false, 'centripetal');
    const joint = u => Math.abs(Math.sin(u * Math.PI * n));
    const parts = [sweep(path, [0.0035, 0.0056, 0.0064, 0.0068, 0.0068, 0.0068, 0.0066, 0.0062, 0.0052], (p, m, u) => shade(rust, dark, 0.65 * (1 - smooth(0.05, 0.4, joint(u))) + (u > 0.95 ? 0.1 : 0.25)),
      { seg: n * 4, radial: 8, flat: 0.55, shape: u => 0.8 + 0.2 * Math.min(1, joint(u) * 2.2) })];
    for (let i = 0; i < n; i++) {
      const u = (i + 0.5) / n;
      const at = curve.getPointAt(u), along = curve.getTangentAt(u);
      const side = V(along.y, -along.x, 0).normalize();
      for (const s of [-1, 1]) {
        const last = i === 0 ? 1.7 : 1;
        const b = at.clone().addScaledVector(side, s * 0.0055);
        const k = b.clone().addScaledVector(side, s * 0.0068 * last).addScaledVector(along, -0.002 * last).add(V(0, 0, 0.003));
        const e = k.clone().addScaledVector(side, s * 0.004).addScaledVector(along, (Math.sin(i * 1.3 + s) * 0.0025 - 0.005) * last).add(V(0, 0, -0.003));
        parts.push(sweep([b.toArray(), k.toArray(), e.toArray()], [0.0012, 0.0009, 0.0003], (p, m, v) => shade(leg, rust, v * 0.6), { seg: 4, radial: 4 }));
      }
    }
    const head = curve.getPointAt(1);
    for (const s of [-1, 1]) {
      parts.push(sweep([[head.x + s * 0.002, head.y, head.z], [head.x + s * 0.012, head.y + 0.01, head.z + 0.004], [head.x + s * 0.03, head.y + 0.01, head.z + 0.008]], [0.0012, 0.0009, 0.0003], () => out.copy(leg), { seg: 12, radial: 5 }));
      parts.push(sweep([[head.x + s * 0.005, head.y - 0.006, head.z + 0.002], [head.x + s * 0.0065, head.y + 0.001, head.z + 0.003], [head.x + s * 0.0015, head.y + 0.0055, head.z + 0.003]], [0.0022, 0.0018, 0.0004], () => out.copy(dark), { seg: 8, radial: 6 }));
    }
    return parts;
  },

  shrimp() {
    const [shell, rose, dark] = [hex(0xe2b79c), hex(0xc9694a), hex(0x54606a)];
    // Head at the top left, tail curled under
    const path = [[-0.03, 0.214, 0], [-0.02, 0.204, 0], [-0.004, 0.188, 0], [0.012, 0.168, 0], [0.021, 0.144, 0], [0.019, 0.12, 0], [0.007, 0.101, 0], [-0.01, 0.093, 0]];
    const curve = new THREE.CatmullRomCurve3(path.map(p => V(...p)), false, 'centripetal');
    const step = u => (u < 0.4 ? 1 : ((u - 0.4) * 10) % 1);
    const colour = (p, n, u) => shade(shell, rose, 0.2 + (u > 0.4 && step(u) > 0.82 ? 0.55 : 0) + 0.3 * smooth(0.85, 1, u)).lerp(dark, 0.4 * speckle(p, 480, 0.62, 0.72));
    const parts = [sweep(path, [0.0035, 0.0095, 0.0135, 0.0132, 0.012, 0.0102, 0.0078, 0.0048], colour,
      { seg: 60, radial: 12, flat: 0.72, shape: u => (u < 0.4 ? 1 : 0.92 + 0.09 * step(u)) })];
    // Spike between the eyes
    parts.push(sweep([[-0.02, 0.212, 0], [-0.034, 0.224, 0], [-0.043, 0.235, 0]], [0.0028, 0.0016, 0.0003], () => out.copy(rose), { seg: 8, radial: 6 }));
    // Walking legs under the head, paddles under the belly
    for (const s of [-1, 1]) {
      parts.push(eye(0.0031, [-0.0305, 0.2185, s * 0.0062], [-0.5, 0.4, s], hex(0x2b2320), hex(0x2b2320)));
      for (let i = 0; i < 5; i++) {
        const b = curve.getPointAt(0.14 + i * 0.055);
        parts.push(sweep([[b.x - 0.008, b.y - 0.008, s * 0.005], [b.x - 0.02, b.y - 0.02, s * 0.011], [b.x - 0.023 + i * 0.002, b.y - 0.036, s * 0.009]], [0.0013, 0.0009, 0.0003], (p, n, u) => shade(shell, rose, u * 0.8), { seg: 8, radial: 5 }));
      }
      for (let i = 0; i < 5; i++) {
        const u = 0.47 + i * 0.1;
        const b = curve.getPointAt(u), t = curve.getTangentAt(u);
        const inward = V(t.y, -t.x, 0);
        const e = b.clone().addScaledVector(inward, 0.022);
        parts.push(sweep([b.clone().addScaledVector(inward, 0.007).toArray(), b.clone().addScaledVector(inward, 0.015).toArray(), e.toArray()].map(([x, y]) => [x, y, s * 0.004]), [0.0014, 0.0026, 0.0006], (p, n, v) => shade(shell, rose, 0.2 + v * 0.6), { seg: 6, radial: 6, flat: 0.4 }));
      }
      // Feelers sweep round the jar
      parts.push(sweep([[-0.031, 0.21, s * 0.004], [-0.05, 0.198, s * 0.014], [-0.058, 0.15, s * 0.024], [-0.04, 0.095, s * 0.045], [-0.004, 0.07, s * 0.056]], [0.0009, 0.0006, 0.0005, 0.0004, 0.0002], () => out.copy(rose), { seg: 26, radial: 4 }));
    }
    // Tail fan
    for (let i = -2; i <= 2; i++) {
      parts.push(sweep([[-0.007, 0.094, i * 0.0012], [-0.019, 0.091 - Math.abs(i) * 0.001, i * 0.005], [-0.031, 0.088 - Math.abs(i) * 0.0015, i * 0.0085]], [0.002, 0.0046, 0.001], (p, n, u) => shade(shell, rose, 0.3 + u * 0.7), { seg: 8, radial: 6 }));
    }
    return parts;
  }
};

let flesh;
/** Wet tissue with a fine grain, shared by all of them. */
function material() {
  if (flesh) return flesh;
  const map = canvasTexture(256, 256, (c, w, h) => {
    c.fillStyle = '#f4f2ee';
    c.fillRect(0, 0, w, h);
    for (let i = 0; i < 2600; i++) {
      c.fillStyle = i % 3 ? `rgba(120,80,60,${Math.random() * 0.16})` : `rgba(255,255,255,${Math.random() * 0.5})`;
      c.beginPath();
      c.arc(Math.random() * w, Math.random() * h, 0.6 + Math.random() * 1.9, 0, 7);
      c.fill();
    }
  });
  map.wrapS = map.wrapT = THREE.RepeatWrapping;
  return (flesh = new THREE.MeshStandardMaterial({ vertexColors: true, map, roughness: 0.42 }));
}

/** One specimen as a single mesh. `turn` varies the pose. */
export function specimen(key, turn = 0) {
  const parts = make[key](turn).map(geo => {
    if (!geo.attributes.color) {
      // Suckers and spines
      const c = new Float32Array(geo.attributes.position.count * 3);
      for (let i = 0; i < c.length; i += 3) c.set([0.86, 0.68, 0.5], i);
      geo.setAttribute('color', new THREE.BufferAttribute(c, 3));
    }
    return geo;
  });
  const mesh = new THREE.Mesh(mergeGeometries(parts), material());
  parts.forEach(p => p.dispose());
  mesh.castShadow = false; // sealed in a jar on a shelf
  mesh.receiveShadow = true;
  return mesh;
}

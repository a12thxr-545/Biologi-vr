import * as THREE from 'three';
import { mergeVertices, mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

/**
 * A white coat tailored over the teacher's own shirt: the shirt is relaxed,
 * let out by about a centimetre and cut open at the front, then given lapels, a collar
 * and a skirt. All in the model's space, +z forward, before it is rigged.
 */
const WAIST = 1.1;
const HEM = 0.56;
const BUTTON = 1.2; // where the front starts to open

const smooth = THREE.MathUtils.smoothstep;

/** Half the width of the front opening at a height. */
const opening = y => 0.082 * Math.pow(THREE.MathUtils.clamp((y - BUTTON) / 0.31, 0, 1), 0.85);

/** How far a lapel lies over the chest, `v` running from the button to the collar. */
const lapelWidth = v => 0.066 * Math.pow(smooth(v, 0, 0.72), 0.8) * (1 - 0.3 * smooth(v, 0.8, 0.86));

/** Positive where the cloth stays: outside the V at the front and the neck hole. */
function cloth(p) {
  let keep = 1;
  if (p.z > 0.02 && p.y > BUTTON - 0.02) keep = Math.min(keep, Math.abs(p.x) - opening(p.y));
  if (p.y > 1.44) keep = Math.min(keep, (Math.hypot(p.x / 0.104, (p.z + 0.014) / 0.094) - 1) * 0.1);
  // Sleeves stop short, so the shirt cuff shows
  if (Math.abs(p.x) > 0.3) keep = Math.min(keep, 0.462 - Math.abs(p.x) - (1.08 - p.y) * 0.6);
  return keep;
}

function letOut(shirt) {
  const source = new THREE.BufferGeometry();
  source.setAttribute('position', shirt.attributes.position.clone());
  source.setIndex(shirt.index.clone());
  const g = mergeVertices(source, 1e-4);
  const at = g.attributes.position;
  const near = Array.from({ length: at.count }, () => new Set());
  for (let i = 0; i < g.index.count; i += 3) {
    const [a, b, c] = [0, 1, 2].map(k => g.index.getX(i + k));
    near[a].add(b).add(c);
    near[b].add(a).add(c);
    near[c].add(a).add(b);
  }
  // Iron out the shirt's creases and the ridge of the tie
  for (let pass = 0; pass < 5; pass++) {
    const old = at.array.slice();
    near.forEach((set, i) => {
      for (let k = 0; k < 3; k++) {
        let sum = 0;
        set.forEach(n => (sum += old[n * 3 + k]));
        at.array[i * 3 + k] = old[i * 3 + k] * 0.45 + (sum / set.size) * 0.55;
      }
    });
  }
  g.computeVertexNormals();
  const n = g.attributes.normal;
  for (let i = 0; i < at.count; i++) {
    const out = Math.abs(at.getX(i)) > 0.24 ? 0.013 : 0.017;
    at.setXYZ(i, at.getX(i) + n.getX(i) * out, at.getY(i) + n.getY(i) * out, at.getZ(i) + n.getZ(i) * out);
  }
  g.computeVertexNormals();
  return g;
}

/** Cut a mesh along where `keep` crosses zero, leaving a clean edge. */
function cut(g, keep) {
  const { position, normal, uv } = g.attributes;
  const points = [], normals = [], uvs = [];
  const corner = i => {
    const p = new THREE.Vector3().fromBufferAttribute(position, i);
    return { p, n: new THREE.Vector3().fromBufferAttribute(normal, i), t: uv && new THREE.Vector2().fromBufferAttribute(uv, i), k: keep(p) };
  };
  const push = v => {
    points.push(v.p.x, v.p.y, v.p.z);
    normals.push(v.n.x, v.n.y, v.n.z);
    if (uv) uvs.push(v.t.x, v.t.y);
  };
  for (let i = 0; i < g.index.count; i += 3) {
    const tri = [0, 1, 2].map(k => corner(g.index.getX(i + k)));
    const poly = [];
    tri.forEach((a, k) => {
      const b = tri[(k + 1) % 3];
      if (a.k > 0) poly.push(a);
      if (a.k > 0 !== b.k > 0) {
        const t = a.k / (a.k - b.k);
        poly.push({ p: a.p.clone().lerp(b.p, t), n: a.n.clone().lerp(b.n, t).normalize(), t: uv && a.t.clone().lerp(b.t, t) });
      }
    });
    for (let k = 1; k + 1 < poly.length; k++) [poly[0], poly[k], poly[k + 1]].forEach(push);
  }
  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.Float32BufferAttribute(points, 3));
  out.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
  if (uv) out.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  return out;
}

/** Paint soft shading into the cloth: `tone(p)` is 1 for full white. */
function shade(g, tone) {
  const at = g.attributes.position;
  const colors = new Float32Array(at.count * 3);
  const p = new THREE.Vector3();
  for (let i = 0; i < at.count; i++) colors.fill(tone(p.fromBufferAttribute(at, i)), i * 3, i * 3 + 3);
  g.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  return g;
}

/** Darker under the arms, at the waist seam and beside the lapels. */
function bodyTone(p) {
  const x = Math.abs(p.x);
  const armpit = Math.exp(-(((x - 0.175) / 0.045) ** 2 + ((p.y - 1.3) / 0.09) ** 2));
  const waist = Math.exp(-(((p.y - WAIST) / 0.012) ** 2)) * (x < 0.22 ? 1 : 0);
  const fold = p.z > 0.03 && p.y > BUTTON ? Math.exp(-(((x - opening(p.y) - lapelWidth((p.y - BUTTON) / 0.335)) / 0.01) ** 2)) : 0;
  return 1 - armpit * 0.35 - waist * 0.3 - fold * 0.38;
}

/** A sheet from a grid of points, `at(u, v)` with u and v in 0..1. */
function sheet(cols, rows, at, tone = () => 1, flip = false) {
  const g = new THREE.PlaneGeometry(1, 1, cols, rows);
  if (flip) g.index.array.reverse(); // so the outside of the cloth faces out
  const p = g.attributes.position;
  const colors = [];
  for (let r = 0, i = 0; r <= rows; r++) {
    for (let c = 0; c <= cols; c++, i++) {
      p.setXYZ(i, ...at(c / cols, r / rows).toArray());
      const k = tone(c / cols, r / rows);
      colors.push(k, k, k);
    }
  }
  g.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  g.computeVertexNormals();
  const flat = g.toNonIndexed();
  flat.deleteAttribute('uv');
  return flat;
}

/** What still shows of the shirt; the rest would only poke through the coat. */
export const underCoat = shirt => cut(shirt, p => 0.026 - cloth(p));

export function tailorCoat(shirt) {
  const whole = letOut(shirt);
  const body = new THREE.Mesh(whole, new THREE.MeshBasicMaterial({ side: THREE.DoubleSide }));
  const ray = new THREE.Raycaster();
  const hit = (from, dir, missing) => {
    ray.set(from, dir);
    return ray.intersectObject(body)[0]?.point || missing;
  };
  const front = (x, y) => hit(new THREE.Vector3(x, y, 1), new THREE.Vector3(0, 0, -1), new THREE.Vector3(x, y, 0.05));
  const above = (x, z) => hit(new THREE.Vector3(x, 2, z), new THREE.Vector3(0, -1, 0), new THREE.Vector3(x, 1.5, z));

  const parts = [shade(cut(whole, cloth), bodyTone)];

  // Lapels, folded back along the opening and lying on the chest
  for (const s of [-1, 1]) {
    parts.push(sheet(8, 26, (u, v) => {
      const y = BUTTON - 0.012 + v * 0.335;
      const wide = lapelWidth(v);
      const x = opening(y) - 0.007 + u * (wide + 0.007);
      const p = front(s * x, y - u * wide * 0.12);
      p.z += 0.004 + Math.sin(Math.min(1, u * 1.15) * Math.PI) * 0.005 - (u === 1 ? 0.004 : 0);
      return p;
    }, u => (u > 0.99 ? 0.6 : 1), s > 0));
  }

  // Collar: starts at the neck and lies down over the shoulders. Each line of it is
  // walked along the coat, seen from inside the chest, for the width of the collar.
  const heart = new THREE.Vector3(0, 1.42, -0.02);
  const AROUND = 44, DOWN = 7;
  const lines = Array.from({ length: AROUND + 1 }, (_, i) => {
    const turn = THREE.MathUtils.lerp(-2.22, 2.22, i / AROUND); // 0 is the nape
    const end = Math.abs(i / AROUND - 0.5) * 2;
    const start = above(Math.sin(turn) * 0.108, -0.014 - Math.cos(turn) * 0.098).sub(heart);
    const reach = start.length();
    const line = [start];
    let slope = Math.asin(start.y / reach);
    let walked = 0;
    let last = start;
    const width = 0.054 - 0.01 * smooth(end, 0.8, 1);
    for (let k = 1; k <= DOWN; k++) {
      while (walked < (width * k) / DOWN && slope > -0.4) {
        slope -= 0.03;
        const dir = new THREE.Vector3(Math.sin(turn) * Math.cos(slope), Math.sin(slope), -Math.cos(turn) * Math.cos(slope));
        const next = hit(heart, dir, heart.clone().addScaledVector(dir, last.length())).sub(heart);
        walked += next.distanceTo(last);
        last = next;
      }
      line.push(last);
    }
    return line;
  });
  for (let pass = 0; pass < 8; pass++) {
    const old = lines.map(line => line.map(p => p.clone()));
    for (let i = 1; i < AROUND; i++) lines[i].forEach((p, k) => p.addVectors(old[i - 1][k], old[i + 1][k]).multiplyScalar(0.5));
  }
  parts.push(sheet(AROUND, DOWN, (u, v) => {
    const p = lines[Math.round(u * AROUND)][Math.round(v * DOWN)].clone();
    const lift = 0.006 + 0.006 * Math.sin(v * Math.PI) - (v === 1 ? 0.004 : 0);
    p.addScaledVector(p.clone().normalize(), lift);
    if (v === 0) p.y += 0.004;
    return p.add(heart);
  }, (u, v) => (v > 0.99 || u < 0.01 || u > 0.99 ? 0.62 : 1), true));

  // Skirt, open down the middle and flaring in soft folds
  const middle = 0.018;
  const rim = [];
  const COLS = 72;
  for (let c = 0; c <= COLS; c++) {
    const a = (c / COLS) * Math.PI * 2;
    const dir = new THREE.Vector3(Math.sin(a), 0, Math.cos(a));
    const centre = new THREE.Vector3(0, WAIST, middle);
    const p = hit(centre, dir, centre.clone().addScaledVector(dir, 0.16)); // outward, so the arms are not in the way
    rim.push(Math.hypot(p.x, p.z - middle));
  }
  const even = rim.map((r, i) => (rim[Math.max(0, i - 1)] + r * 2 + rim[Math.min(COLS, i + 1)]) / 4);
  const skirtRadius = (a, y) => {
    const v = (WAIST - y) / (WAIST - HEM);
    const k = (a / (Math.PI * 2)) * COLS;
    const r0 = THREE.MathUtils.lerp(even[Math.floor(k)], even[Math.min(COLS, Math.ceil(k))], k % 1);
    const seat = 0.016 * smooth(v, 0, 0.3); // room for the hips
    return r0 + 0.003 + seat + v * 0.03 + Math.sin(a * 9 + 0.6) * 0.007 * v * v;
  };
  const skirt = sheet(COLS, 18, (u, v) => {
    const y = THREE.MathUtils.lerp(WAIST, HEM, v);
    const gap = 0.012 + v * 0.1;
    const a = gap + u * (Math.PI * 2 - gap * 2);
    const r = skirtRadius(a, y);
    return new THREE.Vector3(Math.sin(a) * r, y, middle + Math.cos(a) * r);
  }, (u, v) => {
    const fold = 0.12 * v * (0.5 - 0.5 * Math.sin(u * Math.PI * 18 + 0.6));
    const edge = u < 0.012 || u > 0.988 || v > 0.99 ? 0.22 : 0;
    return 1 - fold - edge - (v === 0 ? 0.3 : 0);
  });

  return { body: mergeGeometries(parts), skirt, front, skirtRadius };
}

import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { tube } from './models/kit.js';

/**
 * The campus outside the windows, seen from the second floor: real geometry at
 * real distances, so it shifts as you move. Local axes: +Z runs away from the
 * window, X along the wall, y = 0 is the classroom floor.
 *
 * Light is baked into vertex colours (nothing here uses scene lights), and like
 * parts are merged or instanced, so the whole view is about a dozen draw calls.
 */

const GROUND = -3.7;
const SUN = new THREE.Vector3(0.78, 0.6, -0.16).normalize();
const HAZE = new THREE.Color(0xc3d9e6);
const WARM = new THREE.Color(1.22, 1.12, 0.96);
const COOL = new THREE.Color(0.46, 0.54, 0.66);

// Repeatable, so the view is the same on every visit
let seed = 7;
const rnd = () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646;
const between = (a, b) => a + rnd() * (b - a);

/** Colour every vertex by its normal, then fade it into the haze with distance. */
function bake(geo, color, { soft = 0, occlusion } = {}) {
  const base = new THREE.Color(color);
  const pos = geo.attributes.position;
  const nor = geo.attributes.normal;
  const out = new Float32Array(pos.count * 3);
  const n = new THREE.Vector3();
  const c = new THREE.Color();
  for (let i = 0; i < pos.count; i++) {
    n.fromBufferAttribute(nor, i);
    const facing = THREE.MathUtils.clamp((n.dot(SUN) + soft) / (1 + soft), 0, 1);
    c.copy(COOL).lerp(WARM, facing).multiplyScalar(0.86 + n.y * 0.14);
    if (occlusion) c.multiplyScalar(occlusion(pos.getX(i), pos.getY(i), pos.getZ(i)));
    c.multiply(base);
    const far = THREE.MathUtils.clamp((Math.hypot(pos.getX(i), pos.getZ(i)) - 14) / 95, 0, 0.72);
    c.lerp(HAZE, far).toArray(out, i * 3);
  }
  geo.setAttribute('color', new THREE.BufferAttribute(out, 3));
  return geo;
}

function box(w, h, d, x, y, z) {
  return new THREE.BoxGeometry(w, h, d).translate(x, y, z);
}

function mesh(geometries, material) {
  const list = geometries.map(g => {
    const flat = g.index ? g.toNonIndexed() : g;
    return flat;
  });
  const m = new THREE.Mesh(mergeGeometries(list), material);
  m.userData.noShadow = true;
  return m;
}

function canvas(width, height, draw) {
  const el = document.createElement('canvas');
  el.width = width;
  el.height = height;
  draw(el.getContext('2d'), width, height);
  const tex = new THREE.CanvasTexture(el);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  return tex;
}

/* ---------------- sky ---------------- */

function skyTexture() {
  const W = 1024;
  const H = 512;
  const size = 128;
  const grid = Float32Array.from({ length: size * size }, rnd);
  const at = (x, y) => grid[((y % size) + size) % size * size + (((x % size) + size) % size)];
  const smooth = t => t * t * (3 - 2 * t);
  const value = (x, y) => {
    const xi = Math.floor(x);
    const yi = Math.floor(y);
    const fx = smooth(x - xi);
    const fy = smooth(y - yi);
    return (at(xi, yi) * (1 - fx) + at(xi + 1, yi) * fx) * (1 - fy) + (at(xi, yi + 1) * (1 - fx) + at(xi + 1, yi + 1) * fx) * fy;
  };
  return canvas(W, H, ctx => {
    const img = ctx.createImageData(W, H);
    const top = [58, 118, 190];
    const low = [203, 225, 238];
    for (let y = 0; y < H; y++) {
      const up = Math.max(0, 1 - y / (H / 2)); // 0 at the horizon, 1 overhead
      const t = Math.pow(up, 0.55);
      for (let x = 0; x < W; x++) {
        // Integer multiples of the grid size keep the seam invisible
        const u = (x / W) * size;
        const v = Math.log(1 + up * 6) * 9;
        let n = 0;
        let amp = 0.55;
        for (let o = 0, f = 0.25; o < 6; o++, f *= 2, amp *= 0.52) n += value(u * f, v * f * 1.6 + o * 17) * amp;
        const cover = THREE.MathUtils.smoothstep(n, 0.56, 0.8) * THREE.MathUtils.smoothstep(up, 0.015, 0.16);
        const shade = 236 + (n - 0.6) * 70;
        const i = (y * W + x) * 4;
        for (let c = 0; c < 3; c++) {
          const sky = low[c] + (top[c] - low[c]) * t;
          img.data[i + c] = sky + (Math.min(255, shade + c * 3) - sky) * cover;
        }
        img.data[i + 3] = 255;
      }
    }
    ctx.putImageData(img, 0, 0);
  });
}

/* ---------------- ground ---------------- */

const FIELD = { w: 150, d: 92 }; // metres covered by the ground texture

function groundTexture(shadows) {
  const W = 2048;
  const H = 1256;
  const px = W / FIELD.w;
  return canvas(W, H, ctx => {
    const X = x => (x + FIELD.w / 2) * px;
    const Z = z => H - z * px; // texture top is the far edge
    ctx.fillStyle = '#6f9a4b';
    ctx.fillRect(0, 0, W, H);
    for (let i = 0; i < 42000; i++) {
      const g = 96 + rnd() * 70;
      ctx.fillStyle = `rgba(${g * 0.62}, ${g}, ${g * 0.36}, 0.35)`;
      ctx.fillRect(rnd() * W, rnd() * H, 1 + rnd() * 3, 1 + rnd() * 3);
    }
    // Football pitch with mown stripes
    for (let i = 0; i < 10; i++) {
      ctx.fillStyle = i % 2 ? 'rgba(122,168,78,0.55)' : 'rgba(92,138,58,0.5)';
      ctx.fillRect(X(-26 + i * 4.2), Z(66), 4.2 * px, 23 * px);
    }
    ctx.strokeStyle = 'rgba(255,255,255,0.85)';
    ctx.lineWidth = 2;
    ctx.strokeRect(X(-26), Z(66), 42 * px, 23 * px);
    ctx.beginPath();
    ctx.moveTo(X(-5), Z(66));
    ctx.lineTo(X(-5), Z(43));
    ctx.moveTo(X(-5) + 4 * px, Z(54.5));
    ctx.arc(X(-5), Z(54.5), 4 * px, 0, Math.PI * 2);
    ctx.stroke();
    // Concrete walks and the drive
    const path = (width, color, points) => {
      ctx.strokeStyle = color;
      ctx.lineWidth = width * px;
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      ctx.beginPath();
      points.forEach(([x, z], i) => (i ? ctx.lineTo(X(x), Z(z)) : ctx.moveTo(X(x), Z(z))));
      ctx.stroke();
    };
    const walks = [[[-75, 5.5], [75, 5.5]], [[-4, 5.5], [-4, 14], [-10, 27]], [[-4, 14], [9, 21], [20, 26]]];
    walks.forEach(p => path(2.5, '#a9a497', p));
    walks.forEach(p => path(2.1, '#d3cdbf', p));
    path(5.6, '#8f8d88', [[-75, 38], [75, 38]]);
    path(5, '#6c6d70', [[-75, 38], [75, 38]]);
    ctx.setLineDash([14, 14]);
    path(0.14, '#e9e6da', [[-75, 38], [75, 38]]);
    ctx.setLineDash([]);
    // Shadows of the trees, stretched away from the sun
    shadows.forEach(([x, z, r]) => {
      ctx.save();
      ctx.translate(X(x - SUN.x * r * 1.6), Z(z - SUN.z * r * 1.2));
      ctx.scale(1.5, 0.85);
      const fade = ctx.createRadialGradient(0, 0, 0, 0, 0, r * px);
      fade.addColorStop(0, 'rgba(16,34,24,0.62)');
      fade.addColorStop(0.7, 'rgba(16,34,24,0.42)');
      fade.addColorStop(1, 'rgba(16,34,24,0)');
      ctx.fillStyle = fade;
      ctx.fillRect(-r * px, -r * px, r * 2 * px, r * 2 * px);
      ctx.restore();
    });
  });
}

/* ---------------- plants ---------------- */

const wind = { value: 0 };

/** Leaves and fronds: cut-out cards that sway, coloured by the baked light. */
function foliage(texture, amount) {
  const material = new THREE.MeshBasicMaterial({ map: texture, vertexColors: true, alphaTest: 0.42, side: THREE.DoubleSide });
  material.onBeforeCompile = shader => {
    shader.uniforms.wind = wind;
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nuniform float wind;')
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        float gust = sin(wind * 1.3 + position.x * 0.9 + position.z) + 0.5 * sin(wind * 2.9 + position.y * 2.1);
        transformed.x += gust * ${amount.toFixed(3)} * max(0.0, position.y);
        transformed.z += gust * ${(amount * 0.6).toFixed(3)} * max(0.0, position.y);`);
  };
  return material;
}

const leafTexture = () => canvas(256, 256, ctx => {
  for (let i = 0; i < 95; i++) {
    const r = Math.sqrt(rnd()) * 100;
    const a = rnd() * Math.PI * 2;
    const tone = 0.7 + rnd() * 0.5;
    ctx.save();
    ctx.translate(128 + Math.cos(a) * r, 128 + Math.sin(a) * r);
    ctx.rotate(rnd() * Math.PI * 2);
    ctx.fillStyle = `rgb(${150 * tone}, ${190 * tone}, ${92 * tone})`;
    ctx.beginPath();
    ctx.ellipse(0, 0, 20, 8.5, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = 'rgba(40,70,20,0.45)';
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.moveTo(-18, 0);
    ctx.lineTo(18, 0);
    ctx.stroke();
    ctx.restore();
  }
});

const frondTexture = () => canvas(256, 128, ctx => {
  ctx.strokeStyle = 'rgb(176,190,110)';
  ctx.lineWidth = 5;
  ctx.beginPath();
  ctx.moveTo(0, 64);
  ctx.lineTo(250, 64);
  ctx.stroke();
  for (let i = 0; i < 44; i++) {
    const x = 6 + i * 5.5;
    const len = 58 * Math.sin(Math.min(1, (i + 6) / 20) * Math.PI * 0.5) * (1 - (i / 50) ** 3);
    const tone = 0.8 + rnd() * 0.4;
    ctx.strokeStyle = `rgb(${128 * tone}, ${178 * tone}, ${84 * tone})`;
    ctx.lineWidth = 3.6;
    [-1, 1].forEach(s => {
      ctx.beginPath();
      ctx.moveTo(x, 64);
      ctx.quadraticCurveTo(x + 10, 64 + s * len * 0.6, x + 22, 64 + s * len);
      ctx.stroke();
    });
  }
});

/** One broadleaf tree about 7 m tall, base at the origin. */
function tree() {
  const wood = [];
  const leaves = [];
  const lumps = [[0, 5.1, 0, 1.7]];
  for (let i = 0; i < 7; i++) {
    const a = (i / 7) * Math.PI * 2 + rnd();
    lumps.push([Math.cos(a) * between(1.1, 1.7), between(3.6, 5), Math.sin(a) * between(1.1, 1.7), between(1, 1.4)]);
  }
  const bark = geo => bake(geo, 0x7a6350, { occlusion: (x, y) => THREE.MathUtils.clamp(1.15 - y * 0.16, 0.45, 1) });
  wood.push(bark(new THREE.CylinderGeometry(0.13, 0.24, 3.2, 9).translate(0, 1.6, 0)));
  lumps.slice(1).forEach(([x, y, z]) => wood.push(bark(tube([[0, 2.3, 0], [x * 0.4, y * 0.72, z * 0.4], [x * 0.9, y, z * 0.9]], 0.06, 6, 5))));

  const out = new THREE.Vector3();
  const spin = new THREE.Matrix4();
  lumps.forEach(([cx, cy, cz, r]) => {
    for (let i = 0; i < 46; i++) {
      out.set(rnd() - 0.5, rnd() - 0.4, rnd() - 0.5).normalize();
      const d = r * between(0.62, 1.02);
      const card = new THREE.PlaneGeometry(1, 1).scale(between(0.8, 1.25), between(0.8, 1.25), 1);
      card.applyMatrix4(spin.makeRotationFromEuler(new THREE.Euler(rnd() * 3, rnd() * 6, rnd() * 6)));
      card.translate(cx + out.x * d, cy + out.y * d, cz + out.z * d);
      // Shade the card as part of the rounded crown, not as a flat sheet
      const p = card.attributes.position;
      const n = card.attributes.normal;
      for (let v = 0; v < 4; v++) {
        const crown = new THREE.Vector3(p.getX(v) - cx * 0.5, p.getY(v) - 4.2, p.getZ(v) - cz * 0.5).normalize().lerp(out, 0.55).normalize();
        n.setXYZ(v, crown.x, crown.y, crown.z);
      }
      leaves.push(bake(card, 0xffffff, {
        soft: 0.35,
        occlusion: (x, y, z) => 0.5 + 0.5 * THREE.MathUtils.smoothstep(Math.hypot(x, (y - 4.4) * 0.9, z), 0.9, 2.6)
      }));
    }
  });
  return { wood: mergeGeometries(wood.map(g => g.toNonIndexed())), leaves: mergeGeometries(leaves) };
}

/** Coconut palm about 8 m tall. */
function palm() {
  const wood = bake(tube([[0, 0, 0], [0.25, 2.5, 0.1], [0.35, 5, 0.15], [0.8, 7.3, 0.2]], 0.15, 18, 8), 0x9a8872);
  const fronds = [];
  for (let i = 0; i < 17; i++) {
    const a = (i / 17) * Math.PI * 2 + rnd() * 0.3;
    const lift = i % 2 ? 0.75 : 0.25;
    const geo = new THREE.PlaneGeometry(2.9, 0.95, 9, 2);
    const p = geo.attributes.position;
    for (let v = 0; v < p.count; v++) {
      const t = (p.getX(v) + 1.45) / 2.9;
      const side = p.getY(v);
      p.setXYZ(v, t * 2.7, lift * t * 1.9 - t * t * 2.1 - Math.abs(side) * 0.45, side);
    }
    geo.computeVertexNormals();
    geo.rotateY(a).translate(0.8, 7.3, 0.2);
    const n = geo.attributes.normal;
    for (let v = 0; v < n.count; v++) if (n.getY(v) < 0) n.setXYZ(v, -n.getX(v), -n.getY(v), -n.getZ(v));
    fronds.push(bake(geo, 0xffffff, { soft: 0.4, occlusion: x => THREE.MathUtils.clamp(0.62 + Math.abs(x - 0.8) * 0.3, 0, 1) }));
  }
  return { wood, leaves: mergeGeometries(fronds) };
}

function scatter(group, shape, leafMat, woodMat, spots) {
  const place = new THREE.Matrix4();
  const turn = new THREE.Quaternion();
  const up = new THREE.Vector3(0, 1, 0);
  const tint = new THREE.Color();
  [[shape.wood, woodMat], [shape.leaves, leafMat]].forEach(([geo, material], leafy) => {
    const inst = new THREE.InstancedMesh(geo, material, spots.length);
    spots.forEach(([x, z, scale, hue = 0], i) => {
      place.compose(new THREE.Vector3(x, GROUND, z), turn.setFromAxisAngle(up, i * 2.4), new THREE.Vector3(scale, scale, scale));
      inst.setMatrixAt(i, place);
      // Greens differ from tree to tree and pale with distance
      tint.setRGB(1 + hue, 1, 1 - Math.abs(hue)).lerp(HAZE, leafy ? THREE.MathUtils.clamp((z - 16) / 90, 0, 0.5) : 0);
      inst.setColorAt(i, tint);
    });
    inst.frustumCulled = false;
    inst.userData.noShadow = true;
    group.add(inst);
  });
}

/* ---------------- buildings ---------------- */

/** School block with open corridors: slabs, columns, railings and set-back rooms. */
function schoolBlock(parts, { x, z, w, floors, wall, roof, turn = 0 }) {
  const depth = 8;
  const floorH = 3.3;
  const local = [];
  const add = (geo, color, opts) => local.push(bakeLater(geo, color, opts));
  const shadeIn = { occlusion: (px, py) => 0.5 + 0.25 * ((((py - GROUND) % floorH) + floorH) % floorH < 1.2 ? 1 : 0.4) };
  for (let f = 0; f < floors; f++) {
    const y = GROUND + f * floorH;
    add(box(w, 0.3, depth, 0, y + floorH - 0.15, 0), 0xe6e0d2);
    add(box(w - 0.4, floorH - 0.3, depth - 2.4, 0, y + (floorH - 0.3) / 2, 1.2), wall, shadeIn);
    if (f) {
      add(box(w, 0.12, 0.1, 0, y + 1.05, -depth / 2 + 0.1), 0xf2eee4);
      for (let i = 0; i < w * 2.2; i++) add(box(0.05, 1, 0.05, -w / 2 + 0.2 + i / 2.2, y + 0.5, -depth / 2 + 0.1), 0xd9d4c6);
    }
    const bays = Math.round(w / 3.4);
    for (let i = 0; i <= bays; i++) add(box(0.32, floorH, 0.32, -w / 2 + 0.2 + (i * (w - 0.4)) / bays, y + floorH / 2, -depth / 2 + 0.25), 0xf0ebdf);
    for (let i = 0; i < bays; i++) {
      const cx = -w / 2 + ((i + 0.5) * w) / bays;
      add(box(1.5, 1.1, 0.06, cx - 0.35, y + 1.75, -depth / 2 + 2.38), 0x51707f, shadeIn);
      add(box(0.06, 1.1, 0.08, cx - 0.35, y + 1.75, -depth / 2 + 2.36), 0xdfe5e6, shadeIn);
      add(box(0.85, 2.1, 0.06, cx + 1.05, y + 1.05, -depth / 2 + 2.38), 0x7d5438, shadeIn);
    }
  }
  // Hipped roof with deep eaves
  const y = GROUND + floors * floorH;
  const e = 0.9;
  const cap = new THREE.CylinderGeometry(0.62, 1, 1, 4, 1).rotateY(Math.PI / 4).scale((w + e * 2) / Math.SQRT2, 2.3, (depth + e * 2) / Math.SQRT2);
  add(cap.toNonIndexed().translate(0, y + 1.15, 0), roof);
  local.forEach(({ geo, color, opts }) => {
    geo.rotateY(turn).translate(x, 0, z);
    geo.computeVertexNormals();
    parts.push(bake(geo, color, opts));
  });
}

function bakeLater(geo, color, opts) {
  return { geo: geo.index ? geo.toNonIndexed() : geo, color, opts };
}

/** Rolling silhouette on the horizon. */
function ridge(distance, height, color, haze, phase) {
  const shape = [];
  const c = new THREE.Color(color).lerp(HAZE, haze);
  const tint = [];
  const top = a => height * (0.55 + 0.3 * Math.sin(a * 5 + phase) + 0.17 * Math.sin(a * 13 + phase * 2) + 0.05 * Math.sin(a * 41 + phase));
  for (let i = 0; i < 96; i++) {
    const a = [i, i + 1].map(k => -1.6 + (k / 96) * 3.2);
    const [p, q] = a.map(v => [Math.sin(v) * distance, Math.cos(v) * distance, top(v)]);
    shape.push(p[0], GROUND, p[1], q[0], GROUND, q[1], q[0], GROUND + q[2], q[1], p[0], GROUND, p[1], q[0], GROUND + q[2], q[1], p[0], GROUND + p[2], p[1]);
    const low = c.clone().lerp(HAZE, 0.45);
    [low, low, c, low, c, c].forEach(v => tint.push(v.r, v.g, v.b));
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(shape, 3));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(tint, 3));
  return geo;
}

/* ---------------- assembly ---------------- */

export class Outdoors {
  constructor(scene) {
    this.group = new THREE.Group();
    this.group.name = 'Campus view';
    scene.add(this.group);
    const g = this.group;
    const painted = new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.DoubleSide });

    this.sky = new THREE.Mesh(new THREE.SphereGeometry(92, 40, 24), new THREE.MeshBasicMaterial({ map: skyTexture(), side: THREE.BackSide }));
    this.sky.material.color.setScalar(1.3);
    this.sky.userData.noShadow = true;
    g.add(this.sky);

    const near = [[-9.5, 9.5, 0.95, 0.05], [-1.2, 11, 0.8, -0.06], [7.6, 9, 0.88, 0.1], [14, 14, 1.1], [-17, 15, 1.12, 0.02], [24, 11, 1, -0.05], [-26, 11, 1.05, 0.08]];
    const far = [[-32, 22, 1.2], [30, 21, 1.15, 0.06], [2.5, 32.5, 0.95], [-6, 33, 1], [-38, 33, 1.2], [40, 33, 1.2], [44, 42.5, 1.25], [-46, 43, 1.2], [-34, 44, 1], [23, 43, 1.05, 0.08], [32, 45, 1.15]];
    const palms = [[3.4, 15.5, 0.85], [-13.4, 21, 1], [18.5, 19.5, 0.95], [-22, 24, 1.05], [36, 27, 1.1]];

    const ground = new THREE.Mesh(
      new THREE.PlaneGeometry(FIELD.w, FIELD.d).rotateX(-Math.PI / 2).rotateY(Math.PI),
      new THREE.MeshBasicMaterial({ map: groundTexture([...near, ...far].map(([x, z, s]) => [-x, z, s * 2.5])) })
    );
    ground.material.color.setRGB(1.16, 1.12, 1.02);
    ground.position.set(0, GROUND, FIELD.d / 2);
    ground.userData.noShadow = true;
    g.add(ground);

    const parts = [];
    schoolBlock(parts, { x: -15, z: 31, w: 27, floors: 3, wall: 0xe9d9b4, roof: 0xa8492f });
    schoolBlock(parts, { x: 21, z: 32.5, w: 17, floors: 2, wall: 0xcfe0dc, roof: 0x3d6b57, turn: -0.3 });
    // Pavilion beside the walk
    [[-1.6, -1.6], [1.6, -1.6], [-1.6, 1.6], [1.6, 1.6]].forEach(([x, z]) => parts.push(bake(box(0.16, 2.4, 0.16, 9 + x, GROUND + 1.2, 23 + z).toNonIndexed(), 0xefe7d6)));
    const cone = new THREE.ConeGeometry(3.3, 1.7, 4, 1).rotateY(Math.PI / 4).toNonIndexed().translate(9, GROUND + 3.2, 23);
    cone.computeVertexNormals();
    parts.push(bake(cone, 0xb5532f));
    // Clipped hedge under the windows and a low wall by the drive
    parts.push(bake(box(150, 0.9, 0.9, 0, GROUND + 0.45, 3.2).toNonIndexed(), 0x4e7a35));
    parts.push(bake(box(150, 0.8, 0.25, 0, GROUND + 0.4, 35).toNonIndexed(), 0xe3dccb));
    // Ledge just below the glass gives the eye something close to judge against
    parts.push(bake(box(40, 0.12, 0.55, 0, 0.72, 0.52).toNonIndexed(), 0xcfcabd));
    // Flagpole
    parts.push(bake(new THREE.CylinderGeometry(0.04, 0.06, 9, 10).toNonIndexed().translate(-7, GROUND + 4.5, 18), 0xe9edf0));
    parts.push(bake(box(1.6, 0.4, 1.6, -7, GROUND + 0.2, 18).toNonIndexed(), 0xe3dccb));
    parts.forEach(p => p.deleteAttribute('uv'));
    g.add(mesh(parts, painted));

    // Tree line and hills fading into the distance
    const belt = [];
    for (let i = 0; i < 70; i++) {
      const a = -1.45 + (i / 69) * 2.9;
      const r = between(1.9, 3.4);
      const blob = new THREE.IcosahedronGeometry(r, 2);
      const p = blob.attributes.position;
      for (let v = 0; v < p.count; v++) {
        const wob = 1 + 0.14 * Math.sin(p.getX(v) * 3.1 + i) * Math.cos(p.getY(v) * 2.7 + p.getZ(v) * 3.3);
        p.setXYZ(v, p.getX(v) * wob, p.getY(v) * wob * 1.15, p.getZ(v) * wob);
      }
      blob.computeVertexNormals();
      blob.translate(Math.sin(a) * 71, GROUND + r * 0.85, Math.cos(a) * 71);
      blob.deleteAttribute('uv');
      belt.push(bake(blob, [0x5c8a45, 0x6b9449, 0x4f7c42][i % 3], { soft: 0.3 }));
    }
    g.add(mesh(belt, painted));
    g.add(mesh([ridge(80, 9, 0x5d8580, 0.45, 1.3), ridge(86, 17, 0x6d93a8, 0.62, 4.1)], painted));

    const leafMat = foliage(leafTexture(), 0.006);
    const wood = new THREE.MeshBasicMaterial({ vertexColors: true });
    scatter(g, tree(), leafMat, wood, [...near, ...far]);
    scatter(g, palm(), foliage(frondTexture(), 0.008), wood, palms);

    this.buildFlag();
    this.buildBirds();
  }

  buildFlag() {
    const tex = canvas(48, 32, ctx => {
      [['#d5202f', 0, 32], ['#ffffff', 5.3, 21.4], ['#2b2f6b', 10.7, 10.6]].forEach(([c, y, h]) => {
        ctx.fillStyle = c;
        ctx.fillRect(0, y, 48, h);
      });
    });
    const material = new THREE.MeshBasicMaterial({ map: tex, side: THREE.DoubleSide });
    material.onBeforeCompile = shader => {
      shader.uniforms.wind = wind;
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', '#include <common>\nuniform float wind;\nvarying float vFold;')
        .replace('#include <begin_vertex>', `#include <begin_vertex>
          vFold = sin(position.x * 3.6 - wind * 4.2 + position.y) * position.x;
          transformed.z += vFold * 0.13;
          transformed.y -= position.x * 0.12;`);
      shader.fragmentShader = shader.fragmentShader
        .replace('#include <common>', '#include <common>\nvarying float vFold;')
        .replace('#include <opaque_fragment>', 'outgoingLight *= 0.95 + vFold * 0.14;\n#include <opaque_fragment>');
    };
    const flag = new THREE.Mesh(new THREE.PlaneGeometry(1.95, 1.3, 16, 4).translate(0.98, 0, 0), material);
    flag.position.set(-6.95, GROUND + 8.2, 18);
    flag.userData.noShadow = true;
    this.group.add(flag);
  }

  buildBirds() {
    const wing = s => {
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.Float32BufferAttribute([0, 0, 0.12, 0, 0, -0.1, s * 0.5, 0, -0.06], 3));
      return geo;
    };
    const dark = new THREE.MeshBasicMaterial({ color: 0x3a4550, side: THREE.DoubleSide });
    this.birds = [0, 1, 2, 3, 4].map(i => {
      const bird = new THREE.Group();
      [-1, 1].forEach(s => bird.add(new THREE.Mesh(wing(s), dark)));
      bird.userData.lag = i;
      this.group.add(bird);
      return bird;
    });
  }

  /** Stand the view outside a wall: where it is and which way is out. */
  face(x, z, turn) {
    this.group.position.set(x, 0, z);
    this.group.rotation.y = turn;
  }

  update(time) {
    if (!this.group.visible) return;
    wind.value = time;
    this.sky.rotation.y = time * 0.0016;
    const t = (time * 0.055) % 1.6;
    this.birds.forEach(bird => {
      const lag = bird.userData.lag;
      bird.visible = t < 1;
      bird.position.set(-42 + t * 84 - Math.abs(lag - 2) * 1.5, 7.5 + Math.sin(time * 0.5 + lag) * 0.4, 27 + (lag - 2) * 1.6);
      bird.rotation.y = Math.PI / 2;
      const flap = Math.sin(time * 9 + lag * 1.7) * 0.6;
      bird.children[0].rotation.z = -flap;
      bird.children[1].rotation.z = flap;
    });
  }
}

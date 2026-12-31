import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { compact } from './compact.js';
import { mat, darkSteel, put, rbox, cylinder, tube, glassMat, canvasTexture } from './kit.js';
import { field, limb } from './frog.js';
import { surface, noise, smears } from '../textures.js';

/** A planted frog tank: wet soil sloping into a pond, stones, driftwood and ferns. */

export const TANK = { w: 0.78, h: 0.34, d: 0.38 };
const POND = { x: 0.235, z: 0.03, r: 0.125, level: 0.02 };
const smooth = (a, b, v) => THREE.MathUtils.smoothstep(v, a, b);

const pondDistance = (x, z) => Math.hypot((x - POND.x) / 1.05, (z - POND.z) * 0.92) + (field(x * 22 + 9, z * 22 + 9, 2) - 0.5) * 0.04;

/** Height of the soil above the bottom of the tank. */
export function soilHeight(x, z) {
  const bank = 0.026 + 0.022 * smooth(-0.02, -0.18, z) + (field(x * 16 + 5, z * 16 + 5, 0) - 0.5) * 0.012;
  return THREE.MathUtils.lerp(0.006, bank, smooth(POND.r - 0.035, POND.r + 0.025, pondDistance(x, z)));
}

/** Where a frog's feet rest: on the soil, or in the shallows with its back out of the water. */
export function restHeight(x, z) {
  return Math.max(soilHeight(x, z), POND.level - 0.012);
}

const paintBy = (geo, colour) => {
  const p = geo.attributes.position;
  const out = new Float32Array(p.count * 3);
  for (let i = 0; i < p.count; i++) colour(p.getX(i), p.getY(i), p.getZ(i), i).toArray(out, i * 3);
  geo.setAttribute('color', new THREE.BufferAttribute(out, 3));
  return geo;
};

function ground() {
  const geo = new THREE.PlaneGeometry(TANK.w - 0.012, TANK.d - 0.012, 96, 48).rotateX(-Math.PI / 2);
  const p = geo.attributes.position;
  for (let i = 0; i < p.count; i++) p.setY(i, soilHeight(p.getX(i), p.getZ(i)));
  geo.computeVertexNormals();
  // The outermost row drops to the floor: the cut face of the soil against the glass
  for (let i = 0; i < p.count; i++) {
    const [x, z] = [p.getX(i), p.getZ(i)];
    if (Math.abs(x) < TANK.w / 2 - 0.007 && Math.abs(z) < TANK.d / 2 - 0.007) continue;
    p.setY(i, 0);
  }
  const [soil, sand, wet, moss] = [0x6a4f38, 0xb89c6e, 0x6b583d, 0x5b8236].map(h => new THREE.Color(h));
  const c = new THREE.Color();
  paintBy(geo, (x, y, z) => {
    const d = pondDistance(x, z);
    c.copy(soil).lerp(sand, 1 - smooth(POND.r + 0.01, POND.r + 0.06, d)).lerp(wet, 1 - smooth(POND.r - 0.02, POND.r + 0.008, d));
    c.lerp(moss, smooth(0.52, 0.66, field(x * 13 + 30, z * 13 + 30, 5)) * smooth(POND.r + 0.03, POND.r + 0.07, d) * 0.9);
    return c.multiplyScalar(0.75 + field(x * 160, z * 160, 3) * 0.5);
  });
  const { normalMap, roughnessMap } = surface(256, [4, 2], (g, s) => {
    noise(g, s, 110, 90, 5200, 3);
    for (let i = 0; i < 420; i++) {
      const v = 120 + Math.random() * 135;
      g.fillStyle = `rgb(${v},${v},${v})`;
      g.beginPath();
      g.ellipse(Math.random() * s, Math.random() * s, 2 + Math.random() * 4, 1.5 + Math.random() * 3, Math.random() * 3, 0, 7);
      g.fill();
    }
  }, 2.6, [1, 0.85]);
    // Crumbs, grit and bits of leaf
  const map = canvasTexture(512, 512, (g, s) => {
    g.fillStyle = '#b9b2a8';
    g.fillRect(0, 0, s, s);
    const tones = ['60,42,28', '235,225,205', '150,110,70', '90,80,60', '250,246,235'];
    for (let i = 0; i < 9000; i++) {
      g.fillStyle = `rgba(${tones[i % 5]},${0.25 + Math.random() * 0.5})`;
      g.beginPath();
      g.ellipse(Math.random() * s, Math.random() * s, 1 + Math.random() * 3.4, 0.8 + Math.random() * 1.8, Math.random() * 3, 0, 7);
      g.fill();
    }
  });
  map.wrapS = map.wrapT = THREE.RepeatWrapping;
  map.repeat.set(4, 2);
  return [geo, new THREE.MeshStandardMaterial({ vertexColors: true, map, roughness: 0.9, normalMap, roughnessMap })];
}

function stone(r, seed, flat = 0.65) {
  const geo = new THREE.SphereGeometry(1, 26, 18);
  const p = geo.attributes.position;
  const v = new THREE.Vector3();
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i);
    const lump = 0.72 + field(v.x * 1.5 + seed, v.y * 1.5 + seed, v.z * 1.5 + 9) * 0.5 + field(v.x * 5 + seed, v.y * 5 + 9, v.z * 5 + 9) * 0.09;
    p.setXYZ(i, v.x * r * lump, v.y * r * lump * flat, v.z * r * lump * 0.9);
  }
  geo.computeVertexNormals();
  const [dark, light, moss] = [0x55534d, 0x9b968a, 0x4c6b2c].map(h => new THREE.Color(h));
  const c = new THREE.Color();
  return paintBy(geo, (x, y, z) => c.copy(dark).lerp(light, field(x * 90 + seed, y * 90 + 9, z * 90 + 9)).lerp(moss, smooth(0.35, 0.8, y / (r * flat)) * smooth(0.4, 0.6, field(x * 40 + 9, seed, z * 40 + 9)) * 0.85));
}

/** One arching leaf: a strip with a folded midrib, tapering at both ends. */
function blade(from, yaw, length, width, droop, colours, leaflets = 0) {
  const position = [], index = [], tint = [];
  const [dark, light] = colours;
  const c = new THREE.Color();
  const dir = new THREE.Vector3(Math.sin(yaw), 0, Math.cos(yaw)), side = new THREE.Vector3(dir.z, 0, -dir.x);
  const spine = u => new THREE.Vector3(...from).addScaledVector(dir, length * (u * 0.35 + u * u * 0.4)).add(new THREE.Vector3(0, length * (u - droop * u * u), 0));
  const strip = (point, out, len, wide, steps) => {
    const base = position.length / 3;
    for (let i = 0; i <= steps; i++) {
      const u = i / steps;
      const w = wide * Math.sin(Math.PI * Math.min(1, 0.08 + u * 0.92)) ** 0.8;
      const at = point(u);
      [-1, 0, 1].forEach(s => {
        const q = at.clone().addScaledVector(out, s * w).add(new THREE.Vector3(0, Math.abs(s) * w * 0.35, 0));
        position.push(q.x, q.y, q.z);
        c.copy(dark).lerp(light, s ? 0.35 + u * 0.55 : 0.95);
        tint.push(c.r, c.g, c.b);
      });
      if (i < steps) for (const o of [0, 1]) {
        const a = base + i * 3 + o;
        index.push(a, a + 3, a + 1, a + 1, a + 3, a + 4);
      }
    }
  };
  if (!leaflets) strip(spine, side, length, width, 10);
  else {
    strip(spine, side, length, 0.0009, 8);
    for (let i = 2; i < leaflets; i++) {
      const u = i / leaflets, at = spine(u), len = width * Math.sin(Math.PI * u ** 0.7);
      const next = spine(Math.min(1, u + 0.02)).sub(at).normalize();
      [-1, 1].forEach(s => {
        const out = side.clone().multiplyScalar(s).addScaledVector(next, 0.5).normalize();
        strip(k => at.clone().addScaledVector(out, len * k).add(new THREE.Vector3(0, -len * k * k * 0.25, 0)), next, len, 0.0026, 3);
      });
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(position, 3));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(tint, 3));
  geo.setIndex(index);
  geo.computeVertexNormals();
  return geo;
}

function plants() {
  const green = [new THREE.Color(0x1f4a1c), new THREE.Color(0x7fae45)];
  const fresh = [new THREE.Color(0x2f6424), new THREE.Color(0xa4c860)];
  const leaves = [];
  const tuft = (x, z, n, length, width, colours, leaflets) => {
    for (let i = 0; i < n; i++) {
      const yaw = (i / n) * Math.PI * 2 + x * 9 + (i % 3) * 0.25;
      // Leaves reaching for the glass stay short enough not to touch it
      const room = Math.min(...[[Math.sin(yaw), x, TANK.w / 2], [Math.cos(yaw), z, TANK.d / 2]].map(([v, at, half]) => (Math.abs(v) < 0.05 ? 9 : (half - 0.012 - at * Math.sign(v)) / Math.abs(v))));
      const len = Math.min(length * (0.7 + field(i * 3.3, x * 40, 1) * 0.5), Math.max(0.03, room / 0.8));
      leaves.push(blade([x, soilHeight(x, z), z], yaw, len, width, 0.35 + field(i, 4, z * 50) * 0.25, colours, leaflets));
    }
  };
  tuft(-0.315, -0.125, 9, 0.2, 0.03, green, 15);
  tuft(-0.05, -0.15, 7, 0.15, 0.022, fresh, 13);
  tuft(0.345, -0.14, 11, 0.21, 0.0045, fresh);
  tuft(0.27, -0.155, 8, 0.15, 0.004, green);
  tuft(-0.36, 0.12, 6, 0.075, 0.007, fresh);
  // Duckweed on the pond
  for (let i = 0; i < 26; i++) {
    const a = i * 2.4, r = 0.055 + (i % 7) * 0.007;
    const disc = new THREE.CircleGeometry(0.0032 + (i % 3) * 0.0008, 9).rotateX(-Math.PI / 2).translate(POND.x + Math.cos(a) * r, POND.level + 0.0008, POND.z + Math.sin(a) * r * 0.9);
    disc.deleteAttribute('uv');
    leaves.push(paintBy(disc, () => fresh[1]));
  }
  const geo = mergeGeometries(leaves);
  leaves.forEach(g => g.dispose());
  return [geo, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.5, side: THREE.DoubleSide })];
}

function driftwood() {
  const [dark, light] = [new THREE.Color(0x3a2818), new THREE.Color(0x8b6b48)];
  const c = new THREE.Color();
  const bark = (p, n, u) => c.copy(dark).lerp(light, field(p.x * 26, p.y * 160, p.z * 160) * 0.8 + n.y * 0.2);
  const geo = mergeGeometries([
    limb([[-0.27, 0.04, -0.14], [-0.17, 0.075, -0.135], [-0.06, 0.105, -0.14], [0.06, 0.16, -0.135], [0.13, 0.2, -0.13]], [0.021, 0.018, 0.015, 0.011, 0.005], bark, { seg: 60, radial: 14 }),
    limb([[-0.08, 0.1, -0.14], [-0.1, 0.15, -0.125], [-0.155, 0.19, -0.12]], [0.01, 0.0075, 0.0035], bark, { seg: 24, radial: 10 }),
    limb([[0.04, 0.15, -0.135], [0.1, 0.145, -0.115], [0.15, 0.125, -0.105]], [0.0085, 0.006, 0.003], bark, { seg: 24, radial: 10 })
  ]);
  const { normalMap } = surface(256, 1, (g, s) => {
    noise(g, s, 130, 50, 2000, 2);
    for (let i = 0; i < 260; i++) {
      g.fillStyle = `rgba(${i % 2 ? '0,0,0' : '255,255,255'},0.22)`;
      g.fillRect(Math.random() * s, Math.random() * s - 40, 1 + Math.random() * 3, 40 + Math.random() * 120);
    }
  }, 2.4, [1, 1]);
  return [geo, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.88, normalMap })];
}

/** Cork-bark sheet behind the glass, as sold for reptile tanks. */
function backdrop() {
  const paint = (g, s) => {
    noise(g, s, 90, 50, 3000, 3);
    for (let i = 0; i < 130; i++) {
      const v = 30 + Math.random() * 130;
      g.fillStyle = `rgba(${v},${v},${v},0.5)`;
      g.beginPath();
      g.ellipse(Math.random() * s, Math.random() * s, 8 + Math.random() * 30, 3 + Math.random() * 8, (Math.random() - 0.5) * 0.7, 0, 7);
      g.fill();
    }
  };
  const map = canvasTexture(512, 256, (g, w, h) => {
    g.fillStyle = '#4a3625';
    g.fillRect(0, 0, w, h);
    for (let i = 0; i < 900; i++) {
      const v = Math.random();
      g.fillStyle = v < 0.1 ? 'rgba(76,104,44,0.5)' : v < 0.5 ? 'rgba(28,18,10,0.35)' : 'rgba(142,108,74,0.28)';
      g.beginPath();
      g.ellipse(Math.random() * w, Math.random() * h, 3 + Math.random() * 20, 1.5 + Math.random() * 5, (Math.random() - 0.5) * 0.7, 0, 7);
      g.fill();
    }
  });
  const { normalMap } = surface(256, 1, paint, 2.2, [1, 1]);
  return new THREE.MeshStandardMaterial({ map, normalMap, roughness: 0.95 });
}

/** Mist and dried drops low on the panes: what makes glass look like glass. */
function wetGlass() {
  const map = canvasTexture(1024, 512, (g, w, h) => {
    const haze = g.createLinearGradient(0, 0, 0, h);
    haze.addColorStop(0, 'rgba(255,255,255,0.05)');
    haze.addColorStop(0.35, 'rgba(255,255,255,0)');
    haze.addColorStop(0.8, 'rgba(255,255,255,0.03)');
    haze.addColorStop(1, 'rgba(235,240,230,0.09)');
    g.fillStyle = haze;
    g.fillRect(0, 0, w, h);
    for (let i = 0; i < 150; i++) {
      const x = Math.random() * w, y = h * (Math.random() < 0.6 ? Math.random() * 0.3 : Math.random()), r = 0.5 + Math.random() ** 3 * 1.5;
      g.fillStyle = 'rgba(255,255,255,0.32)';
      g.beginPath();
      g.arc(x, y, r, 0, 7);
      g.fill();
      g.fillStyle = 'rgba(30,45,45,0.22)';
      g.beginPath();
      g.arc(x, y - r * 0.25, r * 0.6, 0, 7);
      g.fill();
    }
  });
  return new THREE.MeshStandardMaterial({ map, transparent: true, depthWrite: false, roughness: 0.2 });
}

/** Everything inside and including the glass; y = 0 is the cabinet top. */
export function terrarium() {
  const g = new THREE.Group();
  g.name = 'see-through'; // light passes, see roomLightBake.js
  const { w, h, d } = TANK;
  put(g, rbox(w + 0.01, 0.008, d + 0.01, 0.003), mat(0x1d1f22, 0.6), 0, 0.004, 0);
  const inside = new THREE.Group();
  inside.position.y = 0.008;
  g.add(inside);
  put(inside, ...ground());
  put(inside, ...plants());
  put(inside, ...driftwood());
  const stones = [
    [-0.2, -0.13, 0.034, 3], [-0.36, -0.02, 0.026, 8], [0.13, -0.125, 0.036, 12], [0.355, 0.13, 0.03, 17], [0.1, 0.145, 0.019, 21], [0.075, 0.12, 0.012, 25],
    [0.36, 0.045, 0.017, 31], [-0.345, 0.05, 0.014, 34], [0.165, -0.1, 0.018, 38]
  ].map(([x, z, r, seed]) => stone(r, seed).translate(x, soilHeight(x, z) + r * 0.22, z));
  put(inside, mergeGeometries(stones), new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.82 }));
  put(inside, new THREE.BoxGeometry(w - 0.012, h - 0.03, 0.004), backdrop(), 0, h / 2 - 0.02, -d / 2 + 0.007);

  // Water, clipped to where the soil dips under it
  const shape = new THREE.Shape();
  for (let i = 0; i <= 60; i++) {
    const a = (i / 60) * Math.PI * 2;
    let r = 0.03;
    while (r < 0.2 && soilHeight(POND.x + Math.cos(a) * r, POND.z + Math.sin(a) * r) < POND.level) r += 0.002;
    const x = Math.min(POND.x + Math.cos(a) * r, w / 2 - 0.007), z = Math.min(POND.z + Math.sin(a) * r, d / 2 - 0.007);
    shape[i ? 'lineTo' : 'moveTo'](x, -z);
  }
  const { normalMap } = surface(128, 6, (c, s) => {
    noise(c, s, 128, 0, 0, 1);
    smears(c, s, 60, 0.3);
  }, 1.2, [1, 1]);
  const water = new THREE.MeshPhysicalMaterial({
    color: 0x4d6a55, transparent: true, opacity: 0.55, roughness: 0.04, clearcoat: 1, clearcoatRoughness: 0.02, normalMap, normalScale: new THREE.Vector2(0.12, 0.12), depthWrite: false
  });
  put(inside, new THREE.ShapeGeometry(shape).rotateX(-Math.PI / 2), water, 0, POND.level, 0).castShadow = false;

  // Panes bonded with black silicone, framed top and bottom
  const glass = glassMat(0xdcefe9, 0.07);
  const wet = wetGlass();
  [[w, 0, -d / 2, 0], [w, 0, d / 2, 0], [d, -w / 2, 0, 1], [d, w / 2, 0, 1]].forEach(([len, x, z, turn], i) => {
    const pane = put(g, new THREE.BoxGeometry(len, h, 0.005), glass, x, h / 2, z);
    pane.rotation.y = turn * Math.PI / 2;
    pane.castShadow = false;
    if (!i) return; // the back one is hidden by the cork
    const film = put(g, new THREE.PlaneGeometry(len - 0.01, h - 0.02), wet, x * 0.985, h / 2, z * 0.985);
    film.rotation.y = turn * Math.sign(x || 1) * Math.PI / 2;
    film.castShadow = false;
    film.renderOrder = 1;
  });
  const seal = mat(0x141618, 0.55);
  [-1, 1].forEach(sx => [-1, 1].forEach(sz => put(g, rbox(0.007, h, 0.007, 0.002), seal, sx * w / 2, h / 2, sz * d / 2)));
  [0.012, h - 0.006].forEach((y, i) => {
    const t = i ? 0.014 : 0.024;
    [-1, 1].forEach(s => {
      put(g, rbox(w + 0.018, t, 0.012, 0.003), seal, 0, y, s * (d / 2));
      put(g, rbox(0.012, t, d + 0.018, 0.003), seal, s * (w / 2), y, 0);
    });
  });

  // Dial thermometer stuck to the front pane
  const dial = canvasTexture(128, 128, c => {
    c.fillStyle = '#f7f7f2';
    c.beginPath();
    c.arc(64, 64, 64, 0, 7);
    c.fill();
    [[2.5, 3.9, '#3b82f6'], [3.9, 5.3, '#22a05a'], [5.3, 6.9, '#dc4433']].forEach(([a, b, tone]) => {
      c.strokeStyle = tone;
      c.lineWidth = 9;
      c.beginPath();
      c.arc(64, 64, 50, a, b);
      c.stroke();
    });
    c.strokeStyle = '#1b1b1b';
    c.lineWidth = 4;
    c.beginPath();
    c.moveTo(64, 64);
    c.lineTo(58, 26);
    c.stroke();
    c.fillStyle = '#1b1b1b';
    c.font = 'bold 20px sans-serif';
    c.textAlign = 'center';
    c.fillText('26°C', 64, 100);
  });
  put(g, cylinder(0.021, 0.021, 0.006, 28), seal, 0.33, h - 0.055, d / 2 + 0.004).rotation.x = Math.PI / 2;
  put(g, new THREE.CircleGeometry(0.0185, 28), new THREE.MeshStandardMaterial({ map: dial, roughness: 0.35 }), 0.33, h - 0.055, d / 2 + 0.0075);

  return compact(g);
}

/** Lid of steel mesh in a frame, hinged along its back edge at z = 0. */
export function meshLid() {
  const g = new THREE.Group();
  g.name = 'see-through';
  const { w, d } = TANK;
  const wire = canvasTexture(64, 64, (c, s) => {
    c.clearRect(0, 0, s, s);
    c.strokeStyle = '#30353a';
    c.lineWidth = 9;
    for (let i = 0; i <= 4; i++) {
      c.beginPath();
      c.moveTo(i * 16, 0);
      c.lineTo(i * 16, s);
      c.moveTo(0, i * 16);
      c.lineTo(s, i * 16);
      c.stroke();
    }
  });
  wire.wrapS = wire.wrapT = THREE.RepeatWrapping;
  wire.repeat.set(26, 13);
  put(g, new THREE.PlaneGeometry(w, d).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ map: wire, transparent: true, roughness: 0.5, metalness: 0.6, side: THREE.DoubleSide, depthWrite: false }), 0, 0, d / 2).castShadow = false;
  [0.008, d - 0.008].forEach(z => put(g, rbox(w + 0.02, 0.02, 0.02, 0.005), darkSteel(), 0, 0, z));
  [-1, 0, 1].forEach(s => put(g, rbox(s ? 0.02 : 0.01, s ? 0.02 : 0.012, d, 0.004), darkSteel(), s * (w / 2), 0, d / 2));
  // Folding handle and two hinges
  put(g, tube([[-0.05, 0.008, d - 0.03], [-0.045, 0.022, d - 0.03], [0.045, 0.022, d - 0.03], [0.05, 0.008, d - 0.03]], 0.0035, 30, 8), mat(0xc0392b, 0.4));
  [-0.26, 0.26].forEach(x => put(g, cylinder(0.006, 0.006, 0.05, 12), mat(0xb9bec4, 0.3, 0.9), x, 0.006, 0.004).rotation.z = Math.PI / 2);
  return compact(g);
}

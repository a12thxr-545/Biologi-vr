import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { compact } from './compact.js';
import { mat, ownMat, chrome, darkSteel, rubber, put, rbox, cylinder, lathe, tube, canvasTexture } from './kit.js';

/** Small things lying around the rooms. All rest on y = 0 with their front towards +Z. */

/**
 * Mark a model as something to pick up.
 * rest  rotation in which it lies when put down
 * wall  hangs on walls, back at local z = 0
 * flat  other things can be stacked on it
 * big   blocks the way while it stands on the floor
 * holder  model it sits in (a pen in a mug) and travels with
 */
export function loose(object, name, info, { rest = [0, 0, 0], ...opts } = {}) {
  object.userData.name = name;
  object.userData.loose = { info, rest, ...opts };
  return object;
}

let painted = null;

/**
 * Merge the plain-coloured parts of a small model into one mesh, with the
 * colours kept per vertex: the room holds about a hundred of these.
 */
export function fuse(root) {
  root.updateWorldMatrix(true, true);
  const inverse = new THREE.Matrix4().copy(root.matrixWorld).invert();
  const parts = [];
  root.traverse(o => {
    const m = o.material;
    if (!o.isMesh || !m.isMeshStandardMaterial || m.transparent || m.map || m.metalness > 0.45 || m.emissive.getHex()) return;
    for (let node = o; node !== root; node = node.parent) if (node.userData.loose) return;
    parts.push(o);
  });
  if (parts.length) {
    const geometries = parts.map(o => {
      const geo = o.geometry.index ? o.geometry.toNonIndexed() : o.geometry.clone();
      geo.applyMatrix4(new THREE.Matrix4().multiplyMatrices(inverse, o.matrixWorld));
      const { r, g, b } = o.material.color;
      const colors = new Float32Array(geo.attributes.position.count * 3);
      for (let i = 0; i < colors.length; i += 3) colors.set([r, g, b], i);
      geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
      Object.keys(geo.attributes).forEach(k => ['position', 'normal', 'color'].includes(k) || geo.deleteAttribute(k));
      return geo;
    });
    parts.forEach(o => o.removeFromParent());
    painted ||= new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.42, metalness: 0.04 });
    put(root, mergeGeometries(geometries), painted);
  }
  return compact(root);
}

const hex = c => `#${c.toString(16).padStart(6, '0')}`;

/** Hardback book lying flat, spine on the left. */
export function book({ title, sub = '', color = 0x0284c7, w = 0.19, h = 0.032, d = 0.26 }) {
  const g = new THREE.Group();
  const cover = canvasTexture(384, 512, (ctx, W, H) => {
    ctx.fillStyle = hex(color);
    ctx.fillRect(0, 0, W, H);
    const shade = ctx.createLinearGradient(0, 0, W, H);
    shade.addColorStop(0, 'rgba(255,255,255,0.16)');
    shade.addColorStop(1, 'rgba(0,0,0,0.25)');
    ctx.fillStyle = shade;
    ctx.fillRect(0, 0, W, H);
    ctx.fillStyle = 'rgba(0,0,0,0.22)';
    ctx.fillRect(20, 0, 5, H); // hinge
    // Helix across the lower half
    for (let i = 0; i < 40; i++) {
      const y = 215 + i * 6.4;
      const a = i * 0.34;
      ctx.strokeStyle = 'rgba(255,255,255,0.4)';
      ctx.lineWidth = 3;
      if (i % 2) {
        ctx.beginPath();
        ctx.moveTo(204 + Math.sin(a) * 70, y);
        ctx.lineTo(204 - Math.sin(a) * 70, y);
        ctx.stroke();
      }
      [1, -1].forEach(s => {
        ctx.fillStyle = s > 0 ? 'rgba(255,255,255,0.9)' : 'rgba(255,230,150,0.9)';
        ctx.beginPath();
        ctx.arc(204 + s * Math.sin(a) * 70, y, 7, 0, Math.PI * 2);
        ctx.fill();
      });
    }
    ctx.fillStyle = '#fff';
    ctx.textAlign = 'center';
    ctx.font = 'bold 54px sans-serif';
    ctx.fillText(title, 204, 92, 320);
    ctx.font = '27px sans-serif';
    ctx.fillText(sub, 204, 142, 320);
  });
  const board = mat(color, 0.55);
  put(g, rbox(w, 0.0035, d, 0.0015), board, 0, 0.002, 0);
  put(g, rbox(w, 0.0035, d, 0.0015), board, 0, h - 0.002, 0);
  put(g, rbox(0.006, h, d, 0.003), board, -w / 2 + 0.002, h / 2, 0);
  put(g, new THREE.PlaneGeometry(w - 0.002, d - 0.002).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ map: cover, roughness: 0.4 }), 0, h + 0.0004, 0);
  // Page block with the lines of its sheets
  const pages = canvasTexture(16, 64, (ctx, W, H) => {
    for (let y = 0; y < H; y++) {
      ctx.fillStyle = y % 3 ? '#f3ecda' : '#d9cfb8';
      ctx.fillRect(0, y, W, 1);
    }
  });
  put(g, new THREE.BoxGeometry(w - 0.012, h - 0.008, d - 0.01), new THREE.MeshStandardMaterial({ map: pages, roughness: 0.9 }), 0, h / 2, 0);
  return fuse(g);
}

/** Open laptop; `draw(ctx, w, h)` paints the screen. */
export function laptop(draw, scale = 1) {
  const g = new THREE.Group();
  const shell = mat(0xaab1ba, 0.32, 0.75);
  put(g, rbox(0.34, 0.014, 0.235, 0.006, 3), shell, 0, 0.009, 0);
  const keys = canvasTexture(512, 352, (ctx, W, H) => {
    ctx.fillStyle = '#a9b0b9';
    ctx.fillRect(0, 0, W, H);
    ctx.fillStyle = '#14181d';
    for (let r = 0; r < 5; r++) for (let c = 0; c < 14; c++) {
      if (r === 4 && c > 3 && c < 9) continue;
      ctx.beginPath();
      ctx.roundRect(26 + c * 33, 22 + r * 36, 28, 30, 5);
      ctx.fill();
    }
    ctx.beginPath();
    ctx.roundRect(26 + 4 * 33, 22 + 4 * 36, 28 + 4 * 33, 30, 5);
    ctx.fill();
    ctx.fillStyle = '#969da7';
    ctx.beginPath();
    ctx.roundRect(170, 222, 172, 112, 10);
    ctx.fill();
  });
  put(g, new THREE.PlaneGeometry(0.325, 0.222).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ map: keys, roughness: 0.5, metalness: 0.2 }), 0, 0.0166, 0);
  const lid = new THREE.Group();
  lid.position.set(0, 0.014, -0.114);
  lid.rotation.x = -0.32;
  g.add(lid);
  put(lid, rbox(0.34, 0.226, 0.007, 0.003, 3), shell, 0, 0.113, -0.003);
  put(lid, new THREE.PlaneGeometry(0.33, 0.216), mat(0x0c0f13, 0.25), 0, 0.114, 0.0009);
  const face = put(lid, new THREE.PlaneGeometry(0.312, 0.195), new THREE.MeshBasicMaterial({ map: canvasTexture(640, 400, draw), toneMapped: false }), 0, 0.117, 0.0014);
  face.userData.noShadow = true;
  put(g, cylinder(0.006, 0.006, 0.26, 12), darkSteel(), 0, 0.014, -0.115).rotation.z = Math.PI / 2;
  [-0.14, 0.14].forEach(x => [-0.09, 0.09].forEach(z => put(g, cylinder(0.009, 0.009, 0.003, 10), rubber(), x, 0.0015, z)));
  g.children.forEach(c => c.isGroup || c.position.multiplyScalar(1));
  g.scale.setScalar(scale);
  return compact(g);
}

/** China mug with a printed band. */
export function mug(color = 0xf4f6f7, accent = 0x0f766e) {
  const g = new THREE.Group();
  const china = mat(color, 0.18);
  put(g, lathe([[0.0001, 0], [0.034, 0], [0.039, 0.004], [0.041, 0.02], [0.041, 0.094], [0.0395, 0.097], [0.037, 0.094], [0.036, 0.012], [0.0001, 0.009]], 40), china);
  put(g, new THREE.TorusGeometry(0.026, 0.0055, 12, 24, Math.PI * 1.1).rotateZ(-Math.PI * 0.55), china, 0.04, 0.05, 0);
  put(g, cylinder(0.0415, 0.0415, 0.018, 40, true), mat(accent, 0.3), 0, 0.062, 0);
  return fuse(g);
}

/** Pen lying along X. */
export function pen(color = 0x2563eb) {
  const g = new THREE.Group();
  const y = 0.005;
  const along = (geo, material, x) => (put(g, geo, material, x, y, 0).rotation.z = Math.PI / 2);
  along(cylinder(0.0045, 0.0045, 0.105, 14), mat(color, 0.35), 0);
  along(cylinder(0.0048, 0.0048, 0.024, 14), mat(0x22262c, 0.7), 0.045);
  along(cylinder(0.0045, 0.0009, 0.014, 14), chrome(), -0.0595);
  along(cylinder(0.0018, 0.0018, 0.01, 8), chrome(), 0.062);
  put(g, rbox(0.036, 0.0022, 0.004, 0.001), chrome(), 0.036, y + 0.0062, 0);
  return fuse(g);
}

/** Whiteboard marker lying along X. */
export function marker(color) {
  const g = new THREE.Group();
  const turn = Math.PI / 2;
  put(g, cylinder(0.009, 0.009, 0.092, 18), mat(0xf3f5f7, 0.35), -0.018, 0.0105, 0).rotation.z = turn;
  put(g, cylinder(0.0105, 0.0098, 0.042, 18), mat(color, 0.35), 0.046, 0.0105, 0).rotation.z = turn;
  put(g, cylinder(0.0096, 0.0096, 0.03, 18), mat(color, 0.4), -0.02, 0.0105, 0).rotation.z = turn;
  put(g, cylinder(0.007, 0.009, 0.006, 18), mat(color, 0.4), -0.067, 0.0105, 0).rotation.z = turn;
  put(g, rbox(0.034, 0.003, 0.005, 0.001), mat(color, 0.35), 0.046, 0.0215, 0);
  return fuse(g);
}

/** Felt whiteboard eraser. */
export function boardEraser() {
  const g = new THREE.Group();
  put(g, rbox(0.15, 0.022, 0.056, 0.004), mat(0x6b7684, 0.95), 0, 0.011, 0);
  put(g, rbox(0.156, 0.022, 0.06, 0.009, 3), mat(0x1d4ed8, 0.4), 0, 0.032, 0);
  put(g, rbox(0.09, 0.002, 0.03, 0.001), mat(0xf3f5f7, 0.5), 0, 0.0435, 0);
  return fuse(g);
}

/** Spiral notebook open to a page of notes. */
export function labNotebook(w = 0.24, d = 0.3) {
  const g = new THREE.Group();
  const page = canvasTexture(384, 480, (ctx, W, H) => {
    ctx.fillStyle = '#fbfaf3';
    ctx.fillRect(0, 0, W, H);
    ctx.strokeStyle = 'rgba(70,130,190,0.35)';
    for (let y = 70; y < H; y += 26) {
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(W, y);
      ctx.stroke();
    }
    ctx.strokeStyle = 'rgba(210,60,60,0.55)';
    ctx.beginPath();
    ctx.moveTo(52, 0);
    ctx.lineTo(52, H);
    ctx.stroke();
    ctx.fillStyle = '#1e3a6e';
    ctx.font = 'italic bold 26px sans-serif';
    ctx.fillText('บันทึกการทดลอง', 66, 48);
    ctx.font = 'italic 20px sans-serif';
    ['OD600 = 0.842', 'บ่ม 37 °C 18 ชม.', 'เจือจาง 1:100', 'pH 7.4 ✓', 'ทำซ้ำ 3 ครั้ง'].forEach((t, i) => ctx.fillText(t, 66, 92 + i * 26));
    ctx.strokeStyle = '#1e3a6e';
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.moveTo(80, 260);
    ctx.lineTo(80, 430);
    ctx.lineTo(330, 430);
    ctx.moveTo(80, 425);
    ctx.bezierCurveTo(190, 415, 190, 290, 325, 278);
    ctx.stroke();
  });
  put(g, rbox(w, 0.004, d, 0.0018), mat(0x1f3f73, 0.6), 0, 0.002, 0);
  put(g, rbox(w - 0.006, 0.01, d - 0.006, 0.001), mat(0xf4f0e2, 0.9), 0.001, 0.009, 0);
  put(g, new THREE.PlaneGeometry(w - 0.008, d - 0.008).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ map: page, roughness: 0.85 }), 0.001, 0.0145, 0);
  const rings = [];
  for (let i = 0; i < 18; i++) rings.push(new THREE.TorusGeometry(0.0085, 0.0011, 6, 14).translate(-w / 2 + 0.002, 0.008, -d / 2 + 0.02 + (i * (d - 0.04)) / 17));
  put(g, mergeGeometries(rings), chrome());
  return fuse(g);
}

/** Pump bottle of hand soap. */
export function soapBottle() {
  const g = new THREE.Group();
  const white = mat(0xf3f5f7, 0.4);
  put(g, rbox(0.085, 0.15, 0.06, 0.018, 4), ownMat(0x3fae8c, 0.25), 0, 0.075, 0);
  put(g, cylinder(0.018, 0.022, 0.016, 20), white, 0, 0.157, 0);
  const pump = new THREE.Group();
  put(pump, cylinder(0.006, 0.006, 0.05, 12), white, 0, 0.183, 0);
  put(pump, cylinder(0.014, 0.012, 0.01, 20), white, 0, 0.208, 0);
  put(pump, tube([[0, 0.204, 0], [0, 0.206, 0.03], [0, 0.198, 0.05]], 0.006, 12, 10), white);
  const label = canvasTexture(256, 256, (ctx, W, H) => {
    ctx.fillStyle = '#f4faf7';
    ctx.fillRect(0, 0, W, H);
    ctx.fillStyle = '#12745a';
    ctx.textAlign = 'center';
    ctx.font = 'bold 54px sans-serif';
    ctx.fillText('สบู่ล้างมือ', 128, 112, 230);
    ctx.font = '28px sans-serif';
    ctx.fillText('ล้างให้นาน 20 วินาที', 128, 172, 230);
  });
  put(g, new THREE.PlaneGeometry(0.056, 0.07), new THREE.MeshStandardMaterial({ map: label, roughness: 0.5 }), 0, 0.075, 0.0304);
  g.pump = fuse(pump); // moves on its own when pressed
  fuse(g).add(pump);
  return g;
}

/** Paper towel on an upright holder; `roll` turns when a sheet is pulled. */
export function towelRoll() {
  const g = new THREE.Group();
  put(g, cylinder(0.068, 0.072, 0.012, 36), chrome(), 0, 0.006, 0);
  put(g, cylinder(0.006, 0.006, 0.25, 14), chrome(), 0, 0.125, 0);
  put(g, new THREE.SphereGeometry(0.012, 18, 14), chrome(), 0, 0.255, 0);
  const roll = new THREE.Group();
  roll.position.y = 0.013;
  put(roll, lathe([[0.02, 0], [0.058, 0], [0.06, 0.004], [0.06, 0.206], [0.058, 0.21], [0.02, 0.21], [0.02, 0]], 40), mat(0xf7f7f3, 0.95));
  put(roll, cylinder(0.02, 0.02, 0.208, 24, true), mat(0xa9865c, 0.9), 0, 0.105, 0);
  put(roll, rbox(0.002, 0.208, 0.05, 0.0008), mat(0xf1f1ec, 0.95), 0.0605, 0.105, 0.02);
  g.roll = fuse(roll);
  compact(g).add(roll);
  return g;
}

/** Framed poster: `face` is its texture. Back at z = 0. */
export function framedPoster(face, w, h) {
  const g = new THREE.Group();
  const frame = mat(0x2a3038, 0.4, 0.2);
  put(g, rbox(w + 0.03, h + 0.03, 0.01, 0.003), mat(0xf4f4f0, 0.8), 0, 0, 0.006);
  [-1, 1].forEach(s => {
    put(g, rbox(w + 0.05, 0.022, 0.022, 0.005), frame, 0, s * (h / 2 + 0.012), 0.011);
    put(g, rbox(0.022, h + 0.05, 0.022, 0.005), frame, s * (w / 2 + 0.012), 0, 0.011);
  });
  put(g, new THREE.PlaneGeometry(w, h), new THREE.MeshStandardMaterial({ map: face, roughness: 0.6 }), 0, 0, 0.0125);
  return fuse(g);
}

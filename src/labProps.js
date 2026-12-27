import * as THREE from 'three';
import { compact } from './models/compact.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { addContactShadow } from './visualRealism.js';
import { rbox, lathe, tube, sphere, put, chrome, rubber } from './models/kit.js';
import { reagentBottle, reagentName, beaker } from './models/vessels.js';
import { fuse, loose } from './models/props.js';

/**
 * Real laboratory dressing: fume hood, emergency safety station, waste
 * segregation, reagent shelving, gas taps and window blinds.
 *
 * All props are procedural (no external downloads) and VR-budget friendly:
 * repeated parts are merged into single draw calls.
 */

const MAT = {
  steel: new THREE.MeshStandardMaterial({ color: 0xc7ccd2, metalness: 0.95, roughness: 0.26 }),
  darkSteel: new THREE.MeshStandardMaterial({ color: 0x3b424b, metalness: 0.85, roughness: 0.34 }),
  painted: new THREE.MeshStandardMaterial({ color: 0xe7ecef, metalness: 0.05, roughness: 0.62 }),
  panel: new THREE.MeshStandardMaterial({ color: 0xd3d9de, metalness: 0.25, roughness: 0.55 }),
  epoxy: new THREE.MeshStandardMaterial({ color: 0x23272c, metalness: 0.15, roughness: 0.32 }),
  glass: new THREE.MeshPhysicalMaterial({
    color: 0xdff3f6,
    transparent: true,
    opacity: 0.24,
    roughness: 0.04,
    metalness: 0.0,
    envMapIntensity: 1.5,
    side: THREE.DoubleSide,
    depthWrite: false
  }),
  brass: new THREE.MeshStandardMaterial({ color: 0xb08d3f, metalness: 0.95, roughness: 0.3 }),
  red: new THREE.MeshStandardMaterial({ color: 0xc02626, metalness: 0.55, roughness: 0.35 }),
  green: new THREE.MeshStandardMaterial({ color: 0x1f9d55, metalness: 0.4, roughness: 0.45 }),
  yellow: new THREE.MeshStandardMaterial({ color: 0xe6b422, metalness: 0.2, roughness: 0.55 }),
  white: new THREE.MeshStandardMaterial({ color: 0xf4f6f7, roughness: 0.6 }),
  amber: new THREE.MeshPhysicalMaterial({
    color: 0x9a5a1d,
    transparent: true,
    opacity: 0.82,
    roughness: 0.12,
    metalness: 0.0,
    envMapIntensity: 1.4
  }),
  clear: new THREE.MeshPhysicalMaterial({
    color: 0xd9eef2,
    transparent: true,
    opacity: 0.5,
    roughness: 0.08,
    metalness: 0.0,
    envMapIntensity: 1.4
  })
};

function box(w, h, d, mat, x = 0, y = 0, z = 0) {
  const radius = Math.min(0.016, Math.min(w, h, d) * 0.3);
  const mesh = new THREE.Mesh(rbox(w, h, d, radius), mat);
  mesh.position.set(x, y, z);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  return mesh;
}

function cyl(rTop, rBot, h, mat, x = 0, y = 0, z = 0, seg = 20) {
  const mesh = new THREE.Mesh(new THREE.CylinderGeometry(rTop, rBot, h, seg), mat);
  mesh.position.set(x, y, z);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  return mesh;
}

function makeLabelTexture(lines, opts = {}) {
  const {
    width = 512,
    height = 200,
    bg = '#0f172a',
    accent = '#38bdf8',
    fg = '#e8eef5'
  } = opts;
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');

  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, width, height);
  ctx.strokeStyle = accent;
  ctx.lineWidth = 8;
  ctx.strokeRect(4, 4, width - 8, height - 8);

  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  lines.forEach((line, i) => {
    ctx.fillStyle = i === 0 ? accent : fg;
    ctx.font = i === 0 ? `bold ${Math.round(height * 0.26)}px sans-serif` : `${Math.round(height * 0.17)}px sans-serif`;
    ctx.fillText(line, width / 2, height * (i === 0 ? 0.36 : 0.62 + (i - 1) * 0.24), width - 40);
  });

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

function wallSign(lines, w, h, opts) {
  const mesh = new THREE.Mesh(
    new THREE.PlaneGeometry(w, h),
    new THREE.MeshBasicMaterial({ map: makeLabelTexture(lines, opts), transparent: false })
  );
  mesh.userData.noShadow = true;
  return mesh;
}

/** Ducted fume hood against the right-hand wall. */
export function createFumeHood() {
  const g = new THREE.Group();
  g.position.set(7.42, 0, 4.87);
  g.rotation.y = -Math.PI / 2; // local +Z faces into the room (-X)
  g.userData.name = 'ตู้ดูดควัน (Fume Hood)';

  // Lower cabinet
  g.add(box(1.9, 0.9, 0.85, MAT.painted, 0, 0.45, 0.425));
  g.add(box(1.94, 0.05, 0.88, MAT.epoxy, 0, 0.925, 0.425));

  // Cabinet doors + handles
  [-0.47, 0.47].forEach(dx => {
    g.add(box(0.88, 0.78, 0.02, MAT.panel, dx, 0.46, 0.855));
    const handle = cyl(0.008, 0.008, 0.3, MAT.steel, dx + (dx < 0 ? 0.34 : -0.34), 0.55, 0.875);
    handle.rotation.z = Math.PI / 2;
    g.add(handle);
  });

  // Working chamber: side/back walls + top
  [-0.92, 0.92].forEach(dx => g.add(box(0.06, 1.42, 0.85, MAT.painted, dx, 1.66, 0.425)));
  g.add(box(1.9, 1.42, 0.04, MAT.panel, 0, 1.66, 0.02));
  g.add(box(1.9, 0.06, 0.85, MAT.painted, 0, 2.38, 0.425));

  // Glass sash (partially raised) + frame
  g.add(box(1.78, 0.9, 0.02, MAT.glass, 0, 1.62, 0.84));
  g.add(box(1.82, 0.04, 0.04, MAT.darkSteel, 0, 1.17, 0.84));
  g.add(box(1.82, 0.04, 0.04, MAT.darkSteel, 0, 2.07, 0.84));

  // Interior light bar
  const light = new THREE.Mesh(
    new THREE.BoxGeometry(1.6, 0.02, 0.5),
    new THREE.MeshStandardMaterial({ color: 0xffffff, emissive: 0xf2f7ff, emissiveIntensity: 2.2 })
  );
  light.position.set(0, 2.33, 0.42);
  light.userData.noShadow = true;
  g.add(light);

  // Duct up to the ceiling
  g.add(box(0.44, 0.3, 0.44, MAT.panel, 0, 2.56, 0.44));
  g.add(box(0.34, 1.25, 0.34, MAT.steel, 0, 3.2, 0.44));

  // Control panel + status LED
  g.add(box(0.34, 0.14, 0.03, MAT.darkSteel, 0.6, 1.32, 0.87));
  const led = new THREE.Mesh(
    new THREE.CircleGeometry(0.014, 12),
    new THREE.MeshBasicMaterial({ color: 0x22c55e })
  );
  led.position.set(0.52, 1.32, 0.888);
  led.userData.noShadow = true;
  g.add(led);

  const sign = wallSign(['FUME HOOD', 'ตู้ดูดควัน'], 0.62, 0.24);
  sign.position.set(0, 1.0, 0.87);
  g.add(sign);

  addContactShadow(g, 2.2, 1.2, 0.012, 0.4);
  return g;
}

/** Emergency shower + eyewash station on the back wall. */
export function createSafetyStation() {
  const g = new THREE.Group();
  g.position.set(5.35, 0, 7.28);
  g.rotation.y = Math.PI; // face into the room
  g.userData.name = 'จุดปลอดภัยฉุกเฉิน (Safety Station)';

  // Wall rail
  g.add(box(2.3, 0.06, 0.05, MAT.steel, 0, 2.55, 0));

  // Shower column + head
  g.add(cyl(0.03, 0.03, 2.55, MAT.steel, 0.62, 1.28, -0.04));
  g.add(cyl(0.19, 0.15, 0.06, MAT.steel, 0.62, 2.6, -0.04));
  const handle = box(0.22, 0.16, 0.03, MAT.red, 0.62, 1.62, -0.01);
  g.add(handle);
  g.add(cyl(0.008, 0.008, 0.35, MAT.red, 0.62, 1.85, -0.02, 8));

  // Eyewash pedestal + twin heads
  g.add(cyl(0.09, 0.11, 0.9, MAT.darkSteel, -0.55, 0.45, -0.06));
  g.add(cyl(0.2, 0.2, 0.05, MAT.steel, -0.55, 0.93, -0.06));
  [-0.11, 0.11].forEach(dx => {
    const cup = cyl(0.075, 0.05, 0.06, MAT.green, -0.55 + dx, 1.0, -0.06, 14);
    g.add(cup);
  });
  g.add(cyl(0.02, 0.02, 0.28, MAT.steel, -0.55, 1.12, -0.06, 10));
  g.add(box(0.3, 0.04, 0.16, MAT.green, -0.55, 1.24, -0.02));

  // Floor drain plate
  g.add(cyl(0.5, 0.5, 0.02, MAT.darkSteel, 0, 0.012, 0.28, 24));

  // Sign
  const sign = wallSign(['SAFETY STATION', 'ฝักบัว & ล้างตา ฉุกเฉิน'], 0.9, 0.34, {
    accent: '#22c55e'
  });
  sign.position.set(0, 2.2, 0.03);
  g.add(sign);

  addContactShadow(g, 2.4, 1.5, 0.014, 0.34);
  return g;
}

/** Fire extinguisher on the back wall. */
export function createFireExtinguisher() {
  const g = new THREE.Group();
  g.position.set(6.55, 1.25, 7.32);
  g.rotation.y = Math.PI;

  g.add(box(0.26, 0.04, 0.1, MAT.darkSteel, 0, -0.2, -0.04));
  put(g, lathe([[0.0001, -0.2], [0.085, -0.195], [0.095, -0.17], [0.095, 0.22], [0.07, 0.28], [0.028, 0.305], [0.028, 0.33]]), MAT.red, 0, 0, -0.06);
  g.add(cyl(0.034, 0.034, 0.05, MAT.brass, 0, 0.35, -0.06));
  g.add(box(0.13, 0.016, 0.03, MAT.darkSteel, 0.04, 0.405, -0.06));
  g.add(box(0.11, 0.016, 0.03, MAT.red, 0.04, 0.375, -0.06));
  const gauge = cyl(0.022, 0.022, 0.012, MAT.white, 0, 0.35, -0.022);
  gauge.rotation.x = Math.PI / 2;
  g.add(gauge);
  put(g, tube([[-0.03, 0.35, -0.06], [-0.13, 0.3, -0.04], [-0.14, 0.1, 0.02], [-0.1, -0.06, 0.05]], 0.014), rubber());
  g.add(cyl(0.012, 0.026, 0.07, MAT.darkSteel, -0.09, -0.1, 0.055, 14));
  const band = cyl(0.097, 0.097, 0.11, MAT.white, 0, 0.06, -0.06, 28);
  g.add(band);

  const sign = wallSign(['FE', 'ถังดับเพลิง'], 0.2, 0.3, { accent: '#ef4444', height: 240 });
  sign.position.set(0, 0.62, -0.02);
  // The sign and bracket stay on the wall when the cylinder is taken down
  const body = new THREE.Group();
  [...g.children].slice(1).forEach(part => body.add(part));
  g.add(body, sign);
  body.rotation.y = 0;
  loose(fuse(body), 'ถังดับเพลิง', 'เล็งที่ฐานไฟแล้วส่ายไปมา', { use: 'spray', nozzle: [-0.09, -0.12, 0.06] });
  return g;
}

/** Three-stream waste segregation bins. */
export function createWasteBins() {
  const g = new THREE.Group();
  g.position.set(-5.9, 0, 7.0);

  const bins = [
    { color: 0xb91c1c, label: 'BIOHAZARD', th: 'ขยะติดเชื้อ' },
    { color: 0xca8a04, label: 'SHARPS', th: 'ของมีคม' },
    { color: 0x334155, label: 'GENERAL', th: 'ขยะทั่วไป' }
  ];

  bins.forEach((bin, i) => {
    const x = 0;
    const one = new THREE.Group();
    one.position.x = (i - 1) * 0.52;
    g.add(one);
    const mat = new THREE.MeshStandardMaterial({ color: bin.color, roughness: 0.6, metalness: 0.05 });
    put(one, lathe([[0.0001, 0.012], [0.175, 0.012], [0.19, 0.04], [0.218, 0.62], [0.232, 0.635], [0.232, 0.655]], 32), mat, x, 0, 0);
    put(one, lathe([[0.238, 0.65], [0.238, 0.675], [0.19, 0.715], [0.07, 0.74], [0.0001, 0.742]], 32), MAT.darkSteel, x, 0, 0);
    put(one, rbox(0.12, 0.014, 0.05, 0.006), chrome(), x, 0.745, 0);
    put(one, rbox(0.14, 0.035, 0.07, 0.012), rubber(), x, 0.03, -0.2);

    const label = wallSign([bin.label, bin.th], 0.34, 0.2, {
      accent: '#' + bin.color.toString(16).padStart(6, '0'),
      height: 220
    });
    label.position.set(x, 0.4, -0.222);
    label.rotation.y = Math.PI; // face into the room
    one.add(label);
    addContactShadow(one, 0.62, 0.62, 0.012, 0.36);
    fuse(one);
  });

  return g;
}

/** Wall-mounted reagent shelf with labeled chemical bottles. */
export function createReagentShelf() {
  const g = new THREE.Group();
  g.position.set(0.6, 1.5, 7.2);

  [0, 0.48].forEach((dy, tier) => {
    g.add(box(2.2, 0.035, 0.3, MAT.panel, 0, dy, 0.15));
    [-0.95, 0.95].forEach(dx => {
      g.add(box(0.03, 0.14, 0.26, MAT.steel, dx, dy - 0.09, 0.15));
    });

    const tints = [0x9a5a1d, 0xcfe8ee, 0x9a5a1d, 0x7ab8d8, 0x9a5a1d, 0xcfe8ee];
    tints.forEach((tint, i) => {
      const item = (i + tier) % 3 === 2
        ? beaker(0.05, 0.12, { liquid: tint, fill: 0.6 })
        : fuse(reagentBottle(tint, 0.16 + (i % 3) * 0.035, i % 2 ? 0xc02626 : 0xf4f6f7, i + tier * 3));
      const [name, thai] = reagentName(i + tier * 3);
      if ((i + tier) % 3 === 2) loose(item, 'บีกเกอร์', 'ใช้ตวงและผสมสาร อ่านปริมาตรที่ระดับสายตา', { glass: true });
      else loose(item, `ขวด ${name}`, `${thai} — อ่านฉลากก่อนใช้ทุกครั้ง`, { glass: true });
      item.rotation.y = Math.PI;
      item.position.set(-0.86 + i * 0.34, dy + 0.018, 0.15);
      g.add(item);
    });
  });

  const sign = wallSign(['REAGENTS', 'ชั้นเก็บสารเคมี'], 0.5, 0.18, { height: 180 });
  sign.position.set(0, 1.05, 0.02);
  sign.rotation.y = Math.PI; // face into the room
  g.add(sign);
  return g;
}

/** Brass gas tap for bench rear edges. */
export function createGasTap() {
  const g = new THREE.Group();
  put(g, lathe([[0.0001, 0], [0.034, 0], [0.03, 0.012], [0.015, 0.02], [0.015, 0.085], [0.022, 0.095], [0.0001, 0.11]], 18), MAT.brass);
  put(g, tube([[0, 0.065, 0], [0, 0.068, 0.04], [0, 0.05, 0.065]], 0.009, 10, 10), MAT.brass);
  put(g, rbox(0.075, 0.018, 0.024, 0.008), MAT.red, 0.022, 0.112, 0).rotation.z = 0.35;
  put(g, sphere(0.012, 12, 10), MAT.red, 0.058, 0.125, 0);
  return compact(g);
}

/** Venetian blinds, drawn up so the windows are clear. */
export function createWindowBlinds() {
  const g = new THREE.Group();

  [-4.2, 0, 4.2].forEach(z => {
    const geometries = [];
    const slatCount = 14;
    const slatGeo = new THREE.BoxGeometry(0.055, 0.014, 2.56);

    for (let i = 0; i < slatCount; i++) {
      const geo = slatGeo.clone();
      const m = new THREE.Matrix4();
      const y = 2.72 + i * 0.017;
      m.makeRotationZ(0.04);
      m.setPosition(-7.32, y, 0);
      geo.applyMatrix4(m);
      geometries.push(geo);
    }
    const merged = mergeGeometries(geometries);
    geometries.forEach(geo => geo.dispose());

    const slats = new THREE.Mesh(merged, MAT.panel);
    slats.position.z = z;
    slats.castShadow = true;
    slats.receiveShadow = true;
    g.add(slats);

    // Top rail + pull cords
    const rail = box(0.1, 0.05, 2.65, MAT.panel, -7.32, 2.98, z);
    g.add(rail);
    [-1.2, 1.2].forEach(dz => {
      const cord = cyl(0.004, 0.004, 1.7, MAT.darkSteel, -7.27, 2.1, z + dz, 6);
      g.add(cord);
    });
  });

  return g;
}

/** Adds all lab dressing to the room group. */
export function buildLabProps(group) {
  // Each prop is static, so merge it by material
  [createFumeHood, createSafetyStation, createFireExtinguisher, createWasteBins, createReagentShelf, createWindowBlinds]
    .forEach(create => {
      const prop = create();
      const name = prop.userData.name;
      prop.userData = {};
      compact(prop);
      if (name) prop.userData.name = name;
      group.add(prop);
    });
}

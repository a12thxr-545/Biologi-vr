import * as THREE from 'three';
import { compact } from './models/compact.js';
import { addContactShadow, lampHalos } from './visualRealism.js';
import { sound } from './audio.js';
import { put, rbox, lathe, tube } from './models/kit.js';
import { beaker, testTube, tubeRack, pipette, reagentBottle, reagentName } from './models/vessels.js';
import { fuse, loose, laptop, labNotebook, soapBottle, towelRoll, framedPoster } from './models/props.js';
import { OBSTACLES } from './collision.js';
import { edgeShade, floorShade, dressFloor, dressWall, dressCeiling } from './textures.js';
import { sunShafts, panesOf } from './sunShafts.js';
import { labBench, faucet, wallClock, windowUnit, openWall } from './models/furniture.js';

/*
 * RealLabRoom — a second, fully independent physical room.
 *
 * The original ClassroomScene is a school teaching lab (chalkboard, wooden
 * pods, daylight). This room is a modern research/biology lab: sealed epoxy
 * floor, recessed LED troffers, stainless island benches, a ducted fume hood,
 * biosafety cabinet, centrifuge, incubator, eyewash, hazard waste station and
 * live instrument monitors. Nothing here mutates the original room.
 *
 * Coordinate system matches the app: Y-up, -Z is "front", floor at y=0.
 * Room footprint: 14m (X) x 13m (Z), ceiling at 3.6m.
 */

const MAT = {
  floor: new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.52, metalness: 0.04 }),
  wall: new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.88, metalness: 0.0 }),
  ceiling: new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.95 }),
  cove: new THREE.MeshStandardMaterial({ color: 0x7b8994, roughness: 0.72, metalness: 0.16 }),
  epoxy: new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.34, metalness: 0.08 }),
  steel: new THREE.MeshStandardMaterial({ color: 0xc4ccd4, roughness: 0.34, metalness: 0.82 }),
  darkSteel: new THREE.MeshStandardMaterial({ color: 0x39434e, roughness: 0.46, metalness: 0.7 }),
  painted: new THREE.MeshStandardMaterial({ color: 0xe9eef2, roughness: 0.58, metalness: 0.12 }),
  cabinet: new THREE.MeshStandardMaterial({ color: 0xdbe3e8, roughness: 0.48, metalness: 0.18 }),
  front: new THREE.MeshStandardMaterial({ color: 0xc9d8dc, roughness: 0.4, metalness: 0.1 }),
  rubber: new THREE.MeshStandardMaterial({ color: 0x1f2933, roughness: 0.92 }),
  black: new THREE.MeshStandardMaterial({ color: 0x141b22, roughness: 0.7, metalness: 0.2 }),
  green: new THREE.MeshStandardMaterial({ color: 0x18a874, roughness: 0.44, metalness: 0.16 }),
  red: new THREE.MeshStandardMaterial({ color: 0xd12d3a, roughness: 0.45, metalness: 0.12 }),
  amber: new THREE.MeshStandardMaterial({ color: 0xf0a928, roughness: 0.5, metalness: 0.1 }),
  yellow: new THREE.MeshStandardMaterial({ color: 0xf4c94a, roughness: 0.55 }),
  blue: new THREE.MeshStandardMaterial({ color: 0x2b7fd4, roughness: 0.42, metalness: 0.2 }),
  glass: new THREE.MeshPhysicalMaterial({
    color: 0xd6ecf5, roughness: 0.07, metalness: 0.0, transparent: true,
    opacity: 0.28, depthWrite: false, side: THREE.DoubleSide, envMapIntensity: 1.3
  }),
  liquid: new THREE.MeshPhysicalMaterial({
    color: 0x4fc3f7, roughness: 0.18, metalness: 0.0, transparent: true,
    opacity: 0.72, depthWrite: false, envMapIntensity: 1.0
  }),
  led: new THREE.MeshStandardMaterial({
    color: 0xf4fbff, emissive: 0xdcefff, emissiveIntensity: 1.5, roughness: 0.4
  }),
  screen: new THREE.MeshBasicMaterial({ color: 0x0b2a3a, toneMapped: false })
};

/* ------------------------------------------------------------------ */
/* Small geometry / texture helpers                                    */
/* ------------------------------------------------------------------ */

function box(parent, w, h, d, mat, x, y, z, opts = {}) {
  const radius = Math.min(0.018, Math.min(w, h, d) * 0.3);
  const mesh = new THREE.Mesh(radius > 0.002 ? rbox(w, h, d, radius) : new THREE.BoxGeometry(w, h, d), mat);
  mesh.position.set(x, y, z);
  if (opts.rotY) mesh.rotation.y = opts.rotY;
  if (opts.rotX) mesh.rotation.x = opts.rotX;
  if (opts.rotZ) mesh.rotation.z = opts.rotZ;
  if (opts.noShadow) mesh.userData.noShadow = true;
  parent.add(mesh);
  return mesh;
}

function cyl(parent, rTop, rBottom, h, mat, x, y, z, seg = 20, opts = {}) {
  const mesh = new THREE.Mesh(new THREE.CylinderGeometry(rTop, rBottom, h, seg, 1, !!opts.open), mat);
  mesh.position.set(x, y, z);
  if (opts.rotZ) mesh.rotation.z = opts.rotZ;
  if (opts.rotX) mesh.rotation.x = opts.rotX;
  if (opts.noShadow) mesh.userData.noShadow = true;
  parent.add(mesh);
  return mesh;
}

function makeCanvasTexture(width, height, draw, repeatX = 1, repeatY = 1) {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  draw(ctx, width, height);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repeatX, repeatY);
  tex.anisotropy = 8;
  return tex;
}

function signTexture(title, subtitle, opts = {}) {
  const w = opts.width || 640;
  const h = opts.height || 200;
  const bg = opts.bg || '#101b28';
  const accent = opts.accent || '#38bdf8';
  const fg = opts.fg || '#f1f7fb';
  return makeCanvasTexture(w, h, (ctx) => {
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = accent;
    ctx.fillRect(0, 0, 14, h);
    ctx.strokeStyle = 'rgba(255,255,255,0.16)';
    ctx.lineWidth = 3;
    ctx.strokeRect(2, 2, w - 4, h - 4);
    ctx.textAlign = 'center';
    ctx.fillStyle = fg;
    ctx.font = `bold ${opts.titleSize || 54}px sans-serif`;
    ctx.fillText(title, w / 2 + 7, subtitle ? h * 0.45 : h * 0.6);
    if (subtitle) {
      ctx.fillStyle = accent;
      ctx.font = `${opts.subSize || 30}px sans-serif`;
      ctx.fillText(subtitle, w / 2 + 7, h * 0.76);
    }
  });
}

function makeSign(parent, title, subtitle, x, y, z, rotY, w, h, opts = {}) {
  const mat = new THREE.MeshBasicMaterial({
    map: signTexture(title, subtitle, opts), toneMapped: false
  });
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(w, h), mat);
  mesh.position.set(x, y, z);
  mesh.rotation.y = rotY;
  mesh.userData.noShadow = true;
  parent.add(mesh);
  return mesh;
}

function makeFloorTexture() {
  return makeCanvasTexture(512, 512, (ctx, w, h) => {
    ctx.fillStyle = '#c9d1d4';
    ctx.fillRect(0, 0, w, h);
    for (let i = 0; i < 9500; i++) {
      const v = 175 + Math.floor(Math.random() * 70);
      ctx.fillStyle = `rgba(${v},${v + 4},${v + 6},${0.12 + Math.random() * 0.3})`;
      const r = Math.random() * 2.4 + 0.3;
      ctx.beginPath();
      ctx.arc(Math.random() * w, Math.random() * h, r, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.strokeStyle = 'rgba(255,255,255,0.06)';
    ctx.lineWidth = 10;
    for (let i = 0; i < 7; i++) {
      ctx.beginPath();
      ctx.moveTo(Math.random() * w, 0);
      ctx.bezierCurveTo(Math.random() * w, h * 0.3, Math.random() * w, h * 0.7, Math.random() * w, h);
      ctx.stroke();
    }
  }, 7, 7);
}

function makeWallTexture() {
  return makeCanvasTexture(512, 512, (ctx, w, h) => {
    ctx.fillStyle = '#e8eef1';
    ctx.fillRect(0, 0, w, h);
    // Painted protective wainscot along the bottom of each panel.
    ctx.fillStyle = '#b8c5cd';
    ctx.fillRect(0, h * 0.72, w, h * 0.28);
    ctx.fillStyle = '#8fa2ae';
    ctx.fillRect(0, h * 0.71, w, 4);
    ctx.fillStyle = 'rgba(120,140,155,0.08)';
    for (let i = 0; i < 2400; i++) {
      ctx.fillRect(Math.random() * w, Math.random() * h, 1.4, 1.4);
    }
  }, 6, 1);
}

function makeBenchTexture() {
  return makeCanvasTexture(512, 512, (ctx, w, h) => {
    ctx.fillStyle = '#20272d';
    ctx.fillRect(0, 0, w, h);
    for (let i = 0; i < 6000; i++) {
      const v = 30 + Math.floor(Math.random() * 44);
      ctx.fillStyle = `rgba(${v},${v + 4},${v + 8},0.55)`;
      ctx.fillRect(Math.random() * w, Math.random() * h, 1 + Math.random() * 2.5, 1 + Math.random() * 2.5);
    }
  }, 2, 1);
}

function makeCeilingTexture() {
  return makeCanvasTexture(512, 512, (ctx, w, h) => {
    ctx.fillStyle = '#eef2f4';
    ctx.fillRect(0, 0, w, h);
    ctx.strokeStyle = '#c2cbd1';
    ctx.lineWidth = 5;
    ctx.strokeRect(0, 0, w, h);
    ctx.fillStyle = 'rgba(140,155,165,0.09)';
    for (let i = 0; i < 1600; i++) ctx.fillRect(Math.random() * w, Math.random() * h, 2, 2);
  }, 6, 6);
}

function makeDigitTexture(text, accent = '#22d3ee') {
  return makeCanvasTexture(256, 128, (ctx, w, h) => {
    ctx.fillStyle = '#06131c';
    ctx.fillRect(0, 0, w, h);
    ctx.strokeStyle = 'rgba(60,220,255,0.25)';
    ctx.strokeRect(4, 4, w - 8, h - 8);
    ctx.fillStyle = accent;
    ctx.font = 'bold 62px monospace';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(text, w / 2, h / 2);
  });
}

/** A drawer above a pair of doors, with bar handles, on the face of a cupboard. `dir` is the side it faces along Z. */
function cupboardFront(parent, x, y, z, w, h, dir) {
  const gap = 0.008;
  const drawer = h * 0.27;
  const front = (fw, fh, fx, fy) => box(parent, fw - gap, fh - gap, 0.018, MAT.front, x + fx, y + fy, z + dir * 0.009);
  const bar = (len, fx, fy, turn) => {
    const at = z + dir * 0.042;
    cyl(parent, 0.006, 0.006, len, MAT.steel, x + fx, y + fy, at, 12, { rotZ: turn ? 0 : Math.PI / 2 });
    for (const s of [-1, 1]) {
      const o = (s * len) / 2.4;
      cyl(parent, 0.004, 0.004, 0.028, MAT.steel, x + fx + (turn ? 0 : o), y + fy + (turn ? o : 0), z + dir * 0.028, 8, { rotX: Math.PI / 2 });
    }
  };
  front(w, drawer, 0, h / 2 - drawer / 2);
  bar(0.2, 0, h / 2 - drawer / 2, false);
  for (const s of [-1, 1]) {
    front(w / 2, h - drawer, (s * w) / 4, -drawer / 2);
    bar(0.16, s * 0.05, h / 2 - drawer - 0.12, true);
  }
}

/* ------------------------------------------------------------------ */
/* Room                                                                */
/* ------------------------------------------------------------------ */

export class RealLabRoom {
  constructor(scene) {
    this.scene = scene;
    this.group = new THREE.Group();
    this.group.name = 'Modern Biology Research Lab';
    this.scene.add(this.group);

    // A small 3D doorbell in the ORIGINAL room, kept outside this room's
    // group so its visibility is driven by the active room independently.
    this.entryButton = new THREE.Group();
    this.entryButton.name = 'Lab Room Entry Button';
    this.entryButton.visible = false;
    this.scene.add(this.entryButton);
    this.buildEntryButton();

    this.interactiveObjects = [];     // objects inside the new room
    this.classroomInteractiveObjects = [this.entryButton];
    this.floor = null;
    this.sunLight = null;
    this.spinSpeed = 0;
    this.sashOpen = false;
    this.graphIndex = 0;
    this.graphClock = 0;
    this.monitorCanvases = [];
    this.classroomActive = true;

    this.build();
  }

  register(obj, name, data = {}) {
    obj.userData = { name, ...data };
    this.interactiveObjects.push(obj);
    return obj;
  }

  build() {
    this.buildShell();
    this.buildLighting();
    this.buildWindows();
    this.buildIslandBenches();
    this.buildSinkBench();
    this.buildBackCounter();
    this.buildFumeHood();
    this.buildBiosafetyCabinet();
    this.buildIncubator();
    this.buildCentrifuge();
    this.buildMonitors();
    this.buildSafetyStation();
    this.buildStorage();
    this.buildReturnDoor();
    this.buildFineDetails();

    compact(this.rotor);
    compact(this.group, [this.floor, this.rotor, this.lid, this.clock]);
    compact(this.entryButton);
  }

  /* ---------------- room shell ---------------- */

  buildShell() {
    const floorTex = makeFloorTexture();
    MAT.floor.map = floorTex;
    MAT.floor.aoMap = floorShade(14, OBSTACLES.lab, 13);
    MAT.wall.aoMap = MAT.ceiling.aoMap = edgeShade();
    dressFloor(MAT.floor, 7, 0);
    dressWall(MAT.wall, 14, 3.6);
    dressCeiling(MAT.ceiling, 24);
    const floor = new THREE.Mesh(new THREE.PlaneGeometry(14, 13), MAT.floor);
    floor.rotation.x = -Math.PI / 2;
    floor.userData = { isFloor: true, name: 'พื้นห้องปฏิบัติการวิจัย' };
    this.group.add(floor);
    this.floor = floor;

    const wallTex = makeWallTexture();
    MAT.wall.map = wallTex;
    MAT.wall.needsUpdate = true;
    const ceilingTex = makeCeilingTexture();
    MAT.ceiling.map = ceilingTex;
    MAT.ceiling.needsUpdate = true;

    const ceiling = new THREE.Mesh(new THREE.PlaneGeometry(14, 13), MAT.ceiling);
    ceiling.rotation.x = Math.PI / 2;
    ceiling.position.y = 3.6;
    ceiling.userData.blocksSun = true;
    this.group.add(ceiling);

    const walls = [
      { w: 14, x: 0, z: -6.5, rotY: 0 },
      { w: 14, x: 0, z: 6.5, rotY: Math.PI },
      { w: 13, x: -7, z: 0, rotY: Math.PI / 2 },
      { w: 13, x: 7, z: 0, rotY: -Math.PI / 2 }
    ];
    for (const w of walls) {
      const openings = w.z < 0 ? [-3.7, 3.7].map(x => [x, 0.32, 2.8, 1.5]) : [];
      const wall = openWall(w.w, 3.6, openings, MAT.wall);
      wall.userData.blocksSun = w.z < 0 || w.x < 0;
      wall.position.set(w.x, 1.8, w.z);
      wall.rotation.y = w.rotY;
      this.group.add(wall);
    }

    // Coved skirting: seamless dark grey vinyl-to-floor junction.
    box(this.group, 14, 0.16, 0.05, MAT.cove, 0, 0.08, -6.46);
    box(this.group, 14, 0.16, 0.05, MAT.cove, 0, 0.08, 6.46);
    box(this.group, 0.05, 0.16, 13, MAT.cove, -6.96, 0.08, 0);
    box(this.group, 0.05, 0.16, 13, MAT.cove, 6.96, 0.08, 0);

    // Exposed ceiling grid + recessed LED troffers.
    for (const x of [-4.8, 0, 4.8]) {
      box(this.group, 0.09, 0.07, 12.8, MAT.darkSteel, x, 3.55, 0, { noShadow: true });
    }
    for (const z of [-4.2, 0, 4.2]) {
      box(this.group, 13.8, 0.07, 0.09, MAT.darkSteel, 0, 3.55, z, { noShadow: true });
    }
    for (const x of [-4.7, 0, 4.7]) {
      for (const z of [-4.2, 0, 4.2]) {
        box(this.group, 1.5, 0.03, 0.65, MAT.painted, x, 3.52, z, { noShadow: true });
        box(this.group, 1.36, 0.012, 0.52, MAT.led, x, 3.5, z, { noShadow: true });
      }
    }
    // Supply air diffusers.
    for (const z of [-2.1, 2.1]) {
      box(this.group, 0.9, 0.02, 0.9, MAT.darkSteel, 2.35, 3.5, z, { noShadow: true });
      for (let i = 0; i < 5; i++) {
        box(this.group, 0.74, 0.015, 0.035, MAT.steel, 2.35, 3.49, z - 0.3 + i * 0.15, { noShadow: true });
      }
    }
  }

  buildLighting() {
    // All lights live inside the room group so hiding the room also hides
    // its illumination instead of washing out the original classroom.
    const hemi = new THREE.HemisphereLight(0xeef5fb, 0x87909a, 1.15);
    this.group.add(hemi);

    const sun = new THREE.DirectionalLight(0xffe9c8, 3.6);
    sun.position.set(-11, 12, -13);
    sun.target.position.set(0, 0, -1);
    this.group.add(sun.target);
    sun.castShadow = true;
    sun.shadow.mapSize.set(2048, 2048);
    sun.shadow.camera.left = -11;
    sun.shadow.camera.right = 11;
    sun.shadow.camera.top = 11;
    sun.shadow.camera.bottom = -11;
    sun.shadow.camera.near = 0.5;
    sun.shadow.camera.far = 38;
    sun.shadow.bias = -0.0004;
    sun.shadow.normalBias = 0.02;
    this.group.add(sun);
    this.sunLight = sun;

    this.shafts = sunShafts(
      [-3.7, 3.7].flatMap(x => panesOf(x, 2.12, -6.42, 2.8, 1.5, 'x')),
      new THREE.Vector3(0, 0, 1),
      sun.target.position.clone().sub(sun.position).normalize()
    );
    this.group.add(this.shafts);
    this.group.add(lampHalos([-4.7, 0, 4.7].flatMap(x => [-4.2, 0, 4.2].map(z => [x, z])), 3.49, 3.4, 2.4));

    for (const x of [-4.7, 0, 4.7]) {
      const p = new THREE.PointLight(0xf2faff, 0.28, 9, 2);
      p.position.set(x, 3.35, 0);
      this.group.add(p);
    }
  }

  buildWindows() {
    for (const x of [-3.7, 3.7]) {
      const win = windowUnit(2.84, 1.54);
      win.position.set(x, 2.12, -6.45);
      this.group.add(win);
      // Roller blind, drawn up
      put(this.group, new THREE.CylinderGeometry(0.045, 0.045, 2.8, 20), MAT.painted, x, 2.95, -6.38).rotation.z = Math.PI / 2;
      box(this.group, 2.7, 0.14, 0.008, MAT.cabinet, x, 2.86, -6.36);
    }
    makeSign(this.group, 'BIOLOGY RESEARCH LAB', 'ห้องปฏิบัติการชีววิทยา · แล็บวิจัย', 0, 3.08, -6.43, 0, 4.6, 0.58, {
      titleSize: 52, subSize: 28
    });
  }

  /* ---------------- benches ---------------- */

  createIslandBench(x, z, options = {}) {
    const bench = new THREE.Group();
    bench.position.set(x, 0, z);
    this.group.add(bench);

    const topTex = MAT.epoxy.map;
    if (!topTex) {
      MAT.epoxy.map = makeBenchTexture();
      MAT.epoxy.needsUpdate = true;
    }
    const top = labBench(3.5, 1.35, 0.93, MAT.epoxy);
    top.position.y = 0.93;
    bench.add(top);
    if (options.tag) {
      makeSign(bench, options.tag, 'โต๊ะปฏิบัติการกลางห้อง · Island Bench', 0, 0.72, 0.715, 0, 1.15, 0.2, {
        width: 640, height: 120, titleSize: 40, subSize: 24
      });
    }

    // Under-bench storage cupboards on one side.
    for (const cx of [-1.05, 0.05, 1.15]) {
      box(bench, 1.0, 0.6, 0.55, MAT.cabinet, cx, 0.5, 0.22);
      cupboardFront(bench, cx, 0.5, 0.495, 0.98, 0.58, 1);
      cupboardFront(bench, cx, 0.5, -0.055, 0.98, 0.58, -1);
      box(bench, 0.9, 0.02, 0.48, MAT.darkSteel, cx, 0.2, 0.22);
    }

    if (options.sink) {
      const tap = faucet();
      tap.position.set(0.95, 0.96, -0.4);
      bench.add(tap);
    }

    // Gas / vacuum / water manifold with colour-coded knobs.
    for (let i = 0; i < 4; i++) {
      const gx = -1.48 + i * 0.13;
      cyl(bench, 0.018, 0.018, 0.05, MAT.steel, gx, 0.985, -0.42);
      const knob = i === 0 ? MAT.red : i === 1 ? MAT.blue : MAT.yellow;
      put(bench, lathe([[0.0001, 0], [0.034, 0.002], [0.03, 0.022], [0.012, 0.03], [0.0001, 0.031]], 8), knob, gx, 1.008, -0.42);
      put(bench, tube([[gx, 0.975, -0.42], [gx, 0.98, -0.37], [gx, 0.965, -0.34]], 0.008, 8, 8), MAT.steel);
    }

    // Bench-top instruments and glassware.
    this.addBenchClutter(bench, options);

    addContactShadow(bench, 3.8, 1.7, 0.005, 0.34);
    return bench;
  }

  addBenchClutter(bench, options) {
    const place = (model, x, y, z) => {
      model.position.set(x, y, z);
      bench.add(model);
      return model;
    };
    // Pipettes and sample tubes stand in racks and come along when the rack is moved
    const stand = place(loose(fuse(tubeRack(0.4, 0x475569)), 'แท่นวางปิเปตต์', 'เก็บปิเปตต์ตั้งตรงเสมอ'), -1.35, 0.958, 0.18);
    [0x2563eb, 0x16a34a, 0x2563eb, 0x16a34a].forEach((color, i) => {
      const p = loose(fuse(pipette(color)), 'ปิเปตต์', 'ใช้ดูดและหยดของเหลวปริมาณน้อย', { holder: stand, rest: [0, 0, Math.PI / 2] });
      p.position.set(-0.12 + i * 0.08, 0.018, -0.03);
      stand.add(p);
    });
    const rack = place(loose(fuse(tubeRack(0.54)), 'ที่ตั้งหลอดทดลอง', 'วางหลอดในช่องเรียงตามหมายเลขตัวอย่าง'), -0.75, 0.958, 0.3);
    for (let i = 0; i < 6; i++) {
      const t = loose(fuse(testTube([0x38bdf8, 0xf0a928][i % 2], 0x334155, 0.15, 0.02)), `หลอดทดลองที่ ${i + 1}`, i % 2 ? 'ตัวอย่างหยดไอโอดีน' : 'ตัวอย่างผสมเบเนดิกต์', { holder: rack, rest: [0, 0, Math.PI / 2], glass: true });
      t.position.set(-0.21 + i * 0.083, 0.018, -0.03);
      rack.add(t);
    }

    // Erlenmeyer flask and beakers
    const flask = new THREE.Group();
    put(flask, lathe([[0.0001, 0.003], [0.11, 0.004], [0.124, 0.012], [0.125, 0.022], [0.05, 0.155], [0.037, 0.178], [0.034, 0.225], [0.042, 0.232]], 44), MAT.glass);
    put(flask, lathe([[0.0001, 0.008], [0.108, 0.01], [0.116, 0.024], [0.084, 0.082], [0.0001, 0.082]], 40), MAT.liquid);
    place(loose(flask, 'ขวดรูปชมพู่', 'ก้นกว้างคอแคบ แกว่งผสมสารได้โดยไม่กระเด็น', { glass: true }), -0.2, 0.958, -0.26);
    [0x4fc3f7, 0xf0a928, 0x4fc3f7].forEach((color, i) => place(loose(beaker(0.065, 0.14, { liquid: color, fill: 0.45 }), 'บีกเกอร์', 'ใช้ผสมและอุ่นสาร ไม่ใช้วัดปริมาตรละเอียด', { glass: true }), 0.35 + i * 0.17, 0.958, 0.3));

    // Compact benchtop microscope on the first island.
    if (options.microscope) {
      const mic = new THREE.Group();
      box(mic, 0.2, 0.04, 0.26, MAT.painted, 0, 0.02, 0);
      put(mic, tube([[0, 0.03, -0.1], [0, 0.18, -0.135], [0, 0.31, -0.105], [0, 0.35, -0.02]], 0.026, 32, 16), MAT.painted);
      box(mic, 0.16, 0.014, 0.14, MAT.black, 0, 0.17, 0.015);
      box(mic, 0.075, 0.0025, 0.026, MAT.glass, 0, 0.179, 0.015);
      cyl(mic, 0.028, 0.036, 0.03, MAT.black, 0, 0.055, 0.015, 28);
      cyl(mic, 0.02, 0.02, 0.006, MAT.led, 0, 0.072, 0.015, 24);
      cyl(mic, 0.024, 0.024, 0.05, MAT.black, 0, 0.14, 0.015, 24);
      cyl(mic, 0.036, 0.03, 0.022, MAT.steel, 0, 0.318, 0.01, 28);
      for (let k = 0; k < 4; k++) {
        const a = (k / 4) * Math.PI * 2;
        const len = 0.055 + (k % 3) * 0.014;
        const lens = cyl(mic, 0.0085, 0.012, len, MAT.steel, Math.sin(a) * 0.02, 0.305 - len / 2, 0.01 + Math.cos(a) * 0.02, 16);
        lens.rotation.set(Math.cos(a) * -0.18, 0, Math.sin(a) * 0.18);
      }
      box(mic, 0.085, 0.06, 0.1, MAT.painted, 0, 0.362, 0.01);
      for (const dx of [-0.028, 0.028]) {
        cyl(mic, 0.016, 0.014, 0.075, MAT.black, dx, 0.415, 0.05, 20, { rotX: 0.62 });
        cyl(mic, 0.0195, 0.0165, 0.018, MAT.rubber, dx, 0.449, 0.074, 20, { rotX: 0.62 });
      }
      for (const dx of [-0.042, 0.042]) {
        cyl(mic, 0.032, 0.032, 0.022, MAT.black, dx, 0.11, -0.115, 30, { rotZ: Math.PI / 2 });
        cyl(mic, 0.018, 0.018, 0.036, MAT.steel, dx * 1.12, 0.11, -0.115, 24, { rotZ: Math.PI / 2 });
      }
      place(loose(fuse(mic), 'กล้องจุลทรรศน์สำรอง', 'ถือสองมือเสมอ: มือหนึ่งจับแขนกล้อง อีกมือรองฐาน'), -0.15, 0.958, 0.15);
    }

    // Laptop with a live-looking screen on the second island.
    if (options.laptop) {
      place(loose(laptop((ctx, w, h) => {
        ctx.fillStyle = '#071d29';
        ctx.fillRect(0, 0, w, h);
        ctx.fillStyle = '#123b4e';
        ctx.fillRect(0, 0, w, 46);
        ctx.fillStyle = '#7dd3fc';
        ctx.font = '26px sans-serif';
        ctx.fillText('SPECIMEN ANALYSIS  •  RUN 04', 20, 32);
        ctx.strokeStyle = '#22d3ee';
        ctx.lineWidth = 4;
        ctx.beginPath();
        for (let i = 0; i <= w; i += 8) {
          const y = 210 + Math.sin(i * 0.022) * 54 + Math.sin(i * 0.07) * 16;
          i === 0 ? ctx.moveTo(i, y) : ctx.lineTo(i, y);
        }
        ctx.stroke();
        ctx.fillStyle = '#94a3b8';
        ctx.font = '22px sans-serif';
        ctx.fillText('OD 600 nm   0.842', 22, 360);
      }, 1.25), 'โน้ตบุ๊กแล็บ', 'กำลังวิเคราะห์ค่าดูดกลืนแสงของตัวอย่าง'), 1.05, 0.958, -0.15);
    }

    place(loose(labNotebook(), 'สมุดบันทึกแล็บ', 'ลงวันที่และหน่วยทุกครั้งที่จดค่า', { flat: true }), -1.05, 0.958, -0.24).rotation.y = 0.12;
  }

  buildIslandBenches() {
    this.benchA = this.createIslandBench(-2.5, 0.2, { tag: 'ISLAND BENCH 01', microscope: true });
    this.benchB = this.createIslandBench(2.5, 0.2, { tag: 'ISLAND BENCH 02', laptop: true });
  }

  /** Dedicated perimeter sink bench — separate from the two island benches. */
  buildSinkBench() {
    const sinkBench = new THREE.Group();
    sinkBench.position.set(-5.95, 0, -0.5);
    this.group.add(sinkBench);

    box(sinkBench, 0.95, 0.075, 3.6, MAT.epoxy, 0, 0.92, 0);
    box(sinkBench, 1.0, 0.04, 3.66, MAT.steel, 0, 0.875, 0);
    box(sinkBench, 0.95, 0.04, 0.05, MAT.darkSteel, 0.45, 0.96, 0);

    // Base cupboards and drawer fronts along the wall side.
    box(sinkBench, 0.78, 0.7, 3.3, MAT.cabinet, -0.02, 0.48, 0);
    for (let i = 0; i < 4; i++) {
      const dz = -1.2 + i * 0.8;
      box(sinkBench, 0.02, 0.018, 0.24, MAT.steel, 0.38, 0.62, dz, { noShadow: true });
    }
    for (const lx of [-0.38, 0.38]) {
      for (const lz of [-1.65, 1.65]) {
        box(sinkBench, 0.07, 0.86, 0.07, MAT.darkSteel, lx, 0.43, lz);
      }
    }

    // Stainless basin with raised rim and gooseneck tap
    box(sinkBench, 0.6, 0.012, 0.74, MAT.darkSteel, 0.02, 0.964, 0.15);
    for (const side of [-1, 1]) {
      box(sinkBench, 0.66, 0.035, 0.04, MAT.steel, 0.02, 0.972, 0.15 + side * 0.39);
      box(sinkBench, 0.04, 0.035, 0.82, MAT.steel, 0.02 + side * 0.31, 0.972, 0.15);
    }
    cyl(sinkBench, 0.035, 0.035, 0.008, MAT.black, 0.02, 0.974, 0.15, 20);
    const tap = faucet();
    tap.scale.setScalar(1.5);
    tap.position.set(-0.34, 0.955, 0.15);
    tap.rotation.y = Math.PI / 2;
    sinkBench.add(tap);

    // Soap, paper towel and a drying rack with clean glassware.
    const near = (model, x, y, z) => {
      model.position.set(x, y, z);
      model.rotation.y = Math.PI / 2;
      sinkBench.add(model);
    };
    near(loose(soapBottle(), 'สบู่ล้างมือ', 'ล้างมือก่อนและหลังทำการทดลอง'), -0.28, 0.955, 0.72);
    near(loose(towelRoll(), 'กระดาษเช็ดมือ', 'เช็ดโต๊ะให้แห้งหลังใช้งาน'), -0.3, 0.955, -0.42);
    box(sinkBench, 0.55, 0.02, 0.7, MAT.darkSteel, 0.12, 1.0, 1.2);
    for (let i = 0; i < 5; i++) {
      const upside = beaker(0.036, 0.11);
      upside.rotation.x = Math.PI;
      upside.position.y = 0.111;
      const glassware = new THREE.Group();
      glassware.add(upside);
      near(loose(glassware, 'บีกเกอร์ที่ล้างแล้ว', 'คว่ำให้แห้งก่อนเก็บเข้าตู้', { glass: true }), -0.07 + i * 0.088, 1.0105, 1.2);
    }

    makeSign(sinkBench, 'SINK BENCH', 'อ่างล้างและเตรียมสาร · Sink Bench', 0.5, 0.72, 0, Math.PI / 2, 0.95, 0.2, {
      width: 640, height: 120, titleSize: 40, subSize: 24, accent: '#38bdf8'
    });
    addContactShadow(sinkBench, 1.3, 4.0, 0.005, 0.34);
    this.sinkBench = sinkBench;
  }

  /* ---------------- back wall: counter, hood, instruments ---------------- */

  buildBackCounter() {
    const counter = new THREE.Group();
    counter.position.set(0, 0, 5.85);
    this.group.add(counter);
    box(counter, 12.6, 0.075, 0.82, MAT.epoxy, 0, 0.92, 0);
    box(counter, 12.66, 0.04, 0.86, MAT.steel, 0, 0.87, 0);
    for (let i = 0; i < 7; i++) {
      const cx = -5.25 + i * 1.75;
      box(counter, 1.65, 0.7, 0.7, MAT.cabinet, cx, 0.48, 0.02);
      cupboardFront(counter, cx, 0.49, -0.33, 1.63, 0.66, -1);
    }
    addContactShadow(counter, 13, 1.2, 0.005, 0.32);

    // Reagent shelf with a colourful row of bottles.
    const shelf = new THREE.Group();
    shelf.position.set(0, 1.9, 6.25);
    this.group.add(shelf);
    for (const sy of [0, 0.52]) {
      box(shelf, 10.6, 0.045, 0.42, MAT.glass, 0, sy, 0, { noShadow: true });
      for (const sx of [-5.15, 5.15]) box(shelf, 0.06, 1.1, 0.42, MAT.steel, sx, 0.5, 0);
    }
    const colours = [0x7dd3fc, 0xfca5a5, 0xfde68a, 0x86efac, 0xc4b5fd, 0xfdba74, 0x67e8f9];
    for (let row = 0; row < 2; row++) {
      for (let i = 0; i < 17; i++) {
        const n = i + row * 3;
        const bottle = fuse(reagentBottle(colours[i % colours.length], 0.19 + ((i + row) % 3) * 0.025, 0x1f2933, n, true));
        const [name, thai] = reagentName(n);
        loose(bottle, `ขวด ${name}`, `${thai} — อ่านฉลากก่อนใช้ทุกครั้ง`, { glass: true });
        bottle.rotation.y = Math.PI;
        bottle.scale.set(1.45, 1, 1.45);
        bottle.position.set(-5 + i * 0.62 + (row % 2) * 0.18, row === 0 ? 0.022 : 0.542, 0);
        shelf.add(bottle);
      }
    }
    makeSign(shelf, 'REAGENTS ·Chemicals', 'เก็บสารเคมีในตู้ระบายอากาศ', 0, 1.2, -0.02, Math.PI, 3.4, 0.5, { width: 640, height: 120, titleSize: 40, subSize: 26 });
  }

  buildFumeHood() {
    const hood = new THREE.Group();
    hood.position.set(4.5, 0, 5.35);
    // Front of the hood is -Z, i.e. facing the room centre.
    this.group.add(hood);

    box(hood, 2.4, 0.08, 0.92, MAT.epoxy, 0, 0.95, 0);
    box(hood, 2.5, 2.5, 0.08, MAT.painted, 0, 2.25, 0.44);
    box(hood, 0.1, 1.55, 0.92, MAT.painted, -1.2, 1.78, 0);
    box(hood, 0.1, 1.55, 0.92, MAT.painted, 1.2, 1.78, 0);
    box(hood, 2.5, 0.16, 0.92, MAT.painted, 0, 2.58, 0);
    box(hood, 2.5, 0.14, 0.92, MAT.cabinet, 0, 0.46, 0);
    for (const px of [-0.85, 0.85]) box(hood, 0.7, 0.5, 0.04, MAT.cabinet, px, 0.45, -0.47);

    // Interior work surface, cup sink and service outlets.
    box(hood, 2.2, 0.02, 0.75, MAT.steel, 0, 1.0, 0.05);
    box(hood, 0.5, 0.1, 0.36, MAT.steel, -0.7, 1.02, 0.05);
    for (let i = 0; i < 4; i++) {
      cyl(hood, 0.026, 0.026, 0.035, [MAT.red, MAT.blue, MAT.yellow, MAT.green][i], 0.45 + i * 0.18, 1.15, 0.34, 12);
    }
    box(hood, 2.15, 0.04, 0.06, MAT.led, 0, 2.42, -0.3, { noShadow: true });

    // Sliding glass sash (interactive).
    this.sash = new THREE.Group();
    this.sash.position.set(0, 1.65, -0.47);
    hood.add(this.sash);
    const sashGlass = new THREE.Mesh(new THREE.PlaneGeometry(2.22, 1.28), MAT.glass);
    sashGlass.userData.noShadow = true;
    this.sash.add(sashGlass);
    box(this.sash, 2.34, 0.07, 0.06, MAT.steel, 0, -0.66, 0, { noShadow: true });
    box(this.sash, 0.09, 1.3, 0.06, MAT.steel, -1.16, 0, 0, { noShadow: true });
    box(this.sash, 0.09, 1.3, 0.06, MAT.steel, 1.16, 0, 0, { noShadow: true });
    this.register(this.sash, 'ตู้ดูดควัน — กดเพื่อเลื่อนกระจกหน้าตู้ (Fume hood sash)', { isLabFumeHood: true });

    // Extract duct to ceiling.
    cyl(hood, 0.19, 0.19, 1.0, MAT.darkSteel, 0, 3.08, 0.32, 18);
    box(hood, 0.5, 0.08, 0.5, MAT.steel, 0, 3.52, 0.32);
    makeSign(hood, 'FUME HOOD 04', 'ตู้ดูดควัน · เปิดไฟและดูดควันก่อนใช้', 0, 2.82, -0.5, Math.PI, 2.2, 0.34, {
      width: 640, height: 100, titleSize: 42, subSize: 24, accent: '#facc15'
    });
    addContactShadow(hood, 2.7, 1.2, 0.005, 0.35);
  }

  buildBiosafetyCabinet() {
    const cab = new THREE.Group();
    cab.position.set(-5.1, 0, 5.4);
    this.group.add(cab);
    box(cab, 1.5, 0.75, 0.78, MAT.cabinet, 0, 0.42, 0);
    box(cab, 1.6, 0.08, 0.85, MAT.steel, 0, 0.84, 0);
    for (const px of [-0.72, 0.72]) box(cab, 0.06, 1.0, 0.85, MAT.painted, px, 1.4, 0);
    box(cab, 1.5, 0.1, 0.85, MAT.painted, 0, 1.95, 0);
    const glass = new THREE.Mesh(new THREE.PlaneGeometry(1.34, 0.92), MAT.glass);
    glass.position.set(0, 1.42, -0.44);
    glass.userData.noShadow = true;
    cab.add(glass);
    box(cab, 1.4, 0.04, 0.06, MAT.led, 0, 1.86, -0.4, { noShadow: true });
    makeSign(cab, 'BIOHAZARD CABINET', 'ตู้ความปลอดภัยทางชีวภาพ · Class II', 0, 2.18, -0.44, Math.PI, 1.5, 0.3, {
      width: 640, height: 120, titleSize: 38, subSize: 24, accent: '#f87171'
    });
    addContactShadow(cab, 1.8, 1.1, 0.005, 0.3);
  }

  buildIncubator() {
    const inc = new THREE.Group();
    inc.position.set(-2.5, 0, 6.0);
    this.group.add(inc);
    box(inc, 0.92, 1.9, 0.76, MAT.painted, 0, 0.95, 0);
    box(inc, 0.78, 1.2, 0.03, MAT.glass, 0, 1.2, -0.39, { noShadow: true });
    for (let i = 0; i < 3; i++) box(inc, 0.72, 0.02, 0.3, MAT.steel, 0, 0.82 + i * 0.34, -0.18, { noShadow: true });
    box(inc, 0.5, 0.16, 0.04, MAT.black, 0, 2.02, -0.39, { noShadow: true });
    const display = new THREE.Mesh(new THREE.PlaneGeometry(0.36, 0.1), new THREE.MeshBasicMaterial({ map: makeDigitTexture('37.0°C', '#4ade80'), toneMapped: false }));
    display.position.set(0, 2.02, -0.415);
    display.rotation.y = Math.PI;
    display.userData.noShadow = true;
    inc.add(display);
    // Invisible door hitbox: easy to target with a VR laser pointer.
    const door = new THREE.Mesh(new THREE.PlaneGeometry(0.86, 1.75), new THREE.MeshBasicMaterial({ visible: false }));
    door.position.set(-2.5, 0.98, 5.61);
    this.group.add(door);
    this.register(door, 'ตู้ฟักไข่ Incubator — 37°C, 5% CO₂', { isLabIncubator: true, noShadow: true });
    addContactShadow(inc, 1.2, 1.0, 0.005, 0.3);
  }

  buildCentrifuge() {
    const cen = new THREE.Group();
    cen.position.set(0.4, 0, 5.8);
    this.group.add(cen);
    put(cen, lathe([[0.0001, 0], [0.38, 0], [0.42, 0.04], [0.42, 0.34], [0.36, 0.41], [0.31, 0.42]], 48), MAT.painted, 0, 0.975, 0);
    box(cen, 0.5, 0.16, 0.06, MAT.black, 0, 1.19, -0.4);
    box(cen, 0.95, 0.06, 0.7, MAT.darkSteel, 0, 0.96, 0);
    cyl(cen, 0.3, 0.3, 0.035, MAT.steel, 0, 1.39, 0, 32);
    this.rotor = new THREE.Group();
    this.rotor.position.set(0, 1.42, 0);
    cen.add(this.rotor);
    cyl(this.rotor, 0.08, 0.08, 0.06, MAT.darkSteel, 0, 0, 0, 20);
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2;
      const holder = new THREE.Group();
      holder.rotation.y = -a;
      const sample = testTube(0x4fc3f7, 0x2b7fd4, 0.11, 0.024);
      sample.position.set(0.09, 0.012, 0);
      sample.rotation.z = -1.15;
      holder.add(sample);
      this.rotor.add(holder);
    }
    this.lid = new THREE.Group();
    this.lid.position.set(0, 1.42, -0.3);
    cen.add(this.lid);
    const lidDisc = new THREE.Mesh(new THREE.CylinderGeometry(0.33, 0.33, 0.045, 32), MAT.glass);
    lidDisc.rotation.x = Math.PI / 2;
    lidDisc.position.set(0, 0, 0.3);
    lidDisc.userData.noShadow = true;
    this.lid.add(lidDisc);
    box(this.lid, 0.66, 0.05, 0.05, MAT.steel, 0, 0, 0);
    const display = new THREE.Mesh(new THREE.PlaneGeometry(0.34, 0.09), new THREE.MeshBasicMaterial({ map: makeDigitTexture('12000', '#facc15'), toneMapped: false }));
    display.position.set(0, 1.19, -0.434);
    display.rotation.y = Math.PI;
    display.userData.noShadow = true;
    cen.add(display);
    const hitbox = box(cen, 1.0, 0.6, 0.8, new THREE.MeshBasicMaterial({ visible: false }), 0, 1.25, 0);
    this.register(hitbox, 'เครื่องปั่นเหวี่ยง Centrifuge — กดเพื่อเร่ง/หยุด Rotor', { isLabCentrifuge: true, noShadow: true });
    addContactShadow(cen, 1.2, 0.9, 0.005, 0.3);
  }

  buildMonitors() {
    const specs = [
      { x: 6.92, z: -3.3, title: 'INCUBATION LOG' },
      { x: 6.92, z: 1.4, title: 'CENTRIFUGE STATUS' }
    ];
    for (const spec of specs) {
      const group = new THREE.Group();
      group.position.set(spec.x, 2.0, spec.z);
      group.rotation.y = -Math.PI / 2;
      this.group.add(group);
      box(group, 1.5, 0.85, 0.07, MAT.black, 0, 0, 0, { noShadow: true });
      const canvas = document.createElement('canvas');
      canvas.width = 512;
      canvas.height = 288;
      const ctx = canvas.getContext('2d');
      const tex = new THREE.CanvasTexture(canvas);
      tex.colorSpace = THREE.SRGBColorSpace;
      const screen = new THREE.Mesh(new THREE.PlaneGeometry(1.38, 0.74), new THREE.MeshBasicMaterial({ map: tex, toneMapped: false }));
      screen.position.z = 0.04;
      screen.userData.noShadow = true;
      group.add(screen);
      this.monitorCanvases.push({ canvas, ctx, tex, title: spec.title });
      this.drawMonitor(this.monitorCanvases.length - 1);
      box(group, 0.06, 0.26, 0.2, MAT.darkSteel, 0, -0.55, -0.05, { noShadow: true });
      this.register(group, `จอข้อมูล instrument — ${spec.title} (กดเพื่อเปลี่ยนหน้าจอ)`, { isLabMonitor: true, monitorIndex: this.monitorCanvases.length - 1 });
    }
  }

  drawMonitor(index) {
    const m = this.monitorCanvases[index];
    if (!m) return;
    const { ctx, canvas, title } = m;
    const g = this.graphIndex;
    ctx.fillStyle = '#071722';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.fillStyle = '#0e3346';
    ctx.fillRect(0, 0, canvas.width, 42);
    ctx.fillStyle = '#7dd3fc';
    ctx.font = 'bold 25px monospace';
    ctx.fillText(title, 16, 29);
    ctx.font = '18px monospace';
    ctx.fillStyle = '#94a3b8';
    ctx.fillText(`LIVE  •  SAMPLE ${(g % 8) + 1}`, 16, 72);

    const colors = ['#22d3ee', '#4ade80', '#f472b6'];
    for (let series = 0; series < 3; series++) {
      ctx.strokeStyle = colors[series];
      ctx.lineWidth = 3;
      ctx.beginPath();
      for (let x = 0; x <= canvas.width; x += 6) {
        const y = 168 + Math.sin(x * 0.017 + g * 0.7 + series * 2.1) * (36 + series * 12) + Math.sin(x * 0.06 + series) * 9;
        x === 0 ? ctx.moveTo(x, y) : ctx.lineTo(x, y);
      }
      ctx.stroke();
    }
    ctx.strokeStyle = 'rgba(148,163,184,0.25)';
    ctx.lineWidth = 1;
    for (let y = 90; y < 260; y += 34) {
      ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(canvas.width, y); ctx.stroke();
    }
    ctx.fillStyle = '#e2e8f0';
    ctx.font = '22px monospace';
    ctx.fillText(`OD600 ${(0.72 + (g % 5) * 0.04).toFixed(2)}   pH 7.${g % 9}   ${(36.8 + (g % 4) * 0.1).toFixed(1)}°C`, 16, 268);
    m.tex.needsUpdate = true;
  }

  buildSafetyStation() {
    // Eyewash + emergency shower on the left wall.
    const eye = new THREE.Group();
    eye.position.set(-6.88, 0, 3.6);
    eye.rotation.y = Math.PI / 2;
    this.group.add(eye);
    box(eye, 0.6, 0.85, 0.16, MAT.green, 0, 1.05, 0);
    cyl(eye, 0.2, 0.2, 0.06, MAT.steel, 0, 0.86, 0.16, 20);
    for (const sx of [-0.09, 0.09]) cyl(eye, 0.025, 0.025, 0.06, MAT.steel, sx, 0.96, 0.2, 12);
    cyl(eye, 0.045, 0.045, 0.1, MAT.steel, 0, 2.85, 0, 16);
    cyl(eye, 0.32, 0.32, 0.03, MAT.steel, 0, 2.78, 0, 24);
    cyl(eye, 0.008, 0.008, 0.5, MAT.red, 0.22, 2.45, 0, 8);
    makeSign(eye, 'EYEWASH / SHOWER', 'ล้างตาและอาบน้ำฉุกเฉิน', 0, 1.72, 0.1, 0, 0.7, 0.24, {
      width: 512, height: 160, titleSize: 30, subSize: 22, bg: '#166534', accent: '#bbf7d0'
    });
    this.register(eye, 'สถานีล้างตาฉุกเฉิน — กดเพื่อตรวจสอบการทำงาน', { isLabSafety: true });

    // Fire extinguisher on the right wall.
    const fire = new THREE.Group();
    fire.position.set(6.82, 0, 4.2);
    fire.rotation.y = -Math.PI / 2;
    this.group.add(fire);
    box(fire, 0.3, 0.05, 0.16, MAT.darkSteel, 0, 0.88, 0.06);
    const body = new THREE.Group();
    fire.add(body);
    put(body, lathe([[0.0001, 0], [0.12, 0.005], [0.135, 0.03], [0.135, 0.46], [0.1, 0.54], [0.04, 0.57], [0.04, 0.6]], 32), MAT.red, 0, 0.9, 0.16);
    cyl(body, 0.045, 0.045, 0.07, MAT.steel, 0, 1.52, 0.16, 20);
    box(body, 0.18, 0.022, 0.04, MAT.black, 0.05, 1.6, 0.16);
    box(body, 0.15, 0.022, 0.04, MAT.red, 0.05, 1.56, 0.16);
    cyl(body, 0.03, 0.03, 0.014, MAT.painted, 0, 1.52, 0.21, 20, { rotX: Math.PI / 2 });
    put(body, tube([[-0.04, 1.52, 0.16], [-0.18, 1.45, 0.18], [-0.19, 1.2, 0.24], [-0.14, 1.03, 0.27]], 0.017, 28, 10), MAT.black);
    cyl(body, 0.017, 0.036, 0.09, MAT.black, -0.13, 0.985, 0.275, 16);
    loose(fuse(body), 'ถังดับเพลิง', 'เล็งที่ฐานไฟแล้วส่ายไปมา', { use: 'spray', nozzle: [-0.13, 0.93, 0.275] });
    makeSign(fire, 'FIRE', 'ถังดับเพลิง', 0, 1.72, 0.12, 0, 0.48, 0.22, {
      width: 360, height: 140, titleSize: 52, subSize: 26, bg: '#7f1d1d', accent: '#fecaca'
    });

    // Segregated waste station.
    const waste = new THREE.Group();
    waste.position.set(-5.7, 0, 3.2);
    this.group.add(waste);
    const bins = [
      { x: -0.45, c: 0xdc2626, label: 'BIOHAZARD' },
      { x: 0, c: 0xf59e0b, label: 'SHARPS' },
      { x: 0.45, c: 0x2563eb, label: 'CHEMICAL' }
    ];
    for (const b of bins) {
      const one = new THREE.Group();
      one.position.x = b.x;
      waste.add(one);
      const mat = new THREE.MeshStandardMaterial({ color: b.c, roughness: 0.62 });
      put(one, lathe([[0.0001, 0.015], [0.145, 0.015], [0.16, 0.045], [0.182, 0.5], [0.192, 0.52]], 32), mat, 0, 0, 0);
      put(one, lathe([[0.198, 0.515], [0.198, 0.545], [0.15, 0.58], [0.05, 0.6], [0.0001, 0.602]], 32), MAT.black, 0, 0, 0);
      box(one, 0.2, 0.09, 0.01, MAT.painted, 0, 0.36, 0.17, { noShadow: true });
      makeSign(one, b.label, '', 0, 0.36, 0.178, 0, 0.2, 0.08, {
        width: 320, height: 120, titleSize: 34, bg: '#111827', accent: '#ffffff'
      });
      addContactShadow(one, 0.55, 0.55, 0.004, 0.3);
      fuse(one);
    }

    // Safety rules poster.
    makeSign(this.group, 'LAB SAFETY RULES', 'PPE · ไม่รับประทานในแล็บ · ระบายอากาศ · แจ้งอุบัติเหตุทันที',
      6.94, 2.15, -0.3, -Math.PI / 2, 2.5, 1.0, {
        width: 768, height: 280, titleSize: 46, subSize: 24, bg: '#0f2c3d', accent: '#38bdf8'
      });
  }

  buildStorage() {
    // Wall-mounted supply cabinets and a small fridge.
    const fridge = new THREE.Group();
    fridge.position.set(-6.8, 0, -3.2);
    fridge.rotation.y = Math.PI / 2;
    this.group.add(fridge);
    // Lab fridge: freezer above, glass-fronted chiller below; the front is +Z
    box(fridge, 0.8, 1.84, 0.62, MAT.painted, 0, 0.94, 0);
    box(fridge, 0.78, 0.5, 0.05, MAT.front, 0, 1.57, 0.335);
    box(fridge, 0.78, 1.18, 0.05, MAT.front, 0, 0.71, 0.335);
    box(fridge, 0.6, 0.92, 0.012, MAT.black, 0, 0.74, 0.36);
    for (const y of [0.42, 0.68, 0.94]) box(fridge, 0.54, 0.012, 0.012, MAT.steel, 0, y, 0.368);
    const chilled = [MAT.red, MAT.blue, MAT.yellow, MAT.green, MAT.amber];
    for (let i = 0; i < 12; i++) {
      cyl(fridge, 0.024, 0.024, 0.1 + (i % 3) * 0.02, chilled[i % 5], -0.22 + (i % 4) * 0.145, 0.48 + Math.floor(i / 4) * 0.26 + (i % 3) * 0.01, 0.362, 14);
    }
    for (const [y, len] of [[1.5, 0.26], [1.0, 0.42]]) {
      cyl(fridge, 0.011, 0.011, len, MAT.steel, 0.34, y, 0.41, 14);
      for (const s of [-1, 1]) cyl(fridge, 0.007, 0.007, 0.05, MAT.steel, 0.34, y + s * len * 0.4, 0.385, 8, { rotX: Math.PI / 2 });
    }
    for (const x of [-0.33, 0.33]) cyl(fridge, 0.03, 0.03, 0.03, MAT.rubber, x, 0.015, 0.24, 14);
    const fridgeDisplay = new THREE.Mesh(new THREE.PlaneGeometry(0.3, 0.1), new THREE.MeshBasicMaterial({ map: makeDigitTexture('4.0°C', '#7dd3fc'), toneMapped: false }));
    fridgeDisplay.position.set(0, 1.7, 0.363);
    fridgeDisplay.userData.noShadow = true;
    fridge.add(fridgeDisplay);

    // Ceiling-hung emergency exit sign above the return door.
    box(this.group, 0.9, 0.03, 0.28, MAT.darkSteel, 0, 3.34, -6.36, { noShadow: true });
    makeSign(this.group, 'EXIT →', 'ทางออกฉุกเฉิน', 0, 3.2, -6.33, 0, 0.86, 0.28, {
      width: 512, height: 160, titleSize: 62, subSize: 24, bg: '#064e3b', accent: '#6ee7b7'
    });
  }

  buildReturnDoor() {
    const door = new THREE.Group();
    door.position.set(0, 1.35, -6.38);
    this.group.add(door);
    box(door, 1.5, 2.5, 0.06, MAT.darkSteel, 0, 0, 0);
    box(door, 1.34, 2.34, 0.02, MAT.painted, 0, 0, 0.04);
    box(door, 1.02, 1.5, 0.01, MAT.glass, 0, 0.2, 0.06, { noShadow: true });
    box(door, 0.04, 0.24, 0.05, MAT.steel, 0.55, -0.2, 0.08);
    makeSign(door, 'BACK TO CLASSROOM', 'กลับห้องเรียนเดิม (กดที่ประตู)', 0, -0.92, 0.06, 0, 1.36, 0.26, {
      width: 640, height: 120, titleSize: 36, subSize: 26, accent: '#38bdf8'
    });
    const hitbox = new THREE.Mesh(new THREE.PlaneGeometry(1.44, 2.42), new THREE.MeshBasicMaterial({ visible: false }));
    hitbox.position.z = 0.09;
    door.add(hitbox);
    this.register(hitbox, 'ประตู — กลับไปห้องเรียนเดิม', { isLabReturn: true, noShadow: true });
  }

  buildEntryButton() {
    const g = this.entryButton;
    g.position.set(5.1, 1.5, -7.42);
    box(g, 0.9, 0.62, 0.06, MAT.darkSteel, 0, 0, 0);
    for (const sx of [-0.43, 0.43]) for (const sy of [-0.29, 0.29]) cyl(g, 0.014, 0.014, 0.016, MAT.steel, sx, sy, 0.035, 14, { rotX: Math.PI / 2 });
    const face = new THREE.Mesh(new THREE.PlaneGeometry(0.82, 0.54), new THREE.MeshBasicMaterial({
      map: signTexture('ห้องแล็บวิจัย', 'กดเพื่อเข้า · หรือกด L', {
        width: 512, height: 240, titleSize: 46, subSize: 26, accent: '#22d3ee'
      }), toneMapped: false
    }));
    face.position.z = 0.04;
    face.userData.noShadow = true;
    g.add(face);
    const hitbox = new THREE.Mesh(new THREE.PlaneGeometry(0.94, 0.66), new THREE.MeshBasicMaterial({ visible: false }));
    hitbox.position.z = 0.06;
    hitbox.userData = { name: 'ประตูห้องปฏิบัติการวิจัย — กดเพื่อสลับห้อง', isLabEnter: true, noShadow: true };
    g.add(hitbox);
  }

  /* ---------------- small realism details ---------------- */

  buildFineDetails() {
    // Ceiling service spines above the islands: gas/vacuum drops and rails.
    for (const x of [-2.5, 2.5]) {
      box(this.group, 0.2, 0.16, 3.7, MAT.darkSteel, x, 3.28, 0.2, { noShadow: true });
      const outlets = [MAT.red, MAT.blue, MAT.yellow];
      [-1.1, 0.2, 1.5].forEach((z, i) => {
        cyl(this.group, 0.022, 0.022, 0.32, MAT.steel, x + 0.14, 3.06, z, 10, { noShadow: true });
        cyl(this.group, 0.04, 0.04, 0.05, outlets[i], x + 0.14, 2.88, z, 12, { noShadow: true });
      });
    }

    // Compressed gas cylinder, regulator and safety chain in the corner.
    const gas = new THREE.Group();
    gas.position.set(6.1, 0, -5.35);
    this.group.add(gas);
    put(gas, lathe([[0.0001, 0.05], [0.16, 0.05], [0.17, 0.09], [0.17, 1.12], [0.14, 1.22], [0.06, 1.29], [0.04, 1.3], [0.04, 1.34]], 36), MAT.green);
    cyl(gas, 0.04, 0.04, 0.08, MAT.amber, 0, 1.37, 0, 20);
    box(gas, 0.16, 0.05, 0.06, MAT.steel, 0.08, 1.37, 0);
    for (const gx of [0.09, 0.18]) {
      cyl(gas, 0.045, 0.045, 0.025, MAT.steel, gx, 1.42, 0.02, 24, { rotX: Math.PI / 2 });
      cyl(gas, 0.036, 0.036, 0.004, MAT.painted, gx, 1.42, 0.034, 24, { rotX: Math.PI / 2 });
    }
    put(gas, tube([[0.18, 1.37, 0], [0.3, 1.25, 0], [0.28, 0.7, 0.02], [0.33, 0.3, 0]], 0.012, 28, 8), MAT.black);
    cyl(gas, 0.13, 0.13, 0.025, MAT.steel, 0, 0.04, 0, 24);
    for (let i = 0; i < 3; i++) {
      cyl(gas, 0.01, 0.01, 0.62, MAT.steel, 0.19, 0.5 + i * 0.18, 0, 6, { noShadow: true });
    }
    makeSign(gas, 'N₂', 'Gas cylinder — secured', 0, 0.75, 0.172, 0, 0.24, 0.2, {
      width: 240, height: 180, titleSize: 92, subSize: 18, bg: '#14532d', accent: '#bbf7d0'
    });
    addContactShadow(gas, 0.7, 0.7, 0.004, 0.3);
    loose(fuse(gas), 'ถังแก๊สไนโตรเจน', 'ของจริงหนักราว 60 กก. และต้องล่ามโซ่ไว้เสมอ', { big: true });

    // Analogue wall clock.
    const clockTex = makeCanvasTexture(256, 256, (ctx, w, h) => {
      ctx.fillStyle = '#f8fafc';
      ctx.beginPath(); ctx.arc(w / 2, h / 2, 122, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = '#334155'; ctx.lineWidth = 8; ctx.stroke();
      ctx.fillStyle = '#334155';
      for (let i = 0; i < 12; i++) {
        const a = (i / 12) * Math.PI * 2;
        ctx.beginPath();
        ctx.arc(w / 2 + Math.sin(a) * 102, h / 2 - Math.cos(a) * 102, i % 3 === 0 ? 7 : 4, 0, Math.PI * 2);
        ctx.fill();
      }
    });
    this.clock = wallClock(0.22, clockTex);
    this.clock.position.set(-5.3, 2.95, -6.45);
    this.group.add(this.clock);

    // Environmental readout by the door.
    const env = new THREE.Mesh(new THREE.PlaneGeometry(0.75, 0.28), new THREE.MeshBasicMaterial({
      map: makeDigitTexture('23.4°C', '#a7f3d0'), toneMapped: false
    }));
    env.position.set(1.5, 2.35, -6.42);
    env.userData.noShadow = true;
    this.group.add(env);

    // Lab coats on hooks beside the entrance.
    const coats = new THREE.Group();
    coats.position.set(2.3, 1.9, -6.36);
    this.group.add(coats);
    for (const cx0 of [-0.24, 0.24]) {
      cyl(coats, 0.012, 0.012, 0.08, MAT.steel, cx0, 0, 0.03, 8, { rotX: Math.PI / 2, noShadow: true });
      const cx = 0;
      const worn = new THREE.Group();
      worn.position.x = cx0;
      coats.add(worn);
      const coat = put(worn, lathe([[0.19, -0.72], [0.14, -0.42], [0.155, -0.15], [0.13, -0.08], [0.04, -0.03], [0.02, 0]], 28), MAT.painted, cx, 0, 0.08);
      coat.scale.z = 0.4;
      coat.userData.noShadow = true;
      for (const side of [-1, 1]) {
        put(worn, tube([[cx + side * 0.1, -0.1, 0.08], [cx + side * 0.18, -0.3, 0.09], [cx + side * 0.18, -0.55, 0.09]], 0.035, 16, 12), MAT.painted);
        box(worn, 0.028, 0.3, 0.012, MAT.cabinet, cx + side * 0.035, -0.24, 0.142, { rotZ: side * 0.22, noShadow: true });
      }
      loose(worn, 'เสื้อกาวน์', 'ติดกระดุมให้ครบก่อนเริ่มทำงานกับสารเคมี', { wall: true });
    }

    // Teaching poster on the right wall.
    const posterTex = makeCanvasTexture(512, 700, (ctx, w, h) => {
      ctx.fillStyle = '#f8fafc'; ctx.fillRect(0, 0, w, h);
      ctx.fillStyle = '#0f2c3d'; ctx.fillRect(0, 0, w, 90);
      ctx.fillStyle = '#e0f2fe'; ctx.font = 'bold 42px sans-serif';
      ctx.fillText('DNA → PROTEIN', 24, 58);
      ctx.strokeStyle = '#0ea5e9'; ctx.lineWidth = 7;
      for (let y = 150; y < 600; y += 28) {
        const a = (y - 150) * 0.045;
        ctx.beginPath();
        ctx.moveTo(190 + Math.sin(a) * 90, y);
        ctx.lineTo(322 - Math.sin(a) * 90, y);
        ctx.stroke();
        ctx.fillStyle = y % 56 === 0 ? '#f472b6' : '#22d3ee';
        ctx.beginPath(); ctx.arc(190 + Math.sin(a) * 90, y, 10, 0, Math.PI * 2); ctx.fill();
        ctx.fillStyle = '#a78bfa';
        ctx.beginPath(); ctx.arc(322 - Math.sin(a) * 90, y, 10, 0, Math.PI * 2); ctx.fill();
      }
      ctx.fillStyle = '#334155'; ctx.font = '26px sans-serif';
      ctx.fillText('Transcription · Translation', 60, 655);
    });
    const poster = framedPoster(posterTex, 0.9, 1.24);
    poster.position.set(6.995, 2.0, 3.2);
    poster.rotation.y = -Math.PI / 2;
    this.group.add(poster);

    // Analytical balance with draft shield on the second island.
    const scale = new THREE.Group();
    scale.position.set(-0.7, 0.96, -0.35);
    this.benchB.add(scale);
    box(scale, 0.34, 0.16, 0.34, MAT.painted, 0, 0.08, 0);
    box(scale, 0.26, 0.02, 0.26, MAT.steel, 0, 0.17, 0);
    box(scale, 0.3, 0.24, 0.3, MAT.glass, 0, 0.3, 0, { noShadow: true });
    box(scale, 0.3, 0.02, 0.3, MAT.steel, 0, 0.43, 0, { noShadow: true });
    const scaleDisp = new THREE.Mesh(new THREE.PlaneGeometry(0.2, 0.06), new THREE.MeshBasicMaterial({
      map: makeDigitTexture('0.012g', '#facc15'), toneMapped: false
    }));
    scaleDisp.position.set(0, 0.1, 0.175);
    scaleDisp.userData.noShadow = true;
    scale.add(scaleDisp);
    loose(scale, 'เครื่องชั่งละเอียด', 'ชั่งได้ละเอียด 0.001 กรัม ปิดฝากันลมก่อนอ่านค่า');
  }

  /* ---------------- interaction & lifecycle ---------------- */

  handleClick(obj, app) {
    const d = obj?.userData;
    if (!d) return false;

    if (d.isLabEnter) {
      sound.playClick();
      app.switchRoom('lab');
      return true;
    }
    if (d.isLabReturn) {
      sound.playClick();
      app.switchRoom('classroom');
      return true;
    }
    if (!this.group.visible) return false;

    sound.playClick();
    if (d.isLabFumeHood) {
      this.sashOpen = !this.sashOpen;
      app.updateGuidanceBanner(this.sashOpen
        ? ':wind: เปิดกระจกตู้ดูดควันแล้ว — ทำงานภายในตู้ได้อย่างปลอดภัย'
        : ':wind: ปิดกระจกตู้ดูดควันแล้ว');
      return true;
    }
    if (d.isLabCentrifuge) {
      this.spinSpeed = this.spinSpeed > 0.1 ? 0 : 42;
      app.updateGuidanceBanner(this.spinSpeed > 0.1
        ? ':refresh: เครื่องปั่นเหวี่ยงกำลังทำงาน (12,000 rpm) — รอให้หยุดก่อนเปิดฝา'
        : ':refresh: เครื่องปั่นเหวี่ยงหยุดแล้ว');
      return true;
    }
    if (d.isLabMonitor) {
      const idx = Math.min(Math.max(d.monitorIndex || 0, 0), this.monitorCanvases.length - 1);
      this.graphIndex = (this.graphIndex + 1) % 12;
      this.drawMonitor(idx);
      app.updateGuidanceBanner(':chart: จอ instrument แสดงผลการวัดแบบเรียลไทม์');
      return true;
    }
    if (d.isLabSafety || d.isLabIncubator) {
      const messages = {
        isLabSafety: ':shield: อุปกรณ์ความปลอดภัยพร้อมใช้งาน — สวม PPE และทราบตำแหน่งล้างตาก่อนทำงาน',
        isLabIncubator: ':thermometer: ตู้ฟักไข่ควบคุมอุณหภูมิ 37°C และ CO₂ 5% สำหรับเพาะเลี้ยงเซลล์'
      };
      app.updateGuidanceBanner(messages[d.isLabSafety ? 'isLabSafety' : 'isLabIncubator']);
      return true;
    }
    return false;
  }

  update(time, delta) {
    if (!this.group.visible) return;
    this.shafts.userData.tick(time);
    const hands = this.clock?.userData.hands;
    if (hands) {
      const now = new Date();
      const min = now.getMinutes() + now.getSeconds() / 60;
      hands[0].rotation.z = -((now.getHours() % 12) + min / 60) * (Math.PI / 6);
      hands[1].rotation.z = -min * (Math.PI / 30);
      hands[2].rotation.z = -now.getSeconds() * (Math.PI / 30);
    }
    const dt = Math.min(delta || 0.016, 0.05);
    if (this.spinSpeed > 0) {
      this.rotor.rotation.y += this.spinSpeed * dt;
      this.spinSpeed = Math.max(0, this.spinSpeed - dt * 1.6);
    }
    if (this.sash) {
      const targetY = this.sashOpen ? 2.62 : 1.65;
      this.sash.position.y += (targetY - this.sash.position.y) * Math.min(1, dt * 4);
    }
    this.graphClock += dt;
    if (this.graphClock > 2.4 && this.spinSpeed > 0) {
      this.graphClock = 0;
      this.graphIndex = (this.graphIndex + 1) % 12;
      for (let i = 0; i < this.monitorCanvases.length; i++) this.drawMonitor(i);
    }
  }

  setVisible(visible) {
    this.group.visible = visible;
    // The door into the new room belongs to the old room.
    this.entryButton.visible = !visible && !!this.classroomActive;
  }

  setClassroomActive(active) {
    this.classroomActive = active;
    this.entryButton.visible = active && !this.group.visible;
  }

  setShadowMapSize(size) {
    const shadow = this.sunLight?.shadow;
    if (!shadow || shadow.mapSize.x === size) return;
    shadow.mapSize.set(size, size);
    if (shadow.map) {
      shadow.map.dispose();
      shadow.map = null;
    }
  }
}

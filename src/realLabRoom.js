import * as THREE from 'three';
import { signBoard } from './models/signs.js';
import { compact } from './models/compact.js';
import { addContactShadow, lampHalos, sunShutters } from './visualRealism.js';
import { sound } from './audio.js';
import { put, rbox, lathe, tube } from './models/kit.js';
import { beaker, testTube, tubeRack, pipette, reagentBottle, reagentName } from './models/vessels.js';
import { fuse, loose, laptop, labNotebook, framedPoster } from './models/props.js';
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
  floor: new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.95, metalness: 0, aoMapIntensity: 0.7 }),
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

/** A sign board fixed to something; `rotY` turns its face. */
function addSign(parent, w, h, sign, x, y, z, rotY = 0) {
  const board = signBoard(w, h, sign);
  board.position.set(x, y, z);
  board.rotation.y = rotY;
  parent.add(board);
  return board;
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
    this.stockCounter();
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
    MAT.floor.roughnessMap = null; // no polished patches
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
    ceiling.position.y = 3.596; // a hair below the wall tops, so no light shows through the joint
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
      wall.position.set(w.x * 0.9995, 1.8, w.z * 0.9995); // overlapping at the corners
      wall.rotation.y = w.rotY;
      this.group.add(wall);
      if (wall.userData.blocksSun) sunShutters([wall]);
    }
    sunShutters([ceiling]);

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
    sun.shadow.camera.right = 12;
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
  }

  /** What lights the room, for roomLight.js. */
  lightPlan() {
    return {
      box: new THREE.Box3(new THREE.Vector3(-7, 0, -6.5), new THREE.Vector3(7, 3.6, 6.5)),
      lamps: {
        at: [-4.7, 0, 4.7].flatMap(x => [-4.2, 0, 4.2].map(z => [x, 3.5, z])),
        size: [1.36, 0.52], color: 0xfff9f1, glow: 16
      },
      windows: { at: [-3.7, 3.7].map(x => [x, 2.12, -6.5]), size: [2.8, 1.5], facing: [0, 0, 1] },
      sky: { color: new THREE.Color(3.6, 4.0, 4.5), ground: new THREE.Color(1.3, 1.4, 1.0), reference: 2 }
    };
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
    addSign(this.group, 3.3, 0.46, { title: 'ห้องปฏิบัติการวิจัยชีววิทยา', sub: 'Biology Research Laboratory', icon: 'microscope', tone: 'navy', screws: true }, 0, 3.2, -6.425);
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
      addSign(bench, 0.62, 0.13, { title: options.title, sub: options.tag, icon: 'flask', tone: 'navy', depth: 0.006 }, 0.05, 0.72, 0.565);
    }

    // Under-bench storage cupboards on one side.
    for (const cx of [-1.05, 0.05, 1.15]) {
      box(bench, 1.0, 0.6, 0.55, MAT.cabinet, cx, 0.5, 0.22);
      cupboardFront(bench, cx, 0.5, 0.495, 0.98, 0.58, 1);
      cupboardFront(bench, cx, 0.5, -0.055, 0.98, 0.58, -1);
      box(bench, 0.9, 0.02, 0.48, MAT.darkSteel, cx, 0.2, 0.22);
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
    const stand = place(loose(fuse(tubeRack(0.4, 0x475569)), 'แท่นวางปิเปตต์', 'เก็บปิเปตต์ตั้งตรงเสมอ'), -1.25, 0.961, 0.1);
    [0x2563eb, 0x16a34a, 0x2563eb, 0x16a34a].forEach((color, i) => {
      const p = loose(fuse(pipette(color)), 'ปิเปตต์', 'ใช้ดูดและหยดของเหลวปริมาณน้อย', { holder: stand, rest: [0, 0, Math.PI / 2] });
      p.position.set(-0.12 + i * 0.08, 0.018, -0.03);
      stand.add(p);
    });
    const rack = place(loose(fuse(tubeRack(0.54)), 'ที่ตั้งหลอดทดลอง', 'วางหลอดในช่องเรียงตามหมายเลขตัวอย่าง'), -1.25, 0.961, 0.4);
    for (let i = 0; i < 6; i++) {
      const t = loose(fuse(testTube([0x38bdf8, 0xf0a928][i % 2], 0x334155, 0.15, 0.02)), `หลอดทดลองที่ ${i + 1}`, i % 2 ? 'ตัวอย่างหยดไอโอดีน' : 'ตัวอย่างผสมเบเนดิกต์', { holder: rack, rest: [0, 0, Math.PI / 2], glass: true });
      t.position.set(-0.21 + i * 0.083, 0.018, -0.03);
      rack.add(t);
    }

    place(loose(labNotebook(), 'สมุดบันทึกแล็บ', 'ลงวันที่และหน่วยทุกครั้งที่จดค่า', { flat: true }), -0.78, 0.961, 0.2).rotation.y = 0.12;
  }

  /** General equipment stands on the counter along the back wall. It faces the room. */
  stockCounter() {
    const place = (model, x) => {
      model.position.set(x, 0.9585, 5.92);
      model.rotation.y = Math.PI;
      this.group.add(model);
      return model;
    };

    // Erlenmeyer flask and beakers
    const flask = new THREE.Group();
    put(flask, lathe([[0.0001, 0.003], [0.11, 0.004], [0.124, 0.012], [0.125, 0.022], [0.05, 0.155], [0.037, 0.178], [0.034, 0.225], [0.042, 0.232]], 44), MAT.glass);
    put(flask, lathe([[0.0001, 0.008], [0.108, 0.01], [0.116, 0.024], [0.084, 0.082], [0.0001, 0.082]], 40), MAT.liquid);
    place(loose(flask, 'ขวดรูปชมพู่', 'ก้นกว้างคอแคบ แกว่งผสมสารได้โดยไม่กระเด็น', { glass: true }), -0.35);
    [0x4fc3f7, 0xf0a928, 0x4fc3f7].forEach((color, i) => place(loose(beaker(0.065, 0.14, { liquid: color, fill: 0.45 }), 'บีกเกอร์', 'ใช้ผสมและอุ่นสาร ไม่ใช้วัดปริมาตรละเอียด', { glass: true }), -0.62 - i * 0.17));

    // Compact benchtop microscope
    {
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
      place(loose(fuse(mic), 'กล้องจุลทรรศน์สำรอง', 'ถือสองมือเสมอ: มือหนึ่งจับแขนกล้อง อีกมือรองฐาน'), -1.45);
    }

    // Laptop with a live-looking screen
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
      }, 1.25), 'โน้ตบุ๊กแล็บ', 'กำลังวิเคราะห์ค่าดูดกลืนแสงของตัวอย่าง'), 1.5);
  }

  buildIslandBenches() {
    this.benchA = this.createIslandBench(-2.5, 0.2, { title: 'สืบคดีด้วย DNA', tag: 'DNA Fingerprinting' });
    this.benchB = this.createIslandBench(2.5, 0.2, { title: 'เอนไซม์กับอุณหภูมิ', tag: 'Enzyme & Temperature' });
  }

  /** Dedicated perimeter sink bench — separate from the two island benches. */
  buildSinkBench() {
    const sinkBench = new THREE.Group();
    sinkBench.position.set(-6.49, 0, -0.5); // against the wall
    this.group.add(sinkBench);

    // Worktop and its steel edge, both cut out for the basin
    const slab = (halfX, halfZ, thick, material, y) => {
      const shape = new THREE.Shape();
      shape.moveTo(-halfX, -halfZ);
      shape.lineTo(halfX, -halfZ);
      shape.lineTo(halfX, halfZ);
      shape.lineTo(-halfX, halfZ);
      const hole = new THREE.Path();
      hole.moveTo(-0.23, -0.5);
      hole.lineTo(-0.23, 0.2);
      hole.lineTo(0.31, 0.2);
      hole.lineTo(0.31, -0.5);
      shape.holes.push(hole);
      put(sinkBench, new THREE.ExtrudeGeometry(shape, { depth: thick, bevelEnabled: false }), material, 0, y, 0).rotation.x = -Math.PI / 2;
    };
    slab(0.475, 1.8, 0.075, MAT.epoxy, 0.8825);
    slab(0.5, 1.83, 0.028, MAT.steel, 0.855);

    // Closed cupboards underneath
    box(sinkBench, 0.78, 0.7, 3.3, MAT.cabinet, -0.02, 0.48, 0);
    const fronts = new THREE.Group();
    fronts.rotation.y = Math.PI / 2;
    sinkBench.add(fronts);
    for (let i = 0; i < 4; i++) cupboardFront(fronts, -1.2375 + i * 0.825, 0.48, 0.37, 0.81, 0.68, 1);
    box(sinkBench, 0.68, 0.13, 3.2, MAT.cove, -0.05, 0.065, 0);

    // Stainless basin let into the worktop, with a rim, a drain and a gooseneck tap
    box(sinkBench, 0.54, 0.008, 0.7, MAT.steel, 0.04, 0.84, 0.15);
    for (const side of [-1, 1]) {
      box(sinkBench, 0.54, 0.12, 0.008, MAT.steel, 0.04, 0.9, 0.15 + side * 0.346);
      box(sinkBench, 0.008, 0.12, 0.7, MAT.steel, 0.04 + side * 0.266, 0.9, 0.15);
      put(sinkBench, rbox(0.6, 0.01, 0.035, 0.004), MAT.steel, 0.04, 0.961, 0.15 + side * 0.355);
      put(sinkBench, rbox(0.035, 0.01, 0.745, 0.004), MAT.steel, 0.04 + side * 0.2725, 0.961, 0.15);
    }
    cyl(sinkBench, 0.036, 0.036, 0.004, MAT.darkSteel, 0.04, 0.8455, 0.15, 24);
    cyl(sinkBench, 0.022, 0.022, 0.003, MAT.black, 0.04, 0.8485, 0.15, 20);
    const tap = faucet({ lever: false, insert: false }); // wellness.js adds the working lever, soap and towel
    tap.scale.setScalar(1.5);
    tap.position.set(-0.34, 0.956, 0.15);
    tap.rotation.y = Math.PI / 2;
    sinkBench.add(tap);

    // A drying rack with clean glassware.
    const near = (model, x, y, z) => {
      model.position.set(x, y, z);
      model.rotation.y = Math.PI / 2;
      sinkBench.add(model);
    };
    put(sinkBench, rbox(0.4, 0.01, 0.6, 0.004), MAT.steel, 0.1, 0.9625, 1.2);
    for (const side of [-1, 1]) {
      put(sinkBench, rbox(0.4, 0.022, 0.01, 0.004), MAT.steel, 0.1, 0.968, 1.2 + side * 0.295);
      put(sinkBench, rbox(0.01, 0.022, 0.6, 0.004), MAT.steel, 0.1 + side * 0.195, 0.968, 1.2);
    }
    for (let i = 0; i < 5; i++) {
      const upside = beaker(0.036, 0.11);
      upside.rotation.x = Math.PI;
      upside.position.y = 0.111;
      const glassware = new THREE.Group();
      glassware.add(upside);
      near(loose(glassware, 'บีกเกอร์ที่ล้างแล้ว', 'คว่ำให้แห้งก่อนเก็บเข้าตู้', { glass: true }), 0.1, 0.9685, 0.99 + i * 0.105);
    }

    addSign(sinkBench, 0.62, 0.13, { title: 'อ่างล้างและเตรียมสาร', sub: 'Sink Bench', icon: 'drop', tone: 'blue', depth: 0.006 }, -0.485, 1.72, 0.15, Math.PI / 2);
    addContactShadow(sinkBench, 1.2, 3.9, 0.005, 0.34);
    this.sinkBench = sinkBench;
  }

  /* ---------------- back wall: counter, hood, instruments ---------------- */

  buildBackCounter() {
    const counter = new THREE.Group();
    counter.position.set(0, 0, 6.07);
    this.group.add(counter);
    // In stretches between the machines that stand on the floor
    for (const [from, to, units] of [[-6.97, -5.95, 1], [-4.25, -3.0, 1], [-2.0, 3.2, 3], [5.8, 6.97, 1]]) {
      const [w, cx] = [to - from, (from + to) / 2];
      box(counter, w, 0.075, 0.82, MAT.epoxy, cx, 0.92, 0);
      box(counter, w, 0.03, 0.84, MAT.steel, cx, 0.868, 0);
      box(counter, w - 0.02, 0.7, 0.7, MAT.cabinet, cx, 0.5, 0.05);
      box(counter, w - 0.02, 0.14, 0.62, MAT.cove, cx, 0.07, 0.08);
      const unit = (w - 0.03) / units;
      for (let i = 0; i < units; i++) cupboardFront(counter, cx + (i - (units - 1) / 2) * unit, 0.5, -0.3, unit, 0.68, -1);
    }
    addContactShadow(counter, 14, 1.2, 0.005, 0.32);

    // Reagent shelf with a colourful row of bottles.
    const shelf = new THREE.Group();
    shelf.position.set(0.6, 1.95, 6.28);
    this.group.add(shelf);
    for (const sy of [0, 0.52]) {
      box(shelf, 5, 0.03, 0.38, MAT.glass, 0, sy, 0, { noShadow: true });
      box(shelf, 5, 0.034, 0.012, MAT.steel, 0, sy, -0.196, { noShadow: true });
    }
    for (const sx of [-2.5, 0, 2.5]) box(shelf, 0.03, 0.62, 0.4, MAT.steel, sx, 0.28, 0);
    const colours = [0x7dd3fc, 0xfca5a5, 0xfde68a, 0x86efac, 0xc4b5fd, 0xfdba74, 0x67e8f9];
    for (let row = 0; row < 2; row++) {
      for (let i = 0; i < 8; i++) {
        const n = i + row * 3;
        const bottle = fuse(reagentBottle(colours[i % colours.length], 0.19 + ((i + row) % 3) * 0.025, 0x1f2933, n, true));
        const [name, thai] = reagentName(n);
        loose(bottle, `ขวด ${name}`, `${thai} — อ่านฉลากก่อนใช้ทุกครั้ง`, { glass: true });
        bottle.rotation.y = Math.PI;
        bottle.scale.set(1.45, 1, 1.45);
        bottle.position.set(-2.18 + i * 0.6 + (i > 3 ? 0.16 : 0), row === 0 ? 0.0155 : 0.5355, 0);
        shelf.add(bottle);
      }
    }
    addSign(shelf, 1.7, 0.32, { title: 'ชั้นเก็บสารเคมี', sub: 'Reagents · อ่านฉลากก่อนใช้ทุกครั้ง', icon: 'flask', tone: 'teal', screws: true }, 0, 1.02, -0.02, Math.PI);
  }

  buildFumeHood() {
    const hood = new THREE.Group();
    hood.position.set(4.5, 0, 6.0);
    // Front of the hood is -Z, i.e. facing the room centre.
    this.group.add(hood);

    box(hood, 2.4, 0.08, 0.92, MAT.epoxy, 0, 0.95, 0);
    box(hood, 2.5, 2.5, 0.08, MAT.painted, 0, 2.25, 0.44);
    box(hood, 0.1, 1.55, 0.92, MAT.painted, -1.2, 1.78, 0);
    box(hood, 0.1, 1.55, 0.92, MAT.painted, 1.2, 1.78, 0);
    box(hood, 2.5, 0.16, 0.92, MAT.painted, 0, 2.58, 0);
    box(hood, 2.4, 0.78, 0.84, MAT.cabinet, 0, 0.52, 0.02);
    box(hood, 2.36, 0.13, 0.76, MAT.cove, 0, 0.065, 0.04);
    for (const px of [-0.6, 0.6]) cupboardFront(hood, px, 0.52, -0.4, 1.19, 0.76, -1);

    // Interior work surface, cup sink and service outlets.
    box(hood, 2.2, 0.02, 0.75, MAT.steel, 0, 1.0, 0.05);
    for (const s of [-1, 1]) {
      box(hood, 0.4, 0.02, 0.016, MAT.steel, -0.7, 1.018, 0.1 + s * 0.13);
      box(hood, 0.016, 0.02, 0.276, MAT.steel, -0.7 + s * 0.192, 1.018, 0.1);
    }
    box(hood, 0.37, 0.004, 0.25, MAT.darkSteel, -0.7, 1.011, 0.1);
    for (let i = 0; i < 4; i++) {
      cyl(hood, 0.026, 0.026, 0.035, [MAT.red, MAT.blue, MAT.yellow, MAT.green][i], 0.45 + i * 0.18, 1.15, 0.385, 16, { rotX: Math.PI / 2 });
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
    cyl(hood, 0.19, 0.19, 0.96, MAT.darkSteel, 0, 3.12, 0.2, 24);
    box(hood, 0.5, 0.06, 0.5, MAT.steel, 0, 3.565, 0.2);
    addSign(hood, 1.7, 0.3, { title: 'ตู้ดูดควัน 04', sub: 'Fume Hood · เปิดไฟและพัดลมก่อนใช้', icon: 'wind', tone: 'amber' }, 0, 2.82, -0.5, Math.PI);
    addContactShadow(hood, 2.7, 1.2, 0.005, 0.35);
  }

  buildBiosafetyCabinet() {
    const cab = new THREE.Group();
    cab.position.set(-5.1, 0, 6.05);
    this.group.add(cab);
    box(cab, 1.5, 0.7, 0.78, MAT.cabinet, 0, 0.47, 0);
    box(cab, 1.44, 0.13, 0.7, MAT.cove, 0, 0.065, 0.02);
    cupboardFront(cab, 0, 0.47, -0.39, 1.48, 0.68, -1);
    box(cab, 1.4, 1.02, 0.03, MAT.painted, 0, 1.39, 0.4);
    for (let i = 0; i < 9; i++) box(cab, 1.2, 0.004, 0.012, MAT.darkSteel, 0, 0.882, -0.36 + i * 0.022, { noShadow: true });
    box(cab, 1.6, 0.08, 0.85, MAT.steel, 0, 0.84, 0);
    for (const px of [-0.72, 0.72]) box(cab, 0.06, 1.0, 0.85, MAT.painted, px, 1.4, 0);
    box(cab, 1.5, 0.1, 0.85, MAT.painted, 0, 1.95, 0);
    const glass = new THREE.Mesh(new THREE.PlaneGeometry(1.34, 0.92), MAT.glass);
    glass.position.set(0, 1.42, -0.44);
    glass.userData.noShadow = true;
    cab.add(glass);
    box(cab, 1.4, 0.04, 0.06, MAT.led, 0, 1.86, -0.4, { noShadow: true });
    addSign(cab, 1.4, 0.26, { title: 'ตู้ความปลอดภัยทางชีวภาพ', sub: 'Biosafety Cabinet · Class II', icon: 'microbe', tone: 'red' }, 0, 2.14, -0.44, Math.PI);
    addContactShadow(cab, 1.8, 1.1, 0.005, 0.3);
  }

  buildIncubator() {
    const inc = new THREE.Group();
    inc.position.set(-2.5, 0, 6.1);
    this.group.add(inc);
    box(inc, 0.92, 1.9, 0.76, MAT.painted, 0, 0.95, 0);
    // Door with a window; dishes and flasks of culture stand behind it
    for (const s of [-1, 1]) {
      box(inc, 0.1, 1.5, 0.05, MAT.front, s * 0.39, 0.85, -0.405);
      box(inc, 0.68, 0.14, 0.05, MAT.front, 0, 0.85 + s * 0.68, -0.405);
    }
    box(inc, 0.68, 1.22, 0.004, MAT.darkSteel, 0, 0.85, -0.382, { noShadow: true });
    for (let i = 0; i < 3; i++) {
      const y = 0.36 + i * 0.36;
      box(inc, 0.66, 0.012, 0.03, MAT.steel, 0, y, -0.397, { noShadow: true });
      for (let k = 0; k < 5; k++) box(inc, 0.095, 0.018, 0.016, i % 2 ? MAT.amber : MAT.painted, -0.25 + k * 0.125, y + 0.016 + 0.0, -0.394, { noShadow: true });
      for (let k = 0; k < 5; k++) if ((k + i) % 2) box(inc, 0.095, 0.018, 0.016, i % 2 ? MAT.amber : MAT.painted, -0.25 + k * 0.125, y + 0.037, -0.394, { noShadow: true });
    }
    box(inc, 0.7, 1.24, 0.004, MAT.glass, 0, 0.85, -0.42, { noShadow: true });
    cyl(inc, 0.011, 0.011, 0.5, MAT.steel, 0.39, 0.95, -0.47, 14);
    for (const s of [-1, 1]) cyl(inc, 0.007, 0.007, 0.05, MAT.steel, 0.39, 0.95 + s * 0.2, -0.45, 8, { rotX: Math.PI / 2 });
    box(inc, 0.5, 0.15, 0.02, MAT.black, 0, 1.75, -0.388, { noShadow: true });
    const display = new THREE.Mesh(new THREE.PlaneGeometry(0.36, 0.1), new THREE.MeshBasicMaterial({ map: makeDigitTexture('37.0°C', '#4ade80'), toneMapped: false }));
    display.position.set(0, 1.75, -0.4);
    display.rotation.y = Math.PI;
    display.userData.noShadow = true;
    inc.add(display);
    // Invisible door hitbox: easy to target with a VR laser pointer.
    const door = new THREE.Mesh(new THREE.PlaneGeometry(0.86, 1.75), new THREE.MeshBasicMaterial({ visible: false }));
    door.position.set(-2.5, 0.98, 5.58);
    door.rotation.y = Math.PI;
    this.group.add(door);
    this.register(door, 'ตู้ฟักไข่ Incubator — 37°C, 5% CO₂', { isLabIncubator: true, noShadow: true });
    addContactShadow(inc, 1.2, 1.0, 0.005, 0.3);
  }

  buildCentrifuge() {
    const cen = new THREE.Group();
    cen.position.set(0.4, 0, 6.02);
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
    this.lid.position.set(0, 1.405, 0);
    cen.add(this.lid);
    // Clear dome closed over the rotor
    const dome = put(this.lid, lathe([[0.312, 0], [0.306, 0.05], [0.27, 0.105], [0.19, 0.145], [0.09, 0.16], [0.0001, 0.163]], 48), MAT.glass);
    dome.castShadow = false;
    dome.userData.noShadow = true;
    put(this.lid, new THREE.TorusGeometry(0.313, 0.012, 10, 48), MAT.steel).rotation.x = Math.PI / 2;
    cyl(this.lid, 0.022, 0.028, 0.026, MAT.black, 0, 0.172, 0, 20);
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
    // Shower: a pipe up the wall and out over the head, with a pull handle
    put(eye, tube([[0, 1.45, 0.02], [0, 2.4, -0.05], [0, 2.85, -0.05], [0, 2.97, 0.06], [0, 2.98, 0.4], [0, 2.94, 0.5], [0, 2.84, 0.52]], 0.022, 60, 14), MAT.steel);
    put(eye, lathe([[0.024, 0.06], [0.05, 0.05], [0.15, 0.012], [0.155, 0], [0.0001, 0]], 36), MAT.steel, 0, 2.79, 0.52);
    cyl(eye, 0.005, 0.005, 0.72, MAT.steel, 0.1, 2.61, 0.3, 8);
    box(eye, 0.12, 0.014, 0.014, MAT.steel, 0.05, 2.97, 0.3);
    put(eye, new THREE.TorusGeometry(0.055, 0.009, 8, 3), MAT.red, 0.1, 2.21, 0.3).rotation.z = Math.PI / 2;
    addSign(eye, 0.72, 0.22, { title: 'ที่ล้างตาและฝักบัวฉุกเฉิน', sub: 'Eyewash & Shower', icon: 'eye', tone: 'green', solid: true }, 0.52, 1.68, -0.1);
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
    addSign(fire, 0.24, 0.32, { title: 'ถังดับเพลิง', sub: 'Fire Extinguisher', icon: 'extinguisher', tone: 'red', solid: true }, 0, 1.86, -0.165);

    // Safety rules poster.
    addSign(this.group, 2.5, 0.96, {
      title: 'กฎความปลอดภัยในห้องแล็บ', sub: 'Laboratory Safety Rules', tone: 'blue', screws: true,
      rules: [
        ['goggles', 'สวมอุปกรณ์ป้องกัน', 'แว่น ถุงมือ เสื้อกาวน์'],
        ['nofood', 'ห้ามกินและดื่ม', 'ทุกพื้นที่ในห้อง'],
        ['wind', 'ระบายอากาศ', 'ใช้สารระเหยในตู้ดูดควัน'],
        ['warn', 'แจ้งอุบัติเหตุทันที', 'บอกอาจารย์ทุกครั้ง']
      ]
    }, 6.98, 2.1, -0.95, -Math.PI / 2);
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
    box(this.group, 0.7, 0.025, 0.2, MAT.darkSteel, 0, 2.875, -6.36, { noShadow: true });
    addSign(this.group, 0.66, 0.2, { title: 'ทางออก', sub: 'EXIT', icon: 'door', tone: 'green', solid: true, depth: 0.03 }, 0, 2.762, -6.33);
  }

  buildReturnDoor() {
    const door = new THREE.Group();
    door.position.set(0, 1.35, -6.38);
    this.group.add(door);
    box(door, 1.5, 2.5, 0.06, MAT.darkSteel, 0, 0, 0);
    box(door, 1.34, 2.34, 0.02, MAT.painted, 0, 0, 0.04);
    box(door, 1.02, 1.5, 0.01, MAT.glass, 0, 0.2, 0.06, { noShadow: true });
    box(door, 0.04, 0.24, 0.05, MAT.steel, 0.55, -0.2, 0.08);
    addSign(door, 1.16, 0.24, { title: 'กลับห้องเรียน', sub: 'คลิกที่ประตู หรือกด L', icon: 'back', tone: 'teal', depth: 0.006 }, 0, -0.9, 0.062);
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
    addSign(g, 0.82, 0.54, { title: 'ห้องแล็บวิจัย', sub: 'คลิกเพื่อเข้า หรือกด L', icon: 'flask', tone: 'teal', depth: 0.008 }, 0, 0, 0.04);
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
    addSign(gas, 0.2, 0.2, { title: 'N₂ ไนโตรเจน', sub: 'ล่ามโซ่ไว้เสมอ', icon: 'warn', tone: 'green', depth: 0.004 }, 0, 0.75, 0.178);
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

    // Analytical balance with draft shield.
    const scale = new THREE.Group();
    scale.position.set(2.45, 0.9585, 6.02);
    scale.rotation.y = Math.PI;
    this.group.add(scale);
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

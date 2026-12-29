import * as THREE from 'three';
import { drawLabel } from './icons.js';
import { sound } from './audio.js';
import { fx } from './effects.js';
import { isBlocked } from './collision.js';
import { mat, chrome, steel, darkSteel, put, rbox, cylinder, sphere, tube, glassMat } from './models/kit.js';

/**
 * Where the animal specimens are fetched from: a frog tank on a cabinet (catch
 * the frog by hand) and a specimen fridge holding the pig lungs. Both stand
 * against the wall opposite the windows and feed the same carry-and-place flow as the supply
 * bench.
 */

const FROG_AT = new THREE.Vector3(7.25, 0, 0.1);
const FRIDGE_AT = new THREE.Vector3(7.21, 0, -1.4);
const HOP_SPOTS = [[-0.24, 0.08], [0.02, -0.06], [0.24, 0.07], [-0.08, 0.1], [0.18, -0.08], [-0.22, -0.07]];
const TOP = 0.86; // cabinet top, where the tank floor sits
const CATCH_CHANCE = 0.4;
const ESCAPE_CHANCE = 0.3; // of a missed grab sending it clean out of the tank
const RANGE = 2.6; // m from the tank that a loose frog stays within, so it can be found

/** A small live frog, facing +z. */
export function liveFrog() {
  const g = new THREE.Group();
  const skin = mat(0x4d8a34, 0.35);
  const belly = mat(0xd9d79a, 0.45);
  put(g, sphere(1, 20, 14), skin, 0, 0.042, -0.01).scale.set(0.05, 0.035, 0.068);
  put(g, sphere(1, 16, 10), belly, 0, 0.028, 0.008).scale.set(0.043, 0.022, 0.055);
  put(g, sphere(1, 18, 12), skin, 0, 0.055, 0.05).scale.set(0.038, 0.025, 0.034);
  [-1, 1].forEach(s => {
    put(g, sphere(0.014, 12, 10), skin, s * 0.022, 0.075, 0.053);
    put(g, sphere(0.008, 10, 8), mat(0xf2c530, 0.2), s * 0.025, 0.079, 0.061);
    put(g, sphere(0.004, 8, 6), mat(0x111111, 0.2), s * 0.027, 0.081, 0.068);
    put(g, tube([[s * 0.035, 0.035, -0.04], [s * 0.085, 0.03, -0.005], [s * 0.055, 0.012, -0.06], [s * 0.085, 0.006, -0.02]], 0.012, 24, 8), skin);
    put(g, tube([[s * 0.032, 0.035, 0.035], [s * 0.055, 0.02, 0.045], [s * 0.05, 0.006, 0.075]], 0.008, 14, 8), skin);
  });
  return g;
}

/** A pair of pig lungs on a steel dish, small enough to carry. */
export function lungsOnTray() {
  const g = new THREE.Group();
  put(g, rbox(0.3, 0.02, 0.24, 0.008), steel(), 0, 0.012, 0);
  const flesh = mat(0xd4808a, 0.4);
  [-1, 1].forEach(s => {
    put(g, sphere(1, 24, 16), flesh, s * 0.062, 0.05, 0.012).scale.set(0.05, 0.032, 0.088);
    put(g, sphere(1, 16, 10), flesh, s * 0.05, 0.048, -0.05).scale.set(0.035, 0.026, 0.04);
    put(g, tube([[0, 0.065, -0.05], [s * 0.02, 0.07, -0.01], [s * 0.045, 0.068, 0.005]], 0.008, 12, 8), mat(0xe9d3c4, 0.5));
  });
  put(g, tube([[0, 0.065, -0.05], [0, 0.066, -0.1], [0, 0.05, -0.115]], 0.013, 14, 10), mat(0xe9d3c4, 0.5));
  return g;
}

function sign(parent, text, color, y, z) {
  const canvas = document.createElement('canvas');
  canvas.width = 768;
  canvas.height = 128;
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#132033';
  ctx.fillRect(0, 0, 768, 128);
  ctx.strokeStyle = color;
  ctx.lineWidth = 8;
  ctx.strokeRect(4, 4, 760, 120);
  ctx.fillStyle = '#f8fafc';
  ctx.font = 'bold 46px sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  drawLabel(ctx, text, 384, 66, 730);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  const board = put(parent, new THREE.PlaneGeometry(0.72, 0.12), new THREE.MeshBasicMaterial({ map: texture }), 0, y, z);
  board.castShadow = false;
}

function hitBox(parent, w, h, d, x = 0, y = 0, z = 0) {
  const box = put(parent, new THREE.BoxGeometry(w, h, d), new THREE.MeshBasicMaterial({ transparent: true, opacity: 0, depthWrite: false }), x, y, z);
  box.castShadow = false;
}

export class SpecimenCabinets {
  /** Built inside the setup manager so both follow the classroom's visibility. */
  constructor(manager) {
    this.manager = manager;
    this.open = { tank: false, fridge: false };
    this.spot = 0;
    this.hop = null;
    this.rest = 1.5;
    this.loose = false; // out of the tank and on the floor
    this.buildTank();
    this.buildFridge();
  }

  clickable(object, data) {
    object.userData = { ...data, cabinet: true };
    this.manager.interactiveObjects.push(object);
  }

  buildTank() {
    const g = new THREE.Group();
    g.position.copy(FROG_AT);
    g.rotation.y = -Math.PI / 2; // front faces the room
    this.manager.group.add(g);
    put(g, rbox(0.86, TOP, 0.46, 0.015), mat(0x6b4a2c, 0.55), 0, TOP / 2, 0);
    [-0.2, 0.2].forEach(x => {
      put(g, rbox(0.37, 0.66, 0.012, 0.004), mat(0x80592f, 0.5), x, 0.42, 0.235);
      put(g, cylinder(0.008, 0.008, 0.1, 10), chrome(), x - Math.sign(x) * 0.14, 0.45, 0.255);
    });
    // Glass tank with gravel, water and a leaf
    put(g, rbox(0.76, 0.025, 0.38, 0.006), mat(0x7a6a50, 0.9), 0, TOP + 0.012, 0);
    put(g, cylinder(0.1, 0.1, 0.008, 28), glassMat(0x6fc3e8, 0.7), 0.2, TOP + 0.028, 0.03);
    put(g, sphere(1, 16, 8), mat(0x3f8f3a, 0.6), -0.2, TOP + 0.03, -0.06).scale.set(0.11, 0.006, 0.075);
    const glass = glassMat(0xcfeaf5, 0.18);
    [[0.78, 0.34, 0.008, 0, -0.19], [0.78, 0.34, 0.008, 0, 0.19], [0.008, 0.34, 0.38, -0.39, 0], [0.008, 0.34, 0.38, 0.39, 0]].forEach(([w, h, d, x, z]) => {
      put(g, new THREE.BoxGeometry(w, h, d), glass, x, TOP + 0.17, z).castShadow = false;
    });
    [-0.39, 0.39].forEach(x => [-0.19, 0.19].forEach(z => put(g, rbox(0.018, 0.35, 0.018, 0.004), darkSteel(), x, TOP + 0.175, z)));

    // Mesh lid hinged at the back
    this.lid = new THREE.Group();
    this.lid.position.set(0, TOP + 0.35, -0.19);
    [[0.8, 0.02, 0, 0.01], [0.8, 0.02, 0, 0.37]].forEach(([w, d, x, z]) => put(this.lid, rbox(w, 0.022, d, 0.005), darkSteel(), x, 0, z));
    [-0.39, -0.26, -0.13, 0, 0.13, 0.26, 0.39].forEach(x => put(this.lid, rbox(0.01, 0.01, 0.38, 0.003), darkSteel(), x, 0, 0.19));
    put(this.lid, rbox(0.14, 0.024, 0.03, 0.006), mat(0xef4444, 0.4), 0, 0.022, 0.37);
    hitBox(this.lid, 0.8, 0.05, 0.38, 0, 0, 0.19);
    g.add(this.lid);
    this.clickable(this.lid, { door: 'tank', name: 'ฝาตู้กบ (คลิกเพื่อเปิด/ปิด)' });

    // The inside of the tank, clickable only while the frog is in the hand
    this.releaseSpot = new THREE.Group();
    this.releaseSpot.position.set(0, TOP + 0.17, 0);
    hitBox(this.releaseSpot, 0.74, 0.3, 0.36);
    this.releaseSpot.visible = false;
    g.add(this.releaseSpot);
    this.clickable(this.releaseSpot, { release: true, name: 'ตู้กบ (คลิกเพื่อปล่อยกบคืน)' });

    this.frog = liveFrog();
    hitBox(this.frog, 0.17, 0.13, 0.19, 0, 0.06, 0);
    this.frog.position.set(HOP_SPOTS[0][0], TOP + 0.025, HOP_SPOTS[0][1]);
    g.add(this.frog);
    this.clickable(this.frog, { frog: true, name: 'กบ (คลิกเพื่อจับ)' });
    this.manager.supplyMeshes.frog = this.frog;
    sign(g, ':frog: ตู้เลี้ยงกบ: เปิดฝาแล้วจับกบ', '#4ade80', TOP + 0.8, -0.2);
  }

  buildFridge() {
    const g = new THREE.Group();
    g.position.copy(FRIDGE_AT);
    g.rotation.y = -Math.PI / 2;
    this.manager.group.add(g);
    const shell = mat(0xe8edf2, 0.3, 0.1);
    const inner = mat(0xf8fbff, 0.5);
    // Hollow body: back, sides, top and bottom
    put(g, rbox(0.82, 1.8, 0.05, 0.01), shell, 0, 0.9, -0.24);
    [-0.39, 0.39].forEach(x => put(g, rbox(0.05, 1.8, 0.52, 0.012), shell, x, 0.9, 0));
    put(g, rbox(0.82, 0.14, 0.52, 0.012), shell, 0, 1.73, 0);
    put(g, rbox(0.82, 0.62, 0.52, 0.012), shell, 0, 0.31, 0);
    [0.96, 1.36].forEach(y => put(g, rbox(0.72, 0.014, 0.44, 0.004), inner, 0, y, -0.01));
    put(g, rbox(0.6, 0.02, 0.02, 0.006), new THREE.MeshBasicMaterial({ color: 0xbfe6ff }), 0, 1.63, -0.19);

    // Glass door hinged on the left
    this.door = new THREE.Group();
    this.door.position.set(-0.41, 1.15, 0.27);
    put(this.door, new THREE.BoxGeometry(0.76, 1.0, 0.012), glassMat(0xcfeaf5, 0.22), 0.41, 0, 0).castShadow = false;
    [[0.82, 0.05, 0.41, 0.5], [0.82, 0.05, 0.41, -0.5], [0.05, 1.0, 0.025, 0], [0.05, 1.0, 0.795, 0]].forEach(([w, h, x, y]) => put(this.door, rbox(w, h, 0.035, 0.008), shell, x, y, 0));
    put(this.door, cylinder(0.012, 0.012, 0.42, 12), chrome(), 0.73, 0, 0.045);
    hitBox(this.door, 0.82, 1.04, 0.05, 0.41, 0, 0);
    g.add(this.door);
    this.clickable(this.door, { door: 'fridge', name: 'ประตูตู้เย็นเก็บตัวอย่าง (คลิกเพื่อเปิด/ปิด)' });

    this.lungs = lungsOnTray();
    this.lungs.position.set(0, 0.97, 0.03);
    hitBox(this.lungs, 0.36, 0.18, 0.3, 0, 0.08, 0);
    g.add(this.lungs);
    this.clickable(this.lungs, { lungs: true, name: 'ปอดหมู (คลิกเพื่อหยิบ)' });
    this.manager.supplyMeshes.lungs = this.lungs;
    sign(g, ':lungs: ตู้เย็นเก็บตัวอย่าง: ปอดหมู', '#f9a8d4', 1.92, 0.27);
  }

  say(object, text, color = '#0f7b6c') {
    const at = object.getWorldPosition(new THREE.Vector3());
    at.y += 0.3;
    fx.label(at, text, color, 0.7);
  }

  toggle(which) {
    const open = (this.open[which] = !this.open[which]);
    const part = which === 'tank' ? this.lid : this.door;
    const axis = which === 'tank' ? 'x' : 'y';
    // The lid stops just short of upright: the wall is right behind it
    const goal = open ? (which === 'tank' ? -1.5 : -1.9) : 0;
    const from = part.rotation[axis];
    fx.animate(null, 0.45, t => (part.rotation[axis] = from + (goal - from) * t * (2 - t)));
    sound.playMechanicalKnob();
  }

  handleClick(obj) {
    const d = obj.userData;
    if (!d.cabinet) return false;
    if (d.door) this.toggle(d.door);
    else if (d.release) this.releaseFrog();
    else if (d.frog) this.catchFrog();
    else if (d.lungs) {
      if (!this.open.fridge) this.say(this.lungs, 'เปิดประตูตู้เย็นก่อน', '#b45309');
      else if (this.manager.pickUp('lungs')) this.say(this.door, 'หยิบปอดหมูแล้ว นำไปวางโต๊ะหลังซ้าย');
    }
    return true;
  }

  releaseFrog() {
    if (this.manager.heldItemId !== 'frog') return;
    if (!this.open.tank) return this.say(this.lid, 'เปิดฝาตู้ก่อน', '#b45309');
    this.manager.releaseHeld();
    this.loose = false;
    this.hop = null;
    this.rest = 1.5;
    this.frog.position.set(HOP_SPOTS[this.spot][0], TOP + 0.025, HOP_SPOTS[this.spot][1]);
    this.say(this.lid, 'ปล่อยกบกลับเข้าตู้แล้ว');
  }

  catchFrog() {
    if (!this.loose && !this.open.tank) return this.say(this.frog, 'เปิดฝาตู้ก่อน', '#b45309');
    // Slippery: every grab is a fresh chance, and a miss sends it leaping off
    if (Math.random() >= CATCH_CHANCE) {
      this.rest = 0.5; // still startled, it soon hops again
      sound.playLiquidDrop(); // only a dodge is heard; its own wandering is silent
      if (!this.loose && Math.random() < ESCAPE_CHANCE) {
        this.loose = true;
        this.flee(0.6, 1);
        return this.say(this.frog, 'กบกระโดดออกจากตู้! ตามไปจับบนพื้น', '#b45309');
      }
      if (this.loose) this.flee(0.28, 0.6 + Math.random() * 0.5);
      else this.jump(0.28);
      return this.say(this.frog, 'กบกระโดดหนี! จับอีกครั้ง', '#b45309');
    }
    if (this.manager.pickUp('frog')) {
      this.say(this.lid, 'จับกบได้แล้ว! นำไปวางโต๊ะหลังขวา');
      sound.playAtpSparkle();
    }
  }

  jump(height = 0.14) {
    this.spot = (this.spot + 1 + Math.floor(Math.random() * (HOP_SPOTS.length - 1))) % HOP_SPOTS.length;
    const [x, z] = HOP_SPOTS[this.spot];
    this.leap(new THREE.Vector3(x, TOP + 0.025, z), height);
  }

  /** A hop across the floor, about `distance` metres, landing clear of the furniture. */
  flee(height, distance) {
    const tank = this.frog.parent;
    const at = this.frog.getWorldPosition(new THREE.Vector3());
    const home = new THREE.Vector3(FROG_AT.x - 0.75, 0, FROG_AT.z); // in front of the tank
    let to = home;
    for (let i = 0; i < 40; i++) {
      const turn = Math.random() * Math.PI * 2;
      const x = at.x + Math.sin(turn) * distance;
      const z = at.z + Math.cos(turn) * distance;
      if (Math.abs(x) < 6.8 && Math.abs(z) < 7 && Math.hypot(x - home.x, z - home.z) < RANGE && !isBlocked('classroom', x, z)) {
        to = new THREE.Vector3(x, 0, z);
        break;
      }
    }
    tank.updateWorldMatrix(true, false);
    this.leap(tank.worldToLocal(to.clone().setY(0.005)), height);
  }

  leap(to, height) {
    const from = this.frog.position.clone();
    this.frog.rotation.y = Math.atan2(to.x - from.x, to.z - from.z);
    this.hop = { from, to, height, t: 0 };
  }

  update(delta) {
    if (!this.manager.group.visible) return;
    this.releaseSpot.visible = this.manager.heldItemId === 'frog';
    if (this.hop) {
      const h = this.hop;
      h.t = Math.min(1, h.t + delta / 0.35);
      this.frog.position.lerpVectors(h.from, h.to, h.t).y += Math.sin(h.t * Math.PI) * h.height;
      if (h.t === 1) this.hop = null;
      return;
    }
    if (!this.frog.visible) return;
    this.rest -= delta;
    if (this.rest > 0) return;
    // Restless: it keeps hopping around, with only a short pause to grab it
    this.rest = 0.8 + Math.random() * 0.9;
    if (this.loose) this.flee(0.12, 0.25 + Math.random() * 0.3);
    else this.jump(0.08);
  }
}

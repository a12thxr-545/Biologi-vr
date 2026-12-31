import * as THREE from 'three';
import { signBoard } from './models/signs.js';
import { sound } from './audio.js';
import { fx } from './effects.js';
import { isBlocked } from './collision.js';
import { compact } from './models/compact.js';
import { liveFrog, field } from './models/frog.js';
import { tissue } from './models/tissue.js';
import { terrarium, meshLid, restHeight } from './models/terrarium.js';
import { mat, chrome, steel, put, rbox, cylinder, tube, glassMat } from './models/kit.js';

/**
 * Where the animal specimens are fetched from: a frog tank on a cabinet (catch
 * the frog by hand) and a specimen fridge holding the pig lungs. Both stand
 * against the wall opposite the windows and feed the same carry-and-place flow as the supply
 * bench.
 */

const FROG_AT = new THREE.Vector3(7.25, 0, 0.1);
const FRIDGE_AT = new THREE.Vector3(7.21, 0, -1.4);
const HOP_SPOTS = [[-0.24, 0.06], [0.0, -0.02], [0.24, 0.05], [-0.09, 0.07], [0.2, 0.0], [-0.2, -0.02]];
const spotAt = ([x, z]) => new THREE.Vector3(x, TOP + 0.008 + restHeight(x, z), z);
const TOP = 0.86; // cabinet top, where the tank floor sits
const CATCH_CHANCE = 0.4;
const ESCAPE_CHANCE = 0.3; // of a missed grab sending it clean out of the tank
const RANGE = 2.6; // m from the tank that a loose frog stays within, so it can be found

/** A pair of pig lungs on a steel dish, small enough to carry. */
export function lungsOnTray() {
  const g = new THREE.Group();
  put(g, rbox(0.3, 0.008, 0.24, 0.004), steel(), 0, 0.006, 0);
  [-1, 1].forEach(s => {
    put(g, rbox(0.3, 0.022, 0.006, 0.003), steel(), 0, 0.014, s * 0.118);
    put(g, rbox(0.006, 0.022, 0.24, 0.003), steel(), s * 0.148, 0.014, 0);
  });
  const flesh = (lungFlesh ??= tissue('lung', { color: 0xf0a5a8, roughness: 0.38, clearcoat: 0.75 }));
  const lobe = (x, z, w, h, l, yaw, seed) => {
    const geo = new THREE.SphereGeometry(1, 34, 24);
    const p = geo.attributes.position;
    for (let i = 0; i < p.count; i++) {
      const [a, b, c] = [p.getX(i), p.getY(i), p.getZ(i)];
      const lump = 0.86 + field(a * 1.6 + seed, b * 1.6 + seed, c * 1.6 + 9) * 0.28;
      const taper = 0.7 + 0.3 * (c + 1) / 2;
      p.setXYZ(i, a * w * lump * taper, (b < 0 ? b * 0.5 : b) * h * lump * taper, c * l * lump);
    }
    geo.computeVertexNormals();
    put(g, geo, flesh, x, 0.01 + h * 0.5, z).rotation.y = yaw;
  };
  [-1, 1].forEach(s => {
    lobe(s * 0.062, 0.038, 0.056, 0.05, 0.075, s * 0.12, 3 + s);
    lobe(s * 0.055, -0.038, 0.044, 0.042, 0.052, s * 0.35, 8 + s);
  });
  lobe(-0.014, 0.062, 0.022, 0.03, 0.038, 0, 14);
  const pale = mat(0xe9d3c4, 0.45);
  [-1, 1].forEach(s => put(g, tube([[0, 0.056, -0.035], [s * 0.02, 0.055, -0.01], [s * 0.045, 0.045, 0.01]], 0.0075, 12, 10), pale));
  put(g, tube([[0, 0.056, -0.03], [0, 0.062, -0.075], [0, 0.052, -0.112]], 0.0115, 16, 14), pale);
  for (let i = 0; i < 7; i++) put(g, new THREE.TorusGeometry(0.012, 0.0022, 8, 20), pale, 0, 0.058 + Math.sin(i / 2.2) * 0.003, -0.045 - i * 0.0095);
  return compact(g);
}
let lungFlesh;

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
    const tank = terrarium();
    tank.position.y = TOP;
    g.add(tank);

    // Mesh lid hinged at the back
    this.lid = meshLid();
    this.lid.position.set(0, TOP + 0.35, -0.19);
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
    this.frog.position.copy(spotAt(HOP_SPOTS[0]));
    g.add(this.frog);
    this.clickable(this.frog, { frog: true, name: 'กบ (คลิกเพื่อจับ)' });
    this.manager.supplyMeshes.frog = this.frog;
    const sign = signBoard(0.7, 0.18, { title: 'ตู้เลี้ยงกบ', sub: 'เปิดฝาแล้วคลิกจับกบ', icon: 'frog', tone: 'green', screws: true });
    sign.position.set(0, TOP + 0.95, -0.235);
    g.add(sign);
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

    // The shelf, clickable only while the lungs are in the hand
    this.shelfSpot = new THREE.Group();
    this.shelfSpot.position.set(0, 1.15, 0);
    hitBox(this.shelfSpot, 0.7, 0.92, 0.42);
    this.shelfSpot.visible = false;
    g.add(this.shelfSpot);
    this.clickable(this.shelfSpot, { shelve: true, name: 'ชั้นในตู้เย็น (คลิกเพื่อเก็บปอดหมูคืน)' });
    const sign = signBoard(0.8, 0.18, { title: 'ตู้เย็นเก็บตัวอย่าง', sub: 'ปอดหมู · เปิดประตูแล้วคลิกหยิบ', icon: 'lungs', tone: '#be185d', depth: 0.05 });
    sign.position.set(0, 1.89, 0.24);
    g.add(sign);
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
    else if (d.shelve) this.shelveLungs();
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
    this.frog.position.copy(spotAt(HOP_SPOTS[this.spot]));
    this.say(this.lid, 'ปล่อยกบกลับเข้าตู้แล้ว');
  }

  shelveLungs() {
    if (this.manager.heldItemId !== 'lungs') return;
    if (!this.open.fridge) return this.say(this.door, 'เปิดประตูตู้เย็นก่อน', '#b45309');
    this.manager.releaseHeld();
    sound.playMechanicalKnob();
    this.say(this.door, 'เก็บปอดหมูเข้าตู้เย็นแล้ว');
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
    this.leap(spotAt(HOP_SPOTS[this.spot]), height);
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
    this.shelfSpot.visible = this.manager.heldItemId === 'lungs';
    // Throat pumping: quick flutters with pauses between
    this.breath = (this.breath || 0) + delta;
    const flutter = Math.max(0, Math.sin(this.breath * 0.9) + 0.45);
    this.frog.throat.scale.y = 1 + Math.sin(this.breath * 11) * 0.22 * Math.min(1, flutter * 2);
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

import * as THREE from 'three';
import { fx } from './effects.js';
import { sound } from './audio.js';
import { addContactShadow } from './visualRealism.js';
import { mat, darkSteel, put, rbox, lathe } from './models/kit.js';
import { fuse, loose } from './models/props.js';
import { signBoard } from './models/signs.js';

/**
 * Pedal bins and paper towels. A click opens or shuts a bin. A sheet pulled off
 * the roll is held like any other loose thing: hold to dry the hands, then click
 * a bin to throw it away. Sheets come from a small pool that waits under the floor.
 */

const OPEN = 1.4; // rad; short of upright, so the lid stays in front of the wall
const BEHIND = 0.045; // the open lid reaches 25 mm behind the rim
const SHEETS = 5;
const PARKED = -20;
const DRY_TIME = 0.9;
const PILE = 7;

const BINS = {
  classroom: {
    radius: 0.232, height: 0.655, step: 0.52, wall: 7.495, turn: Math.PI, along: -5.9,
    list: [
      { color: 0x334155, icon: 'trash', th: 'ขยะทั่วไป', en: 'General', paper: true },
      { color: 0xca8a04, icon: 'warn', th: 'ของมีคม', en: 'Sharps' },
      { color: 0xb91c1c, icon: 'microbe', th: 'ขยะติดเชื้อ', en: 'Biohazard' }
    ]
  },
  lab: {
    radius: 0.192, height: 0.53, step: 0.45, wall: 6.99, turn: Math.PI / 2, along: 2.35,
    list: [
      { color: 0x2563eb, icon: 'flask', th: 'สารเคมี', en: 'Chemical' },
      { color: 0xf59e0b, icon: 'warn', th: 'ของมีคม', en: 'Sharps' },
      { color: 0xdc2626, icon: 'microbe', th: 'ขยะติดเชื้อ', en: 'Biohazard', paper: true }
    ]
  }
};

/** Pedal bin, front towards +z: { group, lid, pedal }. The lid turns about its back edge. */
function pedalBin({ color, icon, th, en }, R, H) {
  const group = new THREE.Group();
  const shell = new THREE.Group();
  const bag = mat(0x23282f, 0.55);
  put(shell, lathe([[0.0001, 0.012], [R * 0.75, 0.012], [R * 0.8, 0.04], [R * 0.94, H - 0.03], [R, H - 0.016], [R, H], [R - 0.012, H], [R - 0.018, H - 0.03]], 40), mat(color, 0.5), 0, 0, 0);
  // Bag folded over the rim
  put(shell, lathe([[R + 0.003, H - 0.05], [R + 0.004, H + 0.003], [R - 0.014, H + 0.003], [R * 0.86, H * 0.45], [R * 0.8, H * 0.38], [0.0001, H * 0.37]], 40), bag);
  put(shell, rbox(0.13, 0.05, 0.022, 0.006), darkSteel(), 0, H - 0.024, -R - 0.008);
  group.add(fuse(shell));

  const lid = new THREE.Group();
  lid.position.set(0, H + 0.004, -R - 0.012);
  put(lid, lathe([
    [0.0001, 0.036], [R * 0.5, 0.033], [R - 0.02, 0.02], [R + 0.01, 0.002], [R + 0.01, -0.014], [R + 0.016, -0.014],
    [R + 0.016, 0.008], [R - 0.02, 0.03], [R * 0.5, 0.042], [0.0001, 0.045]
  ], 40), mat(0x262b31, 0.45), 0, 0, R + 0.012);
  group.add(fuse(lid));

  const pedal = put(group, rbox(0.13, 0.018, 0.08, 0.007), darkSteel(), 0, 0.035, R * 0.8 + 0.035);

  const label = signBoard(R * 1.15, R * 0.5, { title: th, sub: en, icon, tone: '#' + color.toString(16).padStart(6, '0'), depth: 0.004 });
  label.position.set(0, H * 0.64, R * 0.9 + 0.012);
  group.add(label);
  addContactShadow(group, R * 2.7, R * 2.7, 0.006, 0.34);
  return { group, lid, pedal };
}

const paper = new THREE.MeshStandardMaterial({ color: 0xe8e5dc, roughness: 0.95, side: THREE.DoubleSide });
const creased = new THREE.MeshStandardMaterial({ color: 0xc4bfb0, roughness: 0.95, flatShading: true });

/** The same dent for every vertex at one place, so the ball stays closed. */
function ballGeometry(r) {
  const geo = new THREE.IcosahedronGeometry(r, 3);
  const at = geo.attributes.position;
  const v = new THREE.Vector3();
  for (let i = 0; i < at.count; i++) {
    v.fromBufferAttribute(at, i);
    const n = v.clone().divideScalar(r);
    v.multiplyScalar(0.86 + 0.16 * Math.sin(n.x * 7 + n.y * 3) * Math.sin(n.y * 8 - n.z * 4) + 0.08 * Math.sin(n.z * 15 + n.x * 11));
    at.setXYZ(i, v.x, v.y, v.z);
  }
  geo.computeVertexNormals();
  return geo;
}

function sheetGeometry() {
  const geo = new THREE.PlaneGeometry(0.19, 0.2, 10, 10);
  const at = geo.attributes.position;
  for (let i = 0; i < at.count; i++) at.setZ(i, Math.sin(at.getX(i) * 26 + at.getY(i) * 9) * 0.007 + at.getY(i) ** 2 * 0.8);
  geo.computeVertexNormals();
  return geo;
}

export class Cleanup {
  constructor(app) {
    this.app = app;
    this.bins = [];
    this.ball = ballGeometry(0.036);
    this.papers = [];
    this.groups = { classroom: app.classroomScene.group, lab: app.labRoom.group };
    for (const room of Object.keys(BINS)) this.buildRoom(room);
  }

  buildRoom(room) {
    const { radius: R, height: H, step, wall, turn, along, list } = BINS[room];
    const row = new THREE.Group();
    row.rotation.y = turn;
    if (room === 'lab') row.position.set(-wall + R + BEHIND, 0, along);
    else row.position.set(along, 0, wall - R - BEHIND);
    this.groups[room].add(row);
    list.forEach((def, i) => {
      const bin = { ...pedalBin(def, R, H), ...def, room, R, H, open: false, thrown: 0 };
      bin.group.position.x = (i - 1) * step;
      row.add(bin.group);
      const target = put(bin.group, new THREE.CylinderGeometry(R + 0.02, R, H + 0.06, 16), new THREE.MeshBasicMaterial({ visible: false }), 0, H / 2 + 0.03, 0);
      target.userData.noShadow = true;
      bin.group.userData = { name: '', wellness: () => this.toggle(bin) };
      this.nameBin(bin);
      (room === 'lab' ? this.app.labRoom : this.app.classroomScene).interactiveObjects.push(bin.group);
      bin.at = bin.group.getWorldPosition(new THREE.Vector3());
      bin.box = new THREE.Box3(new THREE.Vector3(-R - 0.02, 0, -R - 0.02), new THREE.Vector3(R + 0.02, H + 0.12, R + 0.02)).translate(bin.at);
      this.bins.push(bin);
    });
    for (let i = 0; i < SHEETS; i++) {
      const object = new THREE.Group();
      put(object, this.ball, creased);
      loose(object, 'กระดาษเช็ดมือ', 'เล็งที่ถังขยะแล้วคลิกเพื่อทิ้ง', { use: 'wipe' });
      object.position.set(0, PARKED, 0);
      object.visible = false;
      this.groups[room].add(object);
      this.papers.push({ object, room });
    }
  }

  /** Once the loose props exist; the flat sheet is left out of their measuring. */
  start(looseProps) {
    this.looseProps = looseProps;
    const flat = sheetGeometry();
    this.papers = this.papers.map(({ object }) => {
      const prop = looseProps.props.find(p => p.object === object);
      prop.paper = { ball: object.children[0], sheet: put(object, flat, paper), used: 0 };
      this.fresh(prop);
      return prop;
    });
  }

  get lids() {
    return this.bins.flatMap(b => [b.lid, b.pedal]);
  }

  /* ---------------- bins ---------------- */

  nameBin(bin) {
    bin.group.userData.name = `ถัง${bin.th} (คลิกเพื่อ${bin.open ? 'ปิด' : 'เปิด'}ฝา)`;
  }

  toggle(bin, open = !bin.open) {
    bin.shutIn = 0;
    if (bin.open === open) return;
    bin.open = open;
    bin.moving = true;
    this.nameBin(bin);
    sound.playMechanicalKnob();
  }

  /** The bin a ray points at, unless something stands in the way. */
  aimed(room, ray, reach, grid) {
    let best = null;
    const at = new THREE.Vector3();
    for (const bin of this.bins) {
      if (bin.room !== room || !ray.intersectBox(bin.box, at)) continue;
      const distance = at.distanceTo(ray.origin);
      if (distance < reach && (!best || distance < best.distance)) best = { bin, distance };
    }
    if (!best) return null;
    const block = grid.cast(ray.origin, ray.direction, best.distance - 0.03);
    return block ? null : best.bin;
  }

  /** Nothing can be stood on a lid that swings open. */
  over(room, p, half) {
    return this.bins.some(b => b.room === room && Math.abs(p.x - b.at.x) < b.R + half.x - 0.01 && Math.abs(p.z - b.at.z) < b.R + half.z - 0.01);
  }

  toss(prop, bin) {
    this.crumple(prop);
    const { object } = prop;
    const wait = bin.open ? 0 : 0.28;
    const stays = bin.open && !bin.shutIn;
    this.toggle(bin, true);
    if (!stays) bin.shutIn = wait + 1.3;
    prop.flying = true;
    const from = object.position.clone();
    const n = bin.thrown % PILE;
    const spot = new THREE.Vector3(n ? Math.cos(n * 1.05) * bin.R * 0.48 : 0, bin.H * 0.37 + 0.03, n ? Math.sin(n * 1.05) * bin.R * 0.48 : 0);
    const to = this.groups[bin.room].worldToLocal(bin.group.localToWorld(spot.clone()));
    // Over the rim first, then down
    const top = Math.max(from.y, bin.H + 0.3);
    const mouth = to.clone().setY(top);
    fx.delay(wait, () => fx.animate(null, 0.5, t => {
      if (t < 0.6) object.position.lerpVectors(from, mouth, t / 0.6);
      else object.position.lerpVectors(mouth, to, ((t - 0.6) / 0.4) ** 2);
      object.rotation.x += 0.12;
    }, () => {
      sound.playPutDown(false, 0.15);
      // The bag never overflows
      if (bin.thrown < PILE) put(bin.group, this.ball, creased, ...spot.toArray()).rotation.set(n, n * 2, 0);
      bin.thrown++;
      this.retire(prop);
    }));
  }

  /* ---------------- paper ---------------- */

  fresh(prop) {
    prop.paper.sheet.visible = true;
    prop.paper.sheet.rotation.z = 0;
    prop.paper.ball.visible = false;
  }

  crumple(prop) {
    prop.paper.sheet.visible = false;
    prop.paper.ball.visible = true;
  }

  /** Back under the floor, ready to be pulled off the roll again. */
  retire(prop) {
    const { object } = prop;
    this.groups[prop.room].attach(object);
    object.position.set(0, PARKED, 0);
    object.visible = false;
    Object.assign(prop, { motion: null, support: null, fellFrom: null, flying: false });
    prop.paper.used = 0;
    this.looseProps.moving.delete(prop);
    this.fresh(prop);
    this.app.refreshShadowsSoon();
  }

  /** Tear a sheet off a roll and into the hand. */
  pull(towel) {
    const { app, looseProps } = this;
    if (looseProps.held) return;
    const mine = this.papers.filter(p => p.room === app.activeRoom && !p.flying && !p.burnt);
    const prop = mine.find(p => !p.object.visible) || mine.sort((a, b) => a.paper.used - b.paper.used)[0];
    if (!prop) return;
    this.retire(prop);
    const { object } = prop;
    object.position.copy(object.parent.worldToLocal(towel.localToWorld(new THREE.Vector3(0.06, 0.11, 0.06))));
    object.visible = true;
    if (!looseProps.pick(object, app.renderer.xr.isPresenting ? app.vrControls.selecting : null)) return this.retire(prop);
    prop.paper.used = performance.now();
    sound.playTear();
    const { roll } = towel;
    const start = roll.rotation.y;
    fx.animate(null, 0.35, t => (roll.rotation.y = start + 1.9 * t * (2 - t)));
  }

  /** Called each frame while the button is held; true once the hands are dry. */
  wipe(prop, time) {
    if (!prop.paper.sheet.visible) return true;
    prop.paper.sheet.rotation.z = Math.sin(time * 16) * 0.16;
    if (time < DRY_TIME) return false;
    this.crumple(prop);
    this.app.wellness.dried();
    return true;
  }

  update(delta) {
    for (const bin of this.bins) {
      if (bin.shutIn > 0 && (bin.shutIn -= delta) <= 0) this.toggle(bin, false);
      if (!bin.moving) continue;
      const goal = bin.open ? OPEN : 0;
      const now = -bin.lid.rotation.x;
      let next = now + (goal - now) * Math.min(1, delta * (bin.open ? 11 : 8));
      if (Math.abs(goal - next) < 0.01) {
        next = goal;
        bin.moving = false;
        if (!bin.open) sound.playPutDown(false, 0.5);
        this.app.refreshShadowsSoon();
      }
      bin.lid.rotation.x = -next;
      bin.pedal.position.y = 0.035 - 0.015 * (next / OPEN);
    }
  }
}

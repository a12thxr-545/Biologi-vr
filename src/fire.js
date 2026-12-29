import * as THREE from 'three';
import { fx } from './effects.js';
import { flames } from './flames.js';
import { sound } from './audio.js';

/**
 * Accidents at the burning-food table. Anything left close to an open flame
 * starts to smoke, may catch fire, and the fire then spreads over the table top
 * until it is put out with the extinguisher (or Dr. Bio steps in).
 */
const GRACE = 3; // s of smoking before anything can catch
const CHANCE = 0.08; // per second, for something right at the flame
const MAX_SPOTS = 9;
const RESCUE = 120; // s before Dr. Bio puts it out
const RANGE = 4.2; // m the powder reaches
const AIM = 0.3; // m from the base of a flame that still counts
const CHAR = new THREE.MeshStandardMaterial({ color: 0x17130f, roughness: 0.95, emissive: 0xff3a08, emissiveIntensity: 0 });
const HALF = [1.12, 0.46]; // table top a fire can cover

export class FireSystem {
  constructor(app) {
    this.app = app;
    this.station = app.burnStation;
    this.spots = [];
    this.heat = new Map(); // thing → seconds spent too close
    this.burntThings = [];
    this.clock = 0;
    this.puffClock = 0;
    this.light = app.classroomScene.fillLight;
    this.lightHome = { position: this.light.position.clone(), color: this.light.color.clone(), intensity: this.light.intensity };
    this.top = this.station.basePosition.y + 0.024;
    const soot = document.createElement('canvas');
    soot.width = soot.height = 128;
    const ctx = soot.getContext('2d');
    const fade = ctx.createRadialGradient(64, 64, 8, 64, 64, 64);
    fade.addColorStop(0, 'rgba(10,8,6,0.95)');
    fade.addColorStop(0.6, 'rgba(18,14,10,0.7)');
    fade.addColorStop(1, 'rgba(20,16,12,0)');
    ctx.fillStyle = fade;
    ctx.fillRect(0, 0, 128, 128);
    const map = new THREE.CanvasTexture(soot);
    this.marks = Array.from({ length: MAX_SPOTS }, (_, i) => {
      const mark = new THREE.Mesh(new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2),
        new THREE.MeshBasicMaterial({ map, transparent: true, depthWrite: false, toneMapped: false }));
      mark.visible = false;
      mark.position.y = this.top + 0.003 + i * 0.0004;
      mark.raycast = () => {};
      mark.userData.noShadow = true;
      app.scene.add(mark);
      return mark;
    });
  }

  get burning() {
    return this.spots.length > 0;
  }

  /** Whatever has been left on the table that could catch. */
  things() {
    const { app } = this;
    return app.looseProps.props
      .filter(p => p.room === 'classroom' && !p.glass && p !== app.looseProps.held?.prop && !p.inHolder && !p.hung)
      .map(p => ({ key: p, name: p.name, object: p.object, prop: p, box: app.looseProps.bounds(p) }))
      .filter(({ box }) => this.onTable((box.min.x + box.max.x) / 2, (box.min.z + box.max.z) / 2) && box.min.y > this.top - 0.05 && box.min.y < this.top + 0.4)
      .filter(t => !t.key.burnt);
  }

  onTable(x, z) {
    const { x: cx, z: cz } = this.station.basePosition;
    return Math.abs(x - cx) < HALF[0] + 0.08 && Math.abs(z - cz) < HALF[1] + 0.06;
  }

  /** Smoke first, then a growing chance of catching the closer it is. */
  watch(delta) {
    const sources = this.station.sources();
    if (!sources.length) return this.heat.clear();
    const near = new THREE.Vector3();
    for (const thing of this.things()) {
      let closeness = 0;
      let warmest = null;
      sources.forEach(({ at, reach }) => {
        thing.box.clampPoint(near.copy(at), near);
        const c = 1 - Math.hypot(near.x - at.x, near.z - at.z) / reach;
        if (c > closeness) [closeness, warmest] = [c, near.clone()];
      });
      if (closeness <= 0) {
        this.heat.delete(thing.key);
        continue;
      }
      const before = this.heat.get(thing.key) || 0;
      const now = before + delta;
      this.heat.set(thing.key, now);
      warmest.y = thing.box.max.y;
      if (Math.floor(now * 3) !== Math.floor(before * 3)) flames.smoke(warmest, 0.15 + closeness * 0.3);
      if (before === 0 || Math.floor(now / 6) !== Math.floor(before / 6)) {
        fx.label(warmest.clone().setY(this.top + 0.3), `:warn: ${thing.name}ใกล้ไฟเกินไป รีบย้ายออก`, '#b91c1c', 0.6);
      }
      if (now > GRACE && Math.random() < CHANCE * (0.25 + 0.75 * closeness) * delta) return this.ignite(thing, warmest);
    }
  }

  /** Something has caught fire. */
  ignite(thing, at) {
    const { app, station } = this;
    this.heat.clear();
    this.clock = 0;
    this.alarm = 0;
    this.spread = 0;
    this.addSpot(at.x, at.z, thing);
    app.handsOn.putBack();
    if (app.handsOn.drag) app.handsOn.drop();
    station.reset(); // the experiment is over; its lamp must not keep burning
    station.onFire = true;
    if (app.isLookingThroughEyepiece || app.microStation.vrOcularMode) app.toggleEyepieceView(false);
    sound.playFlameFlare();
    app.wellness?.fireAlert(true);
    app.updateGuidanceBanner(`:flame: ${thing.name}ติดไฟ! ไปหยิบถังดับเพลิงที่ผนังหลังห้อง แล้วกดค้างฉีดที่ฐานไฟ`);
  }

  addSpot(x, z, thing = null) {
    if (this.spots.length >= MAX_SPOTS) return;
    const mark = this.marks.find(m => !m.visible) || this.marks[0];
    mark.visible = true;
    mark.position.x = x;
    mark.position.z = z;
    mark.material.opacity = 0;
    mark.rotation.y = Math.random() * 6;
    this.spots.push({ x, z, size: 0.18, seed: Math.random(), mark, widest: 0 });
    if (thing) this.scorch(thing);
  }

  /** Blacken a thing and lock it until everything is tidied up. */
  scorch({ key, object, prop }) {
    if (key.burnt) return;
    key.burnt = true;
    const saved = [];
    object.traverse(o => {
      if (!o.isMesh || o.material.visible === false || (o.material.transparent && o.material.opacity === 0) || o.userData.isContactShadow) return;
      saved.push([o, o.material]);
      o.material = CHAR;
    });
    this.burntThings.push({ key, prop, saved });
  }

  grow(delta) {
    const { x: cx, z: cz } = this.station.basePosition;
    this.spots.forEach(s => (s.size = Math.min(1, s.size + delta * 0.075)));
    this.spread += delta;
    if (this.spread < 2.2) return;
    this.spread = 0;
    const from = this.spots[Math.floor(Math.random() * this.spots.length)];
    if (from.size < 0.5) return;
    for (let i = 0; i < 12; i++) {
      const turn = Math.random() * Math.PI * 2;
      const x = THREE.MathUtils.clamp(from.x + Math.cos(turn) * 0.32, cx - HALF[0], cx + HALF[0]);
      const z = THREE.MathUtils.clamp(from.z + Math.sin(turn) * 0.32, cz - HALF[1], cz + HALF[1]);
      if (this.spots.every(s => Math.hypot(s.x - x, s.z - z) > 0.24)) {
        this.addSpot(x, z);
        break;
      }
    }
    // Whatever stands in the flames goes with them
    const near = new THREE.Vector3();
    this.things().forEach(thing => {
      if (this.spots.some(s => s.size > 0.3 && thing.box.distanceToPoint(near.set(s.x, thing.box.min.y, s.z)) < 0.12)) this.scorch(thing);
    });
  }

  /** Powder along a ray. Returns whether it hit a fire at its base. */
  spray(origin, direction, delta) {
    if (this.app.activeRoom !== 'classroom') return false;
    const base = new THREE.Vector3();
    const point = new THREE.Vector3();
    const ray = new THREE.Ray(origin, direction);
    let hit = false;
    this.spots.forEach(s => {
      base.set(s.x, this.top + 0.05, s.z);
      const along = base.clone().sub(origin).dot(direction);
      if (along < 0.2 || along > RANGE) return;
      const miss = ray.closestPointToPoint(base, point).distanceTo(base);
      if (miss > AIM) return;
      hit = true;
      s.size -= delta * 0.65 * (1 - (miss / AIM) * 0.6);
    });
    this.spots = this.spots.filter(s => s.size > 0.02);
    if (hit && !this.spots.length) this.out('ดับไฟได้แล้ว เก่งมาก!');
    return hit;
  }

  out(message) {
    const { app, station } = this;
    this.spots = [];
    sound.loop('fire', 0);
    sound.playAtpSparkle();
    app.aiAvatar.play('cheer', 2.6);
    app.wellness?.fireAlert(false);
    fx.label(new THREE.Vector3(station.basePosition.x, this.top + 0.55, station.basePosition.z), message, '#0f7b6c', 1);
    app.updateGuidanceBanner(`:extinguisher: ${message} นำถังไปแขวนคืน แล้วเริ่มการทดลองใหม่ได้เลย`);
    this.restoreLight();
    this.tidy = 6;
  }

  restoreLight() {
    this.shadowAt = null;
    this.app.refreshShadowsSoon();
    this.light.position.copy(this.lightHome.position);
    this.light.color.copy(this.lightHome.color);
    this.light.intensity = this.lightHome.intensity;
  }

  /** New things take the place of the burnt ones and the soot is wiped off. */
  cleanUp() {
    this.marks.forEach(m => (m.visible = false));
    this.burntThings.forEach(({ key, prop, saved }) => {
      saved.forEach(([mesh, material]) => (mesh.material = material));
      key.burnt = false;
      if (prop && this.app.looseProps.held?.prop !== prop) this.app.looseProps.sendHome(prop);
    });
    this.burntThings = [];
    this.station.onFire = false;
    this.station.reset();
    this.app.refreshShadowsSoon();
  }

  update(time, delta) {
    const here = this.app.activeRoom === 'classroom';
    if (!here) return sound.loop('fire', 0);
    if (this.tidy > 0) {
      this.tidy -= delta;
      if (this.tidy < 1) this.marks.forEach(m => (m.material.opacity = Math.min(m.material.opacity, Math.max(0, this.tidy))));
      if (this.tidy <= 0) this.cleanUp();
      return;
    }
    if (!this.burning) return this.station.isPlaced && this.watch(delta);

    this.clock += delta;
    this.grow(delta);
    let total = 0;
    const middle = new THREE.Vector3();
    const at = new THREE.Vector3();
    this.spots.forEach(s => {
      total += s.size;
      middle.x += s.x * s.size;
      middle.z += s.z * s.size;
      s.widest = Math.max(s.widest, s.size);
      s.mark.scale.setScalar(0.18 + s.widest * 0.34);
      s.mark.material.opacity = Math.min(0.92, s.widest * 1.4);
      const h = 0.1 + s.size * 0.5;
      flames.glow(at.set(s.x, this.top + h * 0.45, s.z), 0.5 + s.size * 1.3, 0.05 + s.size * 0.05);
      for (let i = 0; i < 3; i++) {
        const a = s.seed * 6 + i * 2.1;
        at.set(s.x + Math.cos(a) * 0.07 * s.size, this.top, s.z + Math.sin(a) * 0.07 * s.size);
        flames.flame(at, 0.09 + s.size * 0.2, h * (1 - i * 0.2), (s.seed + i * 0.31) % 1);
      }
    });
    middle.divideScalar(Math.max(total, 0.001));
    this.light.position.set(middle.x, this.top + 0.45, middle.z);
    this.light.color.setHex(0xff7a26);
    // Its shadows only need redrawing when the fire has moved along the table
    if (!this.shadowAt || this.shadowAt.distanceTo(this.light.position) > 0.12) {
      this.shadowAt = this.light.position.clone();
      this.app.refreshShadowsSoon(30);
    }
    CHAR.emissiveIntensity = 0.2 + Math.sin(time * 5) * 0.07; // embers
    this.light.intensity = Math.min(7, 1 + total * 1.6) * (0.85 + Math.sin(time * 23) * 0.08 + Math.sin(time * 37) * 0.07);

    this.puffClock += delta;
    if (this.puffClock > 0.09) {
      this.puffClock = 0;
      const s = this.spots[Math.floor(Math.random() * this.spots.length)];
      flames.smoke(at.set(s.x, this.top + 0.2 + s.size * 0.4, s.z), 0.4 + s.size);
    }
    sound.loop('fire', Math.min(1, 0.25 + total * 0.18));
    this.alarm -= delta;
    if (this.alarm <= 0) {
      this.alarm = 1.4;
      sound.playAlarm();
    }
    if (this.clock > RESCUE) this.out('ดร.ไบโอช่วยดับไฟให้แล้ว');
  }
}

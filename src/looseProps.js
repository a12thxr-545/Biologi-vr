import * as THREE from 'three';
import { fx } from './effects.js';
import { sound } from './audio.js';
import { TriGrid } from './triGrid.js';
import { setObstacle } from './collision.js';
import { flames } from './flames.js';

/**
 * Small things in the rooms that are not furniture or part of an experiment can be
 * picked up, carried and put down anywhere. Models opt in with `loose()` (models/props.js).
 *
 * Click picks up; the next click sets the thing down where the crosshair (or the
 * laser) points: on whatever surface is there, on a wall for things that hang,
 * or it drops to the first surface below. The wheel turns it, Esc or right-click
 * sends it back to where it started.
 *
 * Things with a `use` (extinguisher, medicine) are used by pressing and holding;
 * only a quick click puts them down.
 */

const UP = new THREE.Vector3(0, 1, 0);
const DOWN = new THREE.Vector3(0, -1, 0);
const REACH = 3.6;
const ROOMS = { classroom: { x: 7.495, z: 7.495 }, lab: { x: 6.99, z: 6.49 } };
const HINT = 'คลิกเพื่อวาง · ล้อเมาส์หมุน · Esc คืนที่เดิม';
const USE_HINT = { spray: 'กดค้างเพื่อฉีด', pill: 'กดค้างเพื่อกินยา', wipe: 'กดค้างเพื่อเช็ดมือ' };
const QUICK = 260; // ms, a longer press uses the thing
const CHARGE = 20; // s of powder in an extinguisher
const HIT = new THREE.MeshBasicMaterial({ visible: false });
const ease = t => t * t * (3 - 2 * t);

export class LooseProps {
  constructor(app, rooms) {
    this.app = app;
    this.held = null;
    this.moving = new Set();
    this.props = [];
    this.grids = {};
    this.rooms = rooms; // name → { group, solids, skip, interactive }
    for (const [room, def] of Object.entries(rooms)) this.collect(room, def);
    this.findSupports();
    this.fine = [];
    this.props.forEach(p => p.object.traverse(o => o.userData.closeUp && this.fine.push([o, p])));

    // Where the thing in hand would land
    this.ring = new THREE.Mesh(
      new THREE.RingGeometry(0.88, 1, 40).rotateX(-Math.PI / 2),
      new THREE.MeshBasicMaterial({ color: 0x22c55e, transparent: true, opacity: 0.9, depthWrite: false, side: THREE.DoubleSide })
    );
    this.ring.raycast = () => {};
    this.ring.visible = false;
    app.scene.add(this.ring);

    this.hint = document.createElement('div');
    this.hint.id = 'prop-hint';
    document.body.appendChild(this.hint);
    this.listen();
  }

  collect(room, { group, interactive }) {
    const found = [];
    group.updateWorldMatrix(true, true);
    group.traverse(o => o.userData.loose && found.push(o));
    const props = found.map(object => {
      group.attach(object);
      const { rest, ...opts } = object.userData.loose;
      const restQ = new THREE.Quaternion().setFromEuler(new THREE.Euler(...rest));
      const local = this.measure(object, new THREE.Quaternion());
      const prop = { ...opts, room, object, name: object.userData.name, restQ, box: this.measure(object, restQ), spin: 0, support: null };
      // A generous target, so small things are easy to point at
      const size = local.getSize(new THREE.Vector3()).max(new THREE.Vector3(0.045, 0.045, 0.045));
      prop.hit = new THREE.Mesh(new THREE.BoxGeometry(size.x, size.y, size.z), HIT);
      prop.hit.position.copy(local.getCenter(new THREE.Vector3()));
      prop.hit.userData.noShadow = true;
      object.userData.name = `หยิบ${prop.name}`;
      return prop;
    });
    props.forEach(prop => {
      const holder = prop.holder && props.find(p => p.object === prop.holder);
      const parent = holder ? holder.object : group;
      parent.attach(prop.object);
      prop.home = { parent, position: prop.object.position.clone(), quaternion: prop.object.quaternion.clone() };
      prop.inHolder = Boolean(holder);
    });
    props.forEach(prop => {
      // The hit box was measured at the model's own scale
      prop.hit.scale.set(1, 1, 1).divide(prop.object.scale);
      prop.hit.position.divide(prop.object.scale);
      prop.object.add(prop.hit);
      interactive.push(prop.hit);
      this.updateObstacle(prop);
    });
    this.props.push(...props);
  }

  /** Bounds of a model turned by `q`, relative to its origin. */
  measure(object, q) {
    const { parent } = object;
    const position = object.position.clone();
    const quaternion = object.quaternion.clone();
    object.removeFromParent();
    object.position.set(0, 0, 0);
    object.quaternion.copy(q);
    object.updateMatrixWorld(true);
    const box = new THREE.Box3();
    const part = new THREE.Box3();
    object.traverse(o => {
      if (!o.isMesh || o.material.visible === false || o.userData.isContactShadow) return;
      let inner = o;
      while (inner !== object && !inner.userData.loose) inner = inner.parent;
      if (inner === object) box.union(part.setFromObject(o, true));
    });
    parent.add(object);
    object.position.copy(position);
    object.quaternion.copy(quaternion);
    object.updateMatrixWorld(true);
    return box;
  }

  listen() {
    const { app } = this;
    const canvas = app.renderer.domElement;
    let tap = null;
    window.addEventListener('pointerdown', e => {
      if (!this.held || this.held.controller || e.target !== canvas || app.renderer.xr.isPresenting) return;
      if (e.button > 0) return;
      if (this.held.prop.use) {
        e.stopImmediatePropagation();
        e.preventDefault();
        this.held.press = performance.now();
        // A finger still turns the view while it sprays
        this.held.finger = e.pointerType !== 'mouse' && { x: e.clientX, y: e.clientY };
        return;
      }
      // A finger also looks around, so it only puts down on a short tap
      if (e.pointerType !== 'mouse') {
        tap = { at: performance.now(), x: e.clientX, y: e.clientY };
        return;
      }
      e.stopImmediatePropagation();
      e.preventDefault();
      this.release();
    }, true);
    const lift = () => this.held && !this.held.controller && this.endPress();
    window.addEventListener('pointerup', lift, true);
    window.addEventListener('pointercancel', lift, true);
    window.addEventListener('pointermove', e => {
      const f = this.held?.finger;
      if (!f) return;
      app.handsOn.look(e.clientX - f.x, e.clientY - f.y);
      f.x = e.clientX;
      f.y = e.clientY;
    }, true);
    window.addEventListener('pointerup', e => {
      if (!tap || !this.held) return;
      const still = Math.hypot(e.clientX - tap.x, e.clientY - tap.y) < 12;
      if (still && performance.now() - tap.at < 300) {
        const ndc = new THREE.Vector2((e.clientX / window.innerWidth) * 2 - 1, -(e.clientY / window.innerHeight) * 2 + 1);
        const ray = new THREE.Raycaster();
        ray.setFromCamera(ndc, app.camera);
        this.release(ray.ray);
      }
      tap = null;
    }, true);
    window.addEventListener('wheel', e => {
      if (this.held && !this.held.controller) this.held.prop.spin += Math.sign(e.deltaY) * (Math.PI / 12);
    }, { passive: true });
    window.addEventListener('keydown', e => {
      if (!this.held) return;
      if (e.code === 'Escape') this.sendHome();
      if (e.code === 'KeyR') this.held.prop.spin += Math.PI / 4;
    });
    window.addEventListener('contextmenu', e => {
      if (!this.held) return;
      e.preventDefault();
      this.sendHome();
    }, true);
    // Esc releases a captured mouse without a key event
    document.addEventListener('pointerlockchange', () => {
      if (!this.held || this.held.controller) return;
      if (document.pointerLockElement) this.held.captured = true;
      else if (this.held.captured) this.sendHome();
    });
  }

  /** Holding the trigger uses the thing in hand. Called once the controllers exist. */
  listenVR({ controllers }) {
    controllers.forEach(controller => {
      controller.addEventListener('selectstart', () => {
        if (this.held?.controller === controller && this.held.prop.use) this.held.press = performance.now();
      });
      // `select` has already dealt with it, unless a menu swallowed the click
      controller.addEventListener('selectend', () => this.held?.controller === controller && this.endPress());
    });
  }

  /* ---------------- using what is in the hand ---------------- */

  /** Trigger or button let go: a quick press puts the thing down, a long one just stops. */
  endPress() {
    const { held } = this;
    if (!held?.press) return;
    const quick = performance.now() - held.press < QUICK;
    held.press = null;
    held.finger = null;
    held.dose = 0;
    sound.loop('spray', 0);
    if (quick) this.release();
  }

  use(delta) {
    const { held, app } = this;
    if (!held.press || performance.now() - held.press < QUICK) return;
    const { prop } = held;
    if (prop.use === 'pill') {
      held.dose = (held.dose || 0) + delta;
      if (held.dose < 0.7) return;
      held.press = null;
      held.dose = 0;
      app.wellness.takeMedicine(prop);
      return;
    }
    if (prop.use === 'wipe') {
      held.dose = (held.dose || 0) + delta;
      if (!app.cleanup.wipe(prop, held.dose)) return;
      held.press = null;
      held.dose = 0;
      return;
    }
    prop.charge ??= 1;
    if (prop.charge <= 0) {
      sound.loop('spray', 0);
      if (!held.told) this.tell('ผงหมดแล้ว · แขวนคืนที่เดิมเพื่อเติม (Esc)');
      held.told = true;
      return;
    }
    prop.charge = Math.max(0, prop.charge - delta / CHARGE);
    sound.loop('spray', 1);
    const ray = this.aimRay();
    const from = prop.object.localToWorld(new THREE.Vector3(...prop.nozzle).divide(prop.object.scale));
    const goal = ray.origin.clone().addScaledVector(ray.direction, 2.6);
    held.jet = (held.jet || 0) + delta;
    while (held.jet > 0.022) {
      held.jet -= 0.022;
      const way = goal.clone().sub(from).normalize();
      way.x += (Math.random() - 0.5) * 0.16;
      way.y += (Math.random() - 0.5) * 0.12;
      way.z += (Math.random() - 0.5) * 0.16;
      flames.puff(from, way.multiplyScalar(4.4), { color: 0xe3e8ec, alpha: 0.85, size: 0.07, grow: 0.6, life: 0.95, drag: 1.7 });
    }
    app.fire.spray(ray.origin, ray.direction, delta);
    const left = Math.ceil(prop.charge * 20) * 5;
    if (left !== held.left) {
      held.left = left;
      this.tell(`ผงเหลือ ${left}% · เล็งที่ฐานไฟแล้วส่ายไปมา`);
    }
  }

  tell(text) {
    const line = this.hint.querySelector('span');
    if (line && !this.held.controller) line.textContent = text;
    else if (this.held.prop.charge <= 0) fx.label(this.held.prop.object.getWorldPosition(new THREE.Vector3()).add(new THREE.Vector3(0, 0.35, 0)), text, '#b45309', 0.7);
  }

  /* ---------------- picking up ---------------- */

  pick(object, controller = null) {
    const prop = this.props.find(p => p.object === object);
    if (!prop || this.held || prop.flying) return false;
    const { app } = this;
    if (prop.burnt) {
      fx.label(prop.object.getWorldPosition(new THREE.Vector3()).add(new THREE.Vector3(0, 0.3, 0)), 'ร้อนอยู่ ห้ามจับ', '#b91c1c', 0.6);
      return false;
    }
    if (app.setupManager.heldItemId || app.handsOn?.busy) {
      fx.label(prop.object.getWorldPosition(new THREE.Vector3()).add(new THREE.Vector3(0, 0.25, 0)), 'วางของในมือก่อน', '#b45309', 0.6);
      return false;
    }
    sound.playClick();
    this.moving.delete(prop);
    this.rooms[prop.room].group.attach(object);
    prop.inHolder = false;
    prop.fellFrom = null;
    prop.spin = 0;
    prop.motion = null;
    this.held = { prop, controller, since: performance.now(), from: this.pose(object), target: null, aimed: 0 };
    object.traverse(o => {
      if (o.isMesh) {
        o.userData.cast = o.castShadow;
        o.castShadow = false;
      }
    });
    prop.hit.visible = false;
    this.showContactShadow(prop, false);
    this.dropWhatWasOn(prop);
    this.updateObstacle(prop);
    if (controller) {
      fx.label(object.getWorldPosition(new THREE.Vector3()).add(new THREE.Vector3(0, 0.3, 0)), prop.use ? `${USE_HINT[prop.use]} · กดสั้นเพื่อวาง` : prop.name, '#132033', 0.7);
    } else {
      document.body.classList.add('carrying');
      this.hint.replaceChildren(
        Object.assign(document.createElement('b'), { textContent: prop.name }),
        Object.assign(document.createElement('span'), { textContent: prop.info || '' }),
        Object.assign(document.createElement('small'), { textContent: `${prop.use ? `${USE_HINT[prop.use]} · ` : ''}${'ontouchstart' in window ? 'แตะเพื่อวาง' : HINT}` })
      );
      if (!app.isPointerLocked && !('ontouchstart' in window)) app.renderer.domElement.requestPointerLock()?.catch?.(() => {});
      this.held.captured = app.isPointerLocked;
    }
    app.refreshShadowsSoon();
    return true;
  }

  showContactShadow(prop, on) {
    prop.object.children.forEach(c => c.userData.isContactShadow && (c.visible = on));
  }

  pose(object) {
    return { position: object.position.clone(), quaternion: object.quaternion.clone() };
  }

  letGo() {
    const { prop } = this.held;
    prop.object.traverse(o => {
      if (o.isMesh && 'cast' in o.userData) {
        o.castShadow = o.userData.cast;
        delete o.userData.cast;
      }
    });
    prop.hit.visible = true;
    sound.loop('spray', 0);
    this.held = null;
    this.ring.visible = false;
    document.body.classList.remove('carrying');
    return prop;
  }

  /** Glide back to where it stood at the start. */
  sendHome(prop = this.held && this.letGo()) {
    if (!prop) return;
    if (prop.paper) return this.app.cleanup.retire(prop);
    // What slid down when this was pulled out goes back on top of it
    const fell = this.props.filter(p => p.fellFrom === prop);
    this.dropWhatWasOn(prop);
    prop.support = null;
    if (prop.use === 'spray') prop.charge = 1; // hung up, it is serviced
    const { parent, position, quaternion } = prop.home;
    parent.attach(prop.object);
    prop.inHolder = parent !== this.rooms[prop.room].group;
    prop.motion = { from: this.pose(prop.object), to: { position: position.clone(), quaternion: quaternion.clone() }, t: 0, time: 0.35, floor: null, home: true };
    this.moving.add(prop);
    fell.forEach(p => {
      p.fellFrom = null;
      this.sendHome(p);
    });
  }

  /* ---------------- putting down ---------------- */

  aimRay() {
    const { camera } = this.app;
    const { controller } = this.held;
    const node = controller || camera;
    node.updateWorldMatrix(true, false);
    return new THREE.Ray(
      new THREE.Vector3().setFromMatrixPosition(node.matrixWorld),
      new THREE.Vector3(0, 0, -1).transformDirection(node.matrixWorld)
    );
  }

  grid(room) {
    if (!this.grids[room]) {
      const { solids, skip } = this.rooms[room];
      this.grids[room] = new TriGrid(solids, o => {
        if (skip.includes(o) || o.userData.loose || o.userData.isEquipmentPickup || o.userData.isDropZone || o.userData.isContactShadow) return true;
        if (!o.isMesh) return false;
        const m = o.material;
        // Panes and floating signs do not hold anything up
        return m.visible === false || (m.isMeshBasicMaterial && !o.children.length) || (m.transparent && o.geometry.type === 'PlaneGeometry');
      });
    }
    return this.grids[room];
  }

  facing(prop) {
    const node = this.held?.controller || this.app.camera;
    const dir = new THREE.Vector3(0, 0, -1).transformDirection(node.matrixWorld);
    return Math.atan2(-dir.x, -dir.z) + prop.spin;
  }

  /** Bounds of a thing standing at a yaw, relative to its origin. */
  footprint(prop, quaternion) {
    const turn = quaternion.clone().multiply(prop.restQ.clone().invert());
    return prop.box.clone().applyMatrix4(new THREE.Matrix4().makeRotationFromQuaternion(turn));
  }

  bounds(prop) {
    const { position, quaternion } = prop.object;
    return this.footprint(prop, quaternion).translate(position);
  }

  /** What the thing would do if let go now: { position, quaternion, y, hang } or { refuse }. */
  solve(prop, ray) {
    const grid = this.grid(prop.room);
    const wall = ROOMS[prop.room];
    const { cleanup } = this.app;
    const bin = cleanup.aimed(prop.room, ray, REACH, grid);
    if (bin) return prop.paper ? { bin, mark: bin.at.clone().setY(bin.H + 0.06), radius: bin.R } : { refuse: 'ถังนี้ทิ้งได้เฉพาะกระดาษเช็ดมือ' };
    let hit = grid.cast(ray.origin, ray.direction, REACH);
    // Things already standing around count too: aim at a book to stack on it
    const at = new THREE.Vector3();
    for (const other of this.standing(prop)) {
      if (!other.flat) continue;
      const box = this.bounds(other);
      if (ray.intersectBox(box, at) && (!hit || at.distanceTo(ray.origin) < hit.distance)) {
        hit = { point: new THREE.Vector3(at.x, box.max.y, at.z), normal: UP, distance: at.distanceTo(ray.origin) };
      }
    }
    const yaw = new THREE.Quaternion().setFromAxisAngle(UP, this.facing(prop));

    if (prop.wall) {
      if (hit && Math.abs(hit.normal.y) < 0.3) {
        const quaternion = new THREE.Quaternion().setFromAxisAngle(UP, Math.atan2(hit.normal.x, hit.normal.z));
        const position = hit.point.clone().addScaledVector(hit.normal, 0.006 - prop.box.min.z);
        // Whole and inside the room, even when aimed at a corner
        const b = this.footprint(prop, quaternion);
        position.x = THREE.MathUtils.clamp(position.x, -wall.x - b.min.x, wall.x - b.max.x);
        position.y = THREE.MathUtils.clamp(position.y, 0.16 - b.min.y, 3.4 - b.max.y);
        position.z = THREE.MathUtils.clamp(position.z, -wall.z - b.min.z, wall.z - b.max.z);
        const spot = b.translate(position);
        const middle = spot.getCenter(new THREE.Vector3());
        const along = new THREE.Vector3(hit.normal.z, 0, -hit.normal.x);
        const blocked = [[along, prop.box.max.x], [along.clone().negate(), -prop.box.min.x], [UP, spot.max.y - middle.y], [DOWN, middle.y - spot.min.y]]
          .some(([dir, far]) => grid.cast(middle, dir, far - 0.01))
          || this.props.some(o => o !== prop && o.hung && o.room === prop.room && this.bounds(o).intersectsBox(spot));
        if (blocked) return { refuse: 'ตรงนี้มีของบังอยู่' };
        return { position, quaternion, hang: true };
      }
      // Off the wall it lies on its back
      yaw.multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), -Math.PI / 2));
    }
    const quaternion = yaw.multiply(prop.restQ);
    const box = this.footprint(prop, quaternion);
    const half = new THREE.Vector3((box.max.x - box.min.x) / 2, 0, (box.max.z - box.min.z) / 2);
    const height = box.max.y - box.min.y;

    // p is the middle of the underside
    const p = hit ? hit.point.clone() : ray.origin.clone().addScaledVector(ray.direction, 1.7);
    if (hit && hit.normal.y < 0.6) {
      p.addScaledVector(hit.normal, Math.min(0.5, Math.max(half.x, half.z)) + 0.02);
      if (hit.normal.y < -0.3) p.y -= height + 0.03;
    }
    p.y = Math.max(0.01, p.y);

    // Keep clear of walls and furniture sides, then of whatever stands there
    const side = new THREE.Vector3();
    const probe = new THREE.Vector3();
    for (let pass = 0; pass < 2; pass++) {
      for (const [x, z, h] of [[1, 0, half.x], [-1, 0, half.x], [0, 1, half.z], [0, -1, half.z]]) {
        const near = grid.cast(probe.set(p.x, p.y + Math.min(0.06, height / 2), p.z), side.set(x, 0, z), h + 0.01);
        if (near) p.addScaledVector(side, near.distance - h - 0.01);
      }
      p.x = THREE.MathUtils.clamp(p.x, half.x - wall.x, wall.x - half.x);
      p.z = THREE.MathUtils.clamp(p.z, half.z - wall.z, wall.z - half.z);
      for (const other of this.standing(prop)) {
        const b = this.bounds(other);
        if ((other.flat && p.y > b.max.y - 0.02) || p.y > b.max.y || p.y + height < b.min.y) continue;
        const dx = Math.min(p.x + half.x - b.min.x, b.max.x - p.x + half.x);
        const dz = Math.min(p.z + half.z - b.min.z, b.max.z - p.z + half.z);
        if (dx <= 0 || dz <= 0) continue;
        if (dx < dz) p.x += Math.sign(p.x - (b.min.x + b.max.x) / 2 || 1) * (dx + 0.004);
        else p.z += Math.sign(p.z - (b.min.z + b.max.z) / 2 || 1) * (dz + 0.004);
      }
    }

    if (cleanup.over(prop.room, p, half)) return { refuse: 'วางบนถังขยะไม่ได้' };
    const ground = this.groundBelow(prop, p);
    if (this.stationAt(p.x, p.z, ground.y)) return { refuse: 'โต๊ะนี้มีการทดลองอยู่ วางที่อื่นนะ' };
    if (this.onApparatus(p.x, p.z, ground.y, Math.min(half.x, half.z))) return { refuse: 'ตรงนี้มีอุปกรณ์ตั้งอยู่' };
    const above = grid.cast(probe.set(p.x, ground.y + 0.02, p.z), UP, height);
    if (above) return { refuse: 'ช่องนี้เตี้ยเกินไป' };
    const offset = new THREE.Vector3((box.min.x + box.max.x) / 2, box.min.y, (box.min.z + box.max.z) / 2);
    return { position: p.clone().sub(offset), quaternion, floor: ground.y - offset.y, support: ground.support, mark: new THREE.Vector3(p.x, ground.y, p.z), radius: Math.max(half.x, half.z) };
  }

  standing(except) {
    return this.props.filter(o => o !== except && o.room === except.room && o !== this.held?.prop && !o.inHolder && !o.hung);
  }

  /** First thing below a point that can carry something. */
  groundBelow(prop, p) {
    const from = new THREE.Vector3(p.x, p.y + 0.03, p.z);
    const hit = this.grid(prop.room).cast(from, DOWN, 10);
    let y = Math.max(hit ? hit.point.y : 0, this.trayTop(prop, p));
    let support = null;
    for (const other of this.standing(prop)) {
      if (!other.flat) continue;
      const b = this.bounds(other);
      if (other.motion?.floor != null) b.translate(new THREE.Vector3(0, other.motion.floor - other.object.position.y, 0));
      if (p.x > b.min.x && p.x < b.max.x && p.z > b.min.z && p.z < b.max.z && b.max.y <= from.y + 0.01 && b.max.y > y) {
        y = b.max.y;
        support = other;
      }
    }
    return { y, support };
  }

  /** The fire table can be cluttered with other things; they stand on its tray. */
  trayTop(prop, p) {
    const st = this.app.burnStation;
    if (prop.room !== 'classroom' || !st.isPlaced || p.y < 0.78) return 0;
    const top = st.basePosition.y + 0.023;
    return Math.abs(p.x - st.basePosition.x) < 1.05 && Math.abs(p.z - st.basePosition.z) < 0.46 ? top : 0;
  }

  onApparatus(x, z, y, radius = 0) {
    const st = this.app.burnStation;
    if (this.app.activeRoom !== 'classroom' || !st.isPlaced || y < 0.7 || y > 1.1) return false;
    return st.solids.some(([sx, sz, r]) => Math.hypot(x - st.basePosition.x - sx, z - st.basePosition.z - sz) < r + radius);
  }

  stationAt(x, z, y) {
    if (y < 0.7 || y > 1.2) return null;
    return this.app.handsOn && [this.app.microStation, ...this.app.handsOn.stations]
      .find(s => (s.room || 'classroom') === this.app.activeRoom && s.isPlaced && s !== this.app.burnStation && Math.abs(x - s.basePosition.x) < 1.24 && Math.abs(z - s.basePosition.z) < 0.56);
  }

  release(ray = this.aimRay()) {
    const { prop } = this.held;
    // Pointing a tool at the place it came from hangs it back there
    if (prop.use) {
      const home = this.rooms[prop.room].group.localToWorld(prop.home.position.clone()).add(prop.box.getCenter(new THREE.Vector3()));
      if (home.distanceTo(ray.origin) < REACH && ray.distanceToPoint(home) < 0.35) return this.sendHome();
    }
    const spot = this.solve(prop, ray);
    if (spot.bin && !spot.bin.paper) spot.refuse = `กระดาษเช็ดมือทิ้งที่ถัง "${this.app.cleanup.bins.find(b => b.room === prop.room && b.paper).th}"`;
    if (spot.refuse) {
      fx.label(ray.origin.clone().addScaledVector(ray.direction, 1.2), spot.refuse, '#b45309', 0.6);
      return;
    }
    this.letGo();
    if (spot.bin) return this.app.cleanup.toss(prop, spot.bin);
    if (prop.paper) this.app.cleanup.crumple(prop);
    prop.hung = Boolean(spot.hang);
    prop.support = spot.support || null;
    prop.motion = { from: this.pose(prop.object), to: spot, t: 0, time: 0.2, floor: spot.hang ? null : spot.floor, speed: 0 };
    this.moving.add(prop);
  }

  /** Things stacked on something that is taken away fall down. */
  dropWhatWasOn(prop, from = prop) {
    const fallen = this.props.filter(p => p.support === prop).sort((a, b) => a.object.position.y - b.object.position.y);
    fallen.forEach(p => {
      const b = this.bounds(p);
      const offset = b.min.y - p.object.position.y;
      const ground = this.groundBelow(p, new THREE.Vector3((b.min.x + b.max.x) / 2, b.min.y, (b.min.z + b.max.z) / 2));
      p.support = ground.support;
      p.fellFrom = from;
      const here = this.pose(p.object);
      p.motion = { from: here, to: here, t: 1, time: 0.01, floor: ground.y - offset, speed: 0 };
      this.moving.add(p);
      // Whatever is on top of this one comes down with it
      this.dropWhatWasOn(p, from);
    });
  }

  findSupports() {
    this.props.forEach(p => this.findSupport(p));
  }

  findSupport(p) {
    p.hung = Boolean(p.wall && !p.inHolder);
    if (p.inHolder || p.wall) return;
    const b = this.bounds(p);
    const x = (b.min.x + b.max.x) / 2;
    const z = (b.min.z + b.max.z) / 2;
    p.support = this.standing(p).find(o => {
      const under = this.bounds(o);
      return o.flat && Math.abs(under.max.y - b.min.y) < 0.012 && x > under.min.x && x < under.max.x && z > under.min.z && z < under.max.z;
    }) || null;
  }

  /** Big things on the floor are walked around, wherever they stand. */
  updateObstacle(prop) {
    if (!prop.big) return;
    const b = this.bounds(prop);
    const blocks = this.held?.prop !== prop && b.min.y < 1;
    setObstacle(prop.room, prop, blocks ? [b.min.x, b.max.x, b.min.z, b.max.z] : null);
  }

  /* ---------------- every frame ---------------- */

  update(delta) {
    this.hideFinePrint();
    if (this.held?.prop.use) this.use(delta);
    if (this.held) this.carry();
    this.moving.forEach(prop => this.advance(prop, delta));
    // An experiment set up on a table clears whatever was left there
    if (this.app.activeRoom === 'classroom' && !this.held && !this.moving.size) {
      const now = performance.now();
      if (now - (this.checked || 0) > 400) {
        this.checked = now;
        this.props.forEach(p => {
          if (p.room !== 'classroom' || p.inHolder || p.hung) return;
          const { x, y, z } = p.object.position;
          // Set up over it, the fire tray would bury what was left on the bare table
          const buried = !p.burnt && this.trayTop(p, p.object.position) && this.bounds(p).min.y < this.app.burnStation.basePosition.y + 0.018;
          if (buried || this.stationAt(x, z, y)) this.sendHome(p);
        });
      }
    }
  }

  /** Labels nobody can read from here are not worth a draw call. */
  hideFinePrint() {
    const now = performance.now();
    if (now - (this.printed || 0) < 250) return;
    this.printed = now;
    const eye = this.app.camera.getWorldPosition(new THREE.Vector3());
    const at = new THREE.Vector3();
    this.fine.forEach(([mesh, prop]) => {
      if (prop.room === this.app.activeRoom) mesh.visible = at.setFromMatrixPosition(prop.object.matrixWorld).distanceTo(eye) < 4;
    });
  }

  carry() {
    const { app, held } = this;
    const { prop, controller } = held;
    if (app.activeRoom !== prop.room || app.isLookingThroughEyepiece) return this.sendHome();
    const node = controller || app.camera;
    node.updateWorldMatrix(true, false);
    const size = prop.box.getSize(new THREE.Vector3());
    const s = Math.max(size.x, size.y, size.z);
    const view = controller
      ? new THREE.Vector3(0, 0, -(0.08 + s * 0.6))
      : new THREE.Vector3(0.1 + s * 0.24, -(0.1 + s * 0.2), -THREE.MathUtils.clamp(0.36 + s * 0.8, 0.42, 1.6));
    if (prop.use === 'spray' && !controller) view.add(new THREE.Vector3(0.14, -0.14, 0)); // keep the fire in sight
    const target = view.applyMatrix4(node.matrixWorld);
    // Flat things are tipped up so their face shows
    const tilt = prop.wall ? 0 : prop.flat && size.y < 0.1 ? 0.85 : 0.12;
    // The hose points away from whoever holds it
    const quaternion = new THREE.Quaternion().setFromAxisAngle(UP, this.facing(prop) + (prop.use === 'spray' ? Math.PI : 0))
      .multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), tilt)).multiply(prop.restQ);
    const middle = prop.box.getCenter(new THREE.Vector3()).applyQuaternion(quaternion.clone().multiply(prop.restQ.clone().invert()));
    target.sub(middle);
    const k = ease(Math.min(1, (performance.now() - held.since) / 220));
    prop.object.position.lerpVectors(held.from.position, target, k);
    prop.object.quaternion.slerpQuaternions(held.from.quaternion, quaternion, k);

    const now = performance.now();
    if (now - held.aimed > 90) {
      held.aimed = now;
      const spot = this.solve(prop, this.aimRay());
      this.ring.visible = Boolean(spot.mark);
      if (spot.mark) {
        this.ring.position.copy(spot.mark).y += 0.006;
        this.ring.scale.setScalar(THREE.MathUtils.clamp(spot.radius * 1.15, 0.04, 0.4));
      }
    }
  }

  advance(prop, delta) {
    const m = prop.motion;
    const { object } = prop;
    if (m.t < 1) {
      m.t = Math.min(1, m.t + delta / m.time);
      const k = ease(m.t);
      object.position.lerpVectors(m.from.position, m.to.position, k);
      object.quaternion.slerpQuaternions(m.from.quaternion, m.to.quaternion, k);
      if (m.t < 1) return;
    }
    if (m.floor != null && object.position.y > m.floor + 0.0005) {
      m.speed += 9.8 * delta;
      object.position.y -= m.speed * delta;
      if (object.position.y > m.floor) return;
      object.position.y = m.floor;
      if (m.speed > 1.3 && !m.bounced) {
        m.bounced = true;
        sound.playPutDown(prop.glass, Math.min(1, m.speed / 4));
        m.speed *= -0.22;
        object.position.y += 0.001;
        return;
      }
    } else if (m.floor != null) object.position.y = m.floor;
    if (!m.bounced) sound.playPutDown(prop.glass, 0.35);
    prop.motion = null;
    this.moving.delete(prop);
    this.showContactShadow(prop, true);
    if (m.home) this.findSupport(prop);
    this.updateObstacle(prop);
    this.app.refreshShadowsSoon();
  }
}

import * as THREE from 'three';
import { HIDDEN } from './vrBatch.js';
import { fx } from './effects.js';

// Where a carried tool sits in front of the camera, unless the item says otherwise
const VIEW = { pos: [0.1, -0.1, -0.34], rot: [0.3, 0.35, 0] };

/**
 * Pick up and drag things with the mouse, a finger or a VR controller.
 * Stations list `grabbables`:
 *   { object, height, enabled?(), start?(p), move(p), end?(p), tap?() }
 * `height` is the drag plane above the station origin and `p` is a point on
 * that plane in station space.
 *
 * `sticky` items are tools: one click puts them in the hand, where they follow
 * the pointer (hold). Pressing and holding uses them (press, move, release).
 * A quick click sets them down only where they belong: the spot they started
 * on, marked by a frame (putBack), or a target the item itself `accepts`
 * (place). Anywhere else they stay in the hand. Esc or right-click also
 * returns them (an item that acts on every press can keep quick clicks `quiet`). With a mouse it plays like a first-person game: the mouse looks
 * around, the tool is carried in front of you, and pressing brings it to
 * whatever the crosshair points at. Dragging a part turns the view too.
 */
const QUICK_CLICK_MS = 300;
// A laser held at arm's length shakes far more than a mouse does
const STILL = { mouse: 0.012, controller: 0.06 };
const VR_REACH = 2.6; // m from the table's centre to the headset
export class HandsOn {
  constructor(app, stations) {
    this.app = app;
    this.stations = stations;
    this.drag = null; // pressed and dragged, let go to drop
    this.held = null; // a tool that stays in the hand
    this.press = null; // the button is down while a tool is held
    this.ray = new THREE.Raycaster();
    this.ray.layers.enable(HIDDEN);
    this.ndc = new THREE.Vector2();
    this.plane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
    this.point = new THREE.Vector3();
    // Frame on the table showing where the tool in hand may be set down
    this.homes = new Map();
    this.spot = new THREE.Mesh(new THREE.BufferGeometry(), new THREE.MeshBasicMaterial({ color: 0x22c55e, side: THREE.DoubleSide }));
    this.spot.raycast = () => {};
    this.spot.visible = false;
    app.scene.add(this.spot);
    this.hud = document.createElement('div');
    this.hud.id = 'hold-hint';
    this.hud.textContent = 'ขยับเมาส์เพื่อมอง · กดค้างเพื่อใช้ · คลิกที่กรอบเขียวเพื่อวาง · Esc เก็บเข้าที่';
    document.body.appendChild(this.hud);

    const canvas = app.renderer.domElement;
    canvas.style.touchAction = 'none';
    // Capture on window so a grab wins over look-around and click handling
    window.addEventListener('pointerdown', e => this.onDown(e), true);
    window.addEventListener('pointermove', e => this.onMove(e), true);
    ['pointerup', 'pointercancel'].forEach(type => window.addEventListener(type, () => this.onUp(), true));
    window.addEventListener('keydown', e => e.code === 'Escape' && this.putBack());
    window.addEventListener('contextmenu', e => {
      if (!this.held) return;
      e.preventDefault();
      this.putBack();
    }, true);

    // Esc releases the captured mouse, which also puts the tool away
    document.addEventListener('pointerlockchange', () => {
      const follow = this.held?.follow;
      if (!follow) return;
      if (document.pointerLockElement) follow.captured = true;
      else if (follow.captured) this.putBack();
    });

    app.vrControls?.controllers.forEach(controller => {
      controller.addEventListener('selectstart', () => {
        if (this.held) {
          if (this.held.controller === controller) this.startPress(this.controllerRay(controller));
          return;
        }
        // Menus and the eyepiece view come first; never grab through them
        if (app.looseProps?.held || app.vrPanels?.isOpen || app.microStation.vrOcularMode) return;
        const found = this.find(this.controllerRay(controller), 10);
        if (!found || this.distanceTo(found.station) > VR_REACH) return;
        this.begin(found, { controller });
        if (found.item.sticky) fx.label(found.station.group.localToWorld(new THREE.Vector3(0, 0.3, -0.4)), 'กดค้าง = ใช้ · กดสั้นที่กรอบเขียว = วาง', '#132033', 0.6);
      });
      // Grip hangs the tool back where it belongs
      controller.addEventListener('squeezestart', () => this.putBack());
      // `select` fires just before this, so clicks stay suppressed during a grab
      controller.addEventListener('selectend', () => {
        if ((this.drag || this.held)?.controller === controller) this.onUp();
      });
    });
  }

  /** How far the player's head is from a station, along the floor. */
  distanceTo(station) {
    const head = this.app.camera.getWorldPosition(new THREE.Vector3());
    return Math.hypot(head.x - station.basePosition.x, head.z - station.basePosition.z);
  }

  get busy() {
    return this.drag !== null || this.held !== null;
  }

  controllerRay(controller) {
    controller.updateMatrixWorld(true);
    this.ray.ray.origin.setFromMatrixPosition(controller.matrixWorld);
    this.ray.ray.direction.set(0, 0, -1).transformDirection(controller.matrixWorld);
    this.ray.camera = this.app.camera;
    return this.ray;
  }

  screenRay() {
    this.ray.setFromCamera(this.ndc, this.app.camera);
    return this.ray;
  }

  /** The grabbable under the ray, if it is the first usable thing there. */
  find(ray, reach) {
    for (const hit of ray.intersectObjects(this.app.interactiveObjects, true)) {
      if (hit.distance > reach) return null;
      if (!this.app.findInteractiveAncestor(hit.object)) continue;
      for (let node = hit.object; node; node = node.parent) {
        for (const station of this.stations) {
          const item = station.isPlaced && !station.onFire && station.grabbables?.find(g => g.object === node);
          if (item && (!item.enabled || item.enabled())) return { station, item };
        }
      }
      return null;
    }
    return null;
  }

  locate(ray, target = this.drag || this.held) {
    const { station, item } = target;
    this.plane.constant = -(station.group.position.y + item.height);
    if (!ray.ray.intersectPlane(this.plane, this.point)) return null;
    const p = station.group.worldToLocal(this.point.clone());
    station.sight = { from: station.group.worldToLocal(ray.ray.origin.clone()), to: p.clone() };
    return p;
  }

  begin(found, extra) {
    const grab = { ...found, ...extra, moved: 0 };
    const p = this.locate(extra.controller ? this.ray : this.screenRay(), grab);
    if (!p) return;
    this.app.wellness?.touch(found.station);
    if (found.item.sticky) {
      this.held = grab;
      this.held.last = p;
      this.showSpot(found);
      found.item.pick?.();
      if (extra.mouse) this.startFollow(extra, p);
      found.item.hold(p);
      return;
    }
    this.drag = grab;
    this.drag.first = p;
    this.drag.last = p;
    this.drag.item.start?.(p);
  }

  /** Where a tool rests before it is first picked up is where it goes back. */
  showSpot({ station, item: { object } }) {
    if (!this.homes.has(object)) {
      object.updateWorldMatrix(true, true);
      this.homes.set(object, new THREE.Box3().setFromObject(object).expandByScalar(0.02));
    }
    const { min, max } = this.homes.get(object);
    const x = (max.x - min.x) / 2;
    const z = (max.z - min.z) / 2;
    const rect = (path, hx, hz) => {
      path.moveTo(-hx, -hz);
      path.lineTo(hx, -hz);
      path.lineTo(hx, hz);
      path.lineTo(-hx, hz);
      return path;
    };
    const frame = rect(new THREE.Shape(), x, z);
    frame.holes.push(rect(new THREE.Path(), x - 0.007, z - 0.007));
    this.spot.geometry.dispose();
    this.spot.geometry = new THREE.ShapeGeometry(frame).rotateX(Math.PI / 2);
    // Never let it sink into the tray that covers the table
    const y = Math.max(min.y + 0.026, station.group.position.y + 0.032);
    this.spot.position.set((min.x + max.x) / 2, y, (min.z + max.z) / 2);
  }

  startFollow(extra, p) {
    const { app } = this;
    this.held.follow = { target: p.clone(), x: extra.x, y: extra.y, captured: app.isPointerLocked };
    document.body.classList.add('holding');
    if (!app.isPointerLocked) app.renderer.domElement.requestPointerLock()?.catch?.(() => {});
  }

  /** Tidy up once the tool leaves the hand; the view stays where it is. */
  endFollow(follow) {
    if (!follow) return;
    document.body.classList.remove('holding');
  }

  /** Turn the head by a mouse movement, for when the mouse is not captured. */
  look(dx, dy) {
    const { app } = this;
    app.yaw -= dx * 0.0022;
    app.pitch = THREE.MathUtils.clamp(app.pitch - dy * 0.0022, -1.42, 1.42);
    app.updateCameraTransform();
  }

  /** Work out what the crosshair points at and show the tool accordingly. */
  aim() {
    const { follow, item } = this.held;
    const { camera } = this.app;
    camera.updateMatrixWorld();
    this.ndc.set(0, 0);
    const p = this.locate(this.screenRay());
    if (p) {
      // Stay over the table even when looking past it
      p.x = THREE.MathUtils.clamp(p.x, -0.75, 0.75);
      p.z = THREE.MathUtils.clamp(p.z, -0.35, 0.45);
      follow.target.copy(p);
    }
    this.held.last = follow.target.clone();
    const tool = item.object;
    tool.quaternion.identity();
    if (this.press) {
      this.press.moved = Math.max(this.press.moved, follow.target.distanceTo(this.press.first));
      (item.use || item.hold)(this.held.last);
    } else {
      item.hold(this.held.last);
      this.carry(tool, item.view || VIEW);
    }
  }

  /** Put the tool in front of the camera, as if held in the right hand (no hand is drawn). */
  carry(tool, view) {
    const { camera } = this.app;
    const parent = tool.parent;
    parent.updateWorldMatrix(true, false);
    tool.position.copy(parent.worldToLocal(camera.localToWorld(new THREE.Vector3(...view.pos))));
    const turn = new THREE.Quaternion().setFromEuler(new THREE.Euler(...view.rot));
    const world = camera.getWorldQuaternion(new THREE.Quaternion()).multiply(turn);
    tool.quaternion.copy(parent.getWorldQuaternion(new THREE.Quaternion()).invert().multiply(world));
  }

  startPress(ray) {
    const p = this.held.follow ? this.held.follow.target.clone() : this.locate(ray);
    if (!p) return;
    this.press = { at: performance.now(), first: p, moved: 0 };
    this.held.last = p;
    this.held.item.press?.(p);
  }

  putBack() {
    if (!this.held) return;
    const { item, follow } = this.held;
    if (this.press) item.release?.();
    this.held = null;
    this.press = null;
    this.app.renderer.domElement.style.cursor = '';
    item.object.quaternion.identity();
    item.putBack();
    this.spot.visible = false;
    this.endFollow(follow);
  }

  follow(ray) {
    const p = this.locate(ray);
    if (!p) return;
    if (this.held) {
      this.held.last = p;
      if (!this.press) return this.held.item.hold(p);
      this.press.moved = Math.max(this.press.moved, p.distanceTo(this.press.first));
      (this.held.item.use || this.held.item.hold)(p);
      return;
    }
    this.drag.moved = Math.max(this.drag.moved, p.distanceTo(this.drag.first));
    this.drag.last = p;
    this.drag.item.move(p);
  }

  setPointer(e) {
    if (this.app.isPointerLocked) this.ndc.set(0, 0);
    else this.ndc.set((e.clientX / window.innerWidth) * 2 - 1, -(e.clientY / window.innerHeight) * 2 + 1);
  }

  onDown(e) {
    const canvas = this.app.renderer.domElement;
    if (e.target !== canvas || this.app.renderer.xr.isPresenting || this.app.isLookingThroughEyepiece) return;
    if (document.querySelector('#quiz-modal:not(.hidden), #lab-notebook-modal:not(.hidden), #ai-dialogue-panel:not(.hidden)')) return;
    if (e.button > 0 || this.app.looseProps?.held) return;
    if (this.held) {
      e.stopImmediatePropagation();
      e.preventDefault();
      if (!this.app.isPointerLocked) this.setPointer(e);
      this.startPress(this.screenRay());
      return;
    }
    this.setPointer(e);
    const found = this.find(this.screenRay(), 4.5);
    if (!found) return;
    e.stopImmediatePropagation();
    e.preventDefault();
    this.begin(found, { mouse: e.pointerType === 'mouse', x: e.clientX, y: e.clientY });
    canvas.style.cursor = 'grabbing';
  }

  onMove(e) {
    const canvas = this.app.renderer.domElement;
    const active = this.drag || this.held;
    if (active && !active.controller) {
      e.stopImmediatePropagation();
      if (this.app.isPointerLocked) return; // the normal mouse look turns the view
      // With a mouse the view follows the work, both for tools and for dragged parts
      const last = active.follow || (active.mouse && active);
      if (last) {
        this.look(e.clientX - last.x, e.clientY - last.y);
        last.x = e.clientX;
        last.y = e.clientY;
        return;
      }
      this.setPointer(e);
      this.follow(this.screenRay());
    } else if (!active && e.target === canvas && !this.app.isPointerLocked) {
      this.setPointer(e);
      canvas.style.cursor = this.find(this.screenRay(), 4.5) ? 'grab' : '';
    }
  }

  onUp() {
    if (this.drag) return this.drop();
    // The release that picked a tool up does nothing
    if (!this.held || !this.press) return;
    const { item, last, follow } = this.held;
    const still = this.held.controller ? STILL.controller : STILL.mouse;
    const quick = performance.now() - this.press.at < QUICK_CLICK_MS && this.press.moved < still;
    this.press = null;
    item.release?.();
    if (quick) {
      const target = item.accepts?.(last);
      // Carried with the mouse, it goes where the crosshair is, not the cursor
      if (follow) this.ndc.set(0, 0);
      const ray = this.held.controller ? this.controllerRay(this.held.controller) : this.screenRay();
      if (target || ray.ray.intersectsBox(this.homes.get(item.object))) {
        this.held = null;
        this.spot.visible = false;
        this.app.renderer.domElement.style.cursor = '';
        item.object.quaternion.identity();
        if (target) item.place(last);
        else item.putBack();
        this.endFollow(follow);
        this.app.refreshShadowsSoon();
        return;
      }
      const above = this.spot.position.clone();
      above.y += 0.24;
      if (!item.quiet?.(last)) fx.label(above, 'วางได้ที่กรอบสีเขียวเท่านั้น', '#b45309', 0.45);
    }
    if (!follow) item.hold(last);
  }

  drop() {
    const { item, last, moved } = this.drag;
    this.drag = null;
    this.app.renderer.domElement.style.cursor = '';
    item.end?.(last);
    if (moved < 0.012) item.tap?.();
    this.app.refreshShadowsSoon();
  }

  update() {
    // Walking away from the table hangs the tool back up
    if (this.held) {
      const away = this.distanceTo(this.held.station) > (this.held.controller ? VR_REACH + 0.4 : 2);
      if (away || this.app.activeRoom !== (this.held.station.room || 'classroom') || this.app.isLookingThroughEyepiece) this.putBack();
    }
    if (this.held?.follow) this.aim();
    // A dragged part keeps its place on screen while the view turns with it
    if (this.drag?.mouse) {
      this.app.camera.updateMatrixWorld();
      this.follow(this.screenRay());
    }
    // Hidden while working, so nothing sits over the job
    this.spot.visible = Boolean(this.held) && !this.press;
    const active = this.drag || this.held;
    if (active?.controller) {
      this.follow(this.controllerRay(active.controller));
      // The "press Trigger" tooltip would sit on top of the work
      const tip = this.app.vrControls?.hoverTooltipMesh;
      if (tip) tip.visible = false;
    }
  }
}

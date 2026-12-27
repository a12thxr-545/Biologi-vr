import * as THREE from 'three';
import { sound } from './audio.js';
import { fx } from './effects.js';
import { panelBase, text, card } from './panelKit.js';
import { mat, chrome, put, rbox, tube } from './models/kit.js';
import { stationTray, stationScreen } from './models/station.js';

/**
 * Base for step-by-step bench experiments done by hand: tools that stick to
 * the pointer, lines to trace, a result screen and part descriptions.
 */
export class BenchStation {
  constructor(scene, basePosition, { title, accent, steps, parts = {} }) {
    this.basePosition = basePosition;
    this.group = new THREE.Group();
    this.group.position.copy(basePosition);
    scene.add(this.group);
    this.isPlaced = true;
    this.interactiveObjects = [];
    this.grabbables = [];
    this.tools = [];
    this.paths = [];
    Object.assign(this, { title, accent, steps, parts, step: 0, selected: null, hintClock: 0, dirty: true });
    stationTray(this.group);
    this.screen = stationScreen(this.group, 0.66, -0.34, -0.36);
  }

  setPlaced(placed) {
    this.isPlaced = placed;
    this.group.visible = placed;
  }

  get done() {
    return this.step >= this.steps.length - 1;
  }

  get progress() {
    return this.done ? 1 : Math.min(1, this.stepProgress());
  }

  stepProgress() {
    return 0;
  }

  addClick(object, data) {
    object.userData = { ...data, owner: this };
    if (!this.interactiveObjects.includes(object)) this.interactiveObjects.push(object);
  }

  /** Invisible volume that makes a small thing easy to grab. */
  hitBox(parent, w, h, d, x = 0, y = 0, z = 0) {
    const box = put(parent, new THREE.BoxGeometry(w, h, d), new THREE.MeshBasicMaterial({ transparent: true, opacity: 0, depthWrite: false }), x, y, z);
    box.castShadow = false;
  }

  world(x, y, z) {
    return this.group.localToWorld(new THREE.Vector3(x, y, z));
  }

  say(text, at = [-0.1, 0.36, 0], color = '#0f7b6c') {
    fx.label(this.world(...at), text, color, 0.45);
  }

  hint(text) {
    if (performance.now() - this.hintClock < 2000) return;
    this.hintClock = performance.now();
    this.say(text, undefined, '#b45309');
  }

  goStep(step) {
    this.step = step;
    sound.playAtpSparkle();
    if (this.done) fx.burst(this.world(-0.1, 0.2, 0), 0x10b981, 34);
    this.say(this.done ? 'สำเร็จ! คลิกชิ้นส่วนเพื่อศึกษา' : this.steps[step].title);
    this.refresh();
  }

  refresh() {
    this.paths.forEach(path => (path.group.visible = path.step === this.step || (path.keep && this.step > path.step && path.index > 0)));
    this.paths.forEach(path => (path.guide.visible = path.step === this.step));
    this.dirty = true;
  }

  goHome(object, home) {
    const from = object.position.clone();
    fx.animate(null, 0.3, t => object.position.lerpVectors(from, home, t), () => object.position.copy(home));
  }

  /**
   * A tool that stays in the hand. Its origin is the working end; `down` runs
   * while the button is held. `upright` tools (bottles, pestle) do not lean.
   */
  tool({ name, home, build, height = 0.1, upright = false, lift = 0.05, returns = false, view, surface, down, up, enabled, lean = 0 }) {
    const group = new THREE.Group();
    build(group);
    const at = new THREE.Vector3(...home);
    group.position.copy(at);
    this.group.add(group);
    this.addClick(group, { isStationTool: true, name: `${name} (คลิกเพื่อหยิบ)` });
    const top = p => (surface ? surface(p) : 0.03);
    const pose = (p, pressed) => {
      group.rotation.set(upright ? 0 : -0.6, 0, pressed ? lean : 0);
      group.position.set(p.x, top(p) + (pressed ? 0 : lift), p.z);
    };
    const act = p => {
      pose(p, true);
      down?.(p, group);
    };
    this.grabbables.push({
      object: group,
      height,
      sticky: true,
      enabled,
      view: view || (upright ? { pos: [0.17, -0.2, -0.52], rot: [0, 0, 0] } : { pos: [0.07, -0.08, -0.45], rot: [0.3, 0.35, 0] }),
      pick: () => sound.playClick(),
      hold: p => pose(p, false),
      press: act,
      use: act,
      release: () => up?.(group),
      place: p => {
        // Vessels go back to their own spot so they never land on the glassware
        if (returns) {
          group.rotation.set(0, 0, 0);
          return this.goHome(group, at);
        }
        group.rotation.set(0, 0, 0);
        group.position.set(p.x, 0.03, p.z);
        sound.playMechanicalKnob();
      },
      putBack: () => {
        group.rotation.set(0, 0, 0);
        this.goHome(group, at);
      }
    });
    this.tools.push({ group, home: at });
    return group;
  }

  /** Tweezers; `pinch(p)` returns { move(p), end() } for what is under them. */
  forceps(home, pinch, extra = {}) {
    let held = null;
    return this.tool({
      name: 'คีม',
      home,
      ...extra,
      build: g => {
        [-1, 1].forEach(s => put(g, tube([[s * 0.016, 0, 0.24], [s * 0.012, 0.004, 0.1], [0, 0, 0]], 0.0042, 16, 8), chrome()));
        this.hitBox(g, 0.07, 0.05, 0.26, 0, 0, 0.12);
      },
      down: p => {
        if (held === null) held = pinch(p) || false;
        if (held) held.move(p);
      },
      up: () => {
        if (held) held.end();
        held = null;
      }
    });
  }

  scalpel(home, extra) {
    return this.tool({
      name: 'มีดผ่าตัด',
      home,
      ...extra,
      build: g => {
        const blade = new THREE.Shape();
        blade.moveTo(0, 0);
        blade.quadraticCurveTo(0.012, -0.016, 0.065, -0.006);
        blade.lineTo(0.065, 0.008);
        put(g, new THREE.ExtrudeGeometry(blade, { depth: 0.002, bevelEnabled: false }), chrome()).rotation.y = -Math.PI / 2;
        put(g, rbox(0.02, 0.013, 0.2, 0.005), chrome(), 0, 0, 0.16);
        this.hitBox(g, 0.06, 0.05, 0.28, 0, 0, 0.13);
      }
    });
  }

  /** A dashed line to follow with a tool tip. `points` are station-local. */
  path(step, points, { color = 0x1d4ed8, trail = 0x8f1620, radius = 0.004, keep = false, reach = 0.035, done } = {}) {
    const group = new THREE.Group();
    const guide = new THREE.Group();
    const curve = new THREE.CatmullRomCurve3(points.map(p => new THREE.Vector3(...p)));
    const dense = curve.getSpacedPoints(Math.max(8, Math.round(curve.getLength() / 0.016)));
    const dash = new THREE.MeshBasicMaterial({ color });
    const dot = new THREE.SphereGeometry(0.0035, 8, 6);
    dense.forEach(p => (put(guide, dot, dash, p.x, p.y, p.z).castShadow = false));
    const start = put(guide, new THREE.TorusGeometry(0.014, 0.0035, 8, 24), new THREE.MeshBasicMaterial({ color: 0x22c55e }), dense[0].x, dense[0].y + 0.004, dense[0].z);
    start.rotation.x = Math.PI / 2;
    const line = new THREE.Mesh(new THREE.BufferGeometry(), mat(trail, 0.35));
    line.visible = false;
    group.add(guide, line);
    this.group.add(group);
    const path = { step, group, guide, start, line, dense, index: 0, keep, reach, radius, done };
    this.paths.push(path);
    return path;
  }

  /** Advance the line only as far as the tip has really gone. */
  trace(path, p) {
    if (this.step !== path.step) return;
    const { dense } = path;
    let moved = false;
    // Look a few points ahead so a quick stroke does not stall
    for (let ahead = path.index; ahead < Math.min(dense.length, path.index + 4); ahead++) {
      if (Math.hypot(p.x - dense[ahead].x, p.z - dense[ahead].z) < path.reach) {
        path.index = ahead + 1;
        moved = true;
      }
    }
    if (!moved) return;
    const last = dense[Math.min(dense.length - 1, path.index)];
    path.start.position.set(last.x, last.y + 0.004, last.z);
    if (path.index > 1) {
      path.line.geometry.dispose();
      path.line.geometry = tube(dense.slice(0, path.index).map(v => [v.x, v.y + 0.002, v.z]), path.radius, path.index * 3, 6);
      path.line.visible = true;
    }
    if (path.index % 4 === 0) sound.playStir();
    this.dirty = true;
    if (path.index >= dense.length) {
      this.goStep(this.step + 1);
      path.done?.();
    }
  }

  select(id) {
    this.selected = id;
    sound.playClick();
    this.dirty = true;
  }

  handleClick(obj) {
    const d = obj.userData;
    if (d.owner !== this) return false;
    if (d.part && this.done) this.select(d.part);
    else this.hint(this.steps[this.step].title);
    return true;
  }

  reset() {
    this.step = 0;
    this.selected = null;
    this.tools.forEach(({ group, home }) => {
      group.position.copy(home);
      group.rotation.set(0, 0, 0);
    });
    this.paths.forEach(path => {
      path.index = 0;
      path.line.visible = false;
      path.start.position.copy(path.dense[0]).y += 0.004;
    });
    this.onReset();
    sound.playClick();
    this.refresh();
  }

  onReset() {}
  tick() {}

  updateScreen() {
    const { ctx, canvas, texture } = this.screen;
    panelBase(ctx, canvas.width, canvas.height, this.accent, this.title);
    const part = this.selected && this.parts[this.selected];
    if (part) {
      text(ctx, part.name, 32, 190, 70, '#132033', true, 960);
      card(ctx, 32, 240, 960, 220);
      const words = [...new Intl.Segmenter('th', { granularity: 'word' }).segment(part.info)].map(s => s.segment);
      ctx.fillStyle = '#132033';
      ctx.font = '36px sans-serif';
      let line = '';
      let y = 305;
      words.forEach(word => {
        if (line && ctx.measureText(line + word).width > 900) {
          ctx.fillText(line, 60, y);
          line = '';
          y += 56;
        }
        line += word;
      });
      ctx.fillText(line, 60, y);
    } else {
      this.steps.forEach((s, i) => {
        const done = this.step > i;
        text(ctx, `${done ? '✓' : i + 1 + '.'}  ${s.title}`, 40, 146 + i * 50, 33, done ? this.accent : '#132033', i === this.step, 950);
      });
      text(ctx, this.steps[this.step].help, 40, 490, 27, '#5b687c', false, 950);
    }
    texture.needsUpdate = true;
  }

  update(time, delta) {
    this.paths.forEach(path => path.start.scale.setScalar(1 + Math.sin(time * 5) * 0.18));
    this.tick(time, delta);
    if (this.dirty) {
      this.dirty = false;
      this.updateScreen();
    }
  }
}

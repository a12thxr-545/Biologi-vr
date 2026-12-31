import * as THREE from 'three';
import { setLabel } from './icons.js';
import { signBoard } from './models/signs.js';
import { fx } from './effects.js';
import { flames } from './flames.js';
import { sound } from './audio.js';
import { compact } from './models/compact.js';
import { addContactShadow } from './visualRealism.js';
import { mat, ownMat, chrome, darkSteel, enamel, put, rbox, cylinder, lathe, tube, glassMat, labelPlane, canvasTexture } from './models/kit.js';
import { loose, fuse, soapBottle, towelRoll } from './models/props.js';

/**
 * Hand hygiene. Washing is advised before and after every experiment and is
 * never forced; each time it is skipped there is a chance of an infection, which
 * slows the player down, blurs the view and makes the eyes fall shut until
 * medicine from the cabinet by the windows is taken.
 */
export const INFECTION_CHANCE = 0.25;
const CURE_CHANCE = 0.5; // otherwise the medicine halves the symptoms
const INCUBATION = 10; // s from being infected to feeling it
const AFTER_WINDOW = 35; // s away from the table to get to the sink
const WASH_TIME = 4;
const SINK_Z = 2; // a step away from the frog tank, under the poster
const CABINET_Z = 2.1;
const COUNTER = 0.78;

const SPOTS = {
  sink: { label: 'ไปที่ซิงก์', stand: [6.4, SINK_Z, -0.62, 1.65, -Math.PI / 2] },
  cabinet: { label: 'ไปที่ตู้ยา', stand: [-6.35, CABINET_Z, -0.1, 1.65, Math.PI / 2] },
  extinguisher: { label: 'ไปที่ถังดับเพลิง', stand: [6.5, 6.35, -0.2, 1.65, Math.PI] }
};

export class Wellness {
  constructor(app) {
    this.app = app;
    this.interactiveObjects = [];
    this.clean = false;
    this.session = null; // the experiment being done: { station, away }
    this.after = null; // finished and not washed yet: { station, left }
    this.severity = 0; // 0 well … 1 fully ill
    this.incubating = 0;
    this.sinks = {}; // room → { water, lever, stream, pool, at }
    this.soap = 0; // squirts of soap on the hands
    this.wet = false;
    this.washing = 0;
    this.open = false;
    this.lid = 0;
    this.nextDroop = 3;
    this.group = new THREE.Group();
    app.classroomScene.group.add(this.group);
    this.buildSink();
    this.buildLabSink();
    this.buildCabinet();
    this.buildVeil();
  }

  click(object, name, act) {
    object.userData = { name, wellness: act };
    this.interactiveObjects.push(object);
  }

  hitBox(parent, w, h, d, x, y, z) {
    const box = put(parent, new THREE.BoxGeometry(w, h, d), new THREE.MeshBasicMaterial({ transparent: true, opacity: 0, depthWrite: false }), x, y, z);
    box.castShadow = false;
    return box;
  }

  /* ---------------- sink and medicine cabinet ---------------- */

  /** Hand-washing sink against the wall opposite the windows, next to the frog tank. */
  buildSink() {
    const g = new THREE.Group();
    g.position.set(7.48, 0, SINK_Z);
    g.rotation.y = -Math.PI / 2; // local +z faces into the room
    this.group.add(g);
    const door = mat(0xdfe6e8, 0.45);
    const top = mat(0xf2f4f3, 0.22);
    put(g, rbox(1.4, 0.62, 0.46, 0.01), mat(0xcfd8db, 0.5), 0, 0.41, 0.24);
    put(g, rbox(1.36, 0.1, 0.4, 0.006), darkSteel(), 0, 0.05, 0.22);
    [-0.46, 0, 0.46].forEach(x => {
      put(g, rbox(0.44, 0.52, 0.018, 0.006), door, x, 0.41, 0.478);
      put(g, rbox(0.14, 0.012, 0.018, 0.005), chrome(), x, 0.63, 0.497);
    });
    // Worktop in four pieces around the bowl
    [[0.47, 0.54, -0.515, 0.27], [0.47, 0.54, 0.515, 0.27], [0.56, 0.12, 0, 0.06], [0.56, 0.06, 0, 0.51]].forEach(([w, d, x, z]) => put(g, rbox(w, 0.04, d, 0.008), top, x, COUNTER - 0.02, z));
    const bowl = enamel();
    put(g, new THREE.BoxGeometry(0.56, 0.012, 0.36), bowl, 0, 0.725, 0.3); // shallow floor, above the carcass
    [[0.56, 0.012, 0, 0.122], [0.56, 0.012, 0, 0.478]].forEach(([w, d, x, z]) => put(g, new THREE.BoxGeometry(w, 0.06, d), bowl, x, 0.752, z));
    [-0.276, 0.276].forEach(x => put(g, new THREE.BoxGeometry(0.012, 0.06, 0.36), bowl, x, 0.752, 0.3));
    put(g, cylinder(0.022, 0.022, 0.006, 24), chrome(), 0, 0.733, 0.32);
    // Tap: low arc
    put(g, cylinder(0.026, 0.03, 0.02, 24), chrome(), 0, COUNTER + 0.01, 0.075);
    put(g, tube([[0, COUNTER, 0.075], [0, 0.86, 0.078], [0, 0.893, 0.13], [0, 0.892, 0.22], [0, 0.872, 0.268]], 0.012, 30, 14), chrome());
    const lever = new THREE.Group();
    lever.position.set(0.075, COUNTER, 0.085);
    put(lever, cylinder(0.016, 0.019, 0.045, 20), chrome(), 0, 0.022, 0);
    put(lever, rbox(0.014, 0.01, 0.1, 0.004), chrome(), 0, 0.05, 0.035);
    this.hitBox(lever, 0.26, 0.13, 0.2, -0.05, 0.07, 0.04);
    this.addSink('classroom', g, {
      lever,
      basin: [0, 0.755, 0.31, 0.56, 0.06, 0.34],
      stream: [0, 0.732, 0.872, 0.272],
      pool: [0, 0.7335, 0.3],
      soap: [-0.42, COUNTER, 0.36],
      towel: [0.5, COUNTER, 0.32],
      list: this.interactiveObjects
    });
    const sign = signBoard(0.7, 0.18, { title: 'ล้างมือก่อนและหลังทดลอง', sub: 'กดสบู่ ถูให้ทั่ว 20 วินาที แล้วเช็ดให้แห้ง', icon: 'soap', tone: 'blue', screws: true });
    sign.position.set(0, 1.2, 0.02);
    g.add(sign);
    compact(g, this.running);
    addContactShadow(g, 1.7, 0.95, 0.012, 0.34);
  }

  /** The bench sink in the research lab gets the same working parts. */
  buildLabSink() {
    const { labRoom } = this.app;
    const lever = new THREE.Group();
    lever.position.set(-0.34, 0.985, 0.15);
    lever.rotation.y = Math.PI / 2;
    put(lever, cylinder(0.02, 0.024, 0.05, 20), chrome(), 0.05, 0.02, 0);
    put(lever, rbox(0.1, 0.014, 0.022, 0.005), mat(0x1d4ed8, 0.35, 0.4), 0.08, 0.05, 0).rotation.z = 0.2;
    this.hitBox(lever, 0.24, 0.34, 0.16, 0.02, 0.14, 0.05);
    this.addSink('lab', labRoom.sinkBench, {
      lever,
      basin: [0.04, 0.93, 0.15, 0.5, 0.1, 0.66],
      stream: [-0.175, 0.85, 1.225, 0.15],
      pool: [0, 0.8505, 0.15],
      soap: [-0.2, 0.9575, 0.66],
      towel: [-0.2, 0.9575, -0.42],
      turn: Math.PI / 2,
      list: labRoom.interactiveObjects
    });
  }

  /** Tap, basin, soap pump and paper towel that work. `stream` is [x, bottom, top, z]. */
  addSink(room, g, { lever, basin, stream, pool, soap, towel, turn = 0, list }) {
    const add = (object, name, act) => {
      object.userData = { name, wellness: act };
      list.push(object);
    };
    g.add(lever);
    add(lever, 'ก๊อกน้ำ (คลิกเพื่อเปิด/ปิด)', () => this.toggleWater());
    const bowl = new THREE.Group();
    bowl.position.set(...basin.slice(0, 3));
    this.hitBox(bowl, ...basin.slice(3), 0, 0, 0);
    g.add(bowl);
    add(bowl, 'อ่างล้างมือ (เปิดน้ำ กดสบู่ แล้วคลิกเพื่อล้างมือ)', () => this.wash());

    const flow = ownMat(0xcfeaf8, 0.08);
    Object.assign(flow, { transparent: true, opacity: 0.6, depthWrite: false });
    const [x, bottom, top, z] = stream;
    const sink = { water: false, dry: 0, lever, rest: lever.rotation.y };
    sink.stream = put(g, new THREE.CylinderGeometry(0.0075, 0.0055, top - bottom, 14), flow, x, (top + bottom) / 2, z);
    sink.pool = put(g, new THREE.CircleGeometry(0.13, 32), flow, ...pool);
    sink.pool.rotation.x = -Math.PI / 2;
    [sink.stream, sink.pool].forEach(m => {
      m.visible = false;
      m.castShadow = false;
      m.userData.noShadow = true;
    });
    g.updateWorldMatrix(true, false);
    sink.at = g.localToWorld(new THREE.Vector3(...basin.slice(0, 3)));
    this.sinks[room] = sink;

    const bottle = soapBottle();
    bottle.position.set(...soap);
    bottle.rotation.y = turn;
    this.hitBox(bottle, 0.13, 0.25, 0.14, 0, 0.12, 0.01);
    g.add(bottle);
    add(bottle, 'สบู่ล้างมือ (คลิกเพื่อกด)', () => this.pressSoap(bottle));
    const paper = towelRoll();
    paper.position.set(...towel);
    paper.rotation.y = turn;
    this.hitBox(paper, 0.16, 0.28, 0.16, 0, 0.14, 0);
    g.add(paper);
    add(paper, 'กระดาษเช็ดมือ (คลิกเพื่อดึง)', () => this.app.cleanup.pull(paper));
  }

  /** What only shows while a tap runs. */
  get running() {
    return Object.values(this.sinks).flatMap(s => [s.stream, s.pool]);
  }

  get sink() {
    return this.sinks[this.app.activeRoom];
  }

  get water() {
    return this.sink.water;
  }

  buildCabinet() {
    const g = new THREE.Group();
    g.position.set(-7.495, 1.5, CABINET_Z);
    g.rotation.y = Math.PI / 2;
    this.group.add(g);
    const shell = mat(0xf4f7f8, 0.35);
    put(g, rbox(0.54, 0.64, 0.02, 0.005), shell, 0, 0, 0.012);
    [-0.26, 0.26].forEach(x => put(g, rbox(0.02, 0.64, 0.17, 0.005), shell, x, 0, 0.085));
    [-0.31, 0.31].forEach(y => put(g, rbox(0.54, 0.02, 0.17, 0.005), shell, 0, y, 0.085));
    put(g, rbox(0.5, 0.012, 0.14, 0.003), glassMat(0xe6f4f8, 0.45), 0, 0.0, 0.085);

    this.door = new THREE.Group();
    this.door.position.set(-0.27, 0, 0.178);
    put(this.door, rbox(0.54, 0.64, 0.018, 0.006), shell, 0.27, 0, 0);
    const green = new THREE.MeshStandardMaterial({ color: 0x12a05c, roughness: 0.45 });
    put(this.door, rbox(0.055, 0.19, 0.008, 0.003), green, 0.27, 0.07, 0.012);
    put(this.door, rbox(0.19, 0.055, 0.008, 0.003), green, 0.27, 0.07, 0.012);
    const name = labelPlane(['ตู้ยา'], 0.3, 0.1, { bg: '#f4f7f8', fg: '#0f5132', accent: '#f4f7f8' });
    name.position.set(0.27, -0.14, 0.011);
    this.door.add(name);
    put(this.door, cylinder(0.007, 0.007, 0.1, 12), chrome(), 0.5, 0, 0.03);
    this.hitBox(this.door, 0.54, 0.64, 0.05, 0.27, 0, 0.005);
    g.add(this.door);
    this.click(this.door, 'ตู้ยา (คลิกเพื่อเปิด/ปิด)', () => this.toggleCabinet());

    const pills = (label, sub, color) => {
      const b = new THREE.Group();
      put(b, lathe([[0.001, 0], [0.034, 0], [0.036, 0.004], [0.036, 0.085], [0.028, 0.098], [0.026, 0.1]], 32), ownMat(0xd9822b, 0.25));
      put(b, cylinder(0.031, 0.031, 0.026, 32), mat(0xffffff, 0.45), 0, 0.112, 0);
      const band = put(b, new THREE.CylinderGeometry(0.0366, 0.0366, 0.056, 32, 1, true), new THREE.MeshStandardMaterial({
        roughness: 0.6,
        map: canvasTexture(768, 192, (ctx, w, h) => {
          ctx.fillStyle = '#fbfdfc';
          ctx.fillRect(0, 0, w, h);
          ctx.fillStyle = color;
          ctx.fillRect(0, 0, w, 26);
          ctx.textAlign = 'center';
          for (let i = 0; i < 2; i++) {
            ctx.font = 'bold 62px sans-serif';
            ctx.fillText(label, w * (0.25 + i * 0.5), 100, w / 2 - 24);
            ctx.fillStyle = '#334155';
            ctx.font = '32px sans-serif';
            ctx.fillText(sub, w * (0.25 + i * 0.5), 154, w / 2 - 24);
            ctx.fillStyle = color;
          }
        })
      }), 0, 0.046, 0);
      band.rotation.y = -Math.PI / 2;
      return b;
    };
    const medicine = loose(pills('ยาแก้ติดเชื้อ', 'กินเมื่อมีอาการ', '#0f766e'), 'ยาแก้ติดเชื้อ', 'ของจริงต้องให้แพทย์หรือเภสัชกรสั่งก่อนเสมอ', { use: 'pill' });
    medicine.position.set(0.02, 0.007, 0.09);
    g.add(medicine);
    this.medicine = medicine;
    const saline = loose(pills('น้ำเกลือ', 'ล้างแผล', '#1d4ed8'), 'น้ำเกลือล้างแผล', 'ใช้ล้างแผลให้สะอาดก่อนปิดพลาสเตอร์');
    saline.position.set(-0.14, 0.007, 0.085);
    g.add(saline);
    const kit = new THREE.Group();
    put(kit, rbox(0.13, 0.07, 0.07, 0.008), mat(0xf8fafc, 0.5), 0, 0.035, 0);
    put(kit, rbox(0.014, 0.04, 0.004, 0.001), mat(0xdc2626, 0.5), 0, 0.036, 0.036);
    put(kit, rbox(0.04, 0.014, 0.004, 0.001), mat(0xdc2626, 0.5), 0, 0.036, 0.036);
    loose(fuse(kit), 'กล่องพลาสเตอร์', 'ปิดแผลก่อนสวมถุงมือทุกครั้ง');
    kit.position.set(0.08, -0.3, 0.085);
    g.add(kit);
    compact(g, [this.door]);
    this.cabinetAt = new THREE.Vector3(-7.3, 1.55, CABINET_Z);
  }

  /** Heavy eyelids and haze, drawn over the picture in both eyes. */
  buildVeil() {
    this.veil = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.ShaderMaterial({
      uniforms: { lid: { value: 0 }, haze: { value: 0 } },
      vertexShader: 'varying vec2 p; void main() { p = position.xy; gl_Position = vec4(position.xy, 0.0, 1.0); }',
      fragmentShader: `
        varying vec2 p; uniform float lid; uniform float haze;
        void main() {
          float gap = (1.0 - lid) * 1.35 - p.x * p.x * 0.3 * lid;
          float shut = smoothstep(gap - 0.22, gap + 0.05, abs(p.y + 0.06)) * step(0.01, lid);
          float fog = haze * (0.35 + 0.65 * smoothstep(0.2, 1.3, length(p)));
          gl_FragColor = vec4(mix(vec3(0.55, 0.56, 0.58), vec3(0.03, 0.015, 0.015), shut), max(fog, shut * 0.985));
        }`,
      transparent: true, depthTest: false, depthWrite: false
    }));
    this.veil.frustumCulled = false;
    this.veil.renderOrder = 999;
    this.veil.visible = false;
    this.veil.raycast = () => {};
    this.veil.userData.noShadow = true;
    this.app.camera.add(this.veil);
  }

  /** The parts that need the page and the panel to exist. */
  start() {
    this.card = document.createElement('div');
    this.card.id = 'advice';
    this.card.innerHTML = '<p></p><div><button class="go"></button><button class="skip">ไว้ก่อน</button></div>';
    this.chip = document.createElement('div');
    this.chip.id = 'ill-chip';
    document.body.append(this.card, this.chip);
    this.card.querySelector('.go').addEventListener('click', () => this.go());
    this.card.querySelector('.skip').addEventListener('click', () => this.hideCard());
    window.addEventListener('keydown', e => {
      if (e.code === 'KeyH' && !e.repeat && e.target.tagName !== 'INPUT' && this.target && !this.app.isLookingThroughEyepiece) this.go();
    });
  }

  /* ---------------- advice ---------------- */

  advise(message, target, seconds = 12, tone = '') {
    this.target = target;
    this.cardLeft = seconds;
    this.card.className = `show ${tone}`;
    setLabel(this.card.querySelector('p'), message);
    this.card.querySelector('.go').textContent = `${SPOTS[target].label} (H)`;
    if (this.app.renderer.xr.isPresenting) {
      this.front(message, tone ? '#b91c1c' : '#0f7b6c');
      this.app.updateGuidanceBanner(message);
    }
  }

  hideCard() {
    this.card.className = '';
    // Someone who is ill can still ask the way to the cabinet
    this.target = this.app.fire?.burning ? 'extinguisher' : this.severity ? 'cabinet' : null;
  }

  go() {
    if (this.app.activeRoom === 'lab') this.app.switchRoom('classroom');
    this.app.hud.goTo(...SPOTS[this.target].stand);
    this.hideCard();
  }

  /** A line of text in front of the player, seen on the screen and in the headset. */
  front(text, color = '#0f7b6c') {
    const { camera } = this.app;
    const at = new THREE.Vector3(0, 0.12, -1.3).applyMatrix4(camera.matrixWorld);
    fx.label(at, text, color, 1);
  }

  fireAlert(on) {
    if (on) this.advise(':flame: ไฟไหม้โต๊ะ! หยิบถังดับเพลิงที่ผนังหลังห้อง แล้วกดค้างฉีดที่ฐานไฟ', 'extinguisher', 40, 'danger');
    else this.hideCard();
  }

  /** A kit was just set down on its table. */
  placed() {
    this.near = null;
  }

  /* ---------------- experiments ---------------- */

  /** The player's hands are on an experiment. */
  touch(station) {
    if (station.room === 'lab') return; // gloves are worn there
    if (this.after?.station === station || this.session?.station === station) return;
    if (this.after) this.risk();
    else if (!this.clean) this.risk();
    this.after = null;
    this.session = { station, away: 0, done: this.finished(station) };
    this.clean = false;
    if (this.target === 'sink') this.hideCard();
  }

  finished(station) {
    return station === this.app.frogStation ? station.step >= 5 : Boolean(station.done);
  }

  /** Washing was skipped: one throw of the dice. */
  risk() {
    if (this.severity || this.incubating) return;
    if (Math.random() < INFECTION_CHANCE) this.incubating = INCUBATION;
  }

  distance(station) {
    const p = this.app._playerWorldPos;
    return Math.hypot(p.x - station.basePosition.x, p.z - station.basePosition.z);
  }

  follow(delta) {
    const { app } = this;
    const { hud } = app;
    if (app.fire?.burning) return;
    // Walking up to a table with unwashed hands
    if (hud.nearby !== this.near) {
      this.near = hud.nearby;
      const station = this.near && app.setupManager.stations[this.near];
      if (station?.isPlaced && !this.clean && !this.after && this.session?.station !== station) {
        this.advise(':soap: แนะนำให้ล้างมือก่อนทดลอง ถ้าไม่ล้างอาจติดเชื้อ (โอกาส 25%)', 'sink');
      }
    }
    if (this.session) {
      const { station } = this.session;
      const done = this.finished(station);
      const ended = done && !this.session.done;
      this.session.done = done;
      this.session.away = this.distance(station) > 2.3 ? this.session.away + delta : 0;
      if (ended || this.session.away > 1) {
        this.after = { station, left: AFTER_WINDOW };
        this.session = null;
        this.advise(':soap: ทดลองเสร็จแล้ว แนะนำให้ล้างมือ ถ้าไม่ล้างอาจติดเชื้อ (โอกาส 25%)', 'sink', 16);
      }
    }
    if (this.after && !this.washing && this.distance(this.after.station) > 2.3) {
      this.after.left -= delta;
      if (this.after.left <= 0) {
        this.after = null;
        this.risk();
      }
    }
  }

  /* ---------------- sink ---------------- */

  handleClick(obj) {
    const act = obj.userData.wellness;
    if (!act) return false;
    act();
    return true;
  }

  /** A line of text above the sink in use. */
  say(text, color, size = 0.5) {
    const { at } = this.sink;
    fx.label(at.clone().setY(at.y + 0.3), text, color, size);
  }

  toggleWater(on = !this.water, sink = this.sink) {
    if (on === sink.water) return;
    sink.water = on;
    sink.dry = 0;
    sound.playMechanicalKnob();
    const from = sink.lever.rotation.y;
    fx.animate(null, 0.2, t => (sink.lever.rotation.y = from + (sink.rest + (on ? -0.9 : 0) - from) * t));
    sink.stream.visible = sink.pool.visible = on;
    if (!on) this.washing = 0;
  }

  /** The pump goes down and comes back, and leaves soap on the hand. */
  pressSoap(bottle) {
    if (bottle.pressed) return;
    bottle.pressed = true;
    const { pump } = bottle;
    fx.animate(null, 0.42, t => (pump.position.y = -0.016 * Math.sin(Math.PI * Math.min(1, t)) ** 0.7), () => {
      pump.position.y = 0;
      bottle.pressed = false;
    });
    sound.playLiquidDrop();
    // A blob from the spout into the palm just below it
    const from = bottle.localToWorld(new THREE.Vector3(0, 0.185, 0.05));
    const blob = new THREE.Mesh(new THREE.SphereGeometry(0.008, 14, 10), mat(0xc9f2e2, 0.15));
    blob.userData.noShadow = true;
    fx.animate(blob, 0.4, t => blob.position.copy(from).setY(from.y - 0.09 * t * t));
    this.soap = Math.min(3, this.soap + 1);
    if (!this.washing) this.say(this.water ? 'มีสบู่แล้ว · คลิกที่อ่างเพื่อล้าง' : 'มีสบู่แล้ว · เปิดก๊อกน้ำ', '#0f7b6c');
  }

  wash() {
    if (this.washing) return;
    if (!this.water) return this.say('เปิดก๊อกน้ำก่อน', '#b45309');
    if (!this.soap) return this.say('กดสบู่ก่อน', '#b45309');
    this.washing = 0.001;
    this.bubble = 0;
    this.say('กำลังล้างมือ… อยู่ใกล้อ่างไว้', '#0369a1', 0.55);
  }

  runWater(time, delta) {
    // A tap left on in the other room is turned off
    for (const sink of Object.values(this.sinks)) if (sink !== this.sink) this.toggleWater(false, sink);
    const { sink } = this;
    if (!sink.water) return sound.loop('water', 0);
    const p = this.app._playerWorldPos;
    const away = Math.hypot(p.x - sink.at.x, p.z - sink.at.z);
    sound.loop('water', Math.max(0, 1 - away / 8));
    sink.stream.scale.x = sink.stream.scale.z = 1 + Math.sin(time * 31) * 0.09;
    sink.pool.scale.setScalar(1 + Math.sin(time * 9) * 0.05);
    if (this.washing) {
      if (away > 1.7) {
        this.washing = 0;
        return this.say('ยังล้างไม่เสร็จ', '#b45309');
      }
      this.washing += delta;
      this.bubble += delta;
      if (this.bubble > 0.07) {
        this.bubble = 0;
        const at = sink.at.clone().add(new THREE.Vector3((Math.random() - 0.5) * 0.1, 0.045, (Math.random() - 0.5) * 0.16));
        flames.puff(at, new THREE.Vector3(0, 0.05, 0), { color: 0xffffff, alpha: 0.85, size: 0.025, grow: 0.02, life: 0.9, drag: 1 });
        if (Math.random() < 0.3) sound.playBubble();
      }
      if (this.washing >= WASH_TIME) this.washed();
      return;
    }
    // Nobody leaves a tap running
    sink.dry += delta;
    if (sink.dry > (away > 3 ? 2 : 20)) this.toggleWater(false);
  }

  washed() {
    this.washing = 0;
    this.soap = 0;
    this.wet = true;
    this.sink.dry = 14;
    this.clean = true;
    this.after = null;
    this.session = null;
    if (this.target === 'sink') this.hideCard();
    sound.playAtpSparkle();
    this.say(':check: มือสะอาดแล้ว · ดึงกระดาษมาเช็ดให้แห้ง', '#0f7b6c', 0.6);
  }

  /** The hands have been wiped with a paper towel. */
  dried() {
    this.front(this.wet ? ':check: มือแห้งแล้ว · ทิ้งกระดาษลงถังขยะ' : 'เช็ดมือแล้ว · ทิ้งกระดาษลงถังขยะ');
    this.wet = false;
  }

  /* ---------------- illness ---------------- */

  /** How fast the player can walk, as a share of normal. */
  get pace() {
    return 1 - 0.5 * this.severity;
  }

  setSeverity(value) {
    this.severity = value;
    const { vrControls, renderer } = this.app;
    this.vrSpeed ??= vrControls.moveSpeed;
    vrControls.moveSpeed = this.vrSpeed * this.pace;
    this.veil.visible = value > 0;
    this.chip.className = value ? 'show' : '';
    setLabel(this.chip, `:ill: ป่วย ${Math.round(value * 100)}% · ตู้ยาอยู่ริมหน้าต่าง (H)`);
    if (!value) renderer.domElement.style.filter = '';
    if (!this.app.fire?.burning) this.target = value ? 'cabinet' : null;
  }

  toggleCabinet() {
    this.open = !this.open;
    const from = this.door.rotation.y;
    fx.animate(null, 0.4, t => (this.door.rotation.y = from + ((this.open ? -2 : 0) - from) * t * (2 - t)));
    sound.playMechanicalKnob();
  }

  takeMedicine() {
    if (!this.severity) return this.front('ไม่ได้ป่วย ไม่ต้องกินยา', '#b45309');
    if (this.settling > 0) return this.front('เพิ่งกินไป รอให้ยาออกฤทธิ์ก่อน', '#b45309');
    sound.playLiquidDrop();
    this.settling = 6;
    const rest = Math.random() < CURE_CHANCE ? 0 : this.severity / 2;
    this.setSeverity(rest < 0.2 ? 0 : rest);
    if (this.severity) this.front(`อาการเบาลงครึ่งหนึ่ง เหลือ ${Math.round(this.severity * 100)}%`, '#0369a1');
    else {
      sound.playAtpSparkle();
      this.front('หายป่วยแล้ว!');
    }
  }

  suffer(time, delta) {
    if (this.incubating) {
      this.incubating = Math.max(0, this.incubating - delta);
      if (!this.incubating) {
        this.setSeverity(1);
        sound.playCellPulse();
        this.advise(':ill: คุณติดเชื้อแบคทีเรีย! เดินช้า ตาพร่า และง่วง ไปหยิบยาที่ตู้ยาริมหน้าต่าง', 'cabinet', 14, 'danger');
      }
    }
    this.settling = Math.max(0, (this.settling || 0) - delta);
    if (!this.severity) return;
    // The eyes keep falling shut, then jerk open again
    this.nextDroop -= delta;
    if (this.nextDroop < -1.5) this.nextDroop = 3 + Math.random() * 3.5;
    const goal = this.severity * (this.nextDroop < 0 ? 0.86 : 0.2 + Math.sin(time * 0.9) * 0.07);
    this.lid += (goal - this.lid) * Math.min(1, delta * (goal > this.lid ? 2.6 : 6));
    this.veil.material.uniforms.lid.value = this.lid;
    this.veil.material.uniforms.haze.value = this.severity * (0.34 + Math.sin(time * 1.3) * 0.08);
    if (!this.app.renderer.xr.isPresenting) {
      const blur = (this.severity * (2.1 + Math.sin(time * 0.8) * 1.1)).toFixed(1);
      if (blur !== this.blur) this.app.renderer.domElement.style.filter = `blur(${blur}px)`;
      this.blur = blur;
    }
  }

  update(time, delta) {
    this.suffer(time, delta);
    if (this.app.activeRoom === 'classroom') this.follow(delta);
    this.runWater(time, delta);
    if (this.cardLeft > 0) {
      this.cardLeft -= delta;
      if (this.cardLeft <= 0) this.hideCard();
    }
  }
}

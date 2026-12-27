import * as THREE from 'three';
import { sound } from './audio.js';
import { flames } from './flames.js';
import { BenchStation } from './benchStation.js';
import { text } from './panelKit.js';
import { mat, ownMat, chrome, darkSteel, put, rbox, cylinder, sphere, lathe, tube, glassMat } from './models/kit.js';

/**
 * Energy in food: burn a peanut and a piece of bread under a tube of water and
 * read how much the water warms up. The spirit lamp is a real hazard here:
 * whatever is left inside the red ring can catch fire (see fire.js).
 */

const STEPS = [
  { title: 'เทน้ำ 20 mL ลงหลอดทดลอง', help: 'ถือกระบอกตวง กดค้างเหนือปากหลอดเพื่อเท' },
  { title: 'จุดตะเกียงแอลกอฮอล์', help: 'ถือไฟแช็กกดค้างที่ไส้ตะเกียง อย่าวางของไว้ในวงแดง' },
  { title: 'เสียบอาหารด้วยเข็มเขี่ย', help: 'ถือเข็มเขี่ย กดที่ชิ้นอาหารในจานแก้ว' },
  { title: 'จ่ออาหารที่เปลวไฟจนลุก', help: 'ถือเข็มเขี่ย กดค้างที่เปลวไฟตะเกียง' },
  { title: 'รีบนำไปไว้ใต้หลอดทดลอง', help: 'กดค้างใต้หลอดจนอาหารไหม้หมด ยิ่งช้าความร้อนยิ่งหาย' },
  { title: 'ครอบฝาดับตะเกียง', help: 'ถือฝาครอบ กดค้างที่เปลวไฟ ห้ามเป่าให้ดับ' },
  { title: 'สรุปพลังงานในอาหาร', help: 'คลิกอุปกรณ์เพื่ออ่านคำอธิบาย' }
];

// rate: how fast the flame can warm 20 mL of water, °C per second
const FOODS = [
  { name: 'ถั่วลิสง', short: 'ถั่ว', rate: 3.4, time: 13, color: 0xd9a45b },
  { name: 'ขนมปัง', short: 'ขนมปัง', rate: 1.7, time: 11, color: 0xe6c48a }
];
const WATER = 20; // g
const MASS = 0.5; // g of each food
const ROOM_TEMP = 28;

/** kcal per gram of food, from the warming of the water. */
export const energyPerGram = rise => (WATER * rise) / 1000 / MASS;

export const BURN_PARTS = {
  result: { name: 'ผลการทดลอง', info: '' }, // filled in from the measurements
  lamp: { name: 'ตะเกียงแอลกอฮอล์', info: 'ใช้ฝาครอบดับทุกครั้ง ห้ามเป่า ห้ามเติมแอลกอฮอล์ขณะไฟติด และเก็บของติดไฟให้ห่างอย่างน้อย 30 เซนติเมตร' },
  tube: { name: 'น้ำในหลอด', info: 'น้ำ 1 กรัม ร้อนขึ้น 1 °C ใช้พลังงาน 1 แคลอรี จึงใช้น้ำวัดพลังงานที่อาหารปล่อยออกมาได้' },
  food: { name: 'อาหารที่เผา', info: 'ถั่วมีไขมันมากจึงให้พลังงานสูง ไขมันให้ 9 kcal/g ส่วนแป้งและโปรตีนให้ 4 kcal/g' },
  loss: { name: 'ความร้อนที่หายไป', info: 'ค่าที่วัดได้ต่ำกว่าบนฉลากมาก เพราะความร้อนส่วนใหญ่หนีไปในอากาศ เครื่องจริงจึงเผาในภาชนะปิด' }
};

const LAMP = new THREE.Vector3(-0.12, 0.024, 0.06);
const WICK_Y = 0.135;
const TUBE = new THREE.Vector3(-0.46, 0.25, -0.04);
const TUBE_H = 0.17;
const DISH = new THREE.Vector3(0.2, 0.026, 0.02);
export const DANGER = 0.27; // m from the wick within which things may catch fire

export class BurnStation extends BenchStation {
  constructor(scene, basePosition) {
    super(scene, basePosition, { title: 'เผาอาหาร วัดพลังงาน', accent: '#c2410c', steps: STEPS, parts: { ...BURN_PARTS, result: { ...BURN_PARTS.result } } });
    Object.assign(this, { water: 0, lit: false, round: 0, burning: null, burnt: 0, temp: ROOM_TEMP, rises: [], onNeedle: false, pouring: false, smoke: 0 });
    this.buildLamp();
    this.buildTube();
    this.buildFood();
    this.buildTools();
    this.refresh();
  }

  buildLamp() {
    const g = new THREE.Group();
    g.position.copy(LAMP);
    put(g, lathe([[0.001, 0], [0.042, 0], [0.05, 0.012], [0.05, 0.04], [0.036, 0.066], [0.016, 0.078], [0.016, 0.09]], 36), glassMat(0xdff0ff, 0.34));
    put(g, lathe([[0.001, 0.004], [0.044, 0.006], [0.046, 0.034], [0.001, 0.036]], 32), mat(0x8fb8e8, 0.2));
    put(g, cylinder(0.02, 0.02, 0.016, 24), chrome(), 0, 0.094, 0);
    put(g, cylinder(0.0055, 0.0055, 0.09, 10), mat(0xf5f0e2, 0.9), 0, 0.075, 0);
    this.wick = put(g, cylinder(0.006, 0.007, 0.014, 10), ownMat(0xf0e9d6, 0.9), 0, 0.108, 0);
    this.group.add(g);
    this.addClick(g, { part: 'lamp', name: 'ตะเกียงแอลกอฮอล์' });
    // Keep-clear ring printed on the tray
    const ring = put(this.group, new THREE.RingGeometry(DANGER - 0.006, DANGER, 64), new THREE.MeshBasicMaterial({ color: 0xef4444, transparent: true, opacity: 0.75 }), LAMP.x, 0.0235, LAMP.z);
    ring.rotation.x = -Math.PI / 2;
    ring.castShadow = false;
  }

  buildTube() {
    const stand = new THREE.Group();
    put(stand, rbox(0.17, 0.014, 0.13, 0.005), darkSteel(), -0.1, 0.03, 0);
    put(stand, cylinder(0.006, 0.006, 0.44, 14), chrome(), -0.14, 0.25, 0);
    put(stand, cylinder(0.0045, 0.0045, 0.115, 10), chrome(), -0.085, 0.37, 0).rotation.z = Math.PI / 2;
    put(stand, rbox(0.024, 0.024, 0.026, 0.006), darkSteel(), -0.14, 0.37, 0);
    put(stand, new THREE.TorusGeometry(0.026, 0.005, 8, 28), darkSteel(), 0, 0.37, 0).rotation.x = Math.PI / 2;
    stand.position.set(TUBE.x, 0, TUBE.z);
    this.group.add(stand);
    const glass = new THREE.Group();
    put(glass, lathe([[0.001, 0], [0.014, 0.004], [0.022, 0.018], [0.023, 0.03], [0.023, TUBE_H], [0.027, TUBE_H + 0.004]], 32), glassMat(0xdbeeff, 0.3));
    glass.position.copy(TUBE);
    this.hitBox(glass, 0.08, 0.2, 0.08, 0, 0.09, 0);
    this.group.add(glass);
    this.addClick(glass, { part: 'tube', name: 'หลอดทดลองใส่น้ำ' });
    const blue = ownMat(0x7cc4f0, 0.15);
    Object.assign(blue, { transparent: true, opacity: 0.7, depthWrite: false });
    this.liquid = put(this.group, new THREE.CylinderGeometry(0.0205, 0.0205, 1, 24), blue, TUBE.x, TUBE.y, TUBE.z);
    this.liquid.castShadow = false;
    // Thermometer standing in the water
    put(this.group, cylinder(0.0042, 0.0042, 0.24, 12), glassMat(0xffffff, 0.5), TUBE.x + 0.006, TUBE.y + 0.145, TUBE.z);
    put(this.group, sphere(0.0062, 12, 10), mat(0xdc2626, 0.3), TUBE.x + 0.006, TUBE.y + 0.026, TUBE.z);
    this.mercury = put(this.group, new THREE.CylinderGeometry(0.0021, 0.0021, 1, 8), mat(0xdc2626, 0.3), TUBE.x + 0.006, TUBE.y, TUBE.z);
  }

  buildFood() {
    put(this.group, lathe([[0.001, 0], [0.062, 0], [0.067, 0.016], [0.062, 0.016], [0.058, 0.005], [0.001, 0.005]], 36), glassMat(0xe2f3ff, 0.45), DISH.x, DISH.y - 0.002, DISH.z);
    this.foods = FOODS.map((food, i) => {
      const g = new THREE.Group();
      const skin = ownMat(food.color, 0.7);
      if (i === 0) {
        put(g, sphere(1, 18, 12), skin, -0.006, 0, 0).scale.set(0.012, 0.01, 0.01);
        put(g, sphere(1, 18, 12), skin, 0.008, 0, 0).scale.set(0.011, 0.0095, 0.0095);
      } else {
        put(g, rbox(0.024, 0.018, 0.022, 0.005), skin);
        put(g, rbox(0.025, 0.005, 0.023, 0.002), mat(0xa8672c, 0.7), 0, -0.008, 0);
      }
      const home = new THREE.Vector3(DISH.x + (i ? 0.024 : -0.024), DISH.y + 0.014, DISH.z);
      g.position.copy(home);
      this.group.add(g);
      return { group: g, skin, home, ...food };
    });
  }

  buildTools() {
    const near = (p, at, r) => Math.hypot(p.x - at.x, p.z - at.z) < r;
    // The drag plane follows the job, so the crosshair matches what it points at
    const plane = height => Object.defineProperty(this.grabbables.at(-1), 'height', { get: height });

    this.jug = this.tool({
      name: 'กระบอกตวงน้ำ',
      home: [0.34, 0.026, -0.17],
      upright: true,
      lift: 0,
      lean: 1.5,
      enabled: () => !this.done,
      surface: () => 0.47,
      build: g => {
        put(g, cylinder(0.034, 0.036, 0.008, 24), glassMat(0xeaf6ff, 0.6), 0, 0.004, 0);
        put(g, new THREE.CylinderGeometry(0.02, 0.02, 0.14, 28, 1, true), glassMat(0xeaf6ff, 0.35), 0, 0.075, 0);
        this.jugWater = put(g, cylinder(0.018, 0.018, 0.09, 24), mat(0x7cc4f0, 0.2), 0, 0.055, 0);
        this.hitBox(g, 0.08, 0.18, 0.08, 0, 0.08, 0);
      },
      down: (p, group) => {
        group.position.x = p.x + 0.13;
        if (this.step !== 0) return this.hint(STEPS[this.step].title);
        this.pouring = near(p, TUBE, 0.09);
      },
      up: () => (this.pouring = false)
    });
    plane(() => TUBE.y + TUBE_H);

    this.tool({
      name: 'ไฟแช็ก',
      home: [0.44, 0.04, 0.02],
      surface: p => (near(p, LAMP, 0.09) ? WICK_Y : 0.05),
      enabled: () => !this.done,
      build: g => {
        put(g, cylinder(0.005, 0.005, 0.09, 12), chrome(), 0, 0, 0.045).rotation.x = Math.PI / 2;
        put(g, rbox(0.026, 0.024, 0.13, 0.009), mat(0xdc2626, 0.35), 0, 0, 0.15);
        put(g, rbox(0.012, 0.01, 0.026, 0.004), mat(0x111827, 0.5), 0, 0.016, 0.11);
        this.hitBox(g, 0.06, 0.05, 0.25, 0, 0, 0.11);
      },
      down: (p, group) => {
        this.spark = group.position.clone();
        if (this.lit || !near(p, LAMP, 0.055)) return;
        if (this.step !== 1) return this.hint(STEPS[this.step].title);
        this.lit = true;
        sound.playFlameFlare();
        this.wick.material.color.setHex(0x2a2320);
        this.goStep(2);
      },
      up: () => (this.spark = null)
    });
    plane(() => WICK_Y);

    this.needle = this.tool({
      name: 'เข็มเขี่ย',
      home: [0.54, 0.04, 0.02],
      surface: p => (near(p, LAMP, 0.09) ? WICK_Y + 0.025 : near(p, TUBE, 0.12) ? 0.165 : near(p, DISH, 0.1) ? 0.045 : 0.08),
      lift: 0.03,
      enabled: () => !this.done,
      build: g => {
        put(g, cylinder(0.0018, 0.0018, 0.1, 8), chrome(), 0, 0, 0.045).rotation.x = Math.PI / 2;
        put(g, cylinder(0.006, 0.0075, 0.14, 14), mat(0x8a5a2b, 0.6), 0, 0, 0.16).rotation.x = Math.PI / 2;
        this.hitBox(g, 0.05, 0.05, 0.27, 0, 0, 0.11);
      },
      down: p => this.useNeedle(p, near)
    });
    plane(() => (this.step === 2 ? 0.045 : this.step === 4 ? 0.165 : 0.15));

    this.cap = this.tool({
      name: 'ฝาครอบตะเกียง',
      home: [0.06, 0.026, -0.16],
      upright: true,
      surface: p => (near(p, LAMP, 0.09) ? LAMP.y + 0.088 : 0.03),
      lift: 0.08,
      enabled: () => !this.done,
      build: g => {
        put(g, lathe([[0.024, 0], [0.024, 0.045], [0.016, 0.06], [0.001, 0.062]], 28), glassMat(0xeaf6ff, 0.55));
        put(g, sphere(0.007, 12, 8), glassMat(0xffffff, 0.7), 0, 0.066, 0);
        this.hitBox(g, 0.08, 0.09, 0.08, 0, 0.035, 0);
      },
      down: p => {
        if (!this.lit || !near(p, LAMP, 0.055)) return;
        // It may be put out at any time, for instance to move things away
        this.lit = false;
        sound.playStir();
        flames.smoke(this.world(LAMP.x, WICK_Y + 0.03, LAMP.z), 0.5);
        if (this.step === 5) this.goStep(6);
        else if (this.step > 1 && !this.burning) this.goStep(1);
      }
    });
    plane(() => WICK_Y);

    this.stream = put(this.group, new THREE.CylinderGeometry(0.0045, 0.003, 0.1, 10), ownMat(0x9fd6f5, 0.2), TUBE.x, TUBE.y + TUBE_H + 0.03, TUBE.z);
    this.stream.visible = false;
    this.stream.castShadow = false;
  }

  useNeedle(p, near) {
    const food = this.foods[this.round];
    if (this.step === 2 && near(p, DISH, 0.09)) {
      this.onNeedle = true;
      sound.playClick();
      this.goStep(3);
    } else if (this.step === 3 && near(p, LAMP, 0.06) && this.lit) {
      this.heating = (this.heating || 0) + 1 / 60;
      if (this.heating < 0.9) return;
      this.heating = 0;
      this.burning = food;
      this.burnt = 0;
      sound.playFlameFlare();
      this.goStep(4);
    } else if (this.step === 4) this.underTube = near(p, TUBE, 0.075);
    else if (this.step < 2 || this.step > 4) this.hint(STEPS[this.step].title);
  }

  /** Open flames on this table, in world space: what could set things alight. */
  sources() {
    if (!this.isPlaced) return [];
    const list = [];
    if (this.lit) list.push({ at: this.world(LAMP.x, WICK_Y, LAMP.z), reach: DANGER });
    if (this.burning) list.push({ at: this.foods[this.round].group.getWorldPosition(new THREE.Vector3()), reach: 0.12 });
    return list;
  }

  /** Where other things cannot be put down: [x, z, radius] in table space. */
  get solids() {
    return [[LAMP.x, LAMP.z, 0.05], [TUBE.x - 0.07, TUBE.z, 0.11], [DISH.x, DISH.z, 0.07], [0.66, -0.34, 0.2], [0.34, -0.17, 0.04], [0.06, -0.16, 0.03], [0.49, 0.13, 0.13]];
  }

  stepProgress() {
    const rounds = this.round / FOODS.length;
    if (this.step === 0) return this.water;
    if (this.step === 4) return Math.min(1, this.burnt / this.foods[this.round].time);
    return this.step === 1 || this.step === 5 ? 0 : rounds;
  }

  finishBurn() {
    const food = this.burning;
    this.burning = null;
    this.underTube = false;
    this.rises[this.round] = this.temp - ROOM_TEMP;
    this.say(`${food.name}: น้ำร้อนขึ้น ${this.rises[this.round].toFixed(1)} °C`, [TUBE.x, 0.62, 0]);
    this.onNeedle = false;
    food.group.visible = false;
    if (this.round < FOODS.length - 1) {
      this.round++;
      this.temp = ROOM_TEMP; // fresh water for the next one
      this.goStep(this.lit ? 2 : 1);
      return;
    }
    const [nut, bread] = this.rises.map(energyPerGram);
    this.parts.result.info = `ถั่วลิสง ${nut.toFixed(2)} kcal/g ขนมปัง ${bread.toFixed(2)} kcal/g (คิดจากน้ำ ${WATER} g อาหารชิ้นละ ${MASS} g) ${nut > bread ? 'ถั่วให้พลังงานมากกว่าเพราะมีไขมันมาก' : 'ลองใหม่โดยนำถั่วไปใต้หลอดให้เร็วขึ้น'}`;
    this.selected = 'result';
    this.goStep(this.lit ? 5 : 6);
  }

  tick(time, delta) {
    if (this.pouring && this.step === 0) {
      this.water = Math.min(1, this.water + delta / 2);
      this.dirty = true;
      if (this.water >= 1) {
        this.pouring = false;
        this.goStep(1);
      }
    }
    this.stream.visible = this.pouring && this.step === 0;
    this.jugWater.scale.y = Math.max(0.05, 1 - this.water * 0.9);
    this.jugWater.position.y = 0.01 + 0.045 * this.jugWater.scale.y;
    this.liquid.visible = this.water > 0.02;
    this.liquid.scale.y = Math.max(0.001, this.water * 0.09);
    this.liquid.position.y = TUBE.y + 0.008 + this.liquid.scale.y / 2;
    const column = 0.03 + THREE.MathUtils.clamp((this.temp - 10) / 90, 0, 1) * 0.18;
    this.mercury.scale.y = column;
    this.mercury.position.y = TUBE.y + 0.026 + column / 2;

    // The speared piece rides on the needle's tip
    const food = this.foods[this.round];
    if (this.onNeedle) food.group.position.copy(this.needle.position);
    if (this.burning) {
      this.burnt += delta;
      const left = Math.max(0, 1 - this.burnt / food.time);
      if (this.underTube) this.temp += food.rate * delta * (0.5 + left);
      food.skin.color.setHex(food.color).lerp(new THREE.Color(0x15110e), Math.min(1, this.burnt / 3));
      if (this.group.visible) {
        const at = food.group.getWorldPosition(new THREE.Vector3());
        at.y -= 0.004;
        flames.flame(at, 0.055, 0.055 + 0.05 * Math.min(1, left * 2), 0.3);
        flames.glow(at, 0.3, 0.16);
        this.smoke += delta;
        if (this.smoke > 0.35) {
          this.smoke = 0;
          flames.smoke(at.setY(at.y + 0.07), 0.22);
        }
      }
      this.sampled = (this.sampled || 0) + delta;
      if (this.sampled > 0.2) {
        this.sampled = 0;
        this.dirty = true;
      }
      if (this.burnt >= food.time) this.finishBurn();
    }
    if (this.group.visible) {
      if (this.lit) {
        const wick = this.world(LAMP.x, WICK_Y - 0.008, LAMP.z);
        flames.flame(wick, 0.05, 0.1, 0.7, 1);
        wick.y += 0.045;
        flames.glow(wick, 0.34, 0.14);
      }
      if (this.spark) flames.flame(this.group.localToWorld(this.spark.clone()), 0.016, 0.035, 0.1, 0.6);
    }
  }

  updateScreen() {
    super.updateScreen();
    const { ctx, texture } = this.screen;
    if (this.water < 1 || this.done) return;
    text(ctx, `${this.temp.toFixed(1)} °C`, 760, 146, 52, '#c2410c', true, 240);
    this.rises.forEach((rise, i) => text(ctx, `${FOODS[i].short} +${rise.toFixed(1)}`, 760, 200 + i * 44, 32, '#132033', false, 240));
    texture.needsUpdate = true;
  }

  onReset() {
    Object.assign(this, { water: 0, lit: false, round: 0, burning: null, burnt: 0, temp: ROOM_TEMP, rises: [], onNeedle: false, pouring: false, underTube: false, spark: null, heating: 0 });
    this.wick.material.color.setHex(0xf0e9d6);
    this.foods.forEach(f => {
      f.group.position.copy(f.home);
      f.group.visible = true;
      f.skin.color.setHex(f.color);
    });
  }
}

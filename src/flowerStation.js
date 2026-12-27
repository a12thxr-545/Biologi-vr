import * as THREE from 'three';
import { sound } from './audio.js';
import { fx } from './effects.js';
import { BenchStation } from './benchStation.js';
import { mat, ownMat, put, rbox, cylinder, sphere, lathe, tube, glassMat } from './models/kit.js';

/** Hands-on flower dissection (hibiscus). */

const STEPS = [
  { title: 'ดึงกลีบดอกออกทั้ง 5 กลีบ', help: 'คลิกคีมให้ติดมือ กดค้างที่กลีบแล้วดึงออกจากดอก' },
  { title: 'เก็บละอองเรณูลงสไลด์ 3 จุด', help: 'ถือพู่กัน กดที่อับเรณูสีเหลือง แล้วกดแต้มบนสไลด์' },
  { title: 'ผ่ารังไข่ตามยาว', help: 'ถือมีด กดค้างที่จุดสีเขียวแล้วลากตามแนวจุด' },
  { title: 'คีบออวุล 6 เม็ดใส่จานแก้ว', help: 'ถือคีม กดค้างที่ออวุล ลากไปปล่อยในจานแก้ว' },
  { title: 'ศึกษาส่วนประกอบของดอก', help: 'คลิกส่วนต่าง ๆ เพื่ออ่านหน้าที่' }
];

export const FLOWER_PARTS = {
  petal: { name: 'กลีบดอก', info: 'มีสีสันล่อแมลงและสัตว์ให้มาช่วยถ่ายเรณู' },
  stamen: { name: 'เกสรตัวผู้', info: 'ประกอบด้วยก้านชูอับเรณูและอับเรณู สร้างละอองเรณูซึ่งมีเซลล์สืบพันธุ์เพศผู้' },
  pistil: { name: 'เกสรตัวเมีย', info: 'ยอดเกสรตัวเมียรับละอองเรณู แล้วหลอดเรณูงอกผ่านก้านลงไปถึงรังไข่' },
  ovary: { name: 'รังไข่', info: 'ห่อหุ้มออวุล หลังปฏิสนธิจะเจริญเป็นผล' },
  ovule: { name: 'ออวุล', info: 'มีเซลล์ไข่อยู่ภายใน หลังปฏิสนธิจะเจริญเป็นเมล็ด' },
  sepal: { name: 'กลีบเลี้ยง', info: 'ห่อหุ้มและป้องกันดอกตอนยังตูม' }
};

const C = new THREE.Vector3(-0.12, 0.05, -0.02);
const SLIDE = new THREE.Vector3(0.18, 0.035, -0.12);
const DISH = new THREE.Vector3(-0.47, 0.028, 0.2);

export class FlowerStation extends BenchStation {
  constructor(scene, basePosition) {
    super(scene, basePosition, { title: 'ผ่าศึกษาโครงสร้างดอกชบา', accent: '#b83262', steps: STEPS, parts: FLOWER_PARTS });
    put(this.group, rbox(0.62, 0.012, 0.58, 0.006), mat(0x274b3c, 0.85), -0.12, 0.028, 0.02);
    this.buildFlower();
    this.buildBench();
    this.buildTools();
    this.refresh();
  }

  buildFlower() {
    const part = (id, object) => this.addClick(object, { part: id, name: FLOWER_PARTS[id].name });
    // Stem and sepals stay put
    put(this.group, tube([[C.x, 0.042, C.z + 0.08], [C.x + 0.02, 0.04, C.z + 0.18], [C.x - 0.02, 0.04, C.z + 0.27]], 0.011, 24, 10), mat(0x3f7a2a, 0.6));
    const sepals = new THREE.Group();
    for (let i = 0; i < 5; i++) {
      const leaf = put(sepals, sphere(1, 12, 8), mat(0x4c8c2f, 0.55));
      const a = (i / 5) * Math.PI * 1.2 - Math.PI * 0.6;
      leaf.scale.set(0.012, 0.006, 0.048);
      leaf.position.set(C.x + Math.sin(a) * 0.04, 0.042, C.z + 0.08 + Math.cos(a) * 0.025);
      leaf.rotation.y = a;
    }
    this.group.add(sepals);
    part('sepal', sepals);

    const shape = new THREE.Shape();
    shape.moveTo(0, 0);
    shape.bezierCurveTo(0.03, 0.02, 0.085, 0.09, 0.055, 0.14);
    shape.bezierCurveTo(0.035, 0.17, -0.035, 0.17, -0.055, 0.14);
    shape.bezierCurveTo(-0.085, 0.09, -0.03, 0.02, 0, 0);
    const petalGeo = new THREE.ExtrudeGeometry(shape, { depth: 0.004, bevelEnabled: false, curveSegments: 16 });
    petalGeo.rotateX(Math.PI / 2); // lies flat, pointing toward +z
    this.petals = [0, 1, 2, 3, 4].map(i => {
      const g = new THREE.Group();
      const angle = Math.PI + (i - 2) * 1.02; // fan around the upper side
      put(g, petalGeo, ownMat(0xe0366f, 0.5));
      for (let v = -1; v <= 1; v++) put(g, tube([[0, 0.002, 0.012], [v * 0.022, 0.003, 0.08], [v * 0.035, 0.002, 0.13]], 0.0012, 12, 5), mat(0xb01f55, 0.5));
      g.rotation.y = angle;
      g.position.set(C.x, 0.046 + i * 0.002, C.z);
      this.group.add(g);
      part('petal', g);
      return { group: g, home: g.position.clone(), angle, off: false };
    });

    // Stamen column with anthers, stigma at its tip
    const stamen = new THREE.Group();
    put(stamen, tube([[C.x, 0.066, C.z + 0.02], [C.x, 0.078, C.z - 0.05], [C.x, 0.074, C.z - 0.12]], 0.007, 20, 8), mat(0xf6b8c8, 0.5));
    for (let i = 0; i < 22; i++) {
      const z = C.z - 0.05 - (i % 8) * 0.0065;
      put(stamen, sphere(0.0065, 8, 6), mat(0xf5c518, 0.45), C.x + Math.sin(i * 2.4) * 0.017, 0.082 + Math.cos(i * 1.7) * 0.006, z);
    }
    this.group.add(stamen);
    part('stamen', stamen);
    const pistil = new THREE.Group();
    for (let i = 0; i < 5; i++) {
      const a = (i / 5) * Math.PI * 2;
      put(pistil, sphere(0.0085, 10, 8), mat(0x8f1038, 0.5), C.x + Math.cos(a) * 0.014, 0.08 + Math.sin(a) * 0.008, C.z - 0.132);
    }
    this.group.add(pistil);
    part('pistil', pistil);

    // Ovary in two halves that part once it is cut
    this.ovary = [-1, 1].map(s => {
      const half = new THREE.Group();
      const geo = new THREE.SphereGeometry(1, 24, 16, s > 0 ? Math.PI / 2 : -Math.PI / 2, Math.PI);
      geo.scale(0.036, 0.03, 0.056);
      put(half, geo, mat(0x7fa83a, 0.5));
      const face = put(half, new THREE.CircleGeometry(1, 32), mat(0xdcebb4, 0.6));
      face.rotation.y = -s * Math.PI / 2;
      face.scale.set(0.056, 0.03, 1);
      half.position.set(C.x, 0.066, C.z + 0.06);
      this.group.add(half);
      part('ovary', half);
      return half;
    });
    this.ovules = [0, 1, 2, 3, 4, 5].map(i => {
      const home = new THREE.Vector3(C.x + (i % 2 ? 0.007 : -0.007), 0.07, C.z + 0.035 + Math.floor(i / 2) * 0.025);
      const seed = put(this.group, sphere(0.009, 10, 8), mat(0xfbf7e6, 0.4), home.x, home.y, home.z);
      this.hitBox(seed, 0.022, 0.022, 0.022);
      part('ovule', seed);
      return { mesh: seed, home, saved: false };
    });
  }

  buildBench() {
    // Glass slide and a shallow dish for the ovules
    put(this.group, rbox(0.18, 0.005, 0.07, 0.002), glassMat(0xdbeafe, 0.55), SLIDE.x, SLIDE.y, SLIDE.z);
    put(this.group, lathe([[0.001, 0], [0.075, 0], [0.08, 0.022], [0.074, 0.022], [0.07, 0.006], [0.001, 0.006]], 36), glassMat(0xe2f3ff, 0.45), DISH.x, DISH.y - 0.004, DISH.z);
    this.dabs = [];
    this.dabGroup = new THREE.Group();
    this.group.add(this.dabGroup);
  }

  buildTools() {
    const tallest = p => (Math.hypot(p.x - C.x, p.z - C.z) < 0.18 ? 0.08 : 0.038);
    this.forceps([0.4, 0.04, 0.0], p => this.pinch(p), { height: 0.07, surface: tallest });
    this.tool({
      name: 'พู่กัน',
      home: [0.5, 0.04, 0.0],
      height: 0.07,
      surface: tallest,
      build: g => {
        this.tip = ownMat(0x6b4f35, 0.7);
        put(g, lathe([[0, 0], [0.008, 0.022], [0.006, 0.045]], 14), this.tip).rotation.x = Math.PI / 2;
        put(g, cylinder(0.0065, 0.0065, 0.025, 12), mat(0xc0c5cc, 0.3, 0.8), 0, 0, 0.055).rotation.x = Math.PI / 2;
        put(g, cylinder(0.005, 0.0075, 0.17, 12), mat(0x1d4ed8, 0.35), 0, 0, 0.152).rotation.x = Math.PI / 2;
        this.hitBox(g, 0.05, 0.05, 0.26, 0, 0, 0.12);
      },
      down: p => this.brush(p),
      up: () => (this.brushReady = true)
    });
    this.scalpel([0.58, 0.04, 0.0], { height: 0.09, surface: () => 0.096, down: p => this.trace(this.cut, p) });
    this.cut = this.path(2, [[C.x, 0.099, C.z + 0.012], [C.x, 0.099, C.z + 0.06], [C.x, 0.097, C.z + 0.108]], { reach: 0.028 });
  }

  brush(p) {
    if (this.step !== 1) return this.hint(STEPS[this.step].title);
    if (Math.hypot(p.x - C.x, p.z - (C.z - 0.07)) < 0.05 && !this.loaded) {
      this.loaded = true;
      this.tip.color.setHex(0xf5c518);
      sound.playClick();
      this.say('ได้ละอองเรณูแล้ว แต้มลงสไลด์', [C.x, 0.2, C.z]);
    }
    if (this.loaded && Math.abs(p.x - SLIDE.x) < 0.1 && Math.abs(p.z - SLIDE.z) < 0.05) {
      this.loaded = false;
      this.tip.color.setHex(0x6b4f35);
      for (let i = 0; i < 14; i++) put(this.dabGroup, sphere(0.0022, 6, 5), mat(0xeab308, 0.5), p.x + Math.sin(i * 2.4) * 0.012, SLIDE.y + 0.004, p.z + Math.cos(i * 1.9) * 0.012);
      this.dabs.push(p.clone());
      sound.playLiquidDrop();
      this.dirty = true;
      if (this.dabs.length >= 3) this.goStep(2);
    }
  }

  /** What the forceps close on: a petal, then later an ovule. */
  pinch(p) {
    if (this.step === 0) {
      let best = null;
      let near = 0.085;
      this.petals.forEach(petal => {
        if (petal.off) return;
        const reach = 0.11;
        const d = Math.hypot(p.x - (petal.home.x + Math.sin(petal.angle) * reach), p.z - (petal.home.z + Math.cos(petal.angle) * reach));
        if (d < near) [best, near] = [petal, d];
      });
      if (!best) return null;
      const from = p.clone();
      return {
        move: q => best.group.position.set(best.home.x + q.x - from.x, 0.07, best.home.z + q.z - from.z),
        end: () => {
          const g = best.group.position;
          if (Math.hypot(g.x - best.home.x, g.z - best.home.z) < 0.09) return g.copy(best.home);
          best.off = true;
          g.y = 0.036;
          sound.playStir();
          this.dirty = true;
          if (this.petals.every(o => o.off)) this.goStep(1);
        }
      };
    }
    if (this.step === 3) {
      const seed = this.ovules.find(o => !o.saved && Math.hypot(p.x - o.mesh.position.x, p.z - o.mesh.position.z) < 0.03);
      if (!seed) return null;
      return {
        move: q => seed.mesh.position.set(q.x, 0.11, q.z),
        end: () => {
          const s = seed.mesh.position;
          if (Math.hypot(s.x - DISH.x, s.z - DISH.z) < 0.09) {
            seed.saved = true;
            s.y = DISH.y + 0.012;
            sound.playLiquidDrop();
            this.dirty = true;
            if (this.ovules.every(o => o.saved)) this.goStep(4);
          } else {
            this.hint('ปล่อยออวุลในจานแก้วทางซ้าย');
            s.copy(seed.home);
          }
        }
      };
    }
    this.hint(STEPS[this.step].title);
    return null;
  }

  stepProgress() {
    if (this.step === 0) return this.petals.filter(p => p.off).length / 5;
    if (this.step === 1) return this.dabs.length / 3;
    if (this.step === 2) return this.cut.index / this.cut.dense.length;
    return this.ovules.filter(o => o.saved).length / 6;
  }

  tick(time, delta) {
    const open = this.step >= 3 ? 1 : 0;
    this.ovary.forEach((half, i) => {
      const s = i ? 1 : -1;
      half.position.x += (C.x + s * open * 0.04 - half.position.x) * Math.min(1, delta * 5);
      half.rotation.z += (s * open * -0.5 - half.rotation.z) * Math.min(1, delta * 5);
    });
    this.ovules.forEach(o => (o.mesh.visible = this.step >= 3));
  }

  onReset() {
    this.petals.forEach(p => {
      p.off = false;
      p.group.position.copy(p.home);
    });
    this.ovules.forEach(o => {
      o.saved = false;
      o.mesh.position.copy(o.home);
    });
    this.dabs = [];
    this.dabGroup.clear();
    this.loaded = false;
    this.tip.color.setHex(0x6b4f35);
  }
}

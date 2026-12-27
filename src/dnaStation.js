import * as THREE from 'three';
import { sound } from './audio.js';
import { BenchStation } from './benchStation.js';
import { mat, ownMat, put, rbox, cylinder, sphere, lathe, tube, glassMat } from './models/kit.js';

/** Extract banana DNA by hand. */

const STEPS = [
  { title: 'ใส่กล้วย 3 ชิ้นลงในโกร่ง', help: 'กดค้างที่ชิ้นกล้วยแล้วลากไปปล่อยในโกร่ง' },
  { title: 'บดกล้วยด้วยสาก', help: 'คลิกสากให้ติดมือ กดค้างในโกร่งแล้ววนไปมา' },
  { title: 'เทน้ำยาสกัด (เกลือ + น้ำยาล้างจาน)', help: 'ถือบีกเกอร์สีเขียว กดค้างเหนือโกร่งเพื่อเท' },
  { title: 'กรองลงหลอดทดลอง', help: 'คลิกโกร่งให้ติดมือ กดค้างเหนือกรวยเพื่อเท' },
  { title: 'รินแอลกอฮอล์เย็นลงหลอด', help: 'ถือขวดสีฟ้า กดค้างเหนือปากหลอดเพื่อริน' },
  { title: 'ม้วนเก็บ DNA ด้วยแท่งแก้ว', help: 'ถือแท่งแก้ว กดค้างที่หลอดแล้ววนช้า ๆ' },
  { title: 'สกัด DNA สำเร็จ', help: 'คลิกอุปกรณ์เพื่ออ่านว่าแต่ละขั้นทำหน้าที่อะไร' }
];

export const DNA_PARTS = {
  mortar: { name: 'การบด', info: 'ทำให้เนื้อเยื่อแตกออก เซลล์แยกจากกัน น้ำยาจึงเข้าถึงได้ทั่ว' },
  buffer: { name: 'น้ำยาสกัด', info: 'น้ำยาล้างจานสลายเยื่อหุ้มเซลล์และเยื่อหุ้มนิวเคลียสซึ่งเป็นไขมัน ส่วนเกลือช่วยให้สาย DNA จับตัวกัน' },
  tube: { name: 'DNA ในหลอด', info: 'DNA ไม่ละลายในแอลกอฮอล์เย็น จึงตกตะกอนเป็นเส้นใยสีขาวที่ชั้นบน' },
  alcohol: { name: 'แอลกอฮอล์เย็น', info: 'ยิ่งเย็น DNA ยิ่งตกตะกอนได้ดี ต้องรินช้า ๆ ให้ลอยเป็นชั้นอยู่ด้านบน' }
};

const BOWL = new THREE.Vector3(-0.26, 0.03, 0.06);
const TUBE = new THREE.Vector3(0.04, 0.03, -0.02);
const PLATE = new THREE.Vector3(-0.56, 0.028, -0.06);
const TUBE_H = 0.2;
const FUNNEL_Y = TUBE.y + TUBE_H;

export class DnaStation extends BenchStation {
  constructor(scene, basePosition) {
    super(scene, basePosition, { title: 'สกัด DNA จากกล้วย', accent: '#3b5bb5', steps: STEPS, parts: DNA_PARTS });
    Object.assign(this, { mash: 0, buffer: 0, filtered: 0, alcohol: 0, wound: 0, pouring: null, last: null });
    this.buildBowl();
    this.buildTube();
    this.buildTools();
    this.refresh();
  }

  buildBowl() {
    // Plate with banana slices
    put(this.group, lathe([[0.001, 0], [0.085, 0], [0.095, 0.014], [0.088, 0.014], [0.08, 0.006], [0.001, 0.006]], 36), mat(0xf8fafc, 0.25), PLATE.x, 0.022, PLATE.z);
    this.slices = [0, 1, 2].map(i => {
      const home = new THREE.Vector3(PLATE.x + (i - 1) * 0.048, 0.044, PLATE.z + (i === 1 ? -0.025 : 0.018));
      const g = new THREE.Group();
      put(g, cylinder(0.026, 0.026, 0.022, 20), mat(0xf6e6a8, 0.6));
      put(g, new THREE.TorusGeometry(0.026, 0.0035, 8, 24), mat(0xeab308, 0.5)).rotation.x = Math.PI / 2;
      for (let k = 0; k < 6; k++) put(g, sphere(0.0026, 6, 5), mat(0x6b4a1f, 0.6), Math.cos(k) * 0.009, 0.012, Math.sin(k) * 0.009);
      this.hitBox(g, 0.06, 0.04, 0.06);
      g.position.copy(home);
      this.group.add(g);
      this.addClick(g, { name: 'ชิ้นกล้วย (ลากลงโกร่ง)' });
      const slice = { group: g, home, inBowl: false };
      this.grabbables.push({
        object: g,
        height: 0.14,
        enabled: () => this.step === 0 && !slice.inBowl,
        move: p => g.position.set(p.x, 0.14, p.z),
        end: () => {
          if (Math.hypot(g.position.x - BOWL.x, g.position.z - BOWL.z) > 0.11) return g.position.copy(home);
          slice.inBowl = true;
          g.position.set(BOWL.x + (i - 1) * 0.034, 0.066, BOWL.z + (i === 1 ? -0.022 : 0.014));
          sound.playLiquidDrop();
          this.dirty = true;
          if (this.slices.every(s => s.inBowl)) this.goStep(1);
        },
        tap: () => this.hint('กดค้างแล้วลากลงโกร่ง')
      });
      return slice;
    });
  }

  buildTube() {
    const glass = glassMat(0xdbeeff, 0.28);
    put(this.group, rbox(0.14, 0.02, 0.14, 0.006), mat(0x475569, 0.4, 0.4), TUBE.x, 0.03, TUBE.z);
    const walls = new THREE.Group();
    put(walls, new THREE.CylinderGeometry(0.046, 0.046, TUBE_H, 32, 1, true), glass, 0, TUBE_H / 2, 0);
    put(walls, new THREE.TorusGeometry(0.046, 0.004, 8, 32), glassMat(0xffffff, 0.6), 0, TUBE_H, 0).rotation.x = Math.PI / 2;
    walls.position.copy(TUBE);
    this.group.add(walls);
    this.addClick(walls, { part: 'tube', name: 'หลอดทดลอง' });
    const layer = color => {
      const m = ownMat(color, 0.3);
      Object.assign(m, { transparent: true, opacity: 0.75, depthWrite: false });
      const mesh = put(this.group, new THREE.CylinderGeometry(0.043, 0.043, 1, 28), m, TUBE.x, TUBE.y, TUBE.z);
      mesh.castShadow = false;
      mesh.visible = false;
      return mesh;
    };
    this.filtrate = layer(0xe3c766);
    this.spirit = layer(0xbfe6ff);
    this.spirit.material.opacity = 0.35;
    this.funnel = new THREE.Group();
    put(this.funnel, lathe([[0.012, -0.04], [0.014, 0], [0.072, 0.065]], 32), glassMat(0xe8f4ff, 0.4));
    put(this.funnel, lathe([[0.014, 0.008], [0.062, 0.056]], 32), mat(0xf7f3e8, 0.9));
    this.funnel.position.set(TUBE.x, FUNNEL_Y, TUBE.z);
    this.group.add(this.funnel);
    // Stringy white DNA that appears in the alcohol layer
    this.dna = new THREE.Group();
    for (let i = 0; i < 16; i++) {
      const pts = [0, 1, 2, 3].map(k => [Math.sin(i * 2.4 + k * 1.9) * 0.028, k * 0.012 + (i % 5) * 0.006, Math.cos(i * 1.7 + k * 2.3) * 0.028]);
      put(this.dna, tube(pts, 0.0018, 16, 5), mat(0xffffff, 0.35));
    }
    this.group.add(this.dna);
  }

  buildTools() {
    const overBowl = p => Math.hypot(p.x - BOWL.x, p.z - BOWL.z) < 0.11;
    const overTube = p => Math.hypot(p.x - TUBE.x, p.z - TUBE.z) < 0.09;

    // Mortar: ground in first, then picked up to pour through the funnel
    this.bowl = this.tool({
      name: 'โกร่ง',
      home: BOWL.toArray(),
      height: 0.25,
      upright: true,
      lift: 0.02,
      lean: -1.3,
      surface: () => 0.3,
      enabled: () => this.step === 3,
      down: p => this.pour('filtrate', overTube(p), 3),
      up: () => (this.pouring = null),
      build: g => {
        const wall = lathe([[0.001, 0], [0.07, 0], [0.1, 0.075], [0.088, 0.075], [0.06, 0.018], [0.001, 0.018]], 40);
        put(g, wall, mat(0xd9d4c9, 0.55));
        this.mush = put(g, cylinder(0.062, 0.056, 0.02, 32), ownMat(0xeed98a, 0.45), 0, 0.028, 0);
        this.mush.visible = false;
      }
    });
    this.addClick(this.bowl, { part: 'mortar', name: 'โกร่ง' });

    this.tool({
      name: 'สาก',
      home: [0.24, 0.03, 0.17], // clear of the line to the beaker behind
      height: 0.09,
      upright: true,
      enabled: () => !this.done,
      surface: p => (overBowl(p) ? 0.055 : 0.03),
      view: { pos: [0.13, -0.16, -0.45], rot: [0.5, 0, 0.4] },
      build: g => {
        put(g, sphere(0.026, 20, 14), mat(0xcfc9bd, 0.6), 0, 0.024, 0);
        put(g, cylinder(0.014, 0.022, 0.15, 18), mat(0xcfc9bd, 0.6), 0, 0.105, 0);
        this.hitBox(g, 0.07, 0.2, 0.07, 0, 0.1, 0);
      },
      down: p => this.grind(p, overBowl(p)),
      up: () => (this.last = null)
    });

    const vessel = (name, home, color, id, height, target, seconds, part) => {
      const g = this.tool({
        name,
        home,
        height,
        upright: true,
        enabled: () => !this.done,
        lift: 0,
        lean: 1.7,
        surface: () => 0.27,
        build: g => {
          put(g, new THREE.CylinderGeometry(0.038, 0.038, 0.12, 28, 1, true), glassMat(0xeaf6ff, 0.35), 0, 0.06, 0);
          put(g, cylinder(0.035, 0.035, 0.08, 24), mat(color, 0.3), 0, 0.042, 0);
          this.hitBox(g, 0.1, 0.16, 0.1, 0, 0.07, 0);
        },
        down: (p, group) => {
          group.position.x = p.x + 0.1; // the lip, not the base, sits over the target
          this.pour(id, target(p), seconds);
        },
        up: () => (this.pouring = null)
      });
      if (part) this.addClick(g, { part, name });
    };
    vessel('บีกเกอร์น้ำยาสกัด', [0.38, 0.026, -0.1], 0x4ade80, 'buffer', 0.1, overBowl, 2.2, 'buffer');
    vessel('ขวดแอลกอฮอล์เย็น', [0.5, 0.026, -0.1], 0x60c8f5, 'alcohol', 0.23, overTube, 3, 'alcohol');

    this.rod = this.tool({
      name: 'แท่งแก้ว',
      home: [0.6, 0.03, 0.12], // beside the bottles, not in front of them
      height: 0.24,
      upright: true,
      enabled: () => !this.done,
      surface: p => (overTube(p) ? 0.12 : 0.03),
      view: { pos: [0.12, -0.2, -0.45], rot: [0.4, 0, 0.35] },
      build: g => {
        put(g, cylinder(0.005, 0.005, 0.24, 12), glassMat(0xffffff, 0.75), 0, 0.12, 0);
        this.coil = new THREE.Group();
        for (let i = 0; i < 12; i++) {
          const ring = put(this.coil, new THREE.TorusGeometry(0.009, 0.0035, 6, 18), mat(0xffffff, 0.3), 0, 0.012 + i * 0.006, 0);
          ring.rotation.x = Math.PI / 2 + Math.sin(i * 3) * 0.3;
        }
        g.add(this.coil);
        this.hitBox(g, 0.05, 0.26, 0.05, 0, 0.12, 0);
      },
      down: p => this.wind(p, overTube(p)),
      up: () => (this.last = null)
    });

    // The liquid stream shown while pouring
    this.stream = put(this.group, new THREE.CylinderGeometry(0.006, 0.004, 1, 10), ownMat(0xffffff, 0.2));
    this.stream.visible = false;
    this.stream.castShadow = false;
  }

  travel(p) {
    const moved = this.last ? Math.min(0.05, Math.hypot(p.x - this.last.x, p.z - this.last.z)) : 0;
    this.last = p.clone();
    return moved;
  }

  grind(p, inside) {
    if (this.step !== 1) return this.hint(STEPS[this.step].title);
    if (!inside) return (this.last = null);
    const moved = this.travel(p);
    if (!moved) return;
    const before = Math.floor(this.mash * 12);
    this.mash = Math.min(1, this.mash + moved / 1.3);
    if (Math.floor(this.mash * 12) !== before) sound.playStir();
    this.dirty = true;
    if (this.mash >= 1) this.goStep(2);
  }

  pour(id, onTarget, seconds) {
    const wanted = { buffer: 2, filtrate: 3, alcohol: 4 }[id];
    if (this.step !== wanted) return this.hint(STEPS[this.step].title);
    this.pouring = onTarget ? { id, rate: 1 / seconds } : null;
  }

  wind(p, inside) {
    if (this.step !== 5) return this.hint(STEPS[this.step].title);
    if (!inside) return (this.last = null);
    this.wound = Math.min(1, this.wound + this.travel(p) / 0.7);
    this.dirty = true;
    if (this.wound >= 1) this.goStep(6);
  }

  stepProgress() {
    return [this.slices.filter(s => s.inBowl).length / 3, this.mash, this.buffer, this.filtered, this.alcohol, this.wound][this.step];
  }

  setLayer(mesh, bottom, height) {
    mesh.visible = height > 0.002;
    mesh.scale.y = Math.max(0.001, height);
    mesh.position.y = bottom + height / 2;
  }

  tick(time, delta) {
    const pour = this.pouring;
    this.stream.visible = Boolean(pour);
    if (pour) {
      const key = pour.id === 'filtrate' ? 'filtered' : pour.id;
      this[key] = Math.min(1, this[key] + delta * pour.rate);
      const at = pour.id === 'buffer' ? BOWL : TUBE;
      const floor = pour.id === 'buffer' ? 0.08 : pour.id === 'filtrate' ? FUNNEL_Y + 0.03 : 0.13;
      this.stream.material.color.setHex({ buffer: 0x4ade80, filtrate: 0xe3c766, alcohol: 0xbfe6ff }[pour.id]);
      this.stream.scale.y = 0.29 - floor;
      this.stream.position.set(at.x, (0.29 + floor) / 2, at.z);
      this.dirty = true;
      if (this[key] >= 1) {
        this.pouring = null;
        this.stream.visible = false;
        this.goStep(this.step + 1);
      }
    }

    // Banana slices give way to mush, which takes on the extraction liquid
    this.slices.forEach(s => {
      if (s.inBowl) s.group.scale.set(1 + this.mash * 0.3, Math.max(0.05, 1 - this.mash), 1 + this.mash * 0.3);
      s.group.visible = !(s.inBowl && this.mash > 0.9);
    });
    this.mush.visible = this.mash > 0.15 && this.filtered < 0.95;
    this.mush.scale.y = 0.3 + this.mash * 0.7 + this.buffer * 0.6;
    this.mush.material.color.setHex(0xeed98a).lerp(new THREE.Color(0x9fdc8a), this.buffer * 0.45);
    this.funnel.visible = this.step <= 3;
    this.setLayer(this.filtrate, TUBE.y, this.filtered * 0.08);
    this.setLayer(this.spirit, TUBE.y + 0.08, this.alcohol * 0.085);
    const strands = Math.max(0, this.alcohol - 0.3) / 0.7;
    this.dna.visible = strands > 0 && this.wound < 1;
    this.dna.position.set(TUBE.x, TUBE.y + 0.082, TUBE.z);
    this.dna.scale.setScalar(Math.max(0.01, strands * (1 - this.wound * 0.85)));
    this.dna.rotation.y += delta * (0.2 + this.wound);
    this.coil.visible = this.wound > 0.02;
    this.coil.scale.set(0.5 + this.wound, 1, 0.5 + this.wound);
    this.coil.children.forEach((ring, i) => (ring.visible = i < this.wound * 12));
  }

  onReset() {
    Object.assign(this, { mash: 0, buffer: 0, filtered: 0, alcohol: 0, wound: 0, pouring: null, last: null });
    this.slices.forEach(s => {
      s.inBowl = false;
      s.group.position.copy(s.home);
      s.group.scale.set(1, 1, 1);
      s.group.visible = true;
    });
  }
}

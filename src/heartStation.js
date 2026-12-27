import * as THREE from 'three';
import { sound } from './audio.js';
import { BenchStation } from './benchStation.js';
import { mat, ownMat, chrome, put, rbox, cylinder, sphere, tube } from './models/kit.js';

/** Hands-on pig heart dissection. The heart's right side is on the student's left. */

const STEPS = [
  { title: 'ใช้หัววัดแตะหลอดเลือดทั้ง 4 เส้น', help: 'คลิกหัววัดให้ติดมือ แล้วกดที่ปลายหลอดเลือดด้านบนหัวใจ' },
  { title: 'กรีดผนังหัวใจด้านหน้า', help: 'ถือมีด กดค้างที่จุดสีเขียวแล้วลากลงตามแนวจุด' },
  { title: 'ใช้คีมเปิดผนังหัวใจสองข้าง', help: 'ถือคีม กดค้างที่ผนังแต่ละข้างแล้วดึงออก' },
  { title: 'ลากหัววัดตามทางเดินของเลือด', help: 'เริ่มที่จุดสีเขียว: เวนาคาวา → หัวใจขวา → ปอด → หัวใจซ้าย → เอออร์ตา' },
  { title: 'ศึกษาห้องหัวใจและหลอดเลือด', help: 'คลิกหลอดเลือดหรือห้องหัวใจเพื่ออ่านหน้าที่' }
];

export const HEART_PARTS = {
  cava: { name: 'เวนาคาวา', info: 'นำเลือดที่มีออกซิเจนต่ำจากร่างกายกลับเข้าหัวใจห้องบนขวา' },
  pulmonaryArtery: { name: 'หลอดเลือดพัลโมนารีอาร์เทอรี', info: 'นำเลือดออกซิเจนต่ำจากหัวใจห้องล่างขวาไปฟอกที่ปอด' },
  pulmonaryVein: { name: 'หลอดเลือดพัลโมนารีเวน', info: 'นำเลือดออกซิเจนสูงจากปอดกลับเข้าหัวใจห้องบนซ้าย' },
  aorta: { name: 'เอออร์ตา', info: 'หลอดเลือดแดงใหญ่ที่สุด ส่งเลือดออกซิเจนสูงจากหัวใจห้องล่างซ้ายไปทั่วร่างกาย' },
  rightAtrium: { name: 'หัวใจห้องบนขวา', info: 'รับเลือดจากร่างกาย ผนังบาง' },
  rightVentricle: { name: 'หัวใจห้องล่างขวา', info: 'สูบเลือดไปปอดซึ่งอยู่ใกล้ ผนังจึงบางกว่าห้องล่างซ้าย' },
  leftAtrium: { name: 'หัวใจห้องบนซ้าย', info: 'รับเลือดที่ฟอกแล้วจากปอด' },
  leftVentricle: { name: 'หัวใจห้องล่างซ้าย', info: 'ผนังหนาที่สุด เพราะต้องสูบเลือดไปทั่วร่างกาย' }
};

const H = new THREE.Vector3(-0.12, 0.04, 0.03);
const RX = 0.15;
const RY = 0.065;
const RZ = 0.18;
/** Half width at a distance along the heart, narrowing to the apex. */
const width = z => RX * (z > 0 ? 1 - 0.55 * (z / RZ) ** 2 : 1);

function shell(sx, side, upper) {
  const geo = new THREE.SphereGeometry(1, 36, 24, side > 0 ? Math.PI / 2 : -Math.PI / 2, Math.PI, upper ? 0 : Math.PI / 2, Math.PI / 2);
  const p = geo.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const z = p.getZ(i) * RZ;
    p.setXYZ(i, p.getX(i) * width(z) * sx, p.getY(i) * RY * sx * (upper ? 1 : 0.55), z * sx);
  }
  geo.computeVertexNormals();
  return geo;
}

/** Height of the front wall above the bench at a point over the heart. */
const surface = p => {
  const x = (p.x - H.x) / width(p.z - H.z);
  const z = (p.z - H.z) / RZ;
  return H.y + RY * Math.sqrt(Math.max(0, 1 - x * x - z * z));
};

export class HeartStation extends BenchStation {
  constructor(scene, basePosition) {
    super(scene, basePosition, { title: 'ผ่าศึกษาหัวใจหมู', accent: '#9f1f2e', steps: STEPS, parts: HEART_PARTS });
    put(this.group, rbox(0.66, 0.012, 0.62, 0.006), mat(0x1f3a46, 0.85), H.x, 0.028, 0.01);
    this.open = [0, 0];
    this.buildHeart();
    this.buildTools();
    this.refresh();
  }

  part(id, object) {
    this.addClick(object, { part: id, name: HEART_PARTS[id].name });
  }

  buildHeart() {
    const flesh = new THREE.MeshPhysicalMaterial({ color: 0x8e2b2f, roughness: 0.42, clearcoat: 0.5 });
    [-1, 1].forEach(s => put(this.group, shell(1, s, false), flesh, H.x, H.y, H.z));
    const floor = put(this.group, shell(0.97, -1, true), mat(0xb4585a, 0.6), H.x, H.y, H.z);
    floor.scale.y = 0.02;
    const floor2 = put(this.group, shell(0.97, 1, true), mat(0xb4585a, 0.6), H.x, H.y, H.z);
    floor2.scale.y = 0.02;

    // Chambers: thin walls on the right of the heart, a thick one on the left
    const chamber = (id, x, z, rx, rz, color, wall) => {
      const g = new THREE.Group();
      const hole = put(g, new THREE.CircleGeometry(1, 32), mat(color, 0.5));
      hole.rotation.x = -Math.PI / 2;
      hole.scale.set(rx, rz, 1);
      const rim = put(g, new THREE.TorusGeometry(1, wall / rx, 8, 40), mat(0xc9767a, 0.55));
      rim.rotation.x = -Math.PI / 2;
      rim.scale.set(rx, rz, rx * 0.6); // z is the height once laid flat
      g.position.set(H.x + x, H.y + 0.006, H.z + z);
      this.group.add(g);
      this.part(id, g);
    };
    chamber('rightAtrium', -0.068, -0.075, 0.042, 0.038, 0x233a6e, 0.004);
    chamber('rightVentricle', -0.058, 0.032, 0.042, 0.06, 0x2a3f78, 0.006);
    chamber('leftAtrium', 0.068, -0.075, 0.042, 0.038, 0x7a0f18, 0.004);
    chamber('leftVentricle', 0.055, 0.035, 0.038, 0.058, 0x8a1019, 0.016);

    // Great vessels, open ends facing away from the student
    this.vessels = [
      ['cava', -0.1, 0x3b5ba9, 0.022],
      ['pulmonaryArtery', -0.035, 0x6b5fb5, 0.024],
      ['aorta', 0.035, 0xc0252f, 0.028],
      ['pulmonaryVein', 0.1, 0xd9646c, 0.019]
    ].map(([id, x, color, r]) => {
      const g = new THREE.Group();
      const end = new THREE.Vector3(H.x + x * 1.25, H.y + 0.03, H.z - 0.245);
      put(g, tube([[H.x + x * 0.6, H.y + 0.01, H.z - 0.13], [H.x + x, H.y + 0.035, H.z - 0.19], end.toArray()], r, 20, 14), mat(color, 0.45));
      const mouth = put(g, new THREE.TorusGeometry(r, 0.005, 8, 24), mat(0xe8c9c4, 0.5), end.x, end.y, end.z);
      this.group.add(g);
      this.part(id, g);
      return { id, end, mouth, found: false };
    });

    // Front wall, split down the middle and hinged at each side. Both faces are
    // drawn because an opened flap shows its inner side.
    const wall = flesh.clone();
    wall.side = THREE.DoubleSide;
    this.flaps = [-1, 1].map(s => {
      const hinge = new THREE.Group();
      hinge.position.set(H.x + s * RX * 0.82, H.y + 0.004, H.z);
      const geo = shell(1, s, true);
      geo.translate(-s * RX * 0.82, -0.004, 0);
      put(hinge, geo, wall);
      this.group.add(hinge);
      this.addClick(hinge, { name: 'ผนังหัวใจด้านหน้า' });
      return hinge;
    });
    // Coronary vessels on the surface
    this.flaps.forEach((hinge, i) => {
      const s = i ? 1 : -1;
      const pts = [0, 1, 2, 3, 4].map(k => {
        const z = -0.11 + k * 0.055;
        const x = s * (0.02 + k * 0.006 + Math.sin(k * 2.2) * 0.008);
        const p = { x: H.x + x, z: H.z + z };
        return [p.x - hinge.position.x, surface(p) - hinge.position.y + 0.002, p.z - hinge.position.z];
      });
      put(hinge, tube(pts, 0.0038, 32, 8), mat(0xd8a24a, 0.5));
    });
  }

  buildTools() {
    const lid = p => (this.open[0] + this.open[1] > 1 ? H.y + 0.016 : Math.max(0.038, surface(p)));
    const rear = p => (p.z - H.z < -0.16 ? H.y + 0.035 : lid(p));
    this.tool({
      name: 'หัววัด (Probe)',
      home: [0.38, 0.04, 0.02],
      height: 0.08,
      surface: rear,
      build: g => {
        put(g, sphere(0.0065, 10, 8), chrome());
        put(g, cylinder(0.003, 0.003, 0.14, 10), chrome(), 0, 0, 0.07).rotation.x = Math.PI / 2;
        put(g, cylinder(0.008, 0.008, 0.1, 12), mat(0x1f2937, 0.4), 0, 0, 0.19).rotation.x = Math.PI / 2;
        this.hitBox(g, 0.05, 0.05, 0.26, 0, 0, 0.12);
      },
      down: p => this.probe(p)
    });
    this.scalpel([0.48, 0.04, 0.02], { height: 0.1, surface: rear, down: p => this.trace(this.cut, p) });
    this.forceps([0.57, 0.04, 0.02], p => this.pinch(p), { height: 0.1, surface: lid });

    const top = z => [H.x, surface({ x: H.x, z: H.z + z }) + 0.004, H.z + z];
    this.cut = this.path(1, [top(-0.12), top(-0.06), top(0), top(0.06), top(0.125)], { reach: 0.03 });

    const at = (x, z, y = 0.022) => [H.x + x, H.y + y, H.z + z];
    this.flow = this.path(3, [
      at(-0.125, -0.245, 0.04), at(-0.068, -0.078), at(-0.06, 0.05), at(-0.02, -0.03), at(-0.044, -0.245, 0.055),
      at(0.03, -0.3, 0.06), at(0.125, -0.245, 0.045), at(0.068, -0.075), at(0.055, 0.05), at(0.022, -0.04), at(0.044, -0.245, 0.06)
    ], { color: 0xfacc15, trail: 0xef4444, radius: 0.0045, keep: true, reach: 0.038 });
  }

  probe(p) {
    if (this.step === 3) return this.trace(this.flow, p);
    if (this.step !== 0) return this.hint(STEPS[this.step].title);
    const vessel = this.vessels.find(v => !v.found && Math.hypot(p.x - v.end.x, p.z - v.end.z) < 0.04);
    if (!vessel) return;
    vessel.found = true;
    vessel.mouth.material = mat(0x22c55e, 0.3);
    sound.playLiquidDrop();
    this.say(HEART_PARTS[vessel.id].name, [vessel.end.x, 0.2, vessel.end.z]);
    this.dirty = true;
    if (this.vessels.every(v => v.found)) this.goStep(1);
  }

  pinch(p) {
    if (this.step !== 2) {
      this.hint(STEPS[this.step].title);
      return null;
    }
    const i = p.x > H.x ? 1 : 0;
    const side = i ? 1 : -1;
    const from = p.x;
    const base = this.open[i];
    return {
      // The wall stays where the forceps leave it
      move: q => {
        this.open[i] = THREE.MathUtils.clamp(base + (side * (q.x - from)) / 0.11, 0, 1);
        if (this.open[i] > 0.92) this.open[i] = 1;
        this.dirty = true;
      },
      end: () => {
        if (this.open[0] === 1 && this.open[1] === 1 && this.step === 2) this.goStep(3);
      }
    };
  }

  stepProgress() {
    if (this.step === 0) return this.vessels.filter(v => v.found).length / 4;
    if (this.step === 1) return this.cut.index / this.cut.dense.length;
    if (this.step === 2) return (this.open[0] + this.open[1]) / 2;
    return this.flow.index / this.flow.dense.length;
  }

  tick() {
    // Flaps swing right over and flatten, so they lie open on the mat
    this.flaps.forEach((hinge, i) => {
      hinge.rotation.z = (i ? -1 : 1) * this.open[i] * Math.PI;
      hinge.scale.y = 1 - this.open[i] * 0.85;
    });
    if (this.step >= 2) this.cut.group.visible = false;
  }

  onReset() {
    this.open.fill(0);
    this.vessels.forEach(v => {
      v.found = false;
      v.mouth.material = mat(0xe8c9c4, 0.5);
    });
  }
}

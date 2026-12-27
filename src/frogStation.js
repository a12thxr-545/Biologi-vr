import * as THREE from 'three';
import { sound } from './audio.js';
import { fx } from './effects.js';
import { panelBase, text, card } from './panelKit.js';
import { mat, ownMat, chrome, steel, put, rbox, cylinder, sphere, lathe, tube, limbGeo } from './models/kit.js';
import { stationTray, stationScreen } from './models/station.js';

/**
 * Virtual frog dissection. The frog lies on its back with its head away from
 * the student, so the frog's right side is on the student's left.
 */

export const FROG_STEPS = [
  'ตรึงขาด้วยหมุดทั้ง 4',
  'ลากมีดกรีดผิวหนัง',
  'ดึงผิวหนังออกสองข้าง',
  'ลากกรรไกรตัดกล้ามเนื้อ',
  'ดึงกล้ามเนื้อออกสองข้าง',
  'สำรวจอวัยวะภายใน'
];
export const FROG_HELP = [
  'คลิกหมุดแดงให้ติดมือ แล้วคลิกอีกครั้งที่วงสีเหลืองบนขา',
  'คลิกมีดให้ติดมือ กดค้างที่จุดสีเขียวแล้วลากตามเส้นประ',
  'กดค้างที่ผิวหนังแล้วดึงออกด้านข้าง (มือเปล่าหรือใช้คีม)',
  'คลิกกรรไกรให้ติดมือ กดค้างที่จุดสีเขียวแล้วลากลง',
  'กดค้างที่กล้ามเนื้อแล้วดึงออกด้านข้าง (มือเปล่าหรือใช้คีม)',
  'คลิกอวัยวะเพื่อดูข้อมูล หรือกดค้างลากออกมาบนถาด'
];
const EXPLORE = 5;
const CUT_FROM = -0.12;
const CUT_TO = 0.14;
const clamp = THREE.MathUtils.clamp;

export const SYSTEMS = {
  circulation: 'ระบบไหลเวียนและหายใจ',
  digestive: 'ระบบย่อยอาหาร',
  urogenital: 'ระบบขับถ่ายและสืบพันธุ์'
};

export const ORGANS = {
  heart: { name: 'หัวใจ', system: 'circulation', color: 0xb3202c, info: 'หัวใจ 3 ห้อง (เอเทรียม 2 เวนทริเคิล 1) สูบฉีดเลือดไปปอดและทั่วร่างกาย' },
  lungs: { name: 'ปอด', system: 'circulation', color: 0xe8878f, info: 'ถุงบางสองข้าง แลกเปลี่ยนก๊าซ กบยังหายใจผ่านผิวหนังได้ด้วย' },
  liver: { name: 'ตับ', system: 'digestive', color: 0x6f2a20, info: 'อวัยวะใหญ่ที่สุด มี 3 พู สร้างน้ำดีและสะสมอาหาร' },
  gall: { name: 'ถุงน้ำดี', system: 'digestive', color: 0x2f8f4e, info: 'เก็บน้ำดีจากตับ ปล่อยออกมาช่วยย่อยไขมัน' },
  stomach: { name: 'กระเพาะอาหาร', system: 'digestive', color: 0xe3b7a0, info: 'ย่อยอาหารด้วยกรดและเอนไซม์ อยู่ทางซ้ายของตัวกบ' },
  intestine: { name: 'ลำไส้เล็ก', system: 'digestive', color: 0xdf9c86, info: 'ท่อขดยาว ย่อยและดูดซึมสารอาหาร' },
  colon: { name: 'ลำไส้ใหญ่', system: 'digestive', color: 0xb98472, info: 'ดูดน้ำกลับ แล้วส่งกากอาหารออกทางโคลเอคา' },
  fat: { name: 'ก้อนไขมัน', system: 'urogenital', color: 0xf0b92c, info: 'แท่งสีเหลืองคล้ายนิ้ว สะสมพลังงานไว้ใช้ช่วงจำศีลและผสมพันธุ์' },
  kidneys: { name: 'ไต', system: 'urogenital', color: 0x8c2f3d, info: 'กรองของเสียออกจากเลือด อยู่ชิดผนังด้านหลัง (ยกลำไส้ออกจึงเห็นชัด)' },
  testes: { name: 'อัณฑะ', system: 'urogenital', color: 0xf3e3b0, info: 'สร้างอสุจิ เป็นก้อนรีสีครีมติดกับไต (กบตัวผู้)' },
  bladder: { name: 'กระเพาะปัสสาวะ', system: 'urogenital', color: 0x9fd0d6, info: 'ถุงใสบาง เก็บปัสสาวะและสำรองน้ำ' }
};

const RX = 0.1;
const RY = 0.06;
const RZ = 0.17;

/** Upper half of the trunk on one side of the midline, hinged at the flank. */
function flap(parent, side, scale, material) {
  const geo = new THREE.SphereGeometry(1, 24, 14, side > 0 ? Math.PI / 2 : -Math.PI / 2, Math.PI, 0, Math.PI / 2);
  geo.scale(RX * scale, RY * scale, RZ * scale);
  geo.translate(-side * RX * scale, 0, 0);
  const hinge = new THREE.Group();
  hinge.position.set(side * RX * scale, 0.04, 0);
  put(hinge, geo, material);
  parent.add(hinge);
  return hinge;
}

export class FrogStation {
  constructor(scene, basePosition = new THREE.Vector3(2.2, 0.81, 5.2)) {
    this.basePosition = basePosition;
    this.group = new THREE.Group();
    this.group.position.copy(basePosition);
    scene.add(this.group);
    this.isPlaced = true;
    this.interactiveObjects = [];

    this.step = 0; // index into FROG_STEPS
    this.reach = CUT_FROM; // how far down the midline the blade has cut
    this.trail = [];
    this.skinOpen = [0, 0];
    this.muscleOpen = [0, 0];
    this.hintClock = 0;
    this.grabbables = [];
    this.selected = null;
    this.hidden = new Set();
    this.showLabels = false;
    this.quiz = null;
    this.score = { right: 0, total: 0 };
    this.found = new Set();

    stationTray(this.group);
    // Wax dissection tray
    put(this.group, rbox(0.86, 0.02, 0.76, 0.01), steel(), -0.12, 0.032, 0.04);
    put(this.group, rbox(0.8, 0.012, 0.7, 0.006), mat(0x1f3a36, 0.85), -0.12, 0.045, 0.04);

    this.frog = new THREE.Group();
    this.frog.position.set(-0.12, 0.052, 0);
    this.frog.scale.setScalar(1.3);
    this.group.add(this.frog);

    this.buildBody();
    this.buildOrgans();
    this.buildTools();
    this.buildGuides();
    this.buildGrabbables();
    this.screen = stationScreen(this.group, 0.62, -0.34, -0.36);
    this.updateScreen();
  }

  addClick(object, data) {
    object.userData = data;
    this.interactiveObjects.push(object);
  }

  buildBody() {
    const back = ownMat(0x5d7a32, 0.45);
    const belly = ownMat(0xd9d2a6, 0.42);
    const toe = mat(0xb9b47e, 0.45);
    const body = new THREE.Group();
    this.frog.add(body);

    // Back half and the open cavity lining
    const under = new THREE.SphereGeometry(1, 40, 18, 0, Math.PI * 2, Math.PI / 2, Math.PI / 2);
    under.scale(RX, RY * 0.65, RZ);
    put(body, under, back, 0, 0.04, 0);
    const lining = put(body, new THREE.CircleGeometry(1, 48), mat(0x9c4a4c, 0.55), 0, 0.0405, 0);
    lining.rotation.x = -Math.PI / 2;
    lining.scale.set(RX * 0.96, RZ * 0.97, 1);

    this.muscleFlaps = [-1, 1].map(s => flap(body, s, 0.955, mat(0xc9686a, 0.5)));
    this.skinFlaps = [-1, 1].map(s => flap(body, s, 1.0, belly));
    this.muscleFlaps.forEach(f => this.addClick(f, { isFrogMuscle: true, name: 'กล้ามเนื้อหน้าท้อง (กดค้างแล้วดึง)' }));
    this.skinFlaps.forEach(f => this.addClick(f, { isFrogSkin: true, name: 'ผิวหนังกบ (กดค้างแล้วดึง)' }));

    // Spots on the flanks
    const spots = mat(0x33461f, 0.5);
    for (let i = 0; i < 22; i++) {
      const a = (i % 11) / 11 * 2.4 - 1.2;
      const s = i < 11 ? -1 : 1;
      put(body, sphere(0.006 + (i % 3) * 0.002, 8, 6), spots, s * RX * 0.985 * Math.cos(a * 0.6), 0.034, a * RZ * 0.72).scale.y = 0.35;
    }

    // Head: broad and flat with bulging eyes, pale throat upward
    const head = new THREE.Group();
    head.position.set(0, 0.038, -RZ - 0.035);
    const skull = put(head, sphere(0.085, 32, 20), back);
    skull.scale.set(1, 0.42, 0.92);
    const throat = put(head, sphere(0.078, 32, 16), belly, 0, 0.008, 0.006);
    throat.scale.set(0.98, 0.42, 0.9);
    put(head, tube([[-0.066, 0.02, -0.025], [-0.035, 0.033, -0.055], [0, 0.036, -0.063], [0.035, 0.033, -0.055], [0.066, 0.02, -0.025]], 0.0022, 32, 6), mat(0x6f7440, 0.5));
    [-1, 1].forEach(s => {
      put(head, sphere(0.027, 20, 16), back, s * 0.068, 0.012, -0.018);
      put(head, sphere(0.019, 18, 14), mat(0xc9a02c, 0.2), s * 0.081, 0.022, -0.02);
      put(head, sphere(0.009, 10, 8), mat(0x0b0b0b, 0.15), s * 0.096, 0.028, -0.021);
      put(head, sphere(0.004, 8, 6), mat(0x1c2a12, 0.4), s * 0.018, 0.03, -0.068);
    });
    body.add(head);

    // Limbs as chains of tapered segments ending in webbed feet
    const limb = (points, radii, toes, spread, length) => {
      for (let i = 0; i < points.length - 1; i++) {
        const a = new THREE.Vector3(...points[i]);
        const b = new THREE.Vector3(...points[i + 1]);
        const seg = put(body, limbGeo(radii[i], radii[i + 1], a.distanceTo(b)), i === 0 ? belly : toe);
        seg.position.copy(a);
        seg.quaternion.setFromUnitVectors(new THREE.Vector3(0, -1, 0), b.clone().sub(a).normalize());
      }
      const end = new THREE.Vector3(...points.at(-1));
      const prev = new THREE.Vector3(...points.at(-2));
      const heading = Math.atan2(end.x - prev.x, end.z - prev.z);
      const tips = [];
      for (let t = 0; t < toes; t++) {
        const a = heading + (t - (toes - 1) / 2) * spread;
        const len = length * (1 - Math.abs(t - toes * 0.55) * 0.13);
        const tip = [end.x + Math.sin(a) * len, 0.008, end.z + Math.cos(a) * len];
        tips.push(tip);
        put(body, tube([points.at(-1), [(end.x + tip[0]) / 2, 0.016, (end.z + tip[2]) / 2], tip], 0.0052, 8, 6), toe);
        put(body, sphere(0.0062, 8, 6), toe, ...tip);
      }
      const web = [];
      for (let t = 0; t < tips.length - 1; t++) {
        const mid = p => [end.x + (p[0] - end.x) * 0.75, 0.01, end.z + (p[2] - end.z) * 0.75];
        web.push(end.x, 0.012, end.z, ...mid(tips[t]), ...mid(tips[t + 1]));
      }
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.Float32BufferAttribute(web, 3));
      geo.computeVertexNormals();
      const webMat = ownMat(0xa9a870, 0.5);
      webMat.side = THREE.DoubleSide;
      put(body, geo, webMat);
    };
    this.pins = [];
    [-1, 1].forEach(s => {
      limb([[s * 0.075, 0.035, -0.11], [s * 0.155, 0.022, -0.085], [s * 0.2, 0.016, -0.155]], [0.024, 0.016, 0.01], 4, 0.45, 0.045);
      limb([[s * 0.065, 0.032, 0.13], [s * 0.2, 0.028, 0.085], [s * 0.155, 0.018, 0.235], [s * 0.215, 0.012, 0.275]], [0.038, 0.025, 0.014, 0.01], 5, 0.3, 0.075);
      [[s * 0.176, -0.12], [s * 0.168, 0.215]].forEach(([x, z]) => {
        const pin = new THREE.Group();
        put(pin, cylinder(0.0022, 0.0022, 0.075, 8), chrome(), 0, 0.035, 0);
        put(pin, sphere(0.012, 12, 10), mat(0xdc2626, 0.3), 0, 0.075, 0);
        this.hitBox(pin, 0.04, 0.09, 0.04, 0, 0.05, 0);
        const home = new THREE.Vector3(-0.268, 0.004, -0.11 + this.pins.length * 0.05);
        pin.position.copy(home);
        this.frog.add(pin);
        const ring = put(this.frog, new THREE.TorusGeometry(0.019, 0.0028, 8, 28), new THREE.MeshBasicMaterial({ color: 0xfacc15 }), x, 0.04, z);
        ring.rotation.x = Math.PI / 2;
        ring.castShadow = false;
        this.pins.push({ group: pin, home, target: new THREE.Vector2(x, z), ring, placed: false });
        this.addClick(pin, { isFrogPin: true, name: 'หมุด (คลิกเพื่อหยิบ)' });
      });
    });

    this.incision = new THREE.Mesh(new THREE.BufferGeometry(), mat(0x8f1620, 0.4));
    this.incision.visible = false;
    this.frog.add(this.incision);
  }

  buildOrgans() {
    this.organs = {};
    const make = (id, at, build) => {
      const info = ORGANS[id];
      const material = new THREE.MeshPhysicalMaterial({ color: info.color, roughness: 0.32, clearcoat: 0.7, clearcoatRoughness: 0.3 });
      if (id === 'bladder') Object.assign(material, { transparent: true, opacity: 0.6, depthWrite: false });
      const g = new THREE.Group();
      g.position.set(...at);
      build(g, material);
      this.frog.add(g);
      this.addClick(g, { isFrogOrgan: true, organId: id, name: 'อวัยวะภายใน (คลิกเพื่อดูข้อมูล)' });
      g.visible = false;
      this.organs[id] = { group: g, material, anchor: new THREE.Vector3(...at) };
    };
    const oval = (g, m, x, y, z, sx, sy, sz, yaw = 0) => {
      const mesh = put(g, sphere(1, 24, 18), m, x, y, z);
      mesh.scale.set(sx, sy, sz);
      mesh.rotation.y = yaw;
      return mesh;
    };

    make('heart', [0, 0.064, -0.105], (g, m) => {
      oval(g, m, 0, 0, 0.004, 0.018, 0.014, 0.023);
      [-1, 1].forEach(s => oval(g, m, s * 0.012, 0.002, -0.016, 0.012, 0.01, 0.012));
      put(g, tube([[0, 0.004, -0.015], [0.006, 0.012, -0.03], [0.022, 0.006, -0.038]], 0.0045, 12, 8), m);
    });
    make('lungs', [0, 0.048, -0.072], (g, m) => [-1, 1].forEach(s => oval(g, m, s * 0.054, 0, 0.006, 0.019, 0.017, 0.046, s * 0.25)));
    make('liver', [0, 0.057, -0.055], (g, m) => {
      oval(g, m, -0.037, 0, 0, 0.033, 0.017, 0.038, -0.35);
      oval(g, m, 0.035, 0, -0.003, 0.028, 0.016, 0.035, 0.35);
      oval(g, m, 0.008, -0.004, -0.012, 0.02, 0.013, 0.028);
    });
    make('gall', [-0.004, 0.07, -0.022], (g, m) => oval(g, m, 0, 0, 0, 0.0095, 0.009, 0.0115));
    make('stomach', [0.044, 0.053, 0], (g, m) => {
      put(g, tube([[-0.014, 0, -0.045], [0.012, 0.002, -0.022], [0.012, 0, 0.012], [-0.012, -0.002, 0.03]], 0.0155, 32, 14), m);
      oval(g, m, 0.012, 0, -0.006, 0.019, 0.016, 0.03);
    });
    make('intestine', [-0.008, 0.052, 0.052], (g, m) => {
      const points = [[0.03, 0, -0.022]];
      for (let i = 0; i <= 40; i++) {
        const u = i / 40;
        const a = u * Math.PI * 2 * 3.6;
        const r = 0.036 - u * 0.018 + Math.sin(a * 3) * 0.004;
        points.push([Math.cos(a) * r, Math.sin(u * Math.PI * 7) * 0.008, Math.sin(a) * r * 0.9 + u * 0.012]);
      }
      put(g, tube(points, 0.0072, 220, 8), m);
    });
    make('colon', [0, 0.05, 0.115], (g, m) => put(g, tube([[-0.01, 0, -0.025], [0.006, 0.002, 0], [0, -0.004, 0.035]], 0.012, 20, 12), m));
    make('fat', [0, 0.05, 0.018], (g, m) => [-1, 1].forEach(s => {
      for (let i = 0; i < 4; i++) {
        put(g, tube([[s * 0.058, 0, 0.01], [s * (0.068 + i * 0.004), 0.008, -0.008 - i * 0.008], [s * (0.062 + i * 0.01), 0.004, -0.03 + i * 0.01]], 0.0038, 10, 6), m);
      }
    }));
    make('kidneys', [0, 0.045, 0.062], (g, m) => [-1, 1].forEach(s => oval(g, m, s * 0.028, 0, 0, 0.012, 0.007, 0.036, s * 0.12)));
    make('testes', [0, 0.053, 0.035], (g, m) => [-1, 1].forEach(s => oval(g, m, s * 0.034, 0, 0, 0.009, 0.007, 0.014)));
    make('bladder', [0, 0.056, 0.138], (g, m) => [-1, 1].forEach(s => oval(g, m, s * 0.012, 0, 0, 0.016, 0.01, 0.014)));

    this.labels = new THREE.Group();
    this.labels.visible = false;
    // Two tidy columns, ordered head to tail, so names never overlap
    const rows = [0, 0];
    Object.entries(this.organs).sort((a, b) => a[1].anchor.z - b[1].anchor.z).forEach(([id, o], i) => {
      const c = document.createElement('canvas');
      c.width = 320;
      c.height = 72;
      const g = c.getContext('2d', { willReadFrequently: true });
      g.fillStyle = 'rgba(255,255,255,0.95)';
      g.beginPath();
      g.roundRect(2, 2, 316, 68, 34);
      g.fill();
      g.fillStyle = '#132033';
      g.font = 'bold 34px sans-serif';
      g.textAlign = 'center';
      g.textBaseline = 'middle';
      g.fillText(ORGANS[id].name, 160, 38, 290);
      const tex = new THREE.CanvasTexture(c);
      tex.colorSpace = THREE.SRGBColorSpace;
      const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, depthTest: false, toneMapped: false }));
      sprite.scale.set(0.105, 0.0236, 1);
      const column = i % 2;
      sprite.position.set(column ? 0.2 : -0.2, 0.1, -0.2 + rows[column]++ * 0.068 + column * 0.02);
      sprite.renderOrder = 10;
      sprite.raycast = () => {};
      const line = new THREE.Line(
        new THREE.BufferGeometry().setFromPoints([o.anchor.clone().setY(o.anchor.y + 0.012), sprite.position]),
        new THREE.LineBasicMaterial({ color: 0xffffff, depthTest: false, transparent: true, opacity: 0.8 })
      );
      line.renderOrder = 9;
      line.raycast = () => {};
      const pair = new THREE.Group();
      pair.add(line, sprite);
      o.label = pair;
      this.labels.add(pair);
    });
    this.frog.add(this.labels);
  }

  /** Invisible volume that makes a thin tool easy to grab. */
  hitBox(parent, w, h, d, x = 0, y = 0, z = 0) {
    const box = put(parent, new THREE.BoxGeometry(w, h, d), new THREE.MeshBasicMaterial({ transparent: true, opacity: 0, depthWrite: false }), x, y, z);
    box.castShadow = false;
  }

  buildTools() {
    const tool = (home, name, data, build) => {
      const g = new THREE.Group();
      build(g);
      g.position.copy(home);
      this.group.add(g);
      if (data) this.addClick(g, { ...data, name });
      return { group: g, home };
    };
    // Every tool has its working tip toward -z
    this.scalpel = tool(new THREE.Vector3(0.36, 0.035, 0.18), 'มีดผ่าตัด (คลิกเพื่อหยิบ)', { isScalpel: true }, g => {
      put(g, rbox(0.02, 0.013, 0.2, 0.005), chrome(), 0, 0, 0.05);
      const blade = new THREE.Shape();
      blade.moveTo(0, 0.008);
      blade.lineTo(0.065, 0.006);
      blade.quadraticCurveTo(0.05, -0.014, 0, -0.008);
      put(g, new THREE.ExtrudeGeometry(blade, { depth: 0.002, bevelEnabled: false }), chrome(), 0, 0, -0.05).rotation.y = Math.PI / 2;
      this.hitBox(g, 0.06, 0.04, 0.28, 0, 0, 0.02);
    });
    this.scalpel.tip = 0.115;

    this.scissors = tool(new THREE.Vector3(0.55, 0.035, 0.14), 'กรรไกรผ่าตัด (คลิกเพื่อหยิบ)', { isScissors: true }, g => {
      this.blades = [-1, 1].map(s => {
        const half = new THREE.Group();
        put(half, rbox(0.009, 0.006, 0.22, 0.003), steel(), 0, 0, 0);
        const ring = put(half, new THREE.TorusGeometry(0.024, 0.005, 8, 24), steel(), s * 0.012, 0, 0.128);
        ring.rotation.x = Math.PI / 2;
        half.rotation.y = s * 0.12;
        g.add(half);
        return half;
      });
      put(g, sphere(0.008, 10, 8), chrome(), 0, 0.005, 0);
      this.hitBox(g, 0.1, 0.04, 0.27, 0, 0, 0.02);
    });
    this.scissors.tip = 0.11;

    this.forceps = tool(new THREE.Vector3(0.45, 0.035, 0.06), 'คีม (คลิกเพื่อหยิบ)', { isForceps: true }, g => {
      [-1, 1].forEach(s => put(g, tube([[s * 0.016, 0, 0.24], [s * 0.012, 0.004, 0.1], [0, 0, 0]], 0.0042, 16, 8), steel()));
      this.hitBox(g, 0.07, 0.04, 0.26, 0, 0, 0.12);
    });
  }

  buildGuides() {
    this.guide = new THREE.Group();
    const dash = new THREE.MeshBasicMaterial({ color: 0x1d4ed8 });
    this.dashes = [];
    for (let z = CUT_FROM; z <= CUT_TO; z += 0.022) {
      const d = put(this.guide, new THREE.BoxGeometry(0.0035, 0.002, 0.011), dash, 0, 0, z);
      d.castShadow = false;
      this.dashes.push(d);
    }
    this.startDot = put(this.guide, new THREE.TorusGeometry(0.014, 0.0035, 8, 24), new THREE.MeshBasicMaterial({ color: 0x22c55e }), 0, 0, CUT_FROM);
    this.startDot.rotation.x = Math.PI / 2;
    this.frog.add(this.guide);
    this.placeGuides();
  }

  /** Height of the belly surface at a point, in frog space. */
  surface(x, z) {
    const s = this.step >= 3 ? 0.955 : 1;
    const inside = 1 - (x / (RX * s)) ** 2 - (z / (RZ * s)) ** 2;
    return 0.04 + RY * s * Math.sqrt(Math.max(0, inside));
  }

  placeGuides() {
    this.dashes.forEach(d => (d.position.y = this.surface(0, d.position.z) + 0.002));
    this.startDot.position.z = this.reach;
    this.startDot.position.y = this.surface(0, this.reach) + 0.004;
    this.guide.visible = this.step === 1 || this.step === 3;
  }

  toFrog(p) {
    const s = this.frog.scale.x;
    return new THREE.Vector2((p.x - this.frog.position.x) / s, (p.z - this.frog.position.z) / s);
  }

  hint(text, color = '#b45309') {
    if (performance.now() - this.hintClock < 2000) return;
    this.hintClock = performance.now();
    fx.label(this.group.localToWorld(new THREE.Vector3(-0.12, 0.32, 0)), text, color, 0.45);
  }

  buildGrabbables() {
    const goHome = (object, home) => {
      const from = object.position.clone();
      fx.animate(null, 0.3, t => object.position.lerpVectors(from, home, t), () => object.position.copy(home));
    };

    this.pins.forEach(pin => {
      const hold = p => {
        const at = this.toFrog(p);
        pin.group.position.set(at.x, 0.05, at.y);
      };
      this.grabbables.push({
        object: pin.group,
        height: 0.16,
        sticky: true,
        view: { pos: [0.07, -0.09, -0.32], rot: [0.35, 0, 0.25] },
        enabled: () => this.step === 0 && !pin.placed,
        hold,
        place: p => {
          hold(p);
          const { x, z } = pin.group.position;
          const spot = this.pins.find(o => !o.ring.userData.used && Math.hypot(x - o.target.x, z - o.target.y) < 0.045);
          // Missed the ring: the pin simply lies where it was put
          if (!spot) return void (pin.group.position.y = 0.004);
          spot.ring.userData.used = true;
          spot.ring.visible = false;
          pin.placed = true;
          pin.group.position.set(spot.target.x, 0, spot.target.y);
          sound.playMechanicalKnob();
          if (this.pins.every(o => o.placed)) this.goTo(1);
          else this.refresh();
        },
        putBack: () => goHome(pin.group, pin.home)
      });
    });

    [[this.scalpel, 1], [this.scissors, 3]].forEach(([tool, step]) => this.grabbables.push({
      object: tool.group,
      height: 0.17,
      sticky: true,
      pick: () => sound.playClick(),
      hold: p => this.poseTool(tool, p, false),
      press: p => this.useTool(tool, step, p),
      use: p => this.useTool(tool, step, p),
      place: p => this.layDown(tool, p),
      putBack: () => {
        tool.group.rotation.set(0, 0, 0);
        goHome(tool.group, tool.home);
      }
    }));

    // Forceps pull whatever they are pressed on: a flap, or an organ
    let pinched = null;
    const forceps = this.forceps;
    this.grabbables.push({
      object: forceps.group,
      height: 0.15,
      sticky: true,
      view: { pos: [0.07, -0.08, -0.45], rot: [0.3, 0.35, 0] },
      pick: () => sound.playClick(),
      hold: p => this.poseTool(forceps, p, false),
      press: p => {
        this.poseTool(forceps, p, true);
        pinched = this.pinch(this.toFrog(p));
        pinched?.start(p);
      },
      use: p => {
        this.poseTool(forceps, p, true);
        pinched?.move(p);
      },
      release: () => {
        pinched?.end();
        pinched = null;
      },
      place: p => this.layDown(forceps, p),
      putBack: () => {
        forceps.group.rotation.set(0, 0, 0);
        goHome(forceps.group, forceps.home);
      }
    });
    this.flapItems = {};
    this.organItems = {};

    [[this.skinFlaps, this.skinOpen, 2], [this.muscleFlaps, this.muscleOpen, 4]].forEach(([flaps, open, step]) => {
      flaps.forEach((flapGroup, i) => {
        const side = i ? 1 : -1;
        let grabbed = 0;
        let base = 0;
        const item = {
          object: flapGroup,
          height: 0.15,
          enabled: () => this.step === step && open[i] < 1,
          start: p => {
            grabbed = this.toFrog(p).x;
            base = open[i];
          },
          // The flap stays wherever the hand lets go of it
          move: p => {
            const at = this.toFrog(p);
            open[i] = clamp(base + (side * (at.x - grabbed)) / 0.11, 0, 1);
            if (open[i] > 0.92) open[i] = 1;
          },
          end: () => {
            if (open[0] === 1 && open[1] === 1) this.goTo(step + 1);
            else this.refresh();
          },
          tap: () => this.hint('กดค้างแล้วดึงออกด้านข้าง')
        };
        this.grabbables.push(item);
        (this.flapItems[step] ||= []).push(item);
      });
    });

    Object.entries(this.organs).forEach(([id, o]) => {
      const grip = new THREE.Vector2();
      const item = {
        object: o.group,
        height: 0.14,
        enabled: () => this.step === EXPLORE && !this.quiz,
        start: p => {
          const at = this.toFrog(p);
          grip.set(o.group.position.x - at.x, o.group.position.z - at.y);
          this.select(id);
        },
        move: p => {
          const at = this.toFrog(p).add(grip);
          o.group.position.set(clamp(at.x, -0.26, 0.26), o.anchor.y + 0.035, clamp(at.y, -0.24, 0.26));
          o.label.visible = false;
        },
        end: () => {
          const g = o.group.position;
          const moved = Math.hypot(g.x - o.anchor.x, g.z - o.anchor.z);
          if (moved < 0.035) {
            g.copy(o.anchor);
            o.label.visible = true;
          } else {
            // Outside the body it rests on the wax tray
            g.y = (g.x / RX) ** 2 + (g.z / RZ) ** 2 > 1 ? 0.012 : o.anchor.y + 0.02;
          }
        }
      };
      this.grabbables.push(item);
      this.organItems[id] = item;
    });
  }

  /** What the forceps would take hold of at this spot. */
  pinch(at) {
    const flaps = this.flapItems[this.step];
    if (flaps) {
      const item = Math.abs(at.x) < RX * 2 && Math.abs(at.y) < RZ ? flaps[at.x > 0 ? 1 : 0] : null;
      return item?.enabled() ? item : null;
    }
    if (this.step !== EXPLORE || this.quiz) return null;
    let best = null;
    let reach = 0.04;
    Object.entries(this.organs).forEach(([id, o]) => {
      if (!o.group.visible) return;
      // Paired organs sit either side of their group centre
      const d = Math.hypot(Math.abs(at.x - o.group.position.x), at.y - o.group.position.z);
      if (d < reach) [best, reach] = [this.organItems[id], d];
    });
    return best;
  }

  /** Move a held instrument: hovering above the frog, or touching it. */
  poseTool(tool, p, down) {
    const at = this.toFrog(p);
    const onBody = (at.x / RX) ** 2 + (at.y / RZ) ** 2 < 1;
    const y = this.frog.position.y + (onBody ? this.surface(at.x, at.y) : 0.05) * this.frog.scale.x + (down ? 0 : 0.035);
    const tip = tool.tip || 0;
    tool.group.rotation.set(-0.5, 0, 0);
    tool.group.position.set(p.x, y + tip * 0.48, p.z + tip * 0.88);
  }

  /** Set an instrument down wherever it was clicked. */
  layDown(tool, p) {
    this.poseTool(tool, p, false);
    const at = this.toFrog(p);
    const onBody = (at.x / RX) ** 2 + (at.y / RZ) ** 2 < 1;
    tool.group.rotation.set(0, 0, 0);
    tool.group.position.set(p.x, onBody ? this.frog.position.y + this.surface(at.x, at.y) * this.frog.scale.x + 0.008 : 0.062, p.z + (tool.tip || 0));
    sound.playMechanicalKnob();
  }

  /** Drag a blade; the incision grows only where the tip has actually been. */
  useTool(tool, step, p) {
    const at = this.toFrog(p);
    const onBody = (at.x / RX) ** 2 + (at.y / RZ) ** 2 < 1;
    this.poseTool(tool, p, true);
    if (this.step !== step) {
      if (onBody && this.step < EXPLORE) this.hint(FROG_STEPS[this.step]);
      return;
    }
    const near = Math.abs(at.x) < 0.04 && at.y > this.reach - 0.03 && at.y < this.reach + 0.05;
    if (!near) {
      if (onBody && at.y > this.reach + 0.05) this.hint('เริ่มกรีดต่อจากจุดสีเขียว');
      return;
    }
    if (step === 3) this.blades.forEach((half, i) => (half.rotation.y = (i ? 1 : -1) * (0.08 + Math.abs(Math.sin(at.y * 220)) * 0.16)));
    if (at.y <= this.reach + 0.004) return;
    if (!this.trail.length) this.trail.push([at.x, this.reach]);
    this.reach = Math.min(CUT_TO, at.y);
    this.trail.push([at.x, this.reach]);
    this.drawIncision();
    this.placeGuides();
    if (this.trail.length % 4 === 0) sound.playStir();
    if (this.reach >= CUT_TO - 0.006) {
      const off = this.trail.reduce((sum, [x]) => sum + Math.abs(x), 0) / this.trail.length;
      const accuracy = Math.round(clamp(1 - off / 0.04, 0, 1) * 100);
      this.goTo(step + 1);
      this.hint(`กรีดครบแล้ว ตรงแนวกลาง ${accuracy}%`, '#0f7b6c');
    } else {
      this.refresh();
    }
  }

  drawIncision() {
    this.incision.geometry.dispose();
    const points = this.trail.map(([x, z]) => [x, this.surface(x, z) + 0.0015, z]);
    this.incision.geometry = tube(points, 0.0032, points.length * 3, 6);
    this.incision.visible = points.length > 1;
  }

  goTo(step) {
    this.step = step;
    if (step === 1 || step === 3) {
      this.reach = CUT_FROM;
      this.trail = [];
    }
    this.incision.visible = false;
    this.placeGuides();
    this.pins.forEach(pin => (pin.ring.visible = step === 0 && !pin.ring.userData.used));
    sound.playAtpSparkle();
    this.refresh();
  }

  /** Percent done of the current step, for the panel. */
  get progress() {
    if (this.step === 0) return this.pins.filter(p => p.placed).length / 4;
    if (this.step === 1 || this.step === 3) return (this.reach - CUT_FROM) / (CUT_TO - CUT_FROM);
    if (this.step === 2) return (this.skinOpen[0] + this.skinOpen[1]) / 2;
    if (this.step === 4) return (this.muscleOpen[0] + this.muscleOpen[1]) / 2;
    return 1;
  }

  refresh() {
    Object.entries(this.organs).forEach(([id, o]) => {
      const gone = this.hidden.has(ORGANS[id].system);
      o.group.visible = this.step >= 4 && !gone;
      o.label.visible = !gone;
    });
    this.labels.visible = this.showLabels && this.step === EXPLORE && !this.quiz;
    this.updateScreen();
  }

  toggleSystem(system) {
    this.hidden.has(system) ? this.hidden.delete(system) : this.hidden.add(system);
    sound.playClick();
    this.refresh();
  }

  toggleLabels() {
    this.showLabels = !this.showLabels;
    sound.playClick();
    this.refresh();
  }

  select(id) {
    this.selected = id;
    this.found.add(id);
    if (this.hidden.delete(ORGANS[id].system)) this.refresh();
    sound.playClick();
    this.updateScreen();
  }

  restoreOrgans() {
    Object.values(this.organs).forEach(o => {
      o.group.position.copy(o.anchor);
      o.label.visible = true;
    });
  }

  startQuiz() {
    this.hidden.clear();
    this.restoreOrgans();
    const ids = Object.keys(ORGANS).filter(id => id !== this.quiz?.target);
    this.quiz = { target: ids[Math.floor(Math.random() * ids.length)], answer: null };
    this.selected = null;
    this.refresh();
  }

  endQuiz() {
    this.quiz = null;
    this.refresh();
  }

  pick(id) {
    if (!this.quiz || this.quiz.answer !== null) return this.select(id);
    this.quiz.answer = id;
    this.selected = this.quiz.target;
    this.score.total++;
    const right = id === this.quiz.target;
    const at = this.organs[id].group.getWorldPosition(new THREE.Vector3());
    at.y += 0.14;
    if (right) {
      this.score.right++;
      sound.playAtpSparkle();
      fx.burst(at, 0x10b981, 30);
    } else {
      sound.playMechanicalKnob();
    }
    fx.label(at, right ? 'ถูกต้อง!' : `นี่คือ${ORGANS[id].name}`, right ? '#0f7b6c' : '#c0352b', 0.45);
    this.updateScreen();
  }

  reset() {
    Object.assign(this, { step: 0, reach: CUT_FROM, trail: [], selected: null, quiz: null, showLabels: false });
    // Arrays are shared with the grab handlers, so clear them in place
    this.skinOpen.fill(0);
    this.muscleOpen.fill(0);
    this.hidden.clear();
    this.pins.forEach(pin => {
      pin.placed = false;
      pin.ring.visible = true;
      pin.ring.userData.used = false;
      pin.group.position.copy(pin.home);
    });
    this.restoreOrgans();
    [this.scalpel, this.scissors, this.forceps].forEach(tool => {
      tool.group.position.copy(tool.home);
      tool.group.rotation.set(0, 0, 0);
    });
    this.incision.visible = false;
    this.placeGuides();
    sound.playClick();
    this.refresh();
  }

  updateScreen() {
    const { ctx, canvas, texture } = this.screen;
    panelBase(ctx, canvas.width, canvas.height, '#3f6b2f', 'ผ่าศึกษาโครงสร้างกบ (เสมือนจริง)');
    const organ = this.selected && ORGANS[this.selected];
    if (this.quiz && this.quiz.answer === null) {
      text(ctx, 'หาอวัยวะนี้ให้เจอ แล้วคลิก', 32, 180, 40, '#5b687c');
      text(ctx, ORGANS[this.quiz.target].name, 32, 300, 90, '#132033', true);
    } else if (organ) {
      text(ctx, organ.name, 32, 180, 70, '#132033', true);
      text(ctx, SYSTEMS[organ.system], 32, 235, 32, '#3f6b2f', true);
      card(ctx, 32, 270, 960, 200);
      const words = [...new Intl.Segmenter('th', { granularity: 'word' }).segment(organ.info)].map(s => s.segment);
      ctx.fillStyle = '#132033';
      ctx.font = '36px sans-serif';
      let line = '';
      let y = 336;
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
      FROG_STEPS.forEach((label, i) => {
        const done = this.step > i;
        text(ctx, `${done ? '✓' : i + 1 + '.'}  ${label}`, 40, 148 + i * 54, 36, done ? '#3f6b2f' : '#132033', i === this.step);
      });
      text(ctx, FROG_HELP[this.step], 40, 484, 28, '#5b687c');
    }
    texture.needsUpdate = true;
  }

  update(time) {
    [-1, 1].forEach((s, i) => {
      const skin = this.skinOpen[i];
      this.skinFlaps[i].rotation.z = -s * skin * 2.75;
      this.skinFlaps[i].position.y = 0.04 - skin * 0.012;
      this.muscleFlaps[i].rotation.z = -s * this.muscleOpen[i] * 2.3;
    });
    // Living rhythm: the heart beats, the lungs breathe
    const beat = 1 + Math.max(0, Math.sin(time * 7)) ** 3 * 0.14;
    this.organs.heart.group.scale.setScalar(beat);
    const breath = 1 + Math.sin(time * 1.8) * 0.07;
    this.organs.lungs.group.scale.set(breath, breath, 1);
    Object.entries(this.organs).forEach(([id, o]) => {
      o.material.emissive.setHex(id === this.selected ? 0x6b5a00 : 0x000000);
      o.material.emissiveIntensity = 0.55 + Math.sin(time * 6) * 0.45;
    });
    this.startDot.scale.setScalar(1 + Math.sin(time * 5) * 0.18);
  }

  handleClick(obj) {
    const d = obj.userData;
    if (d.isFrogOrgan) this.pick(d.organId);
    else if (d.isScalpel || d.isScissors || d.isForceps || d.isFrogPin || d.isFrogSkin || d.isFrogMuscle) this.hint(FROG_STEPS[this.step]);
    else return false;
    return true;
  }
}

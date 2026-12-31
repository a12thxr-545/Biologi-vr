import * as THREE from 'three';
import { sound } from './audio.js';
import { fx } from './effects.js';
import { panelBase, text, card } from './panelKit.js';
import { mat, ownMat, put, rbox, sphere, lathe, tube, glassMat } from './models/kit.js';
import { beaker } from './models/vessels.js';
import { stationTray, stationScreen } from './models/station.js';

/** Pig lung ventilation: inflate, compare diseases, see the airways, float test. */

export const LUNG_CONDITIONS = {
  healthy: { label: 'ปกติ', compliance: 1, color: 0xffffff, note: 'ปอดยืดหยุ่นดี พองง่าย และยุบกลับเองเมื่อปล่อยลม' },
  smoker: { label: 'สูบบุหรี่', compliance: 0.68, color: 0x8d8380, note: 'คราบทาร์สะสม ถุงลมถูกทำลาย พองได้น้อยลง' },
  fibrosis: { label: 'พังผืด', compliance: 0.38, color: 0xd9b7a0, note: 'เนื้อปอดแข็งเป็นพังผืด ขยายตัวได้น้อยมาก หายใจลำบาก' }
};
const MAX_ML = 2400; // model value for a pig-sized lung

function lungTexture() {
  const c = document.createElement('canvas');
  c.width = c.height = 512;
  const g = c.getContext('2d', { willReadFrequently: true });
  g.fillStyle = '#e58f92';
  g.fillRect(0, 0, 512, 512);
  // Mottling, then the fine seams between lobules
  [['rgba(245,184,180,0.55)', 160, 16], ['rgba(190,90,105,0.3)', 120, 12], ['rgba(255,215,205,0.4)', 220, 6]].forEach(([color, n, r]) => {
    g.fillStyle = color;
    g.beginPath();
    for (let i = 0; i < n; i++) {
      const x = Math.random() * 512;
      const y = Math.random() * 512;
      const rr = r * (0.4 + Math.random());
      g.moveTo(x + rr, y);
      g.arc(x, y, rr, 0, Math.PI * 2);
    }
    g.fill();
  });
  g.strokeStyle = 'rgba(160,70,85,0.28)';
  g.lineWidth = 1.5;
  g.beginPath();
  for (let i = 0; i < 260; i++) {
    let x = Math.random() * 512;
    let y = Math.random() * 512;
    g.moveTo(x, y);
    for (let k = 0; k < 4; k++) {
      x += (Math.random() - 0.5) * 34;
      y += (Math.random() - 0.5) * 34;
      g.lineTo(x, y);
    }
  }
  g.stroke();
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/** A flattened, slightly lumpy lobe that tapers toward its root. */
function lobeGeometry(w, h, l, seed) {
  const geo = new THREE.SphereGeometry(1, 36, 24);
  const p = geo.attributes.position;
  const v = new THREE.Vector3();
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i);
    const lump = 1 + Math.sin(v.x * 5 + seed) * Math.sin(v.z * 4 + seed * 2) * 0.07 + Math.sin(v.y * 9 + v.x * 7) * 0.025;
    const taper = 0.72 + 0.28 * (v.z + 1) / 2;
    p.setXYZ(i, v.x * w * lump * taper, (v.y < 0 ? v.y * 0.45 : v.y) * h * lump * taper, v.z * l * lump);
  }
  geo.computeVertexNormals();
  return geo;
}

export class LungStation {
  constructor(scene, basePosition = new THREE.Vector3(-2.2, 0.81, 5.2)) {
    this.basePosition = basePosition;
    this.group = new THREE.Group();
    this.group.position.copy(basePosition);
    scene.add(this.group);
    this.isPlaced = true; // false until the specimen is brought to the table
    this.interactiveObjects = [];

    this.condition = 'healthy';
    this.volume = 0;
    this.target = 0;
    this.auto = false;
    this.rate = 20;
    this.phase = 0;
    this.airways = false;
    this.history = new Array(120).fill(0);
    this.peaks = {};
    this.floats = {};
    this.screenClock = 0;

    stationTray(this.group);
    this.buildLungs();
    this.buildPump();
    this.buildWaterTest();
    this.screen = stationScreen(this.group, 0.62, -0.36, -0.32);
    this.buildGrabbables();
    this.updateScreen();
  }

  setPlaced(placed) {
    this.isPlaced = placed;
    this.group.visible = placed;
  }

  addClick(object, data) {
    object.userData = data;
    this.interactiveObjects.push(object);
  }

  buildLungs() {
    const root = (this.lungs = new THREE.Group());
    root.position.set(-0.08, 0.03, -0.02);
    this.group.add(root);
    this.lungMat = new THREE.MeshPhysicalMaterial({ map: lungTexture(), roughness: 0.42, clearcoat: 0.6, clearcoatRoughness: 0.35 });

    // [side, x, z, half-width, height, half-length, yaw]  (pig: 3+1 right, 2 left lobes)
    const lobes = [
      [-1, -0.105, -0.11, 0.075, 0.06, 0.085, -0.5],
      [-1, -0.14, 0.02, 0.075, 0.055, 0.07, -0.2],
      [-1, -0.12, 0.155, 0.13, 0.085, 0.17, -0.22],
      [-1, -0.025, 0.2, 0.05, 0.045, 0.08, 0.1],
      [1, 0.11, -0.075, 0.09, 0.065, 0.12, 0.45],
      [1, 0.12, 0.14, 0.13, 0.085, 0.18, 0.2]
    ];
    this.lobes = lobes.map(([side, x, z, w, h, l, yaw], i) => {
      const hub = new THREE.Group();
      hub.position.set(side * 0.03, 0, -0.05);
      const mesh = put(hub, lobeGeometry(w, h, l, i * 1.7), this.lungMat, x - side * 0.03, h * 0.45, z + 0.05);
      mesh.rotation.y = yaw;
      root.add(hub);
      return hub;
    });
    this.addClick(root, { isLungs: true, name: 'ปอดหมู (คลิกเพื่อบีบลมเข้า / ปล่อยลมออก)' });

    // Trachea with C-shaped cartilage rings
    const trachea = new THREE.Group();
    const path = new THREE.CatmullRomCurve3([
      new THREE.Vector3(0, 0.055, -0.36), new THREE.Vector3(0, 0.075, -0.23), new THREE.Vector3(0, 0.07, -0.11)
    ]);
    put(trachea, new THREE.TubeGeometry(path, 24, 0.025, 16), mat(0xe9c4bd, 0.5));
    for (let i = 0; i <= 11; i++) {
      const ring = put(trachea, new THREE.TorusGeometry(0.027, 0.0055, 8, 28, Math.PI * 1.7), mat(0xf2ead9, 0.45), 0, 0, 0);
      ring.position.copy(path.getPointAt(i / 11));
      ring.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), path.getTangentAt(i / 11));
    }
    [-1, 1].forEach(s => put(trachea, tube([[0, 0.07, -0.11], [s * 0.04, 0.06, -0.06], [s * 0.085, 0.05, -0.02]], 0.015, 16, 10), mat(0xf0ddd3, 0.45)));
    root.add(trachea);
    this.addClick(trachea, { isTrachea: true, name: 'หลอดลม (Trachea) มีกระดูกอ่อนรูปตัว C ค้ำไม่ให้แฟบ' });

    // Bronchial tree and alveoli, shown when the lungs turn see-through
    const tree = (this.tree = new THREE.Group());
    const sacs = [];
    const branch = (from, dir, length, radius, depth, seed) => {
      const to = from.clone().addScaledVector(dir, length);
      put(tree, tube([from.toArray(), from.clone().lerp(to, 0.5).add(new THREE.Vector3(0, 0.006, 0)).toArray(), to.toArray()], radius, 6, 6), mat(0xfaf0dc, 0.4));
      if (!depth) {
        sacs.push(to);
        return;
      }
      [-1, 1].forEach(s => {
        const turned = dir.clone().applyAxisAngle(new THREE.Vector3(0, 1, 0), s * (0.55 + Math.abs(Math.sin(seed * 9)) * 0.35));
        turned.y = Math.sin(seed * 5 + s) * 0.18;
        branch(to, turned.normalize(), length * 0.76, radius * 0.66, depth - 1, seed * 1.37 + s);
      });
    };
    [-1, 1].forEach(s => {
      branch(new THREE.Vector3(s * 0.085, 0.05, -0.02), new THREE.Vector3(s * 0.45, 0, 0.9).normalize(), 0.08, 0.009, 3, s * 2.1);
      branch(new THREE.Vector3(s * 0.085, 0.05, -0.02), new THREE.Vector3(s * 0.8, 0, -0.6).normalize(), 0.045, 0.006, 2, s * 3.3);
    });
    const grapes = new THREE.InstancedMesh(new THREE.SphereGeometry(0.0075, 8, 6), mat(0xff8f9c, 0.3), sacs.length * 6);
    const m = new THREE.Matrix4();
    sacs.forEach((at, i) => {
      for (let k = 0; k < 6; k++) {
        m.makeTranslation(at.x + Math.sin(i + k * 2.1) * 0.009, at.y + Math.cos(k * 1.7) * 0.007, at.z + Math.cos(i + k * 2.1) * 0.009);
        grapes.setMatrixAt(i * 6 + k, m);
      }
    });
    tree.add(grapes);
    tree.visible = false;
    root.add(tree);
  }

  buildPump() {
    const bulb = new THREE.Group();
    bulb.position.set(0.38, 0.085, 0.24);
    this.bulbMesh = put(bulb, sphere(0.06, 28, 20), mat(0x23303f, 0.6));
    this.bulbMesh.scale.set(1.35, 1, 1);
    put(bulb, lathe([[0.022, 0], [0.026, 0.02], [0.016, 0.035]], 20), mat(0xd9a520, 0.35, 0.8), -0.085, 0, 0).rotation.z = Math.PI / 2;
    this.group.add(bulb);
    this.addClick(bulb, { isLungPump: true, name: 'ลูกยางบีบลม (กดค้างเพื่อบีบ ปล่อยเพื่อคลาย)' });
    put(this.group, tube([[0.29, 0.085, 0.24], [0.2, 0.05, 0.02], [0.24, 0.05, -0.3], [0.08, 0.1, -0.42], [-0.08, 0.085, -0.39]], 0.011, 64, 10), mat(0xc9863a, 0.55));
  }

  buildWaterTest() {
    const jar = beaker(0.11, 0.22, { liquid: 0x7dd3fc, fill: 0.72, opacity: 0.35 });
    jar.position.set(-0.78, 0.025, 0.14);
    this.group.add(jar);
    this.addClick(jar, { isFloatJar: true, name: 'บีกเกอร์น้ำ (ลากชิ้นเนื้อมาหย่อน)' });
    this.jar = jar;
    // Tissue samples wait on a dish beside the jar
    put(this.group, lathe([[0.001, 0], [0.1, 0], [0.11, 0.018], [0.103, 0.018], [0.096, 0.008], [0.001, 0.008]], 36), mat(0xf1f5f9, 0.2), -0.78, 0.022, -0.14);
    this.samples = {
      lung: put(this.group, lobeGeometry(0.036, 0.032, 0.04, 3), this.lungMat, -0.82, 0.058, -0.14),
      liver: put(this.group, lobeGeometry(0.038, 0.028, 0.038, 5), mat(0x6b2018, 0.35), -0.735, 0.056, -0.14)
    };
    this.sampleHome = {};
    Object.entries(this.samples).forEach(([kind, piece]) => {
      this.sampleHome[kind] = piece.position.clone();
      this.addClick(piece, { isSample: true, name: `ชิ้น${kind === 'lung' ? 'ปอด' : 'ตับ'} (ลากไปหย่อนในบีกเกอร์)` });
    });
  }

  buildGrabbables() {
    this.grabbables = [{
      object: this.interactiveObjects.find(o => o.userData.isLungPump),
      height: 0.1,
      start: () => {
        this.auto = false;
        this.holding = true;
        sound.playStir();
      },
      move: () => {},
      end: () => {
        this.holding = false;
        this.release();
      }
    }];
    Object.entries(this.samples).forEach(([kind, piece]) => this.grabbables.push({
      object: piece,
      height: 0.33,
      enabled: () => !this.dropping,
      move: p => piece.position.set(p.x, 0.33, p.z),
      end: () => {
        if (Math.hypot(piece.position.x + 0.78, piece.position.z - 0.14) < 0.15) this.floatTest(kind);
        else piece.position.copy(this.sampleHome[kind]);
      }
    }));
  }

  /** Drop a piece of tissue into water: aerated lung floats, liver sinks. */
  floatTest(kind) {
    const piece = this.samples[kind];
    const floats = kind === 'lung';
    const top = 0.33;
    const surface = 0.183;
    const x = -0.78 + (kind === 'lung' ? -0.035 : 0.035);
    this.dropping = true;
    sound.playClick();
    let splashed = false;
    fx.animate(null, 2.2, t => {
      const fall = Math.min(1, t / 0.25);
      let y = top + (surface - top) * fall * fall;
      if (fall === 1) {
        if (!splashed) {
          splashed = true;
          sound.playLiquidDrop();
          fx.ripple(this.group.localToWorld(new THREE.Vector3(x, surface + 0.002, 0.14)), 0xbae6fd);
        }
        const k = (t - 0.25) / 0.75;
        y = floats
          ? surface - Math.sin(k * 18) * 0.022 * (1 - k)
          : surface - (surface - 0.055) * Math.min(1, k * 1.6);
      }
      piece.position.set(x, y, 0.14);
    }, () => {
      this.floats[kind] = floats;
      this.dropping = false;
      fx.label(this.group.localToWorld(new THREE.Vector3(x, 0.4, 0.14)), floats ? 'ปอดลอย: มีอากาศในถุงลม' : 'ตับจม: ไม่มีอากาศ', floats ? '#0f7b6c' : '#7f1d1d', 0.6);
      this.updateScreen();
    });
  }

  setCondition(id) {
    this.condition = id;
    this.target = 0;
    const c = LUNG_CONDITIONS[id];
    this.lungMat.color.setHex(c.color);
    sound.playClick();
    this.updateScreen();
  }

  toggleAirways() {
    this.airways = !this.airways;
    this.tree.visible = this.airways;
    Object.assign(this.lungMat, { transparent: this.airways, opacity: this.airways ? 0.3 : 1, depthWrite: !this.airways });
    this.lungMat.needsUpdate = true;
    sound.playClick();
  }

  squeeze() {
    const { compliance } = LUNG_CONDITIONS[this.condition];
    this.auto = false;
    this.target = Math.min(compliance, this.target + 0.36 * compliance);
    this.bulbSquash = 1;
    sound.playStir();
  }

  release() {
    this.auto = false;
    this.target = 0;
    sound.playBubble();
  }

  /** As it was when first set out. */
  reset() {
    if (this.airways) this.toggleAirways();
    if (this.condition !== 'healthy') this.setCondition('healthy');
    Object.assign(this, { auto: false, holding: false, target: 0, volume: 0, floats: {}, peaks: {} });
    this.history.fill(0);
    Object.entries(this.samples).forEach(([kind, piece]) => piece.position.copy(this.sampleHome[kind]));
    this.updateScreen();
  }

  toggleAuto() {
    this.auto = !this.auto;
    if (!this.auto) this.target = 0;
  }

  get millilitres() {
    return Math.round(this.volume * MAX_ML);
  }

  updateScreen() {
    const { ctx, canvas, texture } = this.screen;
    const c = LUNG_CONDITIONS[this.condition];
    panelBase(ctx, canvas.width, canvas.height, '#9d3f52', `ระบบหายใจ: ปอดหมู (${c.label})`);
    card(ctx, 32, 110, 300, 190);
    text(ctx, 'ปริมาตรลม', 56, 156, 30, '#5b687c');
    text(ctx, `${this.millilitres}`, 56, 250, 90, '#9d3f52', true, 260);
    text(ctx, 'mL (ค่าจำลอง)', 56, 286, 24, '#5b687c');
    card(ctx, 356, 110, 636, 190);
    ctx.strokeStyle = '#9d3f52';
    ctx.lineWidth = 6;
    ctx.beginPath();
    this.history.forEach((v, i) => ctx[i ? 'lineTo' : 'moveTo'](374 + i * 5, 282 - v * 154));
    ctx.stroke();
    text(ctx, c.note, 32, 370, 30);
    text(ctx, 'บีบลูกยาง → ความดันดันลมเข้าหลอดลม → ถุงลมขยาย', 32, 430, 28, '#5b687c');
    text(ctx, 'ปล่อยมือ → ความยืดหยุ่นของปอดดันลมออกเอง', 32, 470, 28, '#5b687c');
    texture.needsUpdate = true;
  }

  update(time, delta) {
    const { compliance } = LUNG_CONDITIONS[this.condition];
    if (this.auto) {
      this.phase += delta * (this.rate / 60) * Math.PI * 2;
      this.target = compliance * (0.5 - Math.cos(this.phase) * 0.5);
    }
    this.volume += (this.target - this.volume) * Math.min(1, delta * (this.auto ? 12 : 3.5 * compliance + 1));
    this.peaks[this.condition] = Math.max(this.peaks[this.condition] || 0, this.millilitres);

    // Holding the bulb keeps pushing air in, up to what this lung can take
    if (this.holding) this.target = Math.min(compliance, this.target + delta * 0.6 * compliance);

    const k = this.volume;
    this.lobes.forEach(hub => hub.scale.set(1 + k * 0.28, 1 + k * 0.6, 1 + k * 0.22));
    this.tree.scale.set(1 + k * 0.2, 1 + k * 0.2, 1 + k * 0.16);
    this.bulbSquash = Math.max(0, (this.bulbSquash || 0) - delta * 2.5);
    const press = this.holding ? 1 : this.auto ? Math.max(0, Math.sin(this.phase)) : Math.sin(this.bulbSquash * Math.PI);
    this.bulbMesh.scale.set(1.35 + press * 0.15, 1 - press * 0.35, 1 - press * 0.3);

    this.screenClock += delta;
    if (this.screenClock > 0.12) {
      this.screenClock = 0;
      const moving = this.history.some(v => Math.abs(v - this.volume) > 0.004);
      this.history.shift();
      this.history.push(this.volume);
      if (moving) this.updateScreen();
    }
  }

  handleClick(obj) {
    const d = obj.userData;
    if (d.isLungPump || d.isSample) return true; // handled by holding and dragging
    else if (d.isLungs) (this.target > 0.05 ? this.release() : this.squeeze());
    else if (d.isTrachea) this.toggleAirways();
    else if (d.isFloatJar) return true;
    else return false;
    return true;
  }
}

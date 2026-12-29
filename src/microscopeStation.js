import * as THREE from 'three';
import { drawLabel } from './icons.js';
import * as art from './microscopeArt.js';
import { compact } from './models/compact.js';
import { BIOLOGY_DATA } from './quizData.js';
import { sound } from './audio.js';
import { mat, ownMat, chrome, steel, darkSteel, rubber, brass, enamel, put, rbox, cylinder, sphere, lathe, tube, glassMat, labelPlane } from './models/kit.js';
import { dropperBottle } from './models/vessels.js';

export class MicroscopeStation {
  constructor(scene, basePosition = new THREE.Vector3(-2.2, 0.81, -2.4)) {
    this.scene = scene;
    this.basePosition = basePosition;
    this.group = new THREE.Group();
    this.group.position.copy(basePosition);
    this.scene.add(this.group);

    // State
    this.currentSpecimen = 'onion';
    this.currentStain = 'none';
    this.currentObjective = 10;
    this.focusValue = 48; // 50 is optimal focus
    this.lightOn = true;
    this.stagePanX = 0;
    this.stagePanY = 0;
    this.showMicrometer = false;
    this.diaphragm = 0.85;
    this.parameciumTime = 0;

    this.interactiveObjects = [];
    this.vrInteractiveObjects = [];
    this.vrOcularMode = false;
    this.isPlaced = true;

    this.initDisplayCanvas();
    this.initMicroscopeModel();
    this.initSlideStation();
    this.initStainBottles();
    this.initLabNotebookOnDesk();
    this.initVROcularCockpit();
    this.updateMicroscopeDisplay();
  }

  setPlaced(placed) {
    this.isPlaced = placed;
    this.group.visible = placed;
  }

  initDisplayCanvas() {
    this.displayCanvas = document.createElement('canvas');
    this.displayCanvas.width = 1024;
    this.displayCanvas.height = 1024;
    // CPU raster: the specimen drawings are too path-heavy for some GPUs
    this.displayCtx = this.displayCanvas.getContext('2d', { willReadFrequently: true });
    this.displayTexture = new THREE.CanvasTexture(this.displayCanvas);
  }

  initMicroscopeModel() {
    this.microGroup = new THREE.Group();
    const m = this.microGroup;
    const body = enamel();
    const black = mat(0x1b2027, 0.32, 0.4);
    const eyeData = name => ({ isEyepiece: true, name });
    const clickable = (mesh, data) => {
      mesh.userData = data;
      this.interactiveObjects.push(mesh);
      return mesh;
    };
    const lookName = 'กล้องจุลทรรศน์ (คลิกเพื่อส่องกล้อง)';

    // Cast base with rounded foot and rubber pads
    clickable(put(m, rbox(0.3, 0.05, 0.4, 0.024, 4), body, 0, 0.032, -0.01), eyeData(lookName));
    put(m, rbox(0.31, 0.014, 0.41, 0.007), black, 0, 0.012, -0.01);
    [[-1, -1], [1, -1], [-1, 1], [1, 1]].forEach(([sx, sz]) => put(m, cylinder(0.02, 0.022, 0.01, 14), rubber(), sx * 0.12, 0.004, -0.01 + sz * 0.16));

    // Power rocker and brightness wheel
    this.powerSwitch = clickable(put(m, rbox(0.022, 0.022, 0.042, 0.006), ownMat(0x22c55e, 0.4), 0.154, 0.034, 0.1),
      { isPowerSwitch: true, name: 'สวิตช์ไฟกล้องจุลทรรศน์ (คลิกเพื่อเปิด/ปิด)' });
    put(m, cylinder(0.026, 0.026, 0.014, 28), black, -0.154, 0.036, 0.08).rotation.z = Math.PI / 2;

    // Illuminator and condenser
    clickable(put(m, lathe([[0.0001, 0], [0.058, 0], [0.056, 0.022], [0.042, 0.032], [0.04, 0.038]], 32), black, 0, 0.056, 0.04), eyeData(lookName));
    this.condenserMat = new THREE.MeshBasicMaterial({ color: 0xffffff });
    clickable(put(m, cylinder(0.034, 0.034, 0.008, 28), this.condenserMat, 0, 0.097, 0.04), eyeData(lookName));
    put(m, new THREE.TorusGeometry(0.037, 0.005, 10, 32), chrome(), 0, 0.099, 0.04).rotation.x = Math.PI / 2;
    put(m, lathe([[0.026, 0], [0.042, 0.02], [0.042, 0.05], [0.03, 0.058]], 28), black, 0, 0.155, 0.04);
    put(m, cylinder(0.003, 0.003, 0.07, 8), chrome(), 0.06, 0.17, 0.04).rotation.z = Math.PI / 2;
    put(m, sphere(0.008, 10, 8), black, 0.097, 0.17, 0.04);

    // C-shaped arm
    const armName = 'กล้องจุลทรรศน์ (คลิกเพื่อก้มส่องเลนส์ใกล้ตา)';
    this.arm = clickable(put(m, tube([[0, 0.05, -0.15], [0, 0.18, -0.185], [0, 0.34, -0.19], [0, 0.47, -0.14], [0, 0.53, -0.055]], 0.042, 40, 18), body), eyeData(armName));
    clickable(put(m, rbox(0.1, 0.07, 0.15, 0.028, 4), body, 0, 0.525, -0.015), eyeData(armName));
    put(m, rbox(0.04, 0.2, 0.012, 0.004), darkSteel(), 0, 0.23, -0.135);
    put(m, rbox(0.07, 0.05, 0.1, 0.014), black, 0, 0.228, -0.11);

    // Mechanical stage
    this.stageGroup = new THREE.Group();
    this.baseStageY = 0.24;
    this.stageGroup.position.set(0, this.baseStageY, 0.04);
    this.stage = clickable(put(this.stageGroup, rbox(0.27, 0.018, 0.23, 0.006), black), eyeData('แท่นวางสไลด์ (คลิกเพื่อส่องกล้อง)'));
    this.stageHoleMat = new THREE.MeshBasicMaterial({ color: 0xffeeaa });
    put(this.stageGroup, cylinder(0.022, 0.022, 0.02, 24), this.stageHoleMat);
    put(this.stageGroup, rbox(0.22, 0.006, 0.012, 0.002), steel(), 0, 0.012, -0.075);
    [-0.075, 0.075].forEach(x => {
      put(this.stageGroup, tube([[x, 0.012, -0.075], [x, 0.022, -0.03], [x * 0.75, 0.018, 0.005]], 0.0035, 12, 8), chrome());
    });
    put(this.stageGroup, cylinder(0.006, 0.006, 0.09, 10), chrome(), 0.12, -0.04, 0.05);
    put(this.stageGroup, cylinder(0.016, 0.016, 0.022, 20), black, 0.12, -0.088, 0.05);
    put(this.stageGroup, cylinder(0.011, 0.011, 0.02, 20), chrome(), 0.12, -0.11, 0.05);

    this.activeSlideMesh = clickable(put(this.stageGroup, rbox(0.12, 0.005, 0.045, 0.002), glassMat(0xf2fbff, 0.55), 0, 0.015, 0),
      eyeData('สไลด์บนแท่นวาง (คลิกเพื่อก้มส่องเซลล์)'));
    this.spotMat = new THREE.MeshBasicMaterial({ color: 0xa3e635, side: THREE.DoubleSide });
    this.spotMesh = put(this.stageGroup, new THREE.CircleGeometry(0.012, 20), this.spotMat, 0, 0.0185, 0);
    this.spotMesh.rotation.x = -Math.PI / 2;
    m.add(this.stageGroup);

    // Knurled focus knobs, one pair per side. Axles run along X.
    this.coarseKnobMeshes = [];
    this.fineKnobMeshes = [];
    const knob = (radius, width, material, teeth) => {
      const geo = new THREE.CylinderGeometry(radius, radius, width, teeth, 1);
      geo.rotateZ(Math.PI / 2);
      return new THREE.Mesh(geo, material);
    };
    [-1, 1].forEach(side => {
      put(m, cylinder(0.008, 0.008, 0.06, 10), chrome(), side * 0.055, 0.2, -0.185).rotation.z = Math.PI / 2;
      const coarse = knob(0.045, 0.026, black, 36);
      coarse.position.set(side * 0.075, 0.2, -0.185);
      clickable(coarse, { isKnob: true, type: 'coarse', name: 'ปุ่มปรับภาพหยาบ (Coarse Focus)' });
      put(coarse, rbox(0.004, 0.05, 0.008, 0.002), chrome(), side * 0.0135, 0.018, 0);
      this.coarseKnobMeshes.push(coarse);
      const fine = knob(0.027, 0.022, steel(), 28);
      fine.position.set(side * 0.1, 0.2, -0.185);
      clickable(fine, { isKnob: true, type: 'fine', name: 'ปุ่มปรับภาพละเอียด (Fine Focus)' });
      this.fineKnobMeshes.push(fine);
      m.add(coarse, fine);
    });

    // Revolving nosepiece with four colour-banded objectives
    put(m, cylinder(0.042, 0.05, 0.085, 28), body, 0, 0.45, 0.04);
    this.nosepiece = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.042, 0.024, 36), chrome());
    this.nosepiece.position.set(0, 0.396, 0.04);
    clickable(this.nosepiece, { isNosepiece: true, name: 'แป้นเปลี่ยนเลนส์ใกล้วัตถุ (คลิกเพื่อหมุน 4x/10x/40x/100x)' });
    m.add(this.nosepiece);
    this.objectives = [
      { mag: 4, color: 0xef4444, length: 0.046, angle: 0 },
      { mag: 10, color: 0xf59e0b, length: 0.062, angle: Math.PI / 2 },
      { mag: 40, color: 0x3b82f6, length: 0.08, angle: Math.PI },
      { mag: 100, color: 0xf8fafc, length: 0.094, angle: -Math.PI / 2 }
    ];
    this.objectives.forEach(o => {
      const lens = new THREE.Group();
      const len = o.length;
      put(lens, lathe([[0.0001, -len], [0.006, -len], [0.009, -len + 0.012], [0.014, -len * 0.55], [0.015, -0.008], [0.011, 0]], 20), chrome());
      put(lens, cylinder(0.0155, 0.0152, 0.007, 20), new THREE.MeshBasicMaterial({ color: o.color }), 0, -len * 0.4, 0);
      lens.position.set(Math.cos(o.angle) * 0.034, -0.008, Math.sin(o.angle) * 0.034);
      this.nosepiece.add(lens);
    });

    // Binocular head and eyepiece tubes
    const headName = 'เลนส์ใกล้ตา (คลิกเพื่อก้มส่องกล้อง)';
    const head = clickable(put(m, rbox(0.11, 0.075, 0.095, 0.022, 4), body, 0, 0.58, 0.02), eyeData(headName));
    head.rotation.x = -Math.PI / 6;
    [-0.035, 0.035].forEach(ox => {
      const eyepiece = clickable(put(m, lathe([[0.016, -0.045], [0.017, 0.01], [0.022, 0.016], [0.022, 0.03], [0.018, 0.034], [0.024, 0.045], [0.016, 0.046]], 24), black, ox, 0.65, 0.06), eyeData(headName));
      eyepiece.rotation.x = Math.PI / 6;
      // Live specimen projected on the eye lens
      const lens = clickable(put(m, new THREE.CircleGeometry(0.015, 24), new THREE.MeshBasicMaterial({ map: this.displayTexture, side: THREE.DoubleSide }), ox, 0.6905, 0.0835), eyeData(headName));
      lens.rotation.x = -Math.PI / 3;
    });
    const brand = labelPlane(['BIO·SCOPE'], 0.07, 0.02, { px: 256 });
    brand.position.set(0, 0.525, 0.061);
    m.add(brand);

    this.group.add(m);
    this.nosepiece.children.forEach(lens => compact(lens));
    compact(this.stageGroup, [this.spotMesh]);
    compact(m, [this.stageGroup, this.nosepiece]);
  }

  initSlideStation() {
    // Open wooden slide box on the desk to the left
    const wood = mat(0x8a5a2b, 0.5);
    put(this.group, rbox(0.34, 0.016, 0.26, 0.006), wood, -0.55, 0.008, 0);
    [-1, 1].forEach(side => {
      put(this.group, rbox(0.34, 0.036, 0.014, 0.005), wood, -0.55, 0.028, side * 0.125);
      put(this.group, rbox(0.014, 0.036, 0.25, 0.005), wood, -0.55 + side * 0.165, 0.028, 0);
    });
    put(this.group, rbox(0.31, 0.006, 0.23, 0.002), mat(0x1f3b2d, 0.95), -0.55, 0.019, 0);

    const specimens = [
      { id: 'onion', name: 'สไลด์: เซลล์เยื่อหอม (Onion)', color: 0xa3e635, posZ: -0.08 },
      { id: 'cheek', name: 'สไลด์: เซลล์เยื่อบุแก้ม (Cheek)', color: 0x60a5fa, posZ: -0.025 },
      { id: 'blood', name: 'สไลด์: เลือดมนุษย์ (Blood)', color: 0xf87171, posZ: 0.025 },
      { id: 'paramecium', name: 'สไลด์: พารามีเซียม (Living)', color: 0x34d399, posZ: 0.08 }
    ];

    specimens.forEach(sp => {
      const sGroup = new THREE.Group();
      sGroup.position.set(-0.55, 0.045, sp.posZ);

      const sMesh = new THREE.Mesh(rbox(0.24, 0.007, 0.04, 0.0025), glassMat(0xeaf6fb, 0.75));
      put(sGroup, rbox(0.045, 0.001, 0.04, 0.0004), mat(0xf8fafc, 0.8), -0.096, 0.0042, 0);
      sGroup.add(sMesh);

      // Label on slide
      const canvas = document.createElement('canvas');
      canvas.width = 256;
      canvas.height = 64;
      const ctx = canvas.getContext('2d');
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, 256, 64);
      ctx.fillStyle = '#0f172a';
      ctx.font = 'bold 22px sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(sp.name.split(':')[1], 128, 40);

      const tex = new THREE.CanvasTexture(canvas);
      const label = new THREE.Mesh(new THREE.PlaneGeometry(0.12, 0.03), new THREE.MeshBasicMaterial({ map: tex }));
      label.rotation.x = -Math.PI / 2;
      label.position.set(-0.04, 0.005, 0);
      sGroup.add(label);

      // Dot
      const dot = new THREE.Mesh(new THREE.CircleGeometry(0.008, 16), new THREE.MeshBasicMaterial({ color: sp.color, side: THREE.DoubleSide }));
      dot.rotation.x = -Math.PI / 2;
      dot.position.set(0.06, 0.006, 0);
      sGroup.add(dot);

      sMesh.userData = { isSlidePick: true, specimenId: sp.id, name: `${sp.name} (คลิกเพื่อวางบนแท่นกล้อง)` };
      this.interactiveObjects.push(sMesh);
      this.group.add(sGroup);
    });
  }

  initStainBottles() {
    // Dropper bottle stand to the right of the microscope
    put(this.group, rbox(0.26, 0.022, 0.13, 0.008), mat(0x475569, 0.4, 0.3), 0.5, 0.011, 0);
    this.createStainBottle(new THREE.Vector3(0.44, 0.022, 0), 0x78350f, 'ไอโอดีน (Iodine)', 'iodine');
    this.createStainBottle(new THREE.Vector3(0.56, 0.022, 0), 0x1e3a8a, 'เมทิลีนบลู (M. Blue)', 'methyleneBlue');
  }

  createStainBottle(pos, color, labelText, stainId) {
    const bottle = dropperBottle(color, stainId === 'iodine' ? 'IODINE' : 'M.BLUE');
    bottle.position.copy(pos);
    bottle.userData = { isStainBottle: true, stainId, name: `ขวดสารย้อมสี: ${labelText} (คลิกเพื่อหยดใส่สไลด์)` };
    this.interactiveObjects.push(bottle);
    this.group.add(bottle);
  }

  initLabNotebookOnDesk() {
    // Open Student Lab Notebook sitting on the desk
    const book = new THREE.Mesh(rbox(0.34, 0.018, 0.26, 0.004), mat(0xf8f6ee, 0.75));
    put(book, rbox(0.355, 0.006, 0.275, 0.002), mat(0x1d4f7c, 0.55), 0, -0.008, 0);
    for (let i = 0; i < 9; i++) {
      put(book, new THREE.TorusGeometry(0.008, 0.0016, 6, 12), chrome(), -0.165, 0.008, -0.1 + i * 0.025);
    }
    book.position.set(-0.55, 0.01, 0.35);

    const canvas = document.createElement('canvas');
    canvas.width = 512;
    canvas.height = 384;
    const ctx = canvas.getContext('2d');
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, 512, 384);
    ctx.strokeStyle = '#0284c7';
    ctx.lineWidth = 4;
    ctx.strokeRect(8, 8, 496, 368);

    ctx.fillStyle = '#0369a1';
    ctx.font = 'bold 24px sans-serif';
    drawLabel(ctx, ':book: สมุดปฏิบัติการชีววิทยา', 30, 45);

    ctx.fillStyle = '#334155';
    ctx.font = '18px sans-serif';
    ctx.fillText('• ขั้นที่ 1: คลิกสไลด์จากกล่องเพื่อวางบนแท่น', 30, 95);
    ctx.fillText('• ขั้นที่ 2: คลิกขวดสีย้อมเพื่อหยดลงบนสไลด์', 30, 135);
    ctx.fillText('• ขั้นที่ 3: คลิกที่เลนส์ใกล้ตาเพื่อก้มส่อง', 30, 175);
    ctx.fillText('• ขั้นที่ 4: หมุนลูกกลิ้งเมาส์ปรับโฟกัสให้ชัด', 30, 215);
    ctx.fillText('• ขั้นที่ 5: ลากเมาส์เลื่อนสไลด์สำรวจเซลล์', 30, 255);
    ctx.fillText('• กด [S] หรือ [Esc] เพื่อถอยกลับมายืนในห้องเรียน', 30, 315);

    const tex = new THREE.CanvasTexture(canvas);
    const page = new THREE.Mesh(new THREE.PlaneGeometry(0.32, 0.24), new THREE.MeshBasicMaterial({ map: tex }));
    page.rotation.x = -Math.PI / 2;
    page.position.y = 0.012;
    book.add(page);

    book.userData = { isNotebook: true, name: 'สมุดปฏิบัติการชีววิทยา' };
    this.interactiveObjects.push(book);

    this.group.add(book);
  }

  setSpecimen(specimenId) {
    if (!BIOLOGY_DATA.specimens[specimenId]) return;
    this.currentSpecimen = specimenId;
    this.currentStain = 'none';
    this.focusValue = 46 + (Math.random() * 8 - 4);
    sound.playClick();
    this.updateSpotColor();
    this.updateMicroscopeDisplay();
  }

  applyStain(stainId) {
    this.currentStain = stainId;
    sound.playLiquidDrop();
    this.updateSpotColor();
    this.updateMicroscopeDisplay();
  }

  cycleObjective() {
    const mags = [4, 10, 40, 100];
    const nextIdx = (mags.indexOf(this.currentObjective) + 1) % mags.length;
    this.currentObjective = mags[nextIdx];

    this.nosepiece.rotation.y = (nextIdx * Math.PI) / 2;
    sound.playMechanicalKnob();

    this.focusValue = 46 + (Math.random() * 8 - 4);
    this.updateMicroscopeDisplay();
    return this.currentObjective;
  }

  adjustFocus(delta, silent = false) {
    this.focusValue = Math.max(0, Math.min(100, this.focusValue + delta));
    if (!silent) {
      sound.playMechanicalKnob();
    }

    const heightOffset = ((this.focusValue - 50) / 50) * 0.015;
    this.stageGroup.position.y = this.baseStageY + heightOffset;

    const knobRot = (delta / 10) * Math.PI;
    this.coarseKnobMeshes.forEach(k => (k.rotation.x += knobRot));
    this.fineKnobMeshes.forEach(k => (k.rotation.x += knobRot * 3));

    this.updateMicroscopeDisplay();
  }

  togglePower() {
    this.lightOn = !this.lightOn;
    sound.playClick();
    this.condenserMat.color.setHex(this.lightOn ? 0xffffff : 0x222222);
    this.stageHoleMat.color.setHex(this.lightOn ? 0xffeeaa : 0x222222);
    this.powerSwitch.material.color.setHex(this.lightOn ? 0x22c55e : 0xef4444);
    this.updateMicroscopeDisplay();
    return this.lightOn;
  }

  panStage(dx, dy) {
    this.stagePanX = Math.max(-280, Math.min(280, this.stagePanX + dx));
    this.stagePanY = Math.max(-280, Math.min(280, this.stagePanY + dy));
    this.updateMicroscopeDisplay();
  }

  toggleMicrometer() {
    this.showMicrometer = !this.showMicrometer;
    sound.playClick();
    this.updateMicroscopeDisplay();
    return this.showMicrometer;
  }

  setDiaphragm(val) {
    this.diaphragm = Math.max(0.2, Math.min(1.0, val));
    this.updateMicroscopeDisplay();
  }

  updateSpotColor() {
    let color = 0xa3e635;
    if (this.currentSpecimen === 'blood') color = 0xef4444;
    else if (this.currentSpecimen === 'cheek') color = 0x38bdf8;
    else if (this.currentSpecimen === 'paramecium') color = 0x10b981;

    if (this.currentStain === 'iodine') color = 0xd97706;
    else if (this.currentStain === 'methyleneBlue') color = 0x2563eb;

    this.spotMat.color.setHex(color);
  }

  renderMicroscopicView() {
    const ctx = this.displayCtx;
    const w = this.displayCanvas.width;
    const h = this.displayCanvas.height;

    if (!this.lightOn) {
      ctx.fillStyle = '#05070c';
      ctx.fillRect(0, 0, w, h);
      ctx.fillStyle = '#64748b';
      ctx.font = 'bold 28px sans-serif';
      ctx.textAlign = 'center';
      drawLabel(ctx, ':bulb: ไฟส่องกล้องปิดอยู่ (คลิกที่สวิตช์ไฟที่ฐานกล้องเพื่อเปิดไฟ)', w / 2, h / 2);
      return;
    }

    const spData = BIOLOGY_DATA.specimens[this.currentSpecimen];
    const stainEffect = spData.stainEffects[this.currentStain] || spData.stainEffects.none;
    const focusError = Math.abs(this.focusValue - 50);
    const blurRadius = (focusError / 50) * 16;

    ctx.fillStyle = '#050811';
    ctx.fillRect(0, 0, w, h);

    ctx.save();
    ctx.beginPath();
    ctx.arc(w / 2, h / 2, h * 0.46, 0, Math.PI * 2);
    ctx.clip();
    this.drawFocused(ctx, this.sharpLayer(stainEffect), blurRadius);
    ctx.restore();

    const vignette = ctx.createRadialGradient(w / 2, h / 2, h * 0.2, w / 2, h / 2, h * 0.46);
    vignette.addColorStop(0, 'rgba(10, 14, 20, 0)');
    vignette.addColorStop(1, 'rgba(10, 14, 20, 0.55)');
    ctx.fillStyle = vignette;
    ctx.beginPath();
    ctx.arc(w / 2, h / 2, h * 0.46, 0, Math.PI * 2);
    ctx.fill();

    // Lens Outer Ring
    ctx.strokeStyle = '#0284c7';
    ctx.lineWidth = 6;
    ctx.beginPath();
    ctx.arc(w / 2, h / 2, h * 0.46, 0, Math.PI * 2);
    ctx.stroke();

    // Crosshairs
    ctx.strokeStyle = 'rgba(2, 132, 199, 0.35)';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(w / 2 - 40, h / 2);
    ctx.lineTo(w / 2 + 40, h / 2);
    ctx.moveTo(w / 2, h / 2 - 40);
    ctx.lineTo(w / 2, h / 2 + 40);
    ctx.stroke();
  }

  /** The slide in perfect focus. Redrawn only when what is on it changes. */
  sharpLayer(stainEffect) {
    const { width: w, height: h } = this.displayCanvas;
    if (!this.layer) {
      this.layer = document.createElement('canvas');
      this.layer.width = w;
      this.layer.height = h;
      this.layerCtx = this.layer.getContext('2d', { willReadFrequently: true });
    }
    const swimming = this.currentSpecimen === 'paramecium' ? performance.now() : 0;
    const key = [this.currentSpecimen, this.currentStain, this.currentObjective, this.diaphragm, this.showMicrometer, this.stagePanX, this.stagePanY, swimming].join();
    if (key === this.layerKey) return this.layer;
    this.layerKey = key;

    const ctx = this.layerCtx;
    ctx.fillStyle = stainEffect.tint;
    ctx.fillRect(0, 0, w, h);
    const dimAlpha = Math.max(0, 1.0 - this.diaphragm);
    if (dimAlpha > 0.05) {
      ctx.fillStyle = `rgba(0, 0, 0, ${dimAlpha.toFixed(2)})`;
      ctx.fillRect(0, 0, w, h);
    }

    // Mechanical Stage Translation
    ctx.save();
    ctx.translate(this.stagePanX, this.stagePanY);
    const mag = this.currentObjective;
    const draw = { onion: art.onion, cheek: art.cheek, blood: art.blood, paramecium: art.paramecium }[this.currentSpecimen];
    draw?.(ctx, w, h, mag, stainEffect, this.currentStain, { x: this.stagePanX, y: this.stagePanY });
    ctx.restore();
    if (this.showMicrometer) this.drawMicrometerRuler(ctx, w, h, mag);
    return this.layer;
  }

  /**
   * Blur the finished picture once. Filtering every shape as it was drawn took
   * seconds per frame; shrinking first makes a strong blur cheaper still.
   */
  drawFocused(ctx, layer, radius) {
    const { width: w, height: h } = this.displayCanvas;
    if (radius <= 0.5) return ctx.drawImage(layer, 0, 0);
    const shrink = Math.max(1, Math.min(8, Math.floor(radius / 1.5)));
    if (shrink === 1) {
      ctx.filter = `blur(${radius.toFixed(1)}px)`;
      ctx.drawImage(layer, 0, 0);
      ctx.filter = 'none';
      return;
    }
    this.small ||= document.createElement('canvas');
    const sw = Math.round(w / shrink);
    if (this.small.width !== sw) this.small.width = this.small.height = sw;
    const small = this.small.getContext('2d', { willReadFrequently: true });
    small.filter = `blur(${(radius / shrink).toFixed(2)}px)`;
    small.drawImage(layer, 0, 0, sw, sw);
    ctx.drawImage(this.small, 0, 0, w, h);
  }

  drawMicrometerRuler(ctx, w, h, mag) {
    const rx = w / 2 - 150;
    const ry = h / 2 + 130;
    ctx.strokeStyle = '#f8fafc';
    ctx.fillStyle = '#f8fafc';
    ctx.lineWidth = 2;
    ctx.font = 'bold 13px monospace';

    ctx.beginPath();
    ctx.moveTo(rx, ry);
    ctx.lineTo(rx + 300, ry);
    ctx.stroke();

    const umTotal = mag === 4 ? 500 : mag === 10 ? 200 : mag === 40 ? 50 : 20;
    const ticks = 10;
    for (let t = 0; t <= ticks; t++) {
      const tx = rx + (t / ticks) * 300;
      const th = t % 5 === 0 ? 16 : 8;
      ctx.beginPath();
      ctx.moveTo(tx, ry - th);
      ctx.lineTo(tx, ry);
      ctx.stroke();

      if (t % 5 === 0) {
        ctx.textAlign = 'center';
        ctx.fillText(`${(t / ticks * umTotal).toFixed(0)}µm`, tx, ry + 18);
      }
    }
  }


  drawRoundedPanel(ctx, x, y, w, h, r, fill, stroke, lineWidth = 4) {
    ctx.fillStyle = fill;
    if (typeof ctx.roundRect === 'function') {
      ctx.beginPath();
      ctx.roundRect(x, y, w, h, r);
      ctx.fill();
      if (stroke) {
        ctx.strokeStyle = stroke;
        ctx.lineWidth = lineWidth;
        ctx.stroke();
      }
    } else {
      ctx.fillRect(x, y, w, h);
      if (stroke) {
        ctx.strokeStyle = stroke;
        ctx.lineWidth = lineWidth;
        ctx.strokeRect(x, y, w, h);
      }
    }
  }

  createVRButtonMesh(parentGroup, label, x, y, z, w, h, bgColor, borderColor, userData) {
    const canvas = document.createElement('canvas');
    canvas.width = 320;
    canvas.height = 104;
    const ctx = canvas.getContext('2d');

    ctx.clearRect(0, 0, 320, 104);
    this.drawRoundedPanel(ctx, 4, 4, 312, 96, 22, bgColor, borderColor, 5);

    ctx.fillStyle = '#f8fafc';
    ctx.font = 'bold 28px sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    drawLabel(ctx, label, 160, 52, 286);

    const tex = new THREE.CanvasTexture(canvas);
    const mesh = new THREE.Mesh(
      new THREE.PlaneGeometry(w, h),
      new THREE.MeshBasicMaterial({ map: tex, transparent: true })
    );
    mesh.position.set(x, y, z);
    mesh.userData = { ...userData, isVRButton: true };
    this.vrInteractiveObjects.push(mesh);
    parentGroup.add(mesh);
    return mesh;
  }

  initVROcularCockpit() {
    this.vrOcularCockpit = new THREE.Group();
    this.vrOcularCockpit.visible = false;

    this.vrOcularMenu = new THREE.Group();
    this.vrOcularMenu.visible = false;
    this.vrOcularMenu.scale.setScalar(0.36);

    // 1. Dark Optical Chamber (completely isolated layout in VR)
    const chamber = new THREE.Mesh(
      new THREE.SphereGeometry(2.5, 24, 16),
      new THREE.MeshBasicMaterial({ color: 0x020617, side: THREE.BackSide })
    );
    this.vrOcularCockpit.add(chamber);

    const panelZ = -1.25;

    // 2. Soft Outer Optical Halo + Metallic Bezel + Cyan Precision Ring
    const haloRing = new THREE.Mesh(
      new THREE.RingGeometry(0.49, 0.56, 64),
      new THREE.MeshBasicMaterial({ color: 0x0ea5e9, transparent: true, opacity: 0.16, side: THREE.DoubleSide })
    );
    haloRing.position.set(0, 0.02, panelZ - 0.01);
    this.vrOcularCockpit.add(haloRing);

    const outerBezel = new THREE.Mesh(
      new THREE.RingGeometry(0.455, 0.49, 64),
      new THREE.MeshBasicMaterial({ color: 0x1e293b, side: THREE.DoubleSide })
    );
    outerBezel.position.set(0, 0.02, panelZ - 0.006);
    this.vrOcularCockpit.add(outerBezel);

    const innerRim = new THREE.Mesh(
      new THREE.RingGeometry(0.445, 0.458, 64),
      new THREE.MeshBasicMaterial({ color: 0x38bdf8, side: THREE.DoubleSide })
    );
    innerRim.position.set(0, 0.02, panelZ - 0.003);
    this.vrOcularCockpit.add(innerRim);

    // 3. Live Illuminated Specimen Lens (Main Clean Centerpiece)
    const lensScreen = new THREE.Mesh(
      new THREE.CircleGeometry(0.448, 64),
      new THREE.MeshBasicMaterial({ map: this.displayTexture })
    );
    lensScreen.position.set(0, 0.02, panelZ);
    this.vrOcularCockpit.add(lensScreen);

    // 4. Sleek Glassmorphic Header Card (Top-Left/Center) + Prominent Exit Button (Top-Right)
    this.vrHeaderCanvas = document.createElement('canvas');
    this.vrHeaderCanvas.width = 1024;
    this.vrHeaderCanvas.height = 190;
    this.vrHeaderCtx = this.vrHeaderCanvas.getContext('2d');
    this.vrHeaderTex = new THREE.CanvasTexture(this.vrHeaderCanvas);

    const headerPlane = new THREE.Mesh(
      new THREE.PlaneGeometry(0.94, 0.175),
      new THREE.MeshBasicMaterial({ map: this.vrHeaderTex, transparent: true })
    );
    headerPlane.position.set(-0.18, 0.60, panelZ);
    this.vrOcularCockpit.add(headerPlane);

    this.createVRButtonMesh(this.vrOcularCockpit, ':close: ออกจากกล้อง', 0.49, 0.60, panelZ, 0.34, 0.135, '#991b1b', '#fca5a5', {
      vrOcularAction: 'exit_vr_ocular',
      name: 'ออกจากกล้องจุลทรรศน์ กลับสู่ห้องเรียน'
    });

    // 5. Minimal Optical Guide Pill Below Lens
    const hintCanvas = document.createElement('canvas');
    hintCanvas.width = 1024;
    hintCanvas.height = 76;
    const hctx = hintCanvas.getContext('2d');
    this.drawRoundedPanel(hctx, 4, 4, 1016, 68, 34, 'rgba(11, 21, 41, 0.90)', 'rgba(56, 189, 248, 0.4)', 3);
    hctx.fillStyle = '#cbd5e1';
    hctx.font = 'bold 24px sans-serif';
    hctx.textAlign = 'center';
    hctx.textBaseline = 'middle';
    drawLabel(hctx, ':gamepad: ยกจอยซ้ายดูเมนูควบคุม • ก้านซ้าย: เลื่อนสไลด์ • ก้านขวา: ปรับโฟกัส • กด B/Y/Grip ออก', 512, 38);
    const hintPlane = new THREE.Mesh(
      new THREE.PlaneGeometry(1.16, 0.085),
      new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(hintCanvas), transparent: true })
    );
    hintPlane.position.set(0, -0.52, panelZ);
    this.vrOcularCockpit.add(hintPlane);

    // 6. VR Joystick Wrist Menu (Attached ONLY to Left VR Controller!)
    const menuBgCanvas = document.createElement('canvas');
    menuBgCanvas.width = 960;
    menuBgCanvas.height = 760;
    const mctx = menuBgCanvas.getContext('2d');
    this.drawRoundedPanel(mctx, 8, 8, 944, 744, 42, 'rgba(7, 15, 32, 0.95)', '#38bdf8', 6);
    mctx.fillStyle = '#38bdf8';
    mctx.font = 'bold 40px sans-serif';
    mctx.textAlign = 'center';
    drawLabel(mctx, ':microscope: เมนูควบคุมกล้องจุลทรรศน์', 480, 68);
    mctx.strokeStyle = 'rgba(56, 189, 248, 0.28)';
    mctx.lineWidth = 3;
    mctx.beginPath();
    mctx.moveTo(44, 96);
    mctx.lineTo(916, 96);
    mctx.stroke();

    const menuBacking = new THREE.Mesh(
      new THREE.PlaneGeometry(1.18, 0.94),
      new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(menuBgCanvas), transparent: true, side: THREE.DoubleSide })
    );
    menuBacking.position.set(0, 0.04, -0.01);
    this.vrOcularMenu.add(menuBacking);

    // Row 1 (Specimen, Stain, Magnification)
    this.createVRButtonMesh(this.vrOcularMenu, ':flask: สไลด์', -0.36, 0.25, 0.008, 0.32, 0.115, '#0f172a', '#38bdf8', {
      vrOcularAction: 'next_specimen',
      name: 'เปลี่ยนสไลด์ตัวอย่างถัดไป'
    });
    this.createVRButtonMesh(this.vrOcularMenu, ':drop: สีย้อม', 0.0, 0.25, 0.008, 0.32, 0.115, '#0f172a', '#a855f7', {
      vrOcularAction: 'next_stain',
      name: 'เปลี่ยนสารย้อมสีบนสไลด์'
    });
    this.createVRButtonMesh(this.vrOcularMenu, ':search: กำลังขยาย', 0.36, 0.25, 0.008, 0.32, 0.115, '#0f172a', '#0ea5e9', {
      vrOcularAction: 'cycle_mag',
      name: 'เปลี่ยนกำลังขยายเลนส์ (4x/10x/40x/100x)'
    });

    // Row 2 (Focus Controls)
    this.createVRButtonMesh(this.vrOcularMenu, 'โฟกัส -10', -0.39, 0.09, 0.008, 0.23, 0.105, '#1e293b', '#64748b', {
      vrOcularAction: 'focus',
      delta: -10,
      name: 'ปรับโฟกัสหยาบ (-10)'
    });
    this.createVRButtonMesh(this.vrOcularMenu, 'โฟกัส -2', -0.13, 0.09, 0.008, 0.23, 0.105, '#1e293b', '#94a3b8', {
      vrOcularAction: 'focus',
      delta: -2,
      name: 'ปรับโฟกัสละเอียด (-2)'
    });
    this.createVRButtonMesh(this.vrOcularMenu, 'โฟกัส +2', 0.13, 0.09, 0.008, 0.23, 0.105, '#1e293b', '#94a3b8', {
      vrOcularAction: 'focus',
      delta: 2,
      name: 'ปรับโฟกัสละเอียด (+2)'
    });
    this.createVRButtonMesh(this.vrOcularMenu, 'โฟกัส +10', 0.39, 0.09, 0.008, 0.23, 0.105, '#1e293b', '#64748b', {
      vrOcularAction: 'focus',
      delta: 10,
      name: 'ปรับโฟกัสหยาบ (+10)'
    });

    // Row 3 (Tools: Micrometer, Light, Snap Photo)
    this.createVRButtonMesh(this.vrOcularMenu, ':ruler: ไมโครมิเตอร์', -0.36, -0.07, 0.008, 0.32, 0.115, '#0f172a', '#10b981', {
      vrOcularAction: 'toggle_micrometer',
      name: 'เปิด/ปิด ไม้บรรทัดไมโครมิเตอร์'
    });
    this.createVRButtonMesh(this.vrOcularMenu, ':bulb: ไฟกล้อง', 0.0, -0.07, 0.008, 0.32, 0.115, '#0f172a', '#eab308', {
      vrOcularAction: 'toggle_power',
      name: 'เปิด/ปิด ไฟกล้องจุลทรรศน์'
    });
    this.createVRButtonMesh(this.vrOcularMenu, ':camera: บันทึกภาพ', 0.36, -0.07, 0.008, 0.32, 0.115, '#14532d', '#22c55e', {
      vrOcularAction: 'snap_photo',
      name: 'บันทึกภาพเซลล์ลงสมุดแล็บ'
    });

    // Row 4 (Prominent Full-Width Exit Button on Wrist Menu)
    this.createVRButtonMesh(this.vrOcularMenu, ':back: ออกจากกล้อง (กลับห้องเรียน)', 0, -0.25, 0.008, 0.96, 0.125, '#991b1b', '#fca5a5', {
      vrOcularAction: 'exit_vr_ocular',
      name: 'ออกจากกล้องจุลทรรศน์ กลับสู่ห้องเรียน'
    });

    this.scene.add(this.vrOcularCockpit);
    this.scene.add(this.vrOcularMenu);
  }

  attachVROcularMenu(controllerGrip) {
    if (!controllerGrip || !this.vrOcularMenu) return;
    controllerGrip.add(this.vrOcularMenu);
    this.vrOcularMenu.position.set(0.03, 0.14, -0.06);
    this.vrOcularMenu.rotation.set(-0.45, 0.25, 0);
  }

  enterVROcularView(camera) {
    if (!this.vrOcularCockpit) return;
    const worldPos = new THREE.Vector3();
    const worldDir = new THREE.Vector3();
    camera.getWorldPosition(worldPos);
    camera.getWorldDirection(worldDir);

    this.vrOcularCockpit.position.copy(worldPos);
    if (Math.hypot(worldDir.x, worldDir.z) > 0.01) {
      const yaw = Math.atan2(-worldDir.x, -worldDir.z);
      this.vrOcularCockpit.rotation.set(0, yaw, 0);
    }

    this.vrOcularMode = true;
    this.vrOcularCockpit.visible = true;
    this.vrOcularMenu.visible = true;
    this.updateVROcularHeader();
  }

  exitVROcularView() {
    this.vrOcularMode = false;
    if (this.vrOcularCockpit) {
      this.vrOcularCockpit.visible = false;
    }
    if (this.vrOcularMenu) this.vrOcularMenu.visible = false;
  }

  updateVROcularHeader() {
    if (!this.vrHeaderCtx) return;
    const ctx = this.vrHeaderCtx;
    const spData = BIOLOGY_DATA.specimens[this.currentSpecimen];
    const mag = this.currentObjective * 10;
    const focusError = Math.abs(this.focusValue - 50);
    const isSharp = focusError < 3;
    const focusText = isSharp ? ':check: โฟกัสคมชัดสมบูรณ์' : focusError < 8 ? ':bolt: ใกล้ชัดแล้ว' : ':warn: ภาพเบลอ (ปรับโฟกัส)';
    const stainLabel = this.currentStain === 'none' ? 'ไม่ย้อมสี' : this.currentStain === 'iodine' ? 'ไอโอดีน' : 'เมทิลีนบลู';

    ctx.clearRect(0, 0, 1024, 190);
    this.drawRoundedPanel(ctx, 6, 6, 1012, 178, 28, 'rgba(9, 18, 36, 0.94)', '#38bdf8', 4);

    ctx.fillStyle = '#38bdf8';
    ctx.font = 'bold 34px sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(spData ? spData.nameTh : 'Microscope View', 512, 52);

    ctx.fillStyle = isSharp ? '#34d399' : '#fbbf24';
    ctx.font = 'bold 24px sans-serif';
    drawLabel(ctx, `กำลังขยาย ${mag}x  |  สีย้อม: ${stainLabel}  |  ${focusText}`, 512, 98);

    // Live Focus Clarity Progress Bar
    const barX = 112;
    const barY = 128;
    const barW = 800;
    const barH = 24;
    this.drawRoundedPanel(ctx, barX, barY, barW, barH, 12, '#0f172a', '#334155', 2);

    // Optimal green center zone (47..53)
    const zoneLeft = barX + 0.44 * barW;
    ctx.fillStyle = 'rgba(16, 185, 129, 0.35)';
    ctx.fillRect(zoneLeft, barY + 2, 0.12 * barW, barH - 4);

    // Needle position
    const norm = Math.max(0, Math.min(1, this.focusValue / 100));
    const needleX = barX + norm * barW;
    ctx.fillStyle = isSharp ? '#10b981' : '#f59e0b';
    ctx.beginPath();
    ctx.arc(needleX, barY + barH / 2, 13, 0, Math.PI * 2);
    ctx.fill();

    this.vrHeaderTex.needsUpdate = true;
  }

  /** Ask for a redraw; it happens once, on the next frame. */
  updateMicroscopeDisplay() {
    this.needsDraw = true;
  }

  /** Redraw now if anything changed. `version` tells the eyepiece to copy again. */
  flushDisplay() {
    if (!this.needsDraw) return;
    this.needsDraw = false;
    this.renderMicroscopicView();
    this.displayTexture.needsUpdate = true;
    this.updateVROcularHeader();
    this.version = (this.version || 0) + 1;
  }

  update(time) {
    // Only swimming specimens redraw by themselves; a headset gets fewer frames
    const watching = this.liveView || this.vrOcularMode;
    const interval = this.vrOcularMode ? 0.066 : 0.033;
    if (watching && this.currentSpecimen === 'paramecium' && time - (this.lastLive || 0) > interval) {
      this.lastLive = time;
      this.needsDraw = true;
    }
    this.flushDisplay();
  }

  handleClick(intersectedObj) {
    const data = intersectedObj.userData;
    if (data.vrOcularAction) {
      if (data.vrOcularAction === 'exit_vr_ocular') {
        return 'toggle_eyepiece';
      }
      if (data.vrOcularAction === 'next_specimen') {
        const list = ['onion', 'cheek', 'blood', 'paramecium'];
        const next = list[(list.indexOf(this.currentSpecimen) + 1) % list.length];
        this.setSpecimen(next);
        return 'vr_slide';
      }
      if (data.vrOcularAction === 'next_stain') {
        const list = ['none', 'iodine', 'methyleneBlue'];
        const next = list[(list.indexOf(this.currentStain) + 1) % list.length];
        this.applyStain(next);
        return 'vr_stain';
      }
      if (data.vrOcularAction === 'cycle_mag') {
        this.cycleObjective();
        return 'vr_mag';
      }
      if (data.vrOcularAction === 'toggle_micrometer') {
        this.toggleMicrometer();
        return true;
      }
      if (data.vrOcularAction === 'toggle_power') {
        this.togglePower();
        return 'vr_power';
      }
      if (data.vrOcularAction === 'focus') {
        this.adjustFocus(data.delta || 0);
        return 'vr_focus';
      }
      if (data.vrOcularAction === 'snap_photo') {
        return 'vr_snap';
      }
    }
    if (data.isEyepiece) {
      return 'toggle_eyepiece';
    }
    if (data.isPowerSwitch) {
      this.togglePower();
      return true;
    }
    if (data.isSlidePick) {
      this.setSpecimen(data.specimenId);
      return true;
    }
    if (data.isStainBottle) {
      this.applyStain(data.stainId);
      return true;
    }
    if (data.isNosepiece) {
      this.cycleObjective();
      return true;
    }
    if (data.isKnob) {
      const delta = data.type === 'coarse' ? 10 : 2;
      this.adjustFocus(this.focusValue > 50 ? -delta : delta);
      return true;
    }
    return false;
  }
}

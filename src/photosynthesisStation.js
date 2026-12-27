import * as THREE from 'three';
import { compact } from './models/compact.js';
import { sound } from './audio.js';
import { fx } from './effects.js';
import { panelBase, text, card } from './panelKit.js';
import { mat, ownMat, chrome, steel, darkSteel, rubber, put, rbox, cylinder, sphere, lathe, tube as tubeGeometry, glassMat } from './models/kit.js';
import { beaker as beakerModel, tubeRack } from './models/vessels.js';

export class PhotosynthesisStation {
  constructor(scene, basePosition = new THREE.Vector3(-2.2, 0.81, 1.8)) {
    this.scene = scene;
    this.basePosition = basePosition;
    this.group = new THREE.Group();
    this.group.position.copy(basePosition);
    this.scene.add(this.group);

    // Experiment State
    this.lampOn = true;
    this.filterIndex = 0; // 0: White, 1: Red (660nm), 2: Blue (430nm), 3: Green (520nm)
    this.filters = [
      { id: 'white', name: 'แสงสีขาว (Full Spectrum)', color: 0xffffff, lightHex: 0xfff8ee, rate: 38, desc: 'แสงแดด/หลอดไฟปกติ คลอโรฟิลล์ดูดกลืนได้ทุกช่วงแสง' },
      { id: 'red', name: 'แสงสีแดง (Red 660 nm)', color: 0xef4444, lightHex: 0xff4444, rate: 52, desc: 'จุดดูดกลืนสูงสุดของ Chlorophyll a & b (เกิดสังเคราะห์แสงสูงที่สุด)' },
      { id: 'blue', name: 'แสงสีน้ำเงิน (Blue 430 nm)', color: 0x3b82f6, lightHex: 0x3b82f6, rate: 44, desc: 'พลังงานโฟตอนสูง กระตุ้นปฏิกิริยาแสง (Light Reaction) ได้อย่างมีประสิทธิภาพ' },
      { id: 'green', name: 'แสงสีเขียว (Green 520 nm)', color: 0x22c55e, lightHex: 0x22c55e, rate: 4, desc: 'คลอโรฟิลล์สะท้อนแสงสีเขียว ไม่ดูดกลืน ทำให้การสังเคราะห์แสงเกือบหยุดนิ่ง!' }
    ];

    this.distanceIndex = 1; // 0: 10cm (High), 1: 25cm (Med), 2: 50cm (Low)
    this.distances = [
      { label: 'ใกล้ (10 cm)', factor: 1.35, lampX: -0.42 },
      { label: 'ปานกลาง (25 cm)', factor: 1.0, lampX: -0.58 },
      { label: 'ไกล (50 cm)', factor: 0.55, lampX: -0.78 }
    ];

    this.accumulatedGas = 0.2; // mL of O2 gas (0.0 to 3.0)
    this.bubbleTimer = 0;
    this.timeScale = 1;
    this.flare = 0;
    this.totalBubblesCount = 0;
    this.bubbles = [];

    this.interactiveObjects = [];
    this.isPlaced = true;

    this.initStation();
  }

  setPlaced(placed) {
    this.isPlaced = placed;
    this.group.visible = placed;
    if (this.spotLight) {
      this.spotLight.intensity = (placed && this.lampOn) ? 1.8 : 0;
    }
  }

  initStation() {
    // 1. Waterproof Lab Tray Stand
    put(this.group, rbox(2.1, 0.022, 0.92, 0.01), mat(0x2c3a4d, 0.45, 0.25), 0, 0.011, 0);
    [-1, 1].forEach(side => {
      put(this.group, rbox(2.1, 0.016, 0.018, 0.007), chrome(), 0, 0.028, side * 0.451);
      put(this.group, rbox(0.018, 0.016, 0.92, 0.007), chrome(), side * 1.041, 0.028, 0);
    });

    // 2. Glass Beaker with Funnel, Live Hydrilla & Collection Tube
    this.createApparatus();

    // 3. Adjustable Lab Desk Lamp
    this.createLamp();

    // 4. Glowing Wooden Splint (Gas Identification Test)
    this.createSplintTester();

    // 5. Digital Lab Monitor Screen
    this.createMonitor();

    this.appGroup.children.filter(c => c.userData.isPlant).forEach(plant => compact(plant));
    compact(this.appGroup, [this.gasPocket, ...this.bubbles]);
    compact(this.lampGroup, [this.beam, this.filterDisc, this.lampSwitch]);
    compact(this.group, [this.appGroup, this.lampGroup, this.splintGroup]);
  }

  createApparatus() {
    this.appGroup = new THREE.Group();
    this.appGroup.position.set(0, 0.03, 0);

    // Graduated beaker filled with NaHCO3 solution
    const beaker = beakerModel(0.18, 0.37, { liquid: 0x38bdf8, fill: 0.86, opacity: 0.28 });
    this.waterMat = beaker.userData.liquid.material;
    beaker.userData = { isBeakerApp: true, name: 'บีกเกอร์สารละลาย 0.5% NaHCO3 (คาร์บอนไดออกไซด์สำหรับพืช)' };
    this.interactiveObjects.push(beaker);
    this.appGroup.add(beaker);
    const glass = glassMat(0xf0fbff, 0.3);

    // Inverted funnel over the plant, resting on three glass feet
    put(this.appGroup, lathe([[0.14, 0.022], [0.138, 0.032], [0.05, 0.12], [0.015, 0.145], [0.014, 0.24]], 36), glass);
    for (let i = 0; i < 3; i++) {
      const a = (i / 3) * Math.PI * 2;
      put(this.appGroup, sphere(0.011, 10, 8), glass, Math.cos(a) * 0.132, 0.018, Math.sin(a) * 0.132);
    }

    // Live Hydrilla Verticillata Plant sprigs inside the funnel
    const plantGroup = new THREE.Group();
    plantGroup.position.set(0, 0.04, 0);

    const stemMat = new THREE.MeshStandardMaterial({ color: 0x15803d, roughness: 0.5 });
    const leafMat = new THREE.MeshStandardMaterial({ color: 0x22c55e, roughness: 0.4, side: THREE.DoubleSide });

    // Three curved sprigs with whorls of pointed leaves
    const leafShape = new THREE.Shape();
    leafShape.moveTo(0, 0);
    leafShape.quadraticCurveTo(0.012, 0.007, 0.032, 0);
    leafShape.quadraticCurveTo(0.012, -0.007, 0, 0);
    const leafGeo = new THREE.ShapeGeometry(leafShape, 6);
    [[0, 0, 0.14], [0.045, 0.02, 0.1], [-0.04, -0.025, 0.09]].forEach(([x, z, len], n) => {
      const curve = new THREE.CatmullRomCurve3([
        new THREE.Vector3(x, 0, z), new THREE.Vector3(x * 0.7 + 0.008, len * 0.5, z * 0.6), new THREE.Vector3(x * 0.4, len, z * 0.3)
      ]);
      put(plantGroup, new THREE.TubeGeometry(curve, 16, 0.0045, 8), stemMat);
      for (let i = 1; i <= 8; i++) {
        const point = curve.getPoint(i / 8);
        for (let a = 0; a < 5; a++) {
          const holder = new THREE.Group();
          holder.position.copy(point);
          holder.rotation.y = (a / 5) * Math.PI * 2 + i * 0.6 + n;
          put(holder, leafGeo, leafMat).rotation.set(-Math.PI / 2 + 0.3, -0.45, 0);
          plantGroup.add(holder);
        }
      }
    });
    put(this.appGroup, lathe([[0.0001, 0], [0.075, 0.002], [0.06, 0.022], [0.0001, 0.03]], 24), mat(0x8c7a62, 0.95), 0, 0.012, 0);

    plantGroup.userData = { isPlant: true, name: 'สาหร่ายหางกระรอก (Hydrilla Verticillata) พืชสังเคราะห์ด้วยแสง' };
    this.interactiveObjects.push(plantGroup);
    this.appGroup.add(plantGroup);

    // Inverted Test Tube over the funnel stem (Collects O2 gas)
    const tubeGeo = lathe([[0.021, 0], [0.021, 0.2], [0.017, 0.214], [0.008, 0.222], [0.0001, 0.224]], 24);
    tubeGeo.translate(0, -0.11, 0);
    const tube = new THREE.Mesh(tubeGeo, glass);
    tube.position.set(0, 0.3, 0);
    tube.userData = { isTestTube: true, name: 'หลอดทดลองดักเก็บก๊าซออกซิเจน (O2) - คลิกเพื่อทดสอบก๊าซ' };
    this.interactiveObjects.push(tube);
    this.appGroup.add(tube);

    // Gas pocket mesh in top of tube
    this.gasPocket = new THREE.Mesh(
      new THREE.CylinderGeometry(0.018, 0.018, 0.05, 16),
      new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.25 })
    );
    this.gasPocket.position.set(0, 0.38, 0);
    this.appGroup.add(this.gasPocket);

    // Pre-create Oxygen Bubble Mesh Pool
    const bubbleGeo = new THREE.SphereGeometry(0.006, 8, 8);
    const bubbleMat = new THREE.MeshPhysicalMaterial({
      color: 0xffffff,
      transparent: true,
      opacity: 0.8,
      roughness: 0.1
    });

    for (let b = 0; b < 25; b++) {
      const bubble = new THREE.Mesh(bubbleGeo, bubbleMat);
      bubble.visible = false;
      this.appGroup.add(bubble);
      this.bubbles.push(bubble);
    }

    this.group.add(this.appGroup);
  }

  createLamp() {
    this.lampGroup = new THREE.Group();
    this.updateLampPosition();

    put(this.lampGroup, lathe([[0.0001, 0], [0.105, 0], [0.1, 0.018], [0.07, 0.032], [0.02, 0.038], [0.0001, 0.038]], 36), darkSteel());

    this.lampSwitch = put(this.lampGroup, rbox(0.034, 0.018, 0.024, 0.007), ownMat(0x22c55e, 0.4), 0, 0.038, 0.066);
    this.lampSwitch.userData = { isLampSwitch: true, name: 'สวิตช์ไฟตะเกียง (คลิกเพื่อเปิด/ปิดไฟ)' };
    this.interactiveObjects.push(this.lampSwitch);

    // Jointed gooseneck with ribbed segments
    const neck = new THREE.CatmullRomCurve3([
      new THREE.Vector3(0, 0.03, 0), new THREE.Vector3(-0.04, 0.16, 0), new THREE.Vector3(-0.045, 0.28, 0), new THREE.Vector3(-0.01, 0.345, 0)
    ]);
    put(this.lampGroup, new THREE.TubeGeometry(neck, 32, 0.009, 12), chrome());
    for (let i = 2; i < 22; i++) {
      const u = i / 23;
      const ring = put(this.lampGroup, new THREE.TorusGeometry(0.0105, 0.0026, 8, 18), steel());
      ring.position.copy(neck.getPointAt(u));
      ring.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), neck.getTangentAt(u));
    }

    const headGroup = new THREE.Group();
    headGroup.position.set(0, 0.34, 0);
    headGroup.rotation.z = -Math.PI / 4; // Angle toward apparatus

    const shadeMat = ownMat(0x14532d, 0.3, 0.6);
    shadeMat.side = THREE.DoubleSide;
    put(headGroup, lathe([[0.0001, -0.085], [0.028, -0.082], [0.035, -0.04], [0.07, 0.02], [0.082, 0.068]], 36), shadeMat);
    put(headGroup, new THREE.TorusGeometry(0.082, 0.005, 10, 40), chrome(), 0, 0.068, 0).rotation.x = Math.PI / 2;
    put(headGroup, sphere(0.03, 20, 16), new THREE.MeshBasicMaterial({ color: 0xfff6d8 }), 0, 0.025, 0);

    // Colored Filter Disc on front of shade
    this.filterDiscMat = new THREE.MeshBasicMaterial({
      color: this.filters[this.filterIndex].color,
      transparent: true,
      opacity: 0.8
    });
    this.filterDisc = new THREE.Mesh(new THREE.CircleGeometry(0.075, 24), this.filterDiscMat);
    this.filterDisc.position.y = 0.07;
    this.filterDisc.rotation.x = Math.PI / 2;
    this.filterDisc.userData = { isFilterDisc: true, name: 'แผ่นกรองแสงสี (คลิกเพื่อเปลี่ยน ขาว/แดง/น้ำเงิน/เขียว)' };
    this.interactiveObjects.push(this.filterDisc);
    headGroup.add(this.filterDisc);

    // Light Source (PointLight illuminates apparatus cleanly without target binding issues)
    this.spotLight = new THREE.PointLight(this.filters[this.filterIndex].lightHex, 1.8, 3.0);
    this.spotLight.position.set(0, 0.05, 0);
    headGroup.add(this.spotLight);

    // Light Beam Cone Effect
    this.beamMat = new THREE.MeshBasicMaterial({
      color: this.filters[this.filterIndex].color,
      transparent: true,
      opacity: 0.07,
      side: THREE.DoubleSide,
      depthWrite: false
    });
    this.beam = new THREE.Mesh(new THREE.ConeGeometry(0.22, 0.6, 20, 1, true), this.beamMat);
    this.beam.position.y = 0.35;
    this.beam.rotation.x = Math.PI;
    headGroup.add(this.beam);

    this.lampGroup.add(headGroup);

    // Distance Toggle Stand Peg
    const distPeg = new THREE.Mesh(
      rbox(0.12, 0.03, 0.05, 0.012),
      new THREE.MeshStandardMaterial({ color: 0x0284c7 })
    );
    distPeg.position.set(0, 0.02, -0.09);
    distPeg.userData = { isDistanceToggle: true, name: 'ปรับระยะห่างหลอดไฟ (คลิกเพื่อเปลี่ยน ใกล้ 10cm / กลาง 25cm / ไกล 50cm)' };
    this.interactiveObjects.push(distPeg);
    this.lampGroup.add(distPeg);

    this.group.add(this.lampGroup);
  }

  updateLampPosition() {
    const d = this.distances[this.distanceIndex];
    this.lampGroup.position.set(d.lampX, 0.03, 0);
  }

  createSplintTester() {
    const rack = tubeRack(0.2, 0x8a5a2b);
    rack.position.set(0.48, 0.02, -0.2);
    this.group.add(rack);
    for (let i = 0; i < 4; i++) {
      put(this.group, cylinder(0.003, 0.003, 0.17, 8), mat(0xd9b27c, 0.8), 0.43 + i * 0.033, 0.13, -0.23);
    }

    // Glowing Wood Splint
    this.splintGroup = new THREE.Group();
    this.splintGroup.position.set(0.48, 0.09, -0.15);

    const stick = new THREE.Mesh(
      new THREE.CylinderGeometry(0.003, 0.003, 0.22, 8),
      new THREE.MeshStandardMaterial({ color: 0xd97706, roughness: 0.7 })
    );
    stick.rotation.z = Math.PI / 4;
    this.splintGroup.add(stick);

    // Glowing Ember Tip
    this.emberMat = new THREE.MeshBasicMaterial({ color: 0xff3b30 });
    this.emberTip = new THREE.Mesh(new THREE.SphereGeometry(0.006, 8, 8), this.emberMat);
    this.emberTip.position.set(-0.08, 0.08, 0);
    this.splintGroup.add(this.emberTip);

    // Flame (hidden initially)
    this.flameMat = new THREE.MeshBasicMaterial({ color: 0xffa500, transparent: true, opacity: 0.9 });
    this.flame = new THREE.Mesh(lathe([[0.0001, -0.035], [0.022, -0.018], [0.018, 0.008], [0.006, 0.034], [0.0001, 0.05]], 16), this.flameMat);
    this.flame.position.set(-0.08, 0.11, 0);
    this.flame.visible = false;
    this.splintGroup.add(this.flame);

    stick.userData = { isSplint: true, name: 'ธูป/ก้านไม้ขีดติดไฟคุ (คลิกเพื่อทดสอบก๊าซออกซิเจน O2 ในหลอด)' };
    this.interactiveObjects.push(stick);

    this.group.add(this.splintGroup);
  }

  createMonitor() {
    this.infoCanvas = document.createElement('canvas');
    this.infoCanvas.width = 1024;
    this.infoCanvas.height = 512;
    this.infoCtx = this.infoCanvas.getContext('2d');
    this.infoTex = new THREE.CanvasTexture(this.infoCanvas);
    this.infoTex.colorSpace = THREE.SRGBColorSpace;
    this.infoTex.anisotropy = 8;

    const screenMat = new THREE.MeshBasicMaterial({ map: this.infoTex, toneMapped: false, color: 0xe8ebef });
    const screen = new THREE.Mesh(new THREE.PlaneGeometry(1.0, 0.5), screenMat);
    screen.position.set(0.62, 0.45, -0.34);
    screen.rotation.y = -Math.PI / 8;
    this.group.add(screen);

    // Bezel, neck and foot
    const bezel = put(this.group, rbox(1.04, 0.54, 0.035, 0.014), mat(0x10151d, 0.35, 0.3), 0.627, 0.45, -0.357);
    bezel.rotation.y = -Math.PI / 8;
    put(this.group, rbox(0.06, 0.2, 0.025, 0.01), darkSteel(), 0.64, 0.14, -0.39).rotation.y = -Math.PI / 8;
    put(this.group, rbox(0.26, 0.016, 0.16, 0.007), darkSteel(), 0.64, 0.034, -0.39).rotation.y = -Math.PI / 8;

    this.updateMonitor();
  }

  getCurrentRate() {
    if (!this.lampOn) return 0;
    const curFilter = this.filters[this.filterIndex];
    const curDist = this.distances[this.distanceIndex];
    return Math.round(curFilter.rate * curDist.factor);
  }

  cycleFilter() {
    this.filterIndex = (this.filterIndex + 1) % this.filters.length;
    const f = this.filters[this.filterIndex];
    sound.playClick();

    this.filterDiscMat.color.setHex(f.color);
    this.spotLight.color.setHex(f.lightHex);
    this.beamMat.color.setHex(f.color);

    this.updateMonitor();
  }

  cycleDistance() {
    this.distanceIndex = (this.distanceIndex + 1) % this.distances.length;
    sound.playMechanicalKnob();
    this.updateLampPosition();
    this.updateMonitor();
  }

  toggleLamp() {
    this.lampOn = !this.lampOn;
    sound.playClick();
    this.spotLight.intensity = this.lampOn ? 1.8 : 0;
    this.beam.visible = this.lampOn;
    this.lampSwitch.material.color.setHex(this.lampOn ? 0x22c55e : 0xef4444);
    this.updateMonitor();
  }

  testGasWithSplint() {
    // The flame grows with the amount of oxygen collected
    sound.playFlameFlare();
    const strength = Math.min(1, this.accumulatedGas / 1.2);
    this.flare = 2;
    this.flareStrength = 0.6 + strength * 1.6;
    this.flame.visible = true;
    this.emberMat.color.setHex(0xffff00);
    if (!this.flameLight) {
      this.flameLight = new THREE.PointLight(0xff9a3c, 0, 1.6);
      this.flame.parent.add(this.flameLight);
      this.flameLight.position.copy(this.flame.position);
    }
    const at = this.flame.getWorldPosition(new THREE.Vector3());
    fx.burst(at, 0xffc14d, Math.round(10 + strength * 40), 0.35, 0.5);
    at.y += 0.16;
    fx.label(at, strength > 0.5 ? 'ไฟลุกสว่าง! มี O₂ มาก' : 'ไฟลุกเบา ๆ O₂ ยังน้อย', strength > 0.5 ? '#c2410c' : '#64748b');

    this.accumulatedGas = 0.1;
    this.gasPocket.scale.set(1, 0.56, 1);
    this.updateMonitor();
  }

  updateMonitor() {
    const ctx = this.infoCtx;
    const { width: w, height: h } = this.infoCanvas;
    const f = this.filters[this.filterIndex];
    const accent = { white: '#475569', red: '#b91c1c', blue: '#1d4ed8', green: '#15803d' }[f.id];
    panelBase(ctx, w, h, accent, 'อัตราการสังเคราะห์ด้วยแสง');

    text(ctx, `${f.name} · ระยะ${this.distances[this.distanceIndex].label}`, 32, 138, 32, '#132033', true);
    card(ctx, 32, 162, 470, 180);
    text(ctx, String(this.getCurrentRate()), 60, 290, 130, accent, true);
    text(ctx, 'ฟอง/นาที', 300, 290, 34, '#5b687c');
    card(ctx, 522, 162, 470, 180);
    text(ctx, 'ออกซิเจนที่เก็บได้', 548, 214, 30, '#5b687c');
    text(ctx, `${this.accumulatedGas.toFixed(2)} mL`, 548, 305, 72, '#132033', true);
    text(ctx, f.desc, 32, 400, 28);
    text(ctx, this.lampOn ? '6CO₂ + 12H₂O → C₆H₁₂O₆ + 6H₂O + 6O₂' : 'โคมไฟปิดอยู่', 32, 462, 30, '#5b687c');
    this.infoTex.needsUpdate = true;
  }

  update(time, delta = 0.016) {
    if (!this.isPlaced) return;
    if (this.flare > 0) {
      this.flare -= delta;
      const flicker = this.flareStrength * (0.85 + Math.sin(time * 31) * 0.1 + Math.random() * 0.1);
      const fade = Math.min(1, this.flare * 2);
      this.flame.scale.set(flicker * fade, flicker * fade * (1 + Math.sin(time * 19) * 0.15), flicker * fade);
      this.flameLight.intensity = flicker * fade;
      if (this.flare <= 0) {
        this.flame.visible = false;
        this.flameLight.intensity = 0;
        this.emberMat.color.setHex(0xff3b30);
      }
    }

    const rate = this.getCurrentRate();
    if (rate > 0) {
      const interval = 60 / (rate * this.timeScale);
      this.bubbleTimer += delta;

      if (this.bubbleTimer >= interval) {
        this.bubbleTimer = 0;
        this.spawnBubble();
        this.totalBubblesCount++;
        this.accumulatedGas = Math.min(2.5, this.accumulatedGas + 0.02);
        if (Math.random() < 0.2) sound.playBubble();
        const gasScale = 0.5 + (this.accumulatedGas / 2.5) * 1.5;
        this.gasPocket.scale.set(1, gasScale, 1);

        // Refresh monitor text gently (~1 Hz) so O2 counter stays accurate without hurting FPS
        if (!this.lastMonitorSync || time - this.lastMonitorSync >= 1.0) {
          this.lastMonitorSync = time;
          this.updateMonitor();
        }
      }
    }

    // Steady, calm bubble rise (framerate-independent for VR 80/90Hz & Desktop 60Hz)
    const riseStep = 0.14 * delta;
    for (let i = 0; i < this.bubbles.length; i++) {
      const b = this.bubbles[i];
      if (b.visible) {
        b.position.y += riseStep;
        b.position.x += Math.sin(time * 7 + i * 1.7) * delta * 0.012;
        b.scale.setScalar(0.7 + (b.position.y - 0.14) * 3);
        if (b.position.y > 0.36) {
          b.visible = false;
        }
      }
    }
  }

  spawnBubble() {
    const inactive = this.bubbles.find(b => !b.visible);
    if (inactive) {
      inactive.position.set((Math.random() - 0.5) * 0.012, 0.14, (Math.random() - 0.5) * 0.012);
      inactive.visible = true;
    }
  }

  handleClick(obj) {
    const data = obj.userData;
    if (data.isFilterDisc) {
      this.cycleFilter();
      return true;
    }
    if (data.isDistanceToggle) {
      this.cycleDistance();
      return true;
    }
    if (data.isLampSwitch) {
      this.toggleLamp();
      return true;
    }
    if (data.isSplint || data.isTestTube) {
      this.testGasWithSplint();
      return true;
    }
    if (data.isPlant || data.isBeakerApp) {
      this.cycleFilter();
      return true;
    }
    return false;
  }
}
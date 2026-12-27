import * as THREE from 'three';
import { compact } from './models/compact.js';
import { sound } from './audio.js';
import { fx } from './effects.js';
import { panelBase, text, card } from './panelKit.js';
import { mat, chrome, darkSteel, put, rbox, cylinder, sphere, lathe } from './models/kit.js';
import { testTube, tubeRack, dropperBottle } from './models/vessels.js';

export class BloodTypingStation {
  constructor(scene, basePosition = new THREE.Vector3(2.2, 0.81, 1.8)) {
    this.scene = scene;
    this.basePosition = basePosition;
    this.group = new THREE.Group();
    this.group.position.copy(basePosition);
    this.scene.add(this.group);

    // Patient blood samples
    this.samples = [
      { id: 'sample1', name: 'ตัวอย่าง 1: นายสมชาย', type: 'A+', agA: true, agB: false, agRh: true, antigens: 'Antigen A, Rh', antibodies: 'Anti-B', giveTo: 'A+, AB+', getFrom: 'A+, A-, O+, O-' },
      { id: 'sample2', name: 'ตัวอย่าง 2: น.ส.มาลี', type: 'B-', agA: false, agB: true, agRh: false, antigens: 'Antigen B', antibodies: 'Anti-A, Anti-Rh (เมื่อถูกกระตุ้น)', giveTo: 'B+, B-, AB+, AB-', getFrom: 'B-, O-' },
      { id: 'sample3', name: 'ตัวอย่าง 3: นายอนันต์', type: 'AB+', agA: true, agB: true, agRh: true, antigens: 'Antigen A, B, Rh', antibodies: 'ไม่มี (Universal Recipient)', giveTo: 'AB+ เท่านั้น', getFrom: 'ทุกหมู่เลือด (A, B, AB, O ทั้ง + และ -)' },
      { id: 'sample4', name: 'ตัวอย่าง 4: ด.ญ.กานดา', type: 'O-', agA: false, agB: false, agRh: false, antigens: 'ไม่มี (Universal Donor)', antibodies: 'Anti-A, Anti-B', giveTo: 'ทุกหมู่เลือด (ผู้ให้สากล)', getFrom: 'O- เท่านั้น' }
    ];

    this.currentSampleIndex = 0;
    this.plateState = {
      bloodAdded: false,
      antiAAdded: false,
      antiBAdded: false,
      antiRhAdded: false
    };

    this.interactiveObjects = [];
    this.isPlaced = true;
    this.guessMode = false; // desktop asks for a diagnosis before revealing it
    this.guess = null;
    this.score = { right: 0, total: 0 };
    this.bottles = {};
    this.vials = [];
    this.generation = 0; // cancels drops still in the air after a reset

    this.initStation();
  }

  setPlaced(placed) {
    this.isPlaced = placed;
    this.group.visible = placed;
  }

  initStation() {
    // 1. Waterproof Lab Tray Stand
    put(this.group, rbox(2.1, 0.022, 0.92, 0.01), mat(0x2c3a4d, 0.45, 0.25), 0, 0.011, 0);
    [-1, 1].forEach(side => {
      put(this.group, rbox(2.1, 0.016, 0.018, 0.007), chrome(), 0, 0.028, side * 0.451);
      put(this.group, rbox(0.018, 0.016, 0.92, 0.007), chrome(), side * 1.041, 0.028, 0);
    });

    // 2. White Porcelain 3-Well Reaction Plate
    this.createWellPlate();

    // 3. Patient Blood Sample Vials (Rack on left)
    this.createSampleRack();

    // 4. Anti-Sera Dropper Bottles (Rack on right)
    this.createAntiSeraBottles();

    // 5. Clinical Analysis Monitor Screen
    this.createMonitor();

    compact(this.group);
  }

  createWellPlate() {
    this.plateGroup = new THREE.Group();
    this.plateGroup.position.set(0, 0.035, -0.05);

    // Porcelain Plate Base
    const plateGeo = rbox(0.85, 0.025, 0.38, 0.012, 3);
    const plateMat = new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.2, metalness: 0.1 });
    const plate = new THREE.Mesh(plateGeo, plateMat);
    this.plateGroup.add(plate);

    // 3 Wells: A (left), B (center), Rh (right)
    this.wells = [
      { id: 'wellA', label: 'หลุม A (Anti-A)', x: -0.26 },
      { id: 'wellB', label: 'หลุม B (Anti-B)', x: 0.0 },
      { id: 'wellRh', label: 'หลุม Rh (Anti-D)', x: 0.26 }
    ];

    this.wellMeshes = {};

    this.wells.forEach(w => {
      // Raised porcelain rim around each well
      const rim = put(this.plateGroup, new THREE.TorusGeometry(0.096, 0.008, 12, 40), mat(0xf4f7fa, 0.18, 0.1), w.x, 0.014, 0);
      rim.rotation.x = -Math.PI / 2;

      // Well Liquid Mesh
      const liqMat = new THREE.MeshStandardMaterial({
        color: 0xffffff,
        roughness: 0.2,
        transparent: true,
        opacity: 0.15
      });
      const liquid = new THREE.Mesh(new THREE.CircleGeometry(0.09, 32), liqMat);
      liquid.rotation.x = -Math.PI / 2;
      liquid.position.set(w.x, 0.0155, 0);
      this.plateGroup.add(liquid);

      // Red-cell clumps: scattered when fresh, gathering when they agglutinate
      const clumps = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(0.0065, 1), mat(0x6e0f12, 0.35), 46);
      const seeds = Array.from({ length: clumps.count }, (_, i) => {
        const hub = (i % 6) * 1.047 + 0.4;
        const at = (r, a) => [Math.cos(a) * r, Math.sin(a) * r];
        return {
          from: at(Math.sqrt(Math.random()) * 0.072, Math.random() * Math.PI * 2),
          to: at(0.045, hub).map(v => v + (Math.random() - 0.5) * 0.022),
          size: 0.5 + Math.random() * 1.1
        };
      });
      clumps.position.set(w.x, 0.017, 0);
      clumps.visible = false;
      clumps.raycast = () => {};
      this.plateGroup.add(clumps);

      // Label below well
      const canvas = document.createElement('canvas');
      canvas.width = 256;
      canvas.height = 64;
      const ctx = canvas.getContext('2d');
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, 256, 64);
      ctx.fillStyle = '#0f172a';
      ctx.font = 'bold 26px sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(w.label.split(' ')[1], 128, 42);

      const tex = new THREE.CanvasTexture(canvas);
      const label = new THREE.Mesh(new THREE.PlaneGeometry(0.16, 0.04), new THREE.MeshBasicMaterial({ map: tex }));
      label.rotation.x = -Math.PI / 2;
      label.position.set(w.x, 0.014, 0.13);
      this.plateGroup.add(label);

      this.wellMeshes[w.id] = { liquid, liqMat, clumps, seeds, x: w.x, progress: 0, reacting: false };
    });

    // Reset Well Plate Button on plate
    const resetBtn = new THREE.Mesh(
      new THREE.BoxGeometry(0.24, 0.02, 0.05),
      new THREE.MeshStandardMaterial({ color: 0x0284c7 })
    );
    resetBtn.position.set(0, 0.018, -0.14);
    resetBtn.userData = { isResetPlate: true, name: 'ล้างถาดหลุมตรวจ (Reset Plate เพื่อตรวจคนใหม่)' };
    this.interactiveObjects.push(resetBtn);
    this.plateGroup.add(resetBtn);

    plate.userData = { isWellPlate: true, name: 'ถาดหลุมทดสอบหมู่เลือด (Porcelain Reaction Plate)' };
    this.interactiveObjects.push(plate);

    this.group.add(this.plateGroup);
  }

  createSampleRack() {
    const rackGroup = new THREE.Group();
    rackGroup.position.set(-0.65, 0.03, -0.05);

    rackGroup.add(tubeRack(0.42, 0x8a5a2b));
    [-0.14, -0.045, 0.045, 0.14].forEach((vx, idx) => {
      const vial = testTube(0xa01b1b, [0x7c3aed, 0xef4444, 0x2563eb, 0x16a34a][idx], 0.12, 0.019);
      vial.position.set(vx, 0.02, -0.03);
      vial.userData = { isBloodSample: true, sampleIndex: idx, name: `${this.samples[idx].name} (คลิกเพื่อหยดเลือดลงถาด)` };
      this.interactiveObjects.push(vial);
      this.vials.push({ mesh: vial, home: vial.position.clone() });
      rackGroup.add(vial);
      const tag = put(rackGroup, rbox(0.04, 0.022, 0.004, 0.0015), mat(0xfbfaf5, 0.8), vx, 0.012, 0.066);
      for (let i = 0; i <= idx; i++) put(tag, sphere(0.0028, 8, 6), mat(0x0f172a, 0.6), (i - idx / 2) * 0.008, 0, 0.003);
    });

    this.group.add(rackGroup);
  }

  createAntiSeraBottles() {
    const seraGroup = new THREE.Group();
    seraGroup.position.set(0.65, 0.03, -0.05);

    put(seraGroup, rbox(0.42, 0.022, 0.13, 0.008), mat(0x334155, 0.4, 0.3), 0, 0.011, 0);
    const sera = [
      { id: 'antiA', name: 'ขวด Anti-A (เซรั่มสีน้ำเงิน)', color: 0x2563eb, label: 'Anti-A', x: -0.13 },
      { id: 'antiB', name: 'ขวด Anti-B (เซรั่มสีเหลือง)', color: 0xeab308, label: 'Anti-B', x: 0.0 },
      { id: 'antiRh', name: 'ขวด Anti-Rh / Anti-D (เซรั่มใส)', color: 0xcbd8e6, label: 'Anti-D', x: 0.13 }
    ];
    sera.forEach(serum => {
      const bottle = dropperBottle(serum.color, serum.label);
      bottle.position.set(serum.x, 0.022, 0);
      bottle.userData = { isAntiSerum: true, serumType: serum.id, name: `${serum.name} (คลิกเพื่อหยดลงหลุม)` };
      this.interactiveObjects.push(bottle);
      this.bottles[serum.id] = { mesh: bottle, color: serum.color, home: bottle.position.clone() };
      seraGroup.add(bottle);
    });

    this.group.add(seraGroup);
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
    screen.position.set(0, 0.48, -0.318);
    this.group.add(screen);

    // Frame (positioned cleanly behind screen to eliminate z-fighting)
    const frame = new THREE.Mesh(
      rbox(1.04, 0.54, 0.04, 0.015),
      new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.3 })
    );
    frame.position.set(0, 0.48, -0.348);
    this.group.add(frame);
    [-0.36, 0.36].forEach(x => put(this.group, cylinder(0.014, 0.014, 0.22, 14), chrome(), x, 0.13, -0.35));

    this.updateMonitor();
  }

  /** Vials and bottles can be carried to the plate by hand. */
  get grabbables() {
    if (this.hands) return this.hands;
    const carry = (mesh, height, p) => {
      const local = mesh.parent.worldToLocal(this.group.localToWorld(new THREE.Vector3(p.x, height, p.z)));
      mesh.position.copy(local);
    };
    const where = mesh => this.group.worldToLocal(mesh.getWorldPosition(new THREE.Vector3()));
    const say = (text, mesh) => fx.label(mesh.getWorldPosition(new THREE.Vector3()).add(new THREE.Vector3(0, 0.22, 0)), text, '#b45309', 0.5);
    const overPlate = at => Math.abs(at.x) < 0.45 && Math.abs(at.z + 0.05) < 0.24;

    this.hands = this.vials.map((v, i) => ({
      object: v.mesh,
      height: 0.22,
      move: p => carry(v.mesh, 0.2, p),
      end: () => {
        const drop = overPlate(where(v.mesh));
        v.mesh.position.copy(v.home);
        if (drop) this.addBloodSample(i);
      },
      tap: () => say('ลากหลอดเลือดไปที่ถาด', v.mesh)
    }));
    Object.entries(this.bottles).forEach(([type, b]) => {
      const x = this.wells[['antiA', 'antiB', 'antiRh'].indexOf(type)].x;
      this.hands.push({
        object: b.mesh,
        height: 0.22,
        enabled: () => !this.plateState[type + 'Added'],
        move: p => carry(b.mesh, 0.16, p),
        end: () => {
          const at = where(b.mesh);
          const right = overPlate(at) && Math.abs(at.x - x) < 0.13;
          if (right && this.plateState.bloodAdded) return this.addSerum(type);
          if (overPlate(at)) say(this.plateState.bloodAdded ? 'หยดผิดหลุม' : 'หยดเลือดลงถาดก่อน', b.mesh);
          b.mesh.position.copy(b.home);
        },
        tap: () => say('ลากขวดไปเหนือหลุมของมัน', b.mesh)
      });
    });
    return this.hands;
  }

  wellWorld(id, height = 0.02) {
    return this.plateGroup.localToWorld(new THREE.Vector3(this.wellMeshes[id].x, height, 0));
  }

  clearWells(color, opacity) {
    this.generation++;
    this.guess = null;
    Object.values(this.wellMeshes).forEach(w => {
      w.liqMat.color.setHex(color);
      w.liqMat.opacity = opacity;
      w.clumps.visible = false;
      w.reacting = false;
      w.progress = 0;
    });
  }

  addBloodSample(sampleIdx) {
    this.currentSampleIndex = sampleIdx;
    this.plateState = { bloodAdded: true, antiAAdded: false, antiBAdded: false, antiRhAdded: false };
    this.clearWells(0xffffff, 0.15);
    const generation = this.generation;
    this.wells.forEach((well, i) => fx.delay(i * 0.14, () => {
      if (generation !== this.generation) return;
      fx.drop(this.wellWorld(well.id, 0.24), this.wellWorld(well.id), 0x9f1216, () => {
        if (generation !== this.generation) return;
        const w = this.wellMeshes[well.id];
        w.liqMat.color.setHex(0xa8141a);
        w.liqMat.opacity = 0.9;
        sound.playLiquidDrop();
      });
    }));
    this.updateMonitor();
  }

  /** A new patient with a random blood type, for practice without memorising. */
  addMystery() {
    const [agA, agB, agRh] = [0, 0, 0].map(() => Math.random() < 0.5);
    const abo = agA && agB ? 'AB' : agA ? 'A' : agB ? 'B' : 'O';
    const type = abo + (agRh ? '+' : '-');
    const donors = { O: ['O'], A: ['A', 'O'], B: ['B', 'O'], AB: ['AB', 'A', 'B', 'O'] };
    const takers = { O: ['O', 'A', 'B', 'AB'], A: ['A', 'AB'], B: ['B', 'AB'], AB: ['AB'] };
    const list = (groups, rh) => groups.flatMap(g => rh.map(r => g + r)).join(', ');
    this.samples[4] = {
      id: 'mystery', name: 'ผู้ป่วยปริศนา', type, agA, agB, agRh,
      antigens: [agA && 'A', agB && 'B', agRh && 'Rh'].filter(Boolean).join(', ') || 'ไม่มี',
      antibodies: [!agA && 'Anti-A', !agB && 'Anti-B'].filter(Boolean).join(', ') || 'ไม่มี',
      giveTo: list(takers[abo], agRh ? ['+'] : ['+', '-']),
      getFrom: list(donors[abo], agRh ? ['+', '-'] : ['-'])
    };
    this.addBloodSample(4);
  }

  addSerum(serumType) {
    const flag = serumType + 'Added';
    if (!this.plateState.bloodAdded || this.plateState[flag]) {
      sound.playClick();
      return;
    }
    this.plateState[flag] = true;

    const wellId = { antiA: 'wellA', antiB: 'wellB', antiRh: 'wellRh' }[serumType];
    const antigen = { antiA: 'agA', antiB: 'agB', antiRh: 'agRh' }[serumType];
    const positive = this.samples[this.currentSampleIndex][antigen];
    const bottle = this.bottles[serumType];
    const generation = this.generation;
    const over = bottle.mesh.parent.worldToLocal(this.wellWorld(wellId, 0.16));
    over.x += 0.07;

    // The bottle flies over the well, tips, drips and returns
    let dripped = false;
    const from = bottle.mesh.position.clone();
    fx.animate(null, 1.1, t => {
      const k = Math.min(1, Math.min(t, 1 - t) / 0.3);
      const ease = k * k * (3 - 2 * k);
      bottle.mesh.position.lerpVectors(t < 0.5 ? from : bottle.home, over, t < 0.3 ? t / 0.3 : ease);
      bottle.mesh.rotation.z = ease * 2.2;
      if (!dripped && t > 0.4) {
        dripped = true;
        fx.drop(this.wellWorld(wellId, 0.15), this.wellWorld(wellId), bottle.color, () => {
          if (generation !== this.generation) return;
          this.wellMeshes[wellId].reacting = positive;
          this.wellMeshes[wellId].clumps.visible = true;
          sound.playStir();
          fx.delay(1.6, () => {
            if (generation !== this.generation) return;
            fx.label(this.wellWorld(wellId, 0.14), positive ? 'ตกตะกอน (+)' : 'ไม่ตกตะกอน (−)', positive ? '#b91c1c' : '#475569');
            this.updateMonitor();
          });
        });
      }
    });
    sound.playClick();
    this.updateMonitor();
  }

  submitGuess(type) {
    this.guess = type;
    const right = type === this.samples[this.currentSampleIndex].type;
    this.score.total++;
    if (right) {
      this.score.right++;
      sound.playAtpSparkle();
      fx.burst(this.wellWorld('wellB', 0.08), 0x10b981, 40);
    } else {
      sound.playMechanicalKnob();
    }
    this.updateMonitor();
  }

  resetPlate() {
    this.plateState = { bloodAdded: false, antiAAdded: false, antiBAdded: false, antiRhAdded: false };
    sound.playClick();
    this.clearWells(0xffffff, 0.15);
    this.updateMonitor();
  }

  updateMonitor() {
    const ctx = this.infoCtx;
    const { width: w, height: h } = this.infoCanvas;
    const s = this.samples[this.currentSampleIndex];
    const p = this.plateState;
    panelBase(ctx, w, h, '#a3242b', 'ตรวจหมู่เลือด ABO และ Rh');

    if (!p.bloodAdded) {
      text(ctx, '1. คลิกหลอดเลือดทางซ้าย', 40, 190, 42, '#132033', true);
      text(ctx, '2. คลิกขวดเซรั่มทางขวาให้ครบ 3 ขวด', 40, 270, 42, '#132033', true);
      text(ctx, 'ตกตะกอน แปลว่าเม็ดเลือดมีแอนติเจนชนิดนั้น', 40, 380, 32, '#5b687c');
    } else {
      text(ctx, s.name, 32, 140, 36, '#132033', true);
      [['Anti-A', p.antiAAdded, s.agA], ['Anti-B', p.antiBAdded, s.agB], ['Anti-D', p.antiRhAdded, s.agRh]].forEach(([label, added, positive], i) => {
        const x = 32 + i * 324;
        card(ctx, x, 165, 308, 140, added && positive ? '#fdecea' : '#ffffff');
        text(ctx, label, x + 24, 215, 32, '#5b687c');
        text(ctx, added ? (positive ? 'ตกตะกอน +' : 'ไม่ตกตะกอน −') : 'รอหยด', x + 24, 272, 36, added && positive ? '#b91c1c' : '#132033', true, 270);
      });
      const all = p.antiAAdded && p.antiBAdded && p.antiRhAdded;
      if (!all) {
        text(ctx, 'หยดเซรั่มให้ครบทุกหลุม', 32, 390, 36, '#b45309', true);
      } else if (this.guessMode && this.guess === null) {
        text(ctx, 'หมู่อะไร? ตอบบนแผงด้านขวา', 32, 390, 40, '#b45309', true);
      } else {
        card(ctx, 32, 335, 960, 150, '#e3f4f0', '#0f7b6c');
        text(ctx, `หมู่เลือด ${s.type}`, 56, 405, 56, '#0a5c50', true);
        text(ctx, `ให้: ${s.giveTo}`, 56, 450, 28, '#132033', false, 900);
      }
    }
    this.infoTex.needsUpdate = true;
  }

  update(time, delta = 0.016) {
    const dummy = this._dummy || (this._dummy = new THREE.Object3D());
    Object.values(this.wellMeshes).forEach(w => {
      if (!w.clumps.visible) return;
      const target = w.reacting ? 1 : 0;
      w.progress += (target - w.progress) * Math.min(1, delta * 2);
      const k = w.progress;
      w.seeds.forEach((seed, i) => {
        const jitter = w.reacting && k < 0.95 ? Math.sin(time * 14 + i) * 0.002 : 0;
        dummy.position.set(seed.from[0] + (seed.to[0] - seed.from[0]) * k + jitter, 0, seed.from[1] + (seed.to[1] - seed.from[1]) * k);
        dummy.scale.setScalar(w.reacting ? 0.45 + seed.size * k : 0.3);
        dummy.scale.y *= 0.55;
        dummy.updateMatrix();
        w.clumps.setMatrixAt(i, dummy.matrix);
      });
      w.clumps.instanceMatrix.needsUpdate = true;
      // Serum clears as the cells clump together
      if (w.reacting) {
        w.liqMat.color.setHex(0xa8141a).lerp(this._serum || (this._serum = new THREE.Color(0xf5c9c0)), k);
        w.liqMat.opacity = 0.9 - k * 0.45;
      }
    });
  }

  handleClick(obj) {
    const data = obj.userData;
    if (data.isBloodSample) {
      this.addBloodSample(data.sampleIndex);
      return true;
    }
    if (data.isAntiSerum) {
      this.addSerum(data.serumType);
      return true;
    }
    if (data.isResetPlate) {
      this.resetPlate();
      return true;
    }
    if (data.isWellPlate) {
      if (!this.plateState.bloodAdded) {
        this.addBloodSample(this.currentSampleIndex);
      } else if (!this.plateState.antiAAdded) {
        this.addSerum('antiA');
      } else if (!this.plateState.antiBAdded) {
        this.addSerum('antiB');
      } else if (!this.plateState.antiRhAdded) {
        this.addSerum('antiRh');
      } else {
        this.resetPlate();
      }
      return true;
    }
    return false;
  }
}
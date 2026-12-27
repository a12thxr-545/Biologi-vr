import * as THREE from 'three';
import { compact } from './models/compact.js';
import { BIOLOGY_DATA } from './quizData.js';
import { sound } from './audio.js';
import { fx } from './effects.js';
import { panelBase, text, card } from './panelKit.js';
import { mat, chrome, darkSteel, put, rbox, cylinder, sphere, lathe, tube, glassMat } from './models/kit.js';
import { beaker as beakerModel, pipette, tubeRack } from './models/vessels.js';

export class OsmosisStation {
  constructor(scene, basePosition = new THREE.Vector3(2.2, 0.81, -2.4)) {
    this.scene = scene;
    this.basePosition = basePosition;
    this.group = new THREE.Group();
    this.group.position.copy(basePosition);
    this.scene.add(this.group);

    this.cellType = 'animal'; // 'animal' (RBC) or 'plant' (Onion/Elodea)
    this.activeTonicity = 'hypotonic';
    this.solutePercent = 0.0; // 0.0% to 15.0% NaCl
    this.cellProgress = 1.0; // Osmotic reaction progress (0.0 to 1.0)

    this.interactiveObjects = [];
    this.waterParticles = [];
    this.isPlaced = true;

    this.initStation();
  }

  setPlaced(placed) {
    this.isPlaced = placed;
    this.group.visible = placed;
  }

  initStation() {
    // 1. Station Tray Platform
    put(this.group, rbox(2.1, 0.022, 0.92, 0.01), mat(0x2c3a4d, 0.45, 0.25), 0, 0.011, 0);
    [-1, 1].forEach(side => {
      put(this.group, rbox(2.1, 0.016, 0.018, 0.007), chrome(), 0, 0.028, side * 0.451);
      put(this.group, rbox(0.018, 0.016, 0.92, 0.007), chrome(), side * 1.041, 0.028, 0);
    });

    // 2. Control Bar (Animal vs Plant switch)
    this.createModeSelector();

    // 3. Three Realistic Glass Beakers
    this.createBeakers();

    // 4. Central 3D Observation Stage
    this.createCellStage();

    // 5. Aquaporin Molecular Lipid Bilayer Inset
    this.createAquaporinSimulation();

    // 6. Student Lab Pipette Rack & Reagent Bottles
    this.createPipetteRack();

    compact(this.plantWallMesh);
    compact(this.aquaporinGroup, this.waterParticles);
    compact(this.group, [this.cellStageGroup, this.aquaporinGroup]);
  }

  createModeSelector() {
    const selGroup = new THREE.Group();
    selGroup.position.set(0, 0.08, 0.38);

    this.btnAnimal = this.createButton(
      new THREE.Vector3(-0.38, 0, 0),
      'เซลล์สัตว์ (RBC)',
      0xef4444,
      () => this.setCellType('animal')
    );
    selGroup.add(this.btnAnimal);

    this.btnPlant = this.createButton(
      new THREE.Vector3(0.38, 0, 0),
      'เซลล์พืช (Plant)',
      0x10b981,
      () => this.setCellType('plant')
    );
    selGroup.add(this.btnPlant);

    this.group.add(selGroup);
  }

  createButton(pos, label, colorHex, onClick) {
    const btnGroup = new THREE.Group();
    btnGroup.position.copy(pos);

    const geo = rbox(0.52, 0.04, 0.12, 0.016, 3);
    const mat = new THREE.MeshStandardMaterial({ color: colorHex, metalness: 0.4, roughness: 0.2 });
    const mesh = new THREE.Mesh(geo, mat);
    btnGroup.add(mesh);

    const canvas = document.createElement('canvas');
    canvas.width = 256;
    canvas.height = 64;
    const ctx = canvas.getContext('2d');
    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 24px sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(label, 128, 32);

    const tex = new THREE.CanvasTexture(canvas);
    const labelMesh = new THREE.Mesh(new THREE.PlaneGeometry(0.5, 0.1), new THREE.MeshBasicMaterial({ map: tex }));
    labelMesh.rotation.x = -Math.PI / 2;
    labelMesh.position.y = 0.022;
    btnGroup.add(labelMesh);

    mesh.userData = { isOsmosisButton: true, action: onClick, name: `เปลี่ยนเซลล์ตัวอย่าง: ${label}` };
    this.interactiveObjects.push(mesh);
    return btnGroup;
  }

  createBeakers() {
    this.beakers = [
      { id: 'hypotonic', title: 'HYPOTONIC', sub: 'น้ำกลั่นบริสุทธิ์ (<300 mOsm)', x: -0.75, color: 0x38bdf8 },
      { id: 'isotonic', title: 'ISOTONIC', sub: '0.9% NaCl (~300 mOsm)', x: 0, color: 0x818cf8 },
      { id: 'hypertonic', title: 'HYPERTONIC', sub: '10% NaCl (>300 mOsm)', x: 0.75, color: 0xf59e0b }
    ];

    this.beakerMeshes = {};

    this.beakers.forEach(b => {
      const bGroup = new THREE.Group();
      bGroup.position.set(b.x, 0.04, -0.2);

      const vessel = beakerModel(0.175, 0.32, { liquid: b.color, fill: 0.72, opacity: 0.45 });
      bGroup.add(vessel);

      // Indicator ring around base
      const ringMat = new THREE.MeshBasicMaterial({
        color: b.color,
        side: THREE.DoubleSide,
        transparent: true,
        opacity: b.id === this.activeTonicity ? 1.0 : 0.25
      });
      const ring = new THREE.Mesh(new THREE.RingGeometry(0.2, 0.24, 32), ringMat);
      ring.rotation.x = -Math.PI / 2;
      ring.position.y = 0.008;
      bGroup.add(ring);

      // Beaker Label
      const canvas = document.createElement('canvas');
      canvas.width = 256;
      canvas.height = 128;
      const ctx = canvas.getContext('2d');
      ctx.fillStyle = '#0f172a';
      ctx.fillRect(0, 0, 256, 128);
      ctx.strokeStyle = '#38bdf8';
      ctx.strokeRect(4, 4, 248, 120);

      ctx.fillStyle = '#38bdf8';
      ctx.font = 'bold 28px sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(b.title, 128, 45);

      ctx.fillStyle = '#ffffff';
      ctx.font = '17px sans-serif';
      ctx.fillText(b.sub, 128, 85);

      const tex = new THREE.CanvasTexture(canvas);
      const label = new THREE.Mesh(new THREE.PlaneGeometry(0.32, 0.16), new THREE.MeshBasicMaterial({ map: tex }));
      label.position.set(0, 0.08, 0.22);
      label.rotation.x = -Math.PI / 10;
      bGroup.add(label);

      vessel.userData = { isBeaker: true, tonicityId: b.id, name: `บีกเกอร์ ${b.title} (${b.sub}) - คลิกเพื่อทดลองสารละลายนี้` };
      this.interactiveObjects.push(vessel);

      this.beakerMeshes[b.id] = { group: bGroup, ring, ringMat };
      this.group.add(bGroup);
    });
  }

  createCellStage() {
    this.cellStageGroup = new THREE.Group();
    this.cellStageGroup.position.set(0, 0.65, -0.2);

    // Animal Cell Group
    this.animalCellGroup = new THREE.Group();
    // Biconcave disc: thin centre, thick rounded rim
    const half = [];
    for (let i = 0; i <= 20; i++) {
      const u = i / 20;
      const h = 0.5 * Math.sqrt(Math.max(0, 1 - u * u)) * (0.21 + 2.0 * u * u - 1.12 * u ** 4) * 0.12;
      half.push([Math.max(0.0001, u * 0.18), h]);
    }
    const profile = [...half.map(([x, y]) => [x, -y]), ...half.slice(0, -1).reverse()];
    const rbcGeo = lathe(profile, 48);

    this.animalCellMat = new THREE.MeshStandardMaterial({ color: 0xef4444, roughness: 0.3, metalness: 0.1 });
    this.animalCellMesh = new THREE.Mesh(rbcGeo, this.animalCellMat);
    this.animalCellGroup.add(this.animalCellMesh);

    // Morph target: the spiky (crenated) outline of a cell losing water
    const base = rbcGeo.attributes.position;
    const spiky = base.clone();
    const v = new THREE.Vector3();
    for (let i = 0; i < spiky.count; i++) {
      v.fromBufferAttribute(base, i);
      const radius = Math.hypot(v.x, v.z) / 0.18;
      const angle = Math.atan2(v.z, v.x);
      const spike = Math.pow(Math.max(0, Math.cos(angle * 11)), 6) * radius ** 3;
      v.x *= 1 + spike * 0.32;
      v.z *= 1 + spike * 0.32;
      v.y *= 1 + Math.sin(angle * 9 + radius * 7) * 0.45;
      spiky.setXYZ(i, v.x, v.y, v.z);
    }
    rbcGeo.morphAttributes.position = [spiky];
    this.animalCellMesh.updateMorphTargets();
    this.animalCellMesh.rotation.x = 0.55; // show the dimple to the student

    // Lysis fragments
    this.fragments = [];
    for (let f = 0; f < 8; f++) {
      const frag = new THREE.Mesh(new THREE.TetrahedronGeometry(0.04), this.animalCellMat);
      frag.visible = false;
      this.animalCellGroup.add(frag);
      this.fragments.push(frag);
    }

    this.cellStageGroup.add(this.animalCellGroup);

    // Plant Cell Group
    this.plantCellGroup = new THREE.Group();
    // Cell wall: rounded frame of struts so the protoplast stays visible
    this.plantWallMesh = new THREE.Group();
    const wallMat = mat(0x3f7d3a, 0.6);
    const [w, h, d] = [0.37, 0.29, 0.29];
    [-1, 1].forEach(a => [-1, 1].forEach(c => {
      put(this.plantWallMesh, rbox(w, 0.022, 0.022, 0.01), wallMat, 0, (a * h) / 2, (c * d) / 2);
      put(this.plantWallMesh, rbox(0.022, h, 0.022, 0.01), wallMat, (a * w) / 2, 0, (c * d) / 2);
      put(this.plantWallMesh, rbox(0.022, 0.022, d, 0.01), wallMat, (a * w) / 2, (c * h) / 2, 0);
    }));
    this.plantCellGroup.add(this.plantWallMesh);

    const protoGeo = rbox(0.34, 0.26, 0.26, 0.055, 4);
    this.plantProtoMat = new THREE.MeshStandardMaterial({ color: 0x4ade80, roughness: 0.3, transparent: true, opacity: 0.8 });
    this.plantProtoMat.opacity = 0.55;
    this.plantProtoMat.depthWrite = false;
    this.plantProtoMesh = new THREE.Mesh(protoGeo, this.plantProtoMat);
    // Chloroplasts and nucleus travel with the protoplast as it shrinks
    for (let i = 0; i < 14; i++) {
      const a = (i / 14) * Math.PI * 2;
      const chloro = put(this.plantProtoMesh, sphere(0.022, 12, 8), mat(0x1f8a3b, 0.55), Math.cos(a) * 0.13, ((i % 3) - 1) * 0.075, Math.sin(a) * 0.095);
      chloro.scale.set(1.25, 0.6, 1);
    }
    put(this.plantProtoMesh, sphere(0.04, 18, 14), mat(0x7c3aed, 0.45), -0.09, 0.05, 0.06);
    this.plantCellGroup.add(this.plantProtoMesh);

    const vacGeo = new THREE.SphereGeometry(0.09, 16, 16);
    const vacMat = new THREE.MeshPhysicalMaterial({ color: 0x38bdf8, transparent: true, opacity: 0.6 });
    this.vacuoleMesh = new THREE.Mesh(vacGeo, vacMat);
    this.plantCellGroup.add(this.vacuoleMesh);

    this.plantCellGroup.visible = false;
    this.cellStageGroup.add(this.plantCellGroup);

    this.group.add(this.cellStageGroup);

    // Water molecules around the cell, streaming with the osmotic gradient
    this.molecules = new THREE.InstancedMesh(
      new THREE.SphereGeometry(0.009, 8, 6),
      new THREE.MeshStandardMaterial({ color: 0x38bdf8, emissive: 0x0b5f86, roughness: 0.2 }),
      56
    );
    this.molecules.raycast = () => {};
    this.moleculeSeeds = Array.from({ length: 56 }, () => ({
      dir: new THREE.Vector3().randomDirection(),
      phase: Math.random()
    }));
    this.cellStageGroup.add(this.molecules);

    // Observation Board
    this.createObservationBoard();
  }

  createObservationBoard() {
    this.infoCanvas = document.createElement('canvas');
    this.infoCanvas.width = 1024;
    this.infoCanvas.height = 512;
    this.infoCtx = this.infoCanvas.getContext('2d');

    this.infoTex = new THREE.CanvasTexture(this.infoCanvas);
    this.infoTex.colorSpace = THREE.SRGBColorSpace;
    this.infoTex.anisotropy = 8;
    const board = new THREE.Mesh(new THREE.PlaneGeometry(1.4, 0.7), new THREE.MeshBasicMaterial({ map: this.infoTex, toneMapped: false, color: 0xe8ebef }));
    board.position.set(0, 1.3, -0.5);
    put(this.group, rbox(1.46, 0.76, 0.03, 0.012), darkSteel(), 0, 1.3, -0.518);
    [-0.6, 0.6].forEach(x => put(this.group, cylinder(0.014, 0.014, 0.92, 14), chrome(), x, 0.48, -0.53));
    this.group.add(board);

    this.updateObservationBoard();
  }

  createAquaporinSimulation() {
    this.aquaporinGroup = new THREE.Group();
    this.aquaporinGroup.position.set(0, 0.95, -0.15);

    const headGeo = sphere(0.011, 12, 10);
    const headMat = mat(0x38bdf8, 0.35);
    const tailMat = mat(0xfbbf24, 0.6);
    for (const z of [-0.022, 0, 0.022]) {
      for (let i = 0; i < 17; i++) {
        const x = -0.2 + i * 0.025;
        if (Math.abs(x) < 0.045) continue;
        [-1, 1].forEach(side => {
          put(this.aquaporinGroup, headGeo, headMat, x, side * 0.045, z);
          [-0.005, 0.005].forEach(dx => {
            put(this.aquaporinGroup, tube([[x + dx, side * 0.037, z], [x + dx * 1.8, side * 0.022, z], [x + dx, side * 0.006, z]], 0.0022, 6, 5), tailMat);
          });
        });
      }
    }
    // Hourglass-shaped channel protein
    const channel = put(this.aquaporinGroup, lathe([[0.042, -0.065], [0.036, -0.045], [0.018, 0], [0.036, 0.045], [0.042, 0.065]], 8), glassMat(0x8b5cf6, 0.55));
    channel.castShadow = false;
    [-1, 1].forEach(side => put(this.aquaporinGroup, new THREE.TorusGeometry(0.042, 0.006, 8, 24), mat(0x6d28d9, 0.35), 0, side * 0.065, 0).rotation.x = Math.PI / 2);

    for (let p = 0; p < 30; p++) {
      const part = new THREE.Mesh(new THREE.SphereGeometry(0.007, 8, 8), new THREE.MeshBasicMaterial({ color: 0x67e8f9 }));
      part.position.set((Math.random() - 0.5) * 0.05, (Math.random() - 0.5) * 0.14, 0);
      this.aquaporinGroup.add(part);
      this.waterParticles.push(part);
    }

    this.group.add(this.aquaporinGroup);
  }

  createPipetteRack() {
    const rackGroup = new THREE.Group();
    rackGroup.position.set(0.65, 0.02, 0.3);

    rackGroup.add(tubeRack(0.2, 0x475569));
    [[-0.045, 0xef4444], [0.045, 0x2563eb]].forEach(([x, color]) => {
      const pip = pipette(color);
      pip.position.set(x, 0.018, -0.03);
      pip.userData = { isPipette: true, name: 'หลอดหยดสารละลาย (คลิกเพื่อเปลี่ยนสารทดสอบ)' };
      this.interactiveObjects.push(pip);
      rackGroup.add(pip);
    });

    this.group.add(rackGroup);
  }

  setTonicity(tonicityId) {
    if (!BIOLOGY_DATA.tonicity[tonicityId]) return;
    this.activeTonicity = tonicityId;
    this.cellProgress = 0.0; // Reset progressive animation
    sound.playLiquidDrop();

    Object.keys(this.beakerMeshes).forEach(id => {
      this.beakerMeshes[id].ringMat.opacity = id === tonicityId ? 1.0 : 0.25;
    });

    this.updateObservationBoard();
  }

  setCellType(type) {
    this.cellType = type;
    this.cellProgress = 0.0;
    sound.playClick();
    if (type === 'animal') {
      this.animalCellGroup.visible = true;
      this.plantCellGroup.visible = false;
    } else {
      this.animalCellGroup.visible = false;
      this.plantCellGroup.visible = true;
    }
    this.updateObservationBoard();
  }

  updateObservationBoard() {
    const ctx = this.infoCtx;
    const { width: w, height: h } = this.infoCanvas;
    const tData = BIOLOGY_DATA.tonicity[this.activeTonicity];
    const isAnimal = this.cellType === 'animal';
    const cData = isAnimal ? tData.animalCell : tData.plantCell;
    const done = this.cellProgress >= 1;
    const accent = { hypotonic: '#0369a1', isotonic: '#4f46e5', hypertonic: '#b45309' }[this.activeTonicity];

    panelBase(ctx, w, h, accent, tData.titleTh);
    text(ctx, `${isAnimal ? 'เม็ดเลือดแดง' : 'เซลล์พืช'} · ${tData.osmolarity}`, 32, 138, 30, '#5b687c');
    text(ctx, tData.waterFlow, 32, 186, 34, '#132033', true);
    card(ctx, 32, 212, 960, 270);
    text(ctx, done ? cData.status : 'กำลังเกิดออสโมซิส…', 60, 280, 48, accent, true, 900);
    if (done) {
      ctx.fillStyle = '#132033';
      ctx.font = '30px sans-serif';
      this.wrapText(ctx, cData.desc, 60, 336, 900, 46);
    }
    this.infoTex.needsUpdate = true;
  }

  wrapText(ctx, value, x, y, maxWidth, lineHeight) {
    const words = typeof Intl.Segmenter === 'function'
      ? [...new Intl.Segmenter('th', { granularity: 'word' }).segment(value)].map(s => s.segment)
      : value.split(/(?<= )/);
    let line = '';
    for (const word of words) {
      if (line && ctx.measureText(line + word).width > maxWidth) {
        ctx.fillText(line, x, y);
        line = '';
        y += lineHeight;
      }
      line += word;
    }
    ctx.fillText(line, x, y);
  }

  update(time, delta = 0.016) {
    if (!this.isPlaced) return;
    const tData = BIOLOGY_DATA.tonicity[this.activeTonicity];
    const step = delta * 60;

    // Smooth progressive kinetics
    if (this.cellProgress < 1.0) {
      this.cellProgress = Math.min(1.0, this.cellProgress + 0.008 * step);
      if (this.cellProgress >= 1) {
        this.updateObservationBoard();
        const at = this.cellStageGroup.localToWorld(new THREE.Vector3(0, 0.14, 0.1));
        const cell = this.cellType === 'animal' ? tData.animalCell : tData.plantCell;
        fx.label(at, cell.status, '#132033');
      }
    }

    if (this.cellType === 'animal') {
      const targetScale = tData.animalCell.scale;
      const isBurst = tData.animalCell.burst;

      if (isBurst && this.cellProgress > 0.6) {
        if (this.animalCellMesh.visible) {
          const at = this.cellStageGroup.getWorldPosition(new THREE.Vector3());
          fx.burst(at, 0xef4444, 45, 0.55, 0.6);
          sound.playCellPulse();
        }
        this.animalCellMesh.visible = false;
        const spread = 0.08 + (this.cellProgress - 0.6) * 0.45;
        this.fragments.forEach((frag, idx) => {
          frag.visible = true;
          const ang = (idx / 8) * Math.PI * 2;
          frag.position.set(Math.cos(ang) * spread, Math.sin(idx * 2.4) * 0.05, Math.sin(ang) * spread);
          frag.rotation.set(time + idx, time * 0.7, idx);
        });
      } else {
        this.animalCellMesh.visible = true;
        this.fragments.forEach(f => (f.visible = false));
        const shrivel = this.activeTonicity === 'hypertonic' ? this.cellProgress : 0;
        this.animalCellMesh.morphTargetInfluences[0] = shrivel;
        const curScale = 1.0 + (targetScale - 1.0) * this.cellProgress;
        this.animalCellMesh.scale.set(curScale, curScale * (1 + Math.max(0, curScale - 1) * 2.2), curScale);
      }
    } else {
      const targetScale = tData.plantCell.scale;
      const curScale = 1.0 + (targetScale - 1.0) * this.cellProgress;
      this.plantProtoMesh.scale.set(curScale, curScale, curScale);
      this.vacuoleMesh.scale.set(curScale * 1.2, curScale * 1.2, curScale * 1.2);
    }

    // Molecules drift inward (cell gains water), outward, or just jiggle
    const inward = this.activeTonicity === 'hypotonic' ? -1 : this.activeTonicity === 'hypertonic' ? 1 : 0;
    const dummy = this._dummy || (this._dummy = new THREE.Object3D());
    this.moleculeSeeds.forEach((m, i) => {
      if (inward) m.phase = (m.phase + inward * delta * 0.35 + 1) % 1;
      const radius = 0.2 + (inward ? m.phase : m.phase + Math.sin(time * 3 + i) * 0.06) * 0.17;
      dummy.position.copy(m.dir).multiplyScalar(radius);
      dummy.position.y *= 0.65;
      dummy.scale.setScalar(inward ? Math.min(1, Math.min(m.phase, 1 - m.phase) * 6) : 0.8);
      dummy.updateMatrix();
      this.molecules.setMatrixAt(i, dummy.matrix);
    });
    this.molecules.instanceMatrix.needsUpdate = true;

    // Gentle Aquaporin particle flow
    const flowDirection = this.activeTonicity === 'hypotonic' ? -1 : this.activeTonicity === 'hypertonic' ? 1 : 0;
    if (flowDirection !== 0) {
      this.waterParticles.forEach(part => {
        part.position.y += flowDirection * 0.0015 * step;
        if (part.position.y > 0.07) part.position.y = -0.07;
        if (part.position.y < -0.07) part.position.y = 0.07;
      });
    }
  }

  handleClick(intersectedObj) {
    const data = intersectedObj.userData;
    if (data.isOsmosisButton && data.action) {
      data.action();
      return true;
    }
    if (data.isBeaker && data.tonicityId) {
      this.setTonicity(data.tonicityId);
      return true;
    }
    if (data.isPipette) {
      const cycle = ['hypotonic', 'isotonic', 'hypertonic'];
      const nextIdx = (cycle.indexOf(this.activeTonicity) + 1) % cycle.length;
      this.setTonicity(cycle[nextIdx]);
      return true;
    }
    return false;
  }
}

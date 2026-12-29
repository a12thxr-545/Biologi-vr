import * as THREE from 'three';
import { drawLabel } from './icons.js';
import { SpecimenCabinets, liveFrog, lungsOnTray } from './specimenCabinets.js';
import { fx } from './effects.js';
import { compact } from './models/compact.js';
import { sound } from './audio.js';
import { addContactShadow } from './visualRealism.js';
import { mat, chrome, steel, darkSteel, enamel, put, rbox, cylinder, sphere, lathe, tube } from './models/kit.js';
import { labBench } from './models/furniture.js';
import { testTube } from './models/vessels.js';

export const EQUIPMENT_ITEMS = {
  microscope: {
    id: 'microscope',
    nameTh: 'กล้องจุลทรรศน์ (Microscope)',
    pickupLabel: 'หยิบกล้องจุลทรรศน์ไปวางที่โต๊ะ 1 (หน้าซ้าย)',
    targetDeskName: 'โต๊ะ 1 (หน้าซ้าย)',
    dropPos: new THREE.Vector3(-2.2, 0.815, -2.4),
    supplyOffset: new THREE.Vector3(-0.72, 0.04, 0),
    color: 0x38bdf8
  },
  burn: {
    id: 'burn',
    nameTh: 'ชุดเผาอาหาร (Food Energy)',
    pickupLabel: 'หยิบชุดเผาอาหารไปวางที่โต๊ะ 2 (หน้าขวา)',
    targetDeskName: 'โต๊ะ 2 (หน้าขวา)',
    dropPos: new THREE.Vector3(2.2, 0.815, -2.4),
    supplyOffset: new THREE.Vector3(-0.24, 0.04, 0),
    color: 0xf97316
  },
  heart: {
    id: 'heart',
    nameTh: 'ชุดผ่าหัวใจหมู (Heart)',
    pickupLabel: 'หยิบชุดผ่าหัวใจหมูไปวางที่โต๊ะ 3 (กลางซ้าย)',
    targetDeskName: 'โต๊ะ 3 (กลางซ้าย)',
    dropPos: new THREE.Vector3(-2.2, 0.815, 1.8),
    supplyOffset: new THREE.Vector3(0.24, 0.04, 0),
    color: 0xc0252f
  },
  dna: {
    id: 'dna',
    nameTh: 'ชุดสกัด DNA (Banana)',
    pickupLabel: 'หยิบชุดสกัด DNA ไปวางที่โต๊ะ 4 (กลางขวา)',
    targetDeskName: 'โต๊ะ 4 (กลางขวา)',
    dropPos: new THREE.Vector3(2.2, 0.815, 1.8),
    supplyOffset: new THREE.Vector3(0.72, 0.04, 0),
    color: 0x6366f1
  },
  // Specimens are fetched from the cabinets along the wall, not the supply bench
  lungs: {
    id: 'lungs',
    nameTh: 'ปอดหมู (Pig Lungs)',
    targetDeskName: 'โต๊ะหลังซ้าย',
    from: 'ตู้เย็นเก็บตัวอย่างที่ผนังฝั่งตรงข้ามหน้าต่าง',
    cabinet: true,
    dropPos: new THREE.Vector3(-2.2, 0.815, 5.2),
    color: 0xf472b6
  },
  frog: {
    id: 'frog',
    nameTh: 'กบ (Frog)',
    targetDeskName: 'โต๊ะหลังขวา',
    from: 'ตู้เลี้ยงกบที่ผนังฝั่งตรงข้ามหน้าต่าง',
    cabinet: true,
    dropPos: new THREE.Vector3(2.2, 0.815, 5.2),
    color: 0x4ade80
  }
};
export const EQUIPMENT_COUNT = Object.keys(EQUIPMENT_ITEMS).length;

/** Heart muscle: blunt cone with the apex towards the viewer and to one side. */
function heartGeo() {
  const geo = new THREE.SphereGeometry(1, 40, 28);
  const pos = geo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const [x, y, z] = [pos.getX(i), pos.getY(i), pos.getZ(i)];
    const taper = 1 - 0.42 * Math.max(0, z);
    const groove = 1 - 0.07 * Math.exp(-((x - 0.12 + z * 0.1) ** 2) * 60) * Math.max(0, y);
    pos.setXYZ(i, (x * 0.082 * taper - z * 0.01) * groove, y * 0.062 * taper * groove - Math.max(0, z) * 0.012, z * 0.103);
  }
  geo.computeVertexNormals();
  return geo;
}

export class EquipmentSetupManager {
  constructor(scene, stations) {
    this.scene = scene;
    this.stations = stations; // keyed like EQUIPMENT_ITEMS

    this.heldItemId = null;
    this.placed = {
      microscope: false,
      burn: false,
      heart: false,
      dna: false,
      lungs: false,
      frog: false
    };

    this.interactiveObjects = [];
    this.supplyMeshes = {};
    this.dropZones = {};
    this.heldModels = {};

    this.group = new THREE.Group();
    this.scene.add(this.group);

    this.heldContainer = new THREE.Group();
    this.heldContainer.visible = false;
    this.scene.add(this.heldContainer);

    this.benchPos = new THREE.Vector3(2.4, 0.78, -5.6);

    this.buildSupplyBench();
    this.cabinets = new SpecimenCabinets(this);
    this.buildDropZones();
    this.buildHeldPreviews();

    // Start all stations unplaced until user picks & places them
    Object.values(this.stations).forEach(st => st?.setPlaced?.(false));
  }

  buildSupplyBench() {
    const bench = new THREE.Group();
    bench.position.copy(this.benchPos);

    addContactShadow(bench, 2.35, 1.15, -this.benchPos.y + 0.012, 0.32);

    bench.add(labBench(2.1, 0.9, this.benchPos.y, mat(0x252a30, 0.3, 0.15)));
    [-0.8, 0.8].forEach(x => put(bench, cylinder(0.014, 0.014, 0.52, 14), chrome(), x, 0.28, -0.37));

    // Overhead Sign "โต๊ะเตรียมอุปกรณ์ทดลอง"
    const signCanvas = document.createElement('canvas');
    signCanvas.width = 1024;
    signCanvas.height = 192;
    const sctx = signCanvas.getContext('2d');
    sctx.fillStyle = '#0f172a';
    sctx.fillRect(0, 0, 1024, 192);
    sctx.strokeStyle = '#38bdf8';
    sctx.lineWidth = 6;
    sctx.strokeRect(6, 6, 1012, 180);
    sctx.fillStyle = '#38bdf8';
    sctx.font = 'bold 42px sans-serif';
    sctx.textAlign = 'center';
    drawLabel(sctx, ':kit: โต๊ะเบิกอุปกรณ์การทดลอง (Equipment Supply)', 512, 82);
    sctx.fillStyle = '#e2e8f0';
    sctx.font = '28px sans-serif';
    sctx.fillText('คลิก / กด Trigger เพื่อหยิบอุปกรณ์ แล้วนำไปวางที่โต๊ะเรียน', 512, 142);

    const sign = new THREE.Mesh(
      new THREE.PlaneGeometry(1.65, 0.31),
      new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(signCanvas), side: THREE.DoubleSide })
    );
    sign.position.set(0, 0.65, -0.35);
    bench.add(sign);

    // Pickup Slots for each equipment
    Object.values(EQUIPMENT_ITEMS).filter(item => !item.cabinet).forEach(item => {
      const slot = new THREE.Group();
      slot.position.copy(item.supplyOffset);

      // Small contact shadow so preview gear sits on the bench instead of floating
      addContactShadow(slot, 0.3, 0.3, 0.004, 0.26);

      // Glowing pickup pad
      const pad = new THREE.Mesh(
        new THREE.RingGeometry(0.14, 0.18, 28),
        new THREE.MeshBasicMaterial({ color: item.color, side: THREE.DoubleSide })
      );
      pad.rotation.x = -Math.PI / 2;
      pad.position.y = 0.002;
      slot.add(pad);

      const model = this.createEquipmentPreviewMesh(item.id, item.color);
      model.userData = {
        isEquipmentPickup: true,
        equipmentId: item.id,
        name: `หยิบ ${item.nameTh}`
      };
      this.interactiveObjects.push(model);
      slot.add(model);

      // Label plate in front of item
      const lCanvas = document.createElement('canvas');
      lCanvas.width = 256;
      lCanvas.height = 64;
      const lctx = lCanvas.getContext('2d');
      lctx.fillStyle = '#0f172a';
      lctx.fillRect(0, 0, 256, 64);
      lctx.strokeStyle = '#' + item.color.toString(16).padStart(6, '0');
      lctx.lineWidth = 4;
      lctx.strokeRect(2, 2, 252, 60);
      lctx.fillStyle = '#f8fafc';
      lctx.font = 'bold 20px sans-serif';
      lctx.textAlign = 'center';
      lctx.textBaseline = 'middle';
      lctx.fillText(item.nameTh.split(' (')[0], 128, 32, 236);

      const labelMesh = new THREE.Mesh(
        new THREE.PlaneGeometry(0.38, 0.095),
        new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(lCanvas) })
      );
      labelMesh.rotation.x = -Math.PI / 4;
      labelMesh.position.set(0, 0.05, 0.28);
      slot.add(labelMesh);

      this.supplyMeshes[item.id] = slot;
      bench.add(slot);
    });

    this.group.add(bench);
  }

  createEquipmentPreviewMesh(id, colorHex) {
    const g = new THREE.Group();

    if (id === 'frog') {
      const frog = liveFrog();
      frog.scale.setScalar(1.6);
      g.add(frog);
    } else if (id === 'lungs') {
      g.add(lungsOnTray());
    } else if (id === 'microscope') {
      const black = mat(0x1b2027, 0.32, 0.4);
      put(g, rbox(0.17, 0.032, 0.22, 0.014, 3), enamel(), 0, 0.018, 0);
      put(g, tube([[0, 0.025, -0.07], [0, 0.14, -0.095], [0, 0.24, -0.07], [0, 0.27, -0.01]], 0.022, 24, 12), enamel());
      put(g, rbox(0.12, 0.012, 0.1, 0.004), black, 0, 0.12, 0.015);
      put(g, cylinder(0.022, 0.028, 0.03, 20), chrome(), 0, 0.2, 0.01);
      put(g, cylinder(0.009, 0.011, 0.055, 14), steel(), 0, 0.165, 0.02);
      put(g, rbox(0.056, 0.04, 0.052, 0.012), enamel(), 0, 0.28, 0.005);
      [-0.018, 0.018].forEach(x => put(g, cylinder(0.012, 0.01, 0.06, 16), black, x, 0.315, 0.025).rotation.x = 0.52);
      [-0.04, 0.04].forEach(x => put(g, cylinder(0.025, 0.025, 0.016, 24), black, x, 0.1, -0.08).rotation.z = Math.PI / 2);
    } else if (id === 'burn') {
      // Spirit lamp, a tube on its clamp and the lighter
      put(g, lathe([[0.001, 0], [0.05, 0], [0.058, 0.014], [0.056, 0.05], [0.03, 0.082], [0.02, 0.09], [0.02, 0.1]], 30), mat(0x9cc3ea, 0.15), 0.02, 0.004, 0.03);
      put(g, cylinder(0.023, 0.023, 0.018, 20), chrome(), 0.02, 0.108, 0.03);
      put(g, cylinder(0.007, 0.007, 0.018, 10), mat(0xf5f0e2, 0.9), 0.02, 0.125, 0.03);
      put(g, rbox(0.12, 0.012, 0.1, 0.005), darkSteel(), -0.07, 0.008, -0.05);
      put(g, cylinder(0.006, 0.006, 0.26, 12), chrome(), -0.1, 0.14, -0.05);
      put(g, cylinder(0.004, 0.004, 0.1, 8), chrome(), -0.05, 0.22, -0.05).rotation.z = Math.PI / 2;
      const vial = testTube(0x7cc4f0, 0x475569, 0.12, 0.018);
      vial.position.set(0, 0.15, -0.05);
      g.add(vial);
      put(g, rbox(0.022, 0.02, 0.09, 0.007), mat(0xdc2626, 0.35), 0.1, 0.012, 0.03);
      put(g, cylinder(0.004, 0.004, 0.06, 8), chrome(), 0.1, 0.012, -0.04).rotation.x = Math.PI / 2;
    } else if (id === 'heart') {
      put(g, rbox(0.25, 0.012, 0.25, 0.006), steel(), 0, 0.008, 0);
      [-1, 1].forEach(s => {
        put(g, rbox(0.25, 0.018, 0.008, 0.003), steel(), 0, 0.016, s * 0.123);
        put(g, rbox(0.008, 0.018, 0.25, 0.003), steel(), s * 0.123, 0.016, 0);
      });
      put(g, heartGeo(), mat(0x8e2b2f, 0.32), 0, 0.075, 0.015);
      [[-0.05, 0.115, -0.035, 0.036], [0.05, 0.112, -0.035, 0.032]].forEach(([x, y, z, r]) => put(g, sphere(r, 20, 14), mat(0x7a2329, 0.38), x, y, z).scale.set(1.1, 0.75, 0.95));
      // Fat in the groove, coronary vessels over it
      put(g, tube([[-0.07, 0.098, 0.01], [-0.02, 0.128, 0.03], [0.04, 0.12, 0.03], [0.078, 0.095, 0.0]], 0.0085, 24, 8), mat(0xe8c987, 0.5));
      put(g, tube([[-0.005, 0.13, 0.03], [0.006, 0.126, 0.065], [0.002, 0.095, 0.098], [-0.008, 0.06, 0.112]], 0.0032, 24, 6), mat(0xc53a3a, 0.35));
      put(g, tube([[0.012, 0.128, 0.034], [0.034, 0.115, 0.07], [0.036, 0.085, 0.092]], 0.0026, 18, 6), mat(0x3f5a9a, 0.35));
      put(g, tube([[0.018, 0.11, -0.03], [0.026, 0.16, -0.035], [0.0, 0.185, -0.055], [-0.03, 0.165, -0.08]], 0.018, 24, 14), mat(0xc9474a, 0.4));
      [[0.012, -0.05], [-0.008, -0.062]].forEach(([x, z]) => put(g, cylinder(0.0065, 0.0075, 0.03, 12), mat(0xc9474a, 0.4), x, 0.208, z));
      put(g, tube([[-0.02, 0.112, 0.0], [-0.012, 0.15, -0.012], [0.02, 0.16, -0.06]], 0.0155, 18, 12), mat(0x4a66b0, 0.42));
      put(g, tube([[-0.055, 0.115, -0.045], [-0.058, 0.165, -0.05]], 0.0125, 8, 12), mat(0x4a66b0, 0.42));
    } else if (id === 'dna') {
      put(g, lathe([[0.001, 0], [0.05, 0], [0.07, 0.055], [0.06, 0.055], [0.042, 0.012], [0.001, 0.012]], 28), mat(0xd9d4c9, 0.55), -0.06, 0, 0.02);
      const vial = testTube(0xe3c766, 0x475569, 0.17, 0.022);
      vial.position.set(0.06, 0.01, 0);
      g.add(vial);
      put(g, tube([[-0.1, 0.02, 0.1], [-0.02, 0.03, 0.125], [0.07, 0.05, 0.1]], 0.018, 20, 10), mat(0xf5cf3a, 0.5));
    }

    compact(g);

    // Invisible slightly larger hitbox so VR raycasting & desktop clicking are effortless
    const hitBox = new THREE.Mesh(
      new THREE.BoxGeometry(0.32, 0.36, 0.32),
      new THREE.MeshBasicMaterial({ transparent: true, opacity: 0, depthWrite: false })
    );
    hitBox.position.y = 0.18;
    g.add(hitBox);

    return g;
  }

  buildDropZones() {
    Object.values(EQUIPMENT_ITEMS).forEach(item => {
      const dz = new THREE.Group();
      dz.position.copy(item.dropPos);

      // Glowing target circle on desk
      const ring = new THREE.Mesh(
        new THREE.RingGeometry(0.24, 0.30, 32),
        new THREE.MeshBasicMaterial({ color: item.color, side: THREE.DoubleSide })
      );
      ring.rotation.x = -Math.PI / 2;
      ring.position.y = 0.004;
      dz.add(ring);

      const fill = new THREE.Mesh(
        new THREE.CircleGeometry(0.24, 32),
        new THREE.MeshBasicMaterial({ color: item.color, transparent: true, opacity: 0.22, side: THREE.DoubleSide })
      );
      fill.rotation.x = -Math.PI / 2;
      fill.position.y = 0.002;
      dz.add(fill);

      // Floating prompt board above empty desk
      const canvas = document.createElement('canvas');
      canvas.width = 512;
      canvas.height = 140;
      const ctx = canvas.getContext('2d');
      ctx.fillStyle = 'rgba(15, 23, 42, 0.92)';
      ctx.fillRect(4, 4, 504, 132);
      ctx.strokeStyle = '#' + item.color.toString(16).padStart(6, '0');
      ctx.lineWidth = 6;
      ctx.strokeRect(4, 4, 504, 132);
      ctx.fillStyle = '#fbbf24';
      ctx.font = 'bold 28px sans-serif';
      ctx.textAlign = 'center';
      drawLabel(ctx, `:pin: จุดวาง: ${item.nameTh}`, 256, 56, 480);
      ctx.fillStyle = '#e2e8f0';
      ctx.font = '22px sans-serif';
      ctx.fillText(item.cabinet ? `ไปที่${item.from} แล้วนำมาวางที่นี่` : 'หยิบอุปกรณ์จากโต๊ะเตรียมด้านหน้าขวาแล้วคลิกวางที่นี่', 256, 102, 480);

      const board = new THREE.Mesh(
        new THREE.PlaneGeometry(0.92, 0.25),
        new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(canvas), side: THREE.DoubleSide })
      );
      board.position.set(0, 0.32, 0);
      dz.add(board);

      // Interactive placement target (box above pad so easy to hit)
      const triggerPad = new THREE.Mesh(
        new THREE.BoxGeometry(0.75, 0.45, 0.55),
        new THREE.MeshBasicMaterial({ transparent: true, opacity: 0, depthWrite: false })
      );
      triggerPad.position.y = 0.22;
      triggerPad.userData = {
        isDropZone: true,
        targetId: item.id,
        name: `วาง ${item.nameTh} ลงที่นี่`
      };
      this.interactiveObjects.push(triggerPad);
      dz.add(triggerPad);

      this.dropZones[item.id] = { group: dz, ring, fill };
      this.group.add(dz);
    });
  }

  buildHeldPreviews() {
    Object.values(EQUIPMENT_ITEMS).forEach(item => {
      const m = this.createEquipmentPreviewMesh(item.id, item.color);
      m.scale.setScalar(0.55);
      m.visible = false;
      this.heldModels[item.id] = m;
      this.heldContainer.add(m);
    });
  }

  attachHeldTo(parentObj, isVR) {
    if (this.heldContainer.parent !== parentObj) {
      parentObj.add(this.heldContainer);
    }
    if (isVR) {
      this.heldContainer.position.set(0, 0.02, -0.14);
      this.heldContainer.rotation.set(0, 0, 0);
    } else {
      // Held naturally in bottom-right of first-person camera view
      this.heldContainer.position.set(0.32, -0.26, -0.52);
      this.heldContainer.rotation.set(0, -0.3, 0);
    }
  }

  pickUp(equipmentId) {
    if (this.placed[equipmentId]) return false;

    // If already holding another unplaced item, return that previous item to the supply bench cleanly
    if (this.heldItemId && this.heldItemId !== equipmentId) {
      if (this.supplyMeshes[this.heldItemId]) {
        this.supplyMeshes[this.heldItemId].visible = true;
      }
      if (this.heldModels[this.heldItemId]) {
        this.heldModels[this.heldItemId].visible = false;
      }
    }

    this.heldItemId = equipmentId;
    if (this.supplyMeshes[equipmentId]) {
      this.supplyMeshes[equipmentId].visible = false;
    }

    Object.keys(this.heldModels).forEach(id => {
      this.heldModels[id].visible = id === equipmentId;
    });
    this.heldContainer.visible = true;

    // Highlight matching drop zone
    Object.keys(this.dropZones).forEach(id => {
      const dz = this.dropZones[id];
      const match = id === equipmentId;
      dz.fill.material.opacity = match ? 0.45 : 0.12;
      dz.ring.scale.setScalar(match ? 1.15 : 1.0);
    });

    sound.playClick();
    return true;
  }

  /** Lift an item back off its table into the player's hand. */
  takeBack(equipmentId) {
    if (!this.placed[equipmentId]) return false;
    this.placed[equipmentId] = false;
    this.stations[equipmentId].reset();
    this.stations[equipmentId].setPlaced(false);
    this.dropZones[equipmentId].group.visible = true;
    return this.pickUp(equipmentId);
  }

  /** Empty the hand, leaving the item back where it is fetched from. */
  releaseHeld() {
    const id = this.heldItemId;
    if (!id) return;
    this.heldItemId = null;
    this.heldContainer.visible = false;
    Object.values(this.heldModels).forEach(m => (m.visible = false));
    if (this.supplyMeshes[id]) this.supplyMeshes[id].visible = true;
    Object.values(this.dropZones).forEach(dz => {
      dz.fill.material.opacity = 0.22;
      dz.ring.scale.setScalar(1.0);
    });
  }

  tryPlace(targetId) {
    if (!this.heldItemId) {
      sound.playMechanicalKnob();
      return { ok: false, reason: 'empty', message: `คุณยังไม่ได้หยิบอุปกรณ์! เดินไปหยิบจาก ${EQUIPMENT_ITEMS[targetId].from || 'โต๊ะเบิกอุปกรณ์ด้านหน้าขวา'} ก่อนครับ` };
    }
    if (this.heldItemId !== targetId) {
      const heldItem = EQUIPMENT_ITEMS[this.heldItemId];
      sound.playMechanicalKnob();
      return {
        ok: false,
        reason: 'wrong_desk',
        message: `กำลังถือ ${heldItem.nameTh} — กรุณานำไปวางที่ ${heldItem.targetDeskName} ครับ`
      };
    }

    // Successful placement!
    const placedId = targetId;
    this.placed[placedId] = true;
    this.heldItemId = null;
    this.heldContainer.visible = false;
    Object.values(this.heldModels).forEach(m => (m.visible = false));

    if (this.dropZones[placedId]) {
      this.dropZones[placedId].group.visible = false;
    }

    if (this.stations[placedId]) {
      this.stations[placedId].setPlaced(true);
    }

    // Restore normal glow on remaining drop zones
    Object.keys(this.dropZones).forEach(id => {
      this.dropZones[id].fill.material.opacity = 0.22;
      this.dropZones[id].ring.scale.setScalar(1.0);
    });

    sound.playAtpSparkle();
    if (placedId === 'frog') {
      fx.label(EQUIPMENT_ITEMS.frog.dropPos.clone().add(new THREE.Vector3(0, 0.5, 0)), 'ทำให้กบสลบแล้ว พร้อมผ่าศึกษา', '#0f7b6c', 0.8);
    }
    return { ok: true, placedId, message: this.getGuidanceText() };
  }

  getPlacedCount() {
    return Object.values(this.placed).filter(Boolean).length;
  }

  isAllPlaced() {
    return this.getPlacedCount() === EQUIPMENT_COUNT;
  }

  getGuidanceText() {
    if (this.heldItemId) {
      const item = EQUIPMENT_ITEMS[this.heldItemId];
      const back = this.heldItemId === 'frog' ? ' (หรือเปิดฝาตู้แล้วคลิกในตู้เพื่อปล่อยคืน)' : '';
      return `:hand: กำลังถือ: ${item.nameTh} → เดินไปวางที่ ${item.targetDeskName}${back}`;
    }

    const remaining = Object.values(EQUIPMENT_ITEMS).filter(item => !this.placed[item.id]);
    if (remaining.length > 0) {
      const next = remaining[0];
      const count = this.getPlacedCount();
      return `:kit: เตรียมอุปกรณ์ (${count}/${EQUIPMENT_COUNT}): เดินไปหยิบ "${next.nameTh}" ที่${next.from || 'โต๊ะเบิกอุปกรณ์ด้านหน้าขวา'} แล้วนำไปวางที่ ${next.targetDeskName}`;
    }

    return `:check: จัดเตรียมอุปกรณ์ครบทั้ง ${EQUIPMENT_COUNT} สถานีแล้ว! ทดลองใช้งานทุกโต๊ะ หรือคลิก ดร.ไบโอ เพื่อขอคำแนะนำได้เลย`;
  }

  setVisible(visible) {
    this.group.visible = visible;
    this.heldContainer.visible = visible && Boolean(this.heldItemId);
  }
}

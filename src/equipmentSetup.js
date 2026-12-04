import * as THREE from 'three';
import { sound } from './audio.js';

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
  osmosis: {
    id: 'osmosis',
    nameTh: 'ชุดบีกเกอร์ออสโมซิส (Osmosis)',
    pickupLabel: 'หยิบชุดบีกเกอร์ออสโมซิสไปวางที่โต๊ะ 2 (หน้าขวา)',
    targetDeskName: 'โต๊ะ 2 (หน้าขวา)',
    dropPos: new THREE.Vector3(2.2, 0.815, -2.4),
    supplyOffset: new THREE.Vector3(-0.24, 0.04, 0),
    color: 0x818cf8
  },
  photosynthesis: {
    id: 'photosynthesis',
    nameTh: 'หลอดทดลอง & สาหร่าย (Photosynthesis)',
    pickupLabel: 'หยิบชุดหลอดทดลองสังเคราะห์แสงไปวางที่โต๊ะ 3 (กลางซ้าย)',
    targetDeskName: 'โต๊ะ 3 (กลางซ้าย)',
    dropPos: new THREE.Vector3(-2.2, 0.815, 1.8),
    supplyOffset: new THREE.Vector3(0.24, 0.04, 0),
    color: 0x22c55e
  },
  blood: {
    id: 'blood',
    nameTh: 'ชุดหลอดตรวจหมู่เลือด (Blood Typing)',
    pickupLabel: 'หยิบชุดหลอดเลือดและถาดตรวจไปวางที่โต๊ะ 4 (กลางขวา)',
    targetDeskName: 'โต๊ะ 4 (กลางขวา)',
    dropPos: new THREE.Vector3(2.2, 0.815, 1.8),
    supplyOffset: new THREE.Vector3(0.72, 0.04, 0),
    color: 0xef4444
  }
};

export class EquipmentSetupManager {
  constructor(scene, stations) {
    this.scene = scene;
    this.stations = stations; // { microscope, osmosis, photosynthesis, blood }

    this.heldItemId = null;
    this.placed = {
      microscope: false,
      osmosis: false,
      photosynthesis: false,
      blood: false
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
    this.buildDropZones();
    this.buildHeldPreviews();

    // Start all stations unplaced until user picks & places them
    Object.values(this.stations).forEach(st => st?.setPlaced?.(false));
  }

  buildSupplyBench() {
    const bench = new THREE.Group();
    bench.position.copy(this.benchPos);

    // Tabletop (2.1m x 0.9m)
    const top = new THREE.Mesh(
      new THREE.BoxGeometry(2.1, 0.06, 0.9),
      new THREE.MeshStandardMaterial({ color: 0x9a6b3f, roughness: 0.4 })
    );
    bench.add(top);

    // Legs
    const legGeo = new THREE.BoxGeometry(0.055, 0.78, 0.055);
    const legMat = new THREE.MeshStandardMaterial({ color: 0x334155, metalness: 0.75 });
    [[-0.98, -0.4], [0.98, -0.4], [-0.98, 0.4], [0.98, 0.4]].forEach(([lx, lz]) => {
      const leg = new THREE.Mesh(legGeo, legMat);
      leg.position.set(lx, -0.39, lz);
      bench.add(leg);
    });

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
    sctx.fillText('🧰 โต๊ะเบิกอุปกรณ์การทดลอง (Equipment Supply)', 512, 82);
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
    Object.values(EQUIPMENT_ITEMS).forEach(item => {
      const slot = new THREE.Group();
      slot.position.copy(item.supplyOffset);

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

    if (id === 'microscope') {
      const base = new THREE.Mesh(
        new THREE.BoxGeometry(0.18, 0.03, 0.22),
        new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.4 })
      );
      base.position.y = 0.015;
      g.add(base);

      const arm = new THREE.Mesh(
        new THREE.BoxGeometry(0.05, 0.24, 0.06),
        new THREE.MeshStandardMaterial({ color: 0x334155, metalness: 0.6 })
      );
      arm.position.set(0, 0.14, -0.06);
      g.add(arm);

      const tube = new THREE.Mesh(
        new THREE.CylinderGeometry(0.025, 0.025, 0.14, 14),
        new THREE.MeshStandardMaterial({ color: 0x94a3b8, metalness: 0.8 })
      );
      tube.rotation.x = -Math.PI / 6;
      tube.position.set(0, 0.27, 0.01);
      g.add(tube);
    } else if (id === 'osmosis') {
      [-0.08, 0.08].forEach((bx, idx) => {
        const beaker = new THREE.Mesh(
          new THREE.CylinderGeometry(0.065, 0.06, 0.16, 16),
          new THREE.MeshPhysicalMaterial({ color: idx === 0 ? 0x38bdf8 : 0xf59e0b, transparent: true, opacity: 0.65 })
        );
        beaker.position.set(bx, 0.08, 0);
        g.add(beaker);
      });
    } else if (id === 'photosynthesis') {
      const beaker = new THREE.Mesh(
        new THREE.CylinderGeometry(0.07, 0.065, 0.16, 16),
        new THREE.MeshPhysicalMaterial({ color: 0x38bdf8, transparent: true, opacity: 0.5 })
      );
      beaker.position.y = 0.08;
      g.add(beaker);

      const plant = new THREE.Mesh(
        new THREE.ConeGeometry(0.04, 0.11, 8),
        new THREE.MeshStandardMaterial({ color: 0x22c55e })
      );
      plant.position.y = 0.065;
      g.add(plant);

      const tube = new THREE.Mesh(
        new THREE.CylinderGeometry(0.016, 0.016, 0.15, 12),
        new THREE.MeshPhysicalMaterial({ color: 0xffffff, transparent: true, opacity: 0.7 })
      );
      tube.position.y = 0.19;
      g.add(tube);
    } else if (id === 'blood') {
      const rack = new THREE.Mesh(
        new THREE.BoxGeometry(0.24, 0.03, 0.09),
        new THREE.MeshStandardMaterial({ color: 0x78350f })
      );
      rack.position.y = 0.015;
      g.add(rack);

      [-0.075, -0.025, 0.025, 0.075].forEach(vx => {
        const vial = new THREE.Mesh(
          new THREE.CylinderGeometry(0.014, 0.014, 0.1, 10),
          new THREE.MeshStandardMaterial({ color: 0xdc2626 })
        );
        vial.position.set(vx, 0.07, 0);
        g.add(vial);
      });
    }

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
      ctx.fillText(`📍 จุดวาง: ${item.nameTh}`, 256, 56, 480);
      ctx.fillStyle = '#e2e8f0';
      ctx.font = '22px sans-serif';
      ctx.fillText('หยิบอุปกรณ์จากโต๊ะเตรียมด้านหน้าขวาแล้วคลิกวางที่นี่', 256, 102, 480);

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

  tryPlace(targetId) {
    if (!this.heldItemId) {
      sound.playMechanicalKnob();
      return { ok: false, reason: 'empty', message: 'คุณยังไม่ได้หยิบอุปกรณ์! เดินไปหยิบจาก "โต๊ะเบิกอุปกรณ์" ด้านหน้าขวาก่อนครับ' };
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
    return { ok: true, placedId, message: this.getGuidanceText() };
  }

  getPlacedCount() {
    return Object.values(this.placed).filter(Boolean).length;
  }

  isAllPlaced() {
    return this.getPlacedCount() === 4;
  }

  getGuidanceText() {
    if (this.heldItemId) {
      const item = EQUIPMENT_ITEMS[this.heldItemId];
      return `✋ กำลังถือ: ${item.nameTh} ➔ เดินไปวางที่ ${item.targetDeskName}`;
    }

    const remaining = Object.values(EQUIPMENT_ITEMS).filter(item => !this.placed[item.id]);
    if (remaining.length > 0) {
      const next = remaining[0];
      const count = this.getPlacedCount();
      return `🧰 เตรียมอุปกรณ์ (${count}/4): เดินไปหยิบ "${next.nameTh}" ที่โต๊ะเบิกอุปกรณ์ด้านหน้าขวา แล้วนำไปวางที่ ${next.targetDeskName}`;
    }

    return '✅ จัดเตรียมอุปกรณ์ครบทั้ง 4 สถานีแล้ว! ทดลองใช้งานทุกโต๊ะ หรือคลิก ดร.ไบโอ เพื่อขอคำแนะนำได้เลย';
  }

  setVisible(visible) {
    this.group.visible = visible;
    this.heldContainer.visible = visible && Boolean(this.heldItemId);
  }
}

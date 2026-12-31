import * as THREE from 'three';
import { compact } from './models/compact.js';
import { OBSTACLES } from './collision.js';
import { edgeShade, floorShade, paintedWall, terrazzo, dressFloor, dressWall, dressCeiling } from './textures.js';
import { sunShafts, panesOf } from './sunShafts.js';
import { addContactShadow, lampHalos, sunShutters } from './visualRealism.js';
import { buildLabProps } from './labProps.js';
import { mat, chrome, steel, darkSteel, rubber, put, rbox, cylinder, sphere, lathe, tube, canvasTexture } from './models/kit.js';
import { beaker, reagentBottle } from './models/vessels.js';
import { book, laptop, mug, pen, marker, boardEraser, labNotebook, framedPoster, loose } from './models/props.js';
import { labBench, faucet, skeleton, specimenCabinet, windowUnit, openWall, wallClock } from './models/furniture.js';

export class ClassroomScene {
  constructor(scene) {
    this.scene = scene;
    this.interactiveObjects = [];

    this.chalkboardPages = [
      {
        title: 'ปฏิบัติการชีววิทยา: เซลล์และกล้องจุลทรรศน์',
        sub: 'ห้องปฏิบัติการชีววิทยา ม.ปลาย | ครูประจำวิชา: ดร.ชีววิทยา',
        notes: [
          '• เซลล์พืช: มีผนังเซลล์ (Cell Wall), ไซโทพลาซึม, นิวเคลียส, แวคิวโอล',
          '• เซลล์สัตว์: ไม่มีผนังเซลล์ รูปร่างยืดหยุ่น นิวเคลียสเด่นชัด',
          '• การเตรียมสไลด์สด: วางตัวอย่าง -> หยดสีไอโอดีน/เมทิลีนบลู -> ปิด Coverslip 45°',
          '• ลำดับการส่อง: เริ่มต้นด้วยเลนส์ 4x -> 10x -> 40x เสมอ!'
        ]
      },
      {
        title: 'พลังงานในอาหาร หัวใจ และ DNA',
        sub: 'สรุปก่อนลงมือทำปฏิบัติการ',
        notes: [
          '• พลังงานในอาหาร (kcal) = มวลน้ำ (g) x อุณหภูมิที่เพิ่ม (°C) / 1000',
          '• หัวใจ: ห้องบนขวา -> ล่างขวา -> ปอด -> บนซ้าย -> ล่างซ้าย -> เอออร์ตา',
          '• สกัด DNA: บด -> สลายเยื่อหุ้ม -> กรอง -> ตกตะกอนด้วยแอลกอฮอล์เย็น',
          '• ใช้ไฟ: ย้ายหนังสือและของติดไฟออกห่างตะเกียงก่อนจุดเสมอ'
        ]
      },
      {
        title: 'Safety Orientation: ห้องปฏิบัติการชีววิทยา',
        sub: 'SOP ความปลอดภัยประจำแล็บ (Laboratory Safety SOP)',
        notes: [
          '• สวมเสื้อกาวน์ แว่นตานิรภัย และถุงมือตลอดเวลาทำการทดลอง',
          '• ตรวจสายแก๊สและปิดวาล์วทุกครั้งก่อนออกจากห้องแล็บ',
          '• สารเคมีหก -> ใช้ชุด Spill Kit และแจ้งผู้ดูแลแล็บทันที',
          '• ไฟไหม้ -> ถังดับเพลิงอยู่ผนังหลังห้อง ฉีดที่ฐานไฟแล้วส่ายไปมา',
          '• ล้างมือก่อนและหลังทำการทดลองทุกครั้ง'
        ]
      }
    ];
    this.currentChalkPage = 0;

    this.buildClassroom();
  }

  buildClassroom() {
    this.group = new THREE.Group();
    this.scene.add(this.group);

    // 1. Room Architecture (Classroom: 14m wide, 3.8m high, 13m deep)
    this.createRoomGeometry();

    // 2. Large Classroom Chalkboard at Front
    this.createFrontChalkboard();

    // 3. Teacher Podium Desk
    this.createTeacherDesk();

    // 4. Student Desks & Chairs arranged in pods
    this.createStudentPods();

    // 5. Classroom Windows & Campus View on Left
    this.createWindows();

    // 6. Biology Display Cabinet, Skeleton & Specimen Jars
    this.createClassroomDecor();

    // 7. Real laboratory dressing (fume hood, safety station, waste, reagents)
    buildLabProps(this.group);

    // 8. Classroom Lighting (Warm Natural Daylight from windows + Soft Ceiling Tubes)
    this.setupLighting();

    compact(this.group, [this.floor]);
  }

  createWoodDeskTexture() {
    const canvas = document.createElement('canvas');
    canvas.width = 512;
    canvas.height = 512;
    const ctx = canvas.getContext('2d');

    // Dark epoxy-resin laboratory benchtop (chemical resistant, low sheen)
    ctx.fillStyle = '#252a30';
    ctx.fillRect(0, 0, 512, 512);

    // Fine aggregate mottling found in real epoxy bench tops
    for (let i = 0; i < 4200; i++) {
      const x = Math.random() * 512;
      const y = Math.random() * 512;
      const r = 0.4 + Math.random() * 1.1;
      ctx.fillStyle = Math.random() > 0.5
        ? 'rgba(255, 255, 255, 0.05)'
        : 'rgba(0, 0, 0, 0.16)';
      ctx.beginPath();
      ctx.arc(x, y, r, 0, Math.PI * 2);
      ctx.fill();
    }

    // Subtle polishing streaks
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.03)';
    ctx.lineWidth = 2;
    for (let i = 0; i < 512; i += 26) {
      ctx.beginPath();
      ctx.moveTo(0, i + Math.sin(i * 0.05) * 6);
      ctx.bezierCurveTo(170, i + 4, 340, i - 5, 512, i + 2);
      ctx.stroke();
    }

    const texture = new THREE.CanvasTexture(canvas);
    texture.wrapS = THREE.RepeatWrapping;
    texture.wrapT = THREE.RepeatWrapping;
    texture.repeat.set(2, 2);
    texture.colorSpace = THREE.SRGBColorSpace;
    texture.anisotropy = 4;
    return texture;
  }

  createFloorTexture() {
    const texture = terrazzo();
    texture.repeat.set(6.667, 6.667); // four 60 cm tiles to a 2.4 m repeat
    return texture;
  }

  createCeilingTexture() {
    const canvas = document.createElement('canvas');
    canvas.width = 512;
    canvas.height = 512;
    const ctx = canvas.getContext('2d');

    // Suspended 600×600 acoustic tile grid
    ctx.fillStyle = '#f2f4f5';
    ctx.fillRect(0, 0, 512, 512);
    for (let i = 0; i < 900; i++) {
      ctx.fillStyle = 'rgba(150, 158, 162, 0.10)';
      ctx.fillRect(Math.random() * 512, Math.random() * 512, 2, 2);
    }
    ctx.strokeStyle = '#c3c9cc';
    ctx.lineWidth = 5;
    for (let i = 0; i <= 4; i++) {
      ctx.beginPath();
      ctx.moveTo(i * 128, 0);
      ctx.lineTo(i * 128, 512);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(0, i * 128);
      ctx.lineTo(512, i * 128);
      ctx.stroke();
    }

    const texture = new THREE.CanvasTexture(canvas);
    texture.wrapS = THREE.RepeatWrapping;
    texture.wrapT = THREE.RepeatWrapping;
    texture.repeat.set(6, 6);
    texture.colorSpace = THREE.SRGBColorSpace;
    return texture;
  }

  createRoomGeometry() {
    // Floor
    const floorGeo = new THREE.PlaneGeometry(16, 16);
    const floorMat = new THREE.MeshStandardMaterial({
      map: this.createFloorTexture(),
      roughness: 0.95, // matt: the lamps should not mirror in it
      metalness: 0,
      aoMap: floorShade(16, OBSTACLES.classroom),
      aoMapIntensity: 0.7
    });
    dressFloor(floorMat, 6.667);
    floorMat.roughnessMap = null; // no polished patches
    this.floor = new THREE.Mesh(floorGeo, floorMat);
    this.floor.rotation.x = -Math.PI / 2;
    this.floor.receiveShadow = true;
    this.floor.userData = { isFloor: true, name: 'พื้นห้องเรียน' };
    this.group.add(this.floor);

    // Ceiling (White acoustic tiles)
    const ceilGeo = new THREE.PlaneGeometry(16, 16);
    const ceilMat = new THREE.MeshStandardMaterial({
      map: this.createCeilingTexture(),
      color: 0xffffff,
      roughness: 0.92,
      emissive: 0x141516,
      aoMap: edgeShade(),
      aoMapIntensity: 0.8
    });
    dressCeiling(ceilMat, 24);
    const ceiling = new THREE.Mesh(ceilGeo, ceilMat);
    ceiling.position.y = 3.796; // a hair below the wall tops, so no light shows through the joint
    ceiling.rotation.x = Math.PI / 2;
    this.group.add(ceiling);

    // Walls (Lab-grade washable paint with grey skirting)
    const wallMat = new THREE.MeshStandardMaterial({ map: paintedWall(), roughness: 0.82, aoMap: edgeShade(), aoMapIntensity: 0.9 });
    dressWall(wallMat, 16, 3.8);

    // Front Wall (Z = -7.5)
    const frontWall = new THREE.Mesh(new THREE.PlaneGeometry(16, 3.8), wallMat);
    frontWall.position.set(0, 1.9, -7.5);
    this.group.add(frontWall);

    // Back Wall (Z = 7.5)
    const backWall = new THREE.Mesh(new THREE.PlaneGeometry(16, 3.8), wallMat);
    backWall.position.set(0, 1.9, 7.5);
    backWall.rotation.y = Math.PI;
    this.group.add(backWall);

    // Left Wall with Windows (X = -7.5)
    // Real openings, so the view and the sun come through
    const leftWall = openWall(16, 3.8, [-4.2, 0, 4.2].map(z => [-z, 0.2, 2.76, 2.16]), wallMat);
    leftWall.position.set(-7.5, 1.9, 0);
    leftWall.rotation.y = Math.PI / 2;
    this.group.add(leftWall);

    // Right Wall (X = 7.5)
    const rightWall = new THREE.Mesh(new THREE.PlaneGeometry(16, 3.8), wallMat);
    rightWall.position.set(7.5, 1.9, 0);
    rightWall.rotation.y = -Math.PI / 2;
    this.group.add(rightWall);

    // The shell keeps the sun out everywhere but the windows
    [ceiling, leftWall, backWall].forEach(m => (m.userData.blocksSun = true));
    sunShutters([ceiling, leftWall, backWall]);

    // Vinyl cove skirting along all walls
    const bbMat = new THREE.MeshStandardMaterial({ color: 0xaeb6bc, roughness: 0.5 });
    const bbFront = new THREE.Mesh(new THREE.BoxGeometry(16, 0.14, 0.04), bbMat);
    bbFront.position.set(0, 0.07, -7.48);
    this.group.add(bbFront);

    const bbBack = new THREE.Mesh(new THREE.BoxGeometry(16, 0.14, 0.04), bbMat);
    bbBack.position.set(0, 0.07, 7.48);
    this.group.add(bbBack);

    const bbLeft = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.14, 16), bbMat);
    bbLeft.position.set(-7.48, 0.07, 0);
    this.group.add(bbLeft);

    const bbRight = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.14, 16), bbMat);
    bbRight.position.set(7.48, 0.07, 0);
    this.group.add(bbRight);
  }

  createFrontChalkboard() {
    const boardGroup = new THREE.Group();
    boardGroup.position.set(0, 2.0, -7.42);

    // Aluminium whiteboard frame with mitred rails and corner caps
    const alu = mat(0xaab4bd, 0.3, 0.85);
    put(boardGroup, rbox(6.1, 2.05, 0.04, 0.008), mat(0x7b858e, 0.5, 0.5));
    [-1, 1].forEach(sign => {
      put(boardGroup, rbox(6.14, 0.07, 0.075, 0.02), alu, 0, sign * 1.01, 0.02);
      put(boardGroup, rbox(0.07, 2.05, 0.075, 0.02), alu, sign * 3.04, 0, 0.02);
      [-1, 1].forEach(sy => put(boardGroup, rbox(0.11, 0.11, 0.085, 0.025), darkSteel(), sign * 3.04, sy * 1.01, 0.022));
    });

    // Marker tray, pens with caps and a felt eraser
    put(boardGroup, rbox(5.6, 0.025, 0.14, 0.01), alu, 0, -1.07, 0.08);
    put(boardGroup, rbox(5.6, 0.035, 0.012, 0.005), alu, 0, -1.055, 0.148);
    [[0x1d4ed8, 'น้ำเงิน'], [0xdc2626, 'แดง'], [0x0f172a, 'ดำ'], [0x0f766e, 'เขียว']].forEach(([color, thai], idx) => {
      const m = loose(marker(color), `ปากกาไวท์บอร์ดสี${thai}`, 'ปิดฝาทุกครั้ง หมึกจะได้ไม่แห้ง');
      m.position.set(-0.55 + idx * 0.2, -1.0575, 0.085);
      boardGroup.add(m);
    });
    const eraser = loose(boardEraser(), 'แปรงลบกระดาน', 'ลบเบา ๆ ทางเดียวกัน ผงหมึกจะไม่ฟุ้ง', { flat: true });
    eraser.position.set(0.42, -1.0575, 0.082);
    boardGroup.add(eraser);

    // Chalkboard Canvas Surface
    this.chalkCanvas = document.createElement('canvas');
    this.chalkCanvas.width = 2048;
    this.chalkCanvas.height = 768;
    this.chalkCtx = this.chalkCanvas.getContext('2d');
    this.chalkTex = new THREE.CanvasTexture(this.chalkCanvas);
    this.chalkTex.colorSpace = THREE.SRGBColorSpace;
    this.chalkTex.anisotropy = 8;

    const surfaceGeo = new THREE.PlaneGeometry(6.0, 1.95);
    const surfaceMat = new THREE.MeshStandardMaterial({ map: this.chalkTex, roughness: 0.3, metalness: 0.02 });
    this.chalkSurface = new THREE.Mesh(surfaceGeo, surfaceMat);
    this.chalkSurface.position.z = 0.038;
    this.chalkSurface.userData = { isChalkboard: true, name: 'กระดานดำ (คลิกเพื่อเปลี่ยนหน้าเนื้อหา)' };
    this.interactiveObjects.push(this.chalkSurface);
    boardGroup.add(this.chalkSurface);

    // Wall Clock above Chalkboard
    this.createWallClock(boardGroup);

    this.group.add(boardGroup);
    this.renderChalkboard();
  }

  renderChalkboard() {
    const ctx = this.chalkCtx;
    const w = this.chalkCanvas.width;
    const h = this.chalkCanvas.height;
    const page = this.chalkboardPages[this.currentChalkPage];

    // Clean whiteboard surface with faint marker ghosting
    ctx.fillStyle = '#f7f9fa';
    ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = 'rgba(148, 163, 184, 0.05)';
    for (let i = 0; i < 26; i++) {
      ctx.fillRect(Math.random() * w, Math.random() * h, 90 + Math.random() * 160, 2);
    }

    // Blue accent stripe + inner frame
    ctx.fillStyle = '#1d4ed8';
    ctx.fillRect(0, 0, 14, h);
    ctx.strokeStyle = 'rgba(29, 78, 216, 0.28)';
    ctx.lineWidth = 3;
    ctx.strokeRect(30, 22, w - 60, h - 44);

    // Title in blue marker
    ctx.fillStyle = '#1d4ed8';
    ctx.font = 'bold 44px sans-serif';
    ctx.fillText(page.title, 56, 82);

    // Subtitle in teal marker
    ctx.fillStyle = '#0f766e';
    ctx.font = '26px sans-serif';
    ctx.fillText(page.sub, 56, 132);

    // Marker separator line
    ctx.strokeStyle = 'rgba(15, 23, 42, 0.22)';
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.moveTo(56, 158);
    ctx.lineTo(w - 56, 158);
    ctx.stroke();

    // Notes in dark marker
    ctx.fillStyle = '#1e293b';
    ctx.font = '32px sans-serif';
    page.notes.forEach((line, idx) => {
      ctx.fillText(line, 66, 232 + idx * 66);
    });

    // Lab SOP badge
    ctx.fillStyle = '#0f172a';
    ctx.fillRect(w - 232, 34, 176, 52);
    ctx.fillStyle = '#38bdf8';
    ctx.font = 'bold 24px sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('LAB SOP', w - 144, 68);
    ctx.textAlign = 'left';

    // Page indicator at bottom
    ctx.fillStyle = '#64748b';
    ctx.font = '22px sans-serif';
    ctx.fillText(`[แตะ/คลิกที่ไวท์บอร์ดเพื่อเปลี่ยนหน้า | หน้า ${this.currentChalkPage + 1} / ${this.chalkboardPages.length}]`, 66, h - 40);

    this.chalkTex.needsUpdate = true;
  }

  nextChalkPage() {
    this.currentChalkPage = (this.currentChalkPage + 1) % this.chalkboardPages.length;
    this.renderChalkboard();
  }

  createWallClock(parent) {
    const face = canvasTexture(256, 256, ctx => {
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, 256, 256);
      ctx.fillStyle = '#0f172a';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.font = 'bold 26px sans-serif';
      for (let i = 0; i < 60; i++) {
        const a = (i / 60) * Math.PI * 2;
        ctx.beginPath();
        ctx.arc(128 + Math.sin(a) * 116, 128 - Math.cos(a) * 116, i % 5 ? 1.5 : 4, 0, Math.PI * 2);
        ctx.fill();
      }
      for (let n = 1; n <= 12; n++) {
        const a = (n / 12) * Math.PI * 2;
        ctx.fillText(String(n), 128 + Math.sin(a) * 92, 128 - Math.cos(a) * 92);
      }
    });
    this.clock = wallClock(0.3, face);
    this.clock.position.set(0, 1.45, 0.05);
    parent.add(this.clock);
  }

  createTeacherDesk() {
    const deskGroup = new THREE.Group();
    deskGroup.position.set(-2.6, 0.75, -5.8);
    addContactShadow(deskGroup, 1.95, 1.2, -0.74, 0.3);

    const oak = mat(0x8a6240, 0.45);
    const oakDark = mat(0x6e4c31, 0.5);
    put(deskGroup, rbox(1.6, 0.055, 0.82, 0.018, 3), oak);
    put(deskGroup, rbox(1.46, 0.5, 0.03, 0.008), oakDark, 0, -0.29, 0.34);
    // Drawer pedestal
    put(deskGroup, rbox(0.42, 0.69, 0.7, 0.012), oakDark, 0.52, -0.375, -0.02);
    [-0.15, -0.37, -0.59].forEach(y => {
      put(deskGroup, rbox(0.37, 0.19, 0.018, 0.006), oak, 0.52, y, -0.378);
      put(deskGroup, rbox(0.12, 0.016, 0.02, 0.006), chrome(), 0.52, y + 0.045, -0.397);
    });
    [[-0.74, -0.34], [-0.74, 0.34]].forEach(([x, z]) => {
      put(deskGroup, rbox(0.06, 0.72, 0.06, 0.015), darkSteel(), x, -0.385, z);
    });

    // The teacher sits behind the desk, so its things face the board
    const top = 0.0275;
    const set = (model, x, z, turn = Math.PI) => {
      model.position.set(x, top, z);
      model.rotation.y = turn;
      deskGroup.add(model);
      return model;
    };
    set(loose(laptop((ctx, w, h) => {
      const sky = ctx.createLinearGradient(0, 0, w, h);
      sky.addColorStop(0, '#0f3d4c');
      sky.addColorStop(1, '#0b1f33');
      ctx.fillStyle = sky;
      ctx.fillRect(0, 0, w, h);
      ctx.fillStyle = '#e6f6f4';
      ctx.font = 'bold 40px sans-serif';
      ctx.fillText('แผนการสอนวันนี้', 40, 76);
      ctx.font = '26px sans-serif';
      ['1. กล้องจุลทรรศน์', '2. เผาอาหารวัดพลังงาน และผ่าหัวใจหมู', '3. สกัด DNA จากกล้วย', '4. ปอดหมูและกบ'].forEach((t, i) => ctx.fillText(t, 48, 138 + i * 46));
      ctx.fillStyle = '#2dd4bf';
      ctx.fillRect(40, 340, w * 0.55, 10);
      ctx.fillStyle = 'rgba(255,255,255,0.2)';
      ctx.fillRect(40 + w * 0.55, 340, w * 0.3, 10);
    }), 'โน้ตบุ๊กครู', 'เปิดแผนการสอนวันนี้ค้างไว้'), 0.05, -0.06, 0.1);
    let y = 0;
    [['ชีววิทยา', 'ม.ปลาย เล่ม 1', 0x0369a1, 0.036], ['พันธุศาสตร์', 'ยีนและโครโมโซม', 0x9f1239, 0.03], ['กายวิภาคสัตว์', 'คู่มือปฏิบัติการ', 0x166534, 0.026]].forEach(([title, sub, color, h], i) => {
      const b = book({ title, sub, color, h, w: 0.19 - i * 0.008, d: 0.26 - i * 0.012 });
      set(loose(b, `หนังสือ${title}`, sub, { flat: true }), -0.52, 0.04, 0.2 - i * 0.17).position.y = top + y;
      y += h + 0.0006;
    });
    const notes = labNotebook(0.17, 0.23);
    set(loose(notes, 'สมุดบันทึกของครู', 'จดผลทันทีที่เห็น อย่ารอจำ', { flat: true }), -0.24, 0.2, 0.12);
    const cup = set(loose(mug(), 'แก้วใส่ปากกา', 'แก้วนี้ใส่ปากกา ห้ามใส่น้ำดื่มในห้องแล็บ', { glass: true }), 0.47, 0.18, -0.6);
    [[0x2563eb, 'น้ำเงิน'], [0xdc2626, 'แดง'], [0x111827, 'ดำ']].forEach(([color, thai], i) => {
      const p = loose(pen(color), `ปากกา${thai}`, 'เขียนบันทึกการทดลองด้วยปากกา ไม่ใช้ดินสอ', { holder: cup });
      const a = i * 2.1;
      p.position.set(Math.cos(a) * 0.012, 0.078, Math.sin(a) * 0.012);
      p.rotation.set(Math.sin(a) * 0.16, 0, -Math.PI / 2 - Math.cos(a) * 0.16);
      cup.add(p);
    });

    this.group.add(deskGroup);
  }

  createStudentPods() {
    const woodTex = this.createWoodDeskTexture();

    // 1. Front Left Pod: Station 1 - Compound Microscope Lab Bench
    this.benchMicroscope = this.createSchoolLabDesk(
      new THREE.Vector3(-2.2, 0.78, -2.4),
      woodTex
    );

    // 2. Front Right Pod: Station 2 - Osmosis Lab Bench
    this.benchOsmosis = this.createSchoolLabDesk(
      new THREE.Vector3(2.2, 0.78, -2.4),
      woodTex
    );

    // 3. Middle Left Pod: Station 3 - Photosynthesis Lab Bench
    this.benchPhotosynthesis = this.createSchoolLabDesk(new THREE.Vector3(-2.2, 0.78, 1.8), woodTex, false);

    // 4. Middle Right Pod: Station 4 - Blood Typing Lab Bench
    this.benchBloodTyping = this.createSchoolLabDesk(new THREE.Vector3(2.2, 0.78, 1.8), woodTex, false);

    // 5. Back benches: the animal experiments (lungs and frog)
    this.createSchoolLabDesk(new THREE.Vector3(-2.2, 0.78, 5.2), woodTex, false);
    this.createSchoolLabDesk(new THREE.Vector3(2.2, 0.78, 5.2), woodTex, false);
  }

  createSchoolLabDesk(pos, woodTex, isBackground = false) {
    const top = new THREE.MeshStandardMaterial({ map: woodTex, roughness: 0.32, metalness: 0.1 });
    const pod = labBench(2.4, 1.05, pos.y, top);
    pod.position.copy(pos);
    addContactShadow(pod, 2.75, 1.5, -pos.y + 0.012, 0.34);

    // Back benches are free of experiments: give them a sink and study items
    if (isBackground) {
      const sink = faucet();
      sink.position.set(0, 0.03, -0.3);
      pod.add(sink);
      [[0x10b981, -0.6, -0.04], [0xf59e0b, 0.6, 0.1]].forEach(([color, x, turn]) => {
        const book = new THREE.Group();
        put(book, rbox(0.25, 0.022, 0.32, 0.006), mat(color, 0.55));
        put(book, rbox(0.235, 0.016, 0.3, 0.003), mat(0xfaf8f0, 0.8), 0.01, 0, 0);
        put(book, rbox(0.25, 0.004, 0.32, 0.002), mat(color, 0.55), 0, 0.011, 0);
        put(book, cylinder(0.006, 0.006, 0.17, 10), mat(0x1d4ed8, 0.3, 0.3), 0.18, -0.004, 0).rotation.x = Math.PI / 2;
        book.position.set(x, 0.042, 0.05);
        book.rotation.y = turn;
        pod.add(book);
      });
      const flask = beaker(0.055, 0.13, { liquid: 0x38bdf8, fill: 0.55 });
      flask.position.set(-0.95, 0.03, -0.2);
      pod.add(flask);
      const bottle = reagentBottle(0x9a5a1d, 0.17, 0xf4f6f7);
      bottle.position.set(0.98, 0.03, -0.2);
      pod.add(bottle);
    }

    this.group.add(pod);
    return pod;
  }

  createWindows() {
    [-4.2, 0, 4.2].forEach(z => {
      const win = windowUnit(2.8, 2.2);
      win.position.set(-7.44, 2.1, z);
      win.rotation.y = Math.PI / 2;
      this.group.add(win);
    });
  }

  createClassroomDecor() {
    // 1. Specimen cabinet on the right wall
    const cabinet = specimenCabinet();
    cabinet.position.set(7.2, 1.6, -3.5);
    cabinet.rotation.y = -Math.PI / 2;
    this.group.add(cabinet);

    // 2. Human skeleton in the front right corner
    const bones = skeleton();
    bones.position.set(6.2, 0, -6.2);
    bones.rotation.y = -0.6;
    addContactShadow(bones, 1.0, 1.0, 0.012, 0.28);
    this.group.add(bones);

    // 3. Educational posters on walls
    this.createPoster(new THREE.Vector3(7.495, 2.1, 2.0), -Math.PI / 2, 'เซลล์สัตว์ (Animal Cell)');
    this.createPoster(new THREE.Vector3(-2.0, 2.2, 7.495), Math.PI, 'เซลล์พืช (Plant Cell)');
  }

  createPoster(pos, rotY, title) {
    const canvas = document.createElement('canvas');
    canvas.width = 512;
    canvas.height = 768;
    const ctx = canvas.getContext('2d');
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, 512, 768);
    ctx.strokeStyle = '#0284c7';
    ctx.lineWidth = 8;
    ctx.strokeRect(8, 8, 496, 752);

    ctx.fillStyle = '#0284c7';
    ctx.fillRect(16, 16, 480, 90);
    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 24px sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(title, 256, 65);

    // Labelled cell diagram
    const isPlant = title.includes('Plant');
    const blob = (x, y, rx, ry, fill, stroke, width = 5) => {
      ctx.beginPath();
      ctx.ellipse(x, y, rx, ry, 0, 0, Math.PI * 2);
      ctx.fillStyle = fill;
      ctx.fill();
      ctx.strokeStyle = stroke;
      ctx.lineWidth = width;
      ctx.stroke();
    };
    if (isPlant) {
      ctx.fillStyle = '#bbf7d0';
      ctx.strokeStyle = '#15803d';
      ctx.lineWidth = 18;
      ctx.beginPath();
      ctx.roundRect(70, 160, 372, 380, 46);
      ctx.fill();
      ctx.stroke();
      blob(285, 385, 105, 115, '#bae6fd', '#0284c7');
      [[140, 230], [235, 205], [370, 230], [130, 340], [150, 470], [300, 505], [390, 480]].forEach(([x, y]) => blob(x, y, 30, 17, '#22c55e', '#166534'));
    } else {
      blob(256, 350, 185, 195, '#fde2e4', '#e11d48', 9);
      [[150, 420], [330, 460], [370, 300]].forEach(([x, y]) => blob(x, y, 40, 22, '#fb923c', '#9a3412'));
      [[140, 290], [240, 480], [200, 220]].forEach(([x, y]) => blob(x, y, 20, 20, '#c4b5fd', '#6d28d9'));
    }
    const nx = isPlant ? 160 : 260;
    blob(nx, isPlant ? 290 : 340, 56, 56, '#a78bfa', '#5b21b6');
    blob(nx + 12, isPlant ? 280 : 330, 18, 18, '#5b21b6', '#5b21b6');
    ctx.fillStyle = '#0f172a';
    ctx.font = 'bold 26px sans-serif';
    ctx.textAlign = 'left';
    const notes = isPlant
      ? ['• ผนังเซลล์ (Cell Wall)', '• คลอโรพลาสต์ (Chloroplast)', '• แวคิวโอล (Vacuole)', '• นิวเคลียส (Nucleus)']
      : ['• เยื่อหุ้มเซลล์ (Membrane)', '• ไมโทคอนเดรีย (Mitochondria)', '• ไรโบโซม (Ribosome)', '• นิวเคลียส (Nucleus)'];
    notes.forEach((line, i) => ctx.fillText(line, 48, 610 + i * 38));

    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = 8;
    const poster = framedPoster(tex, 1.0, 1.5);
    poster.position.copy(pos);
    poster.rotation.y = rotY;
    this.group.add(poster);
  }

  setupLighting() {
    // 1. Natural classroom hemisphere light (sky light + floor bounce)
    const hemiLight = new THREE.HemisphereLight(0xf4f7fb, 0xa79c8e, 1.3);
    this.group.add(hemiLight);

    // 2. Sunlight through the left windows (optimized static shadow caster)
    const sunLight = new THREE.DirectionalLight(0xffe6c0, 4.2);
    sunLight.position.set(-13, 12, 11);
    sunLight.target.position.set(-1, 0, 0);
    this.group.add(sunLight.target);
    sunLight.castShadow = true;
    sunLight.shadow.mapSize.width = 2048;
    sunLight.shadow.mapSize.height = 2048;
    sunLight.shadow.camera.near = 1;
    sunLight.shadow.camera.far = 38;
    sunLight.shadow.camera.left = -11;
    sunLight.shadow.camera.right = 12;
    sunLight.shadow.camera.top = 11;
    sunLight.shadow.camera.bottom = -11;
    sunLight.shadow.bias = -0.0004;
    sunLight.shadow.normalBias = 0.02;
    this.sunLight = sunLight;
    this.group.add(sunLight);

    // Lit air behind the glass
    this.shafts = sunShafts(
      [-4.2, 0, 4.2].flatMap(z => panesOf(-7.42, 2.1, z, 2.76, 2.16, 'z')),
      new THREE.Vector3(1, 0, 0),
      sunLight.target.position.clone().sub(sunLight.position).normalize()
    );
    this.group.add(this.shafts);

    // 3. Recessed 600×600 LED ceiling panels (4000K neutral lab light)
    const panelMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      emissive: 0xf4f8ff,
      emissiveIntensity: 2.6,
      roughness: 0.35,
      metalness: 0.0
    });
    const frameMat = new THREE.MeshStandardMaterial({ color: 0xb2b9bf, metalness: 0.75, roughness: 0.4 });
    [-4.2, 0, 4.2].forEach(x => {
      [-4.6, 0, 4.6].forEach(z => {
        const frame = new THREE.Mesh(new THREE.BoxGeometry(0.68, 0.04, 0.68), frameMat);
        frame.position.set(x, 3.775, z);
        frame.userData.noShadow = true;
        this.group.add(frame);

        const panel = new THREE.Mesh(new THREE.BoxGeometry(0.6, 0.02, 0.6), panelMat);
        panel.position.set(x, 3.762, z);
        panel.userData.noShadow = true;
        this.group.add(panel);
      });
    });

    this.group.add(lampHalos([-4.2, 0, 4.2].flatMap(x => [-4.6, 0, 4.6].map(z => [x, z])), 3.748, 2.3));

    // 4. Soft central classroom fill light
    const centerFill = new THREE.PointLight(0xfff8ee, 0.7, 14, 1.2);
    centerFill.position.set(0, 3.5, 0);
    this.fillLight = centerFill; // borrowed by a table fire, see fire.js
    centerFill.castShadow = true; // switched off in a headset, see main.js
    centerFill.shadow.mapSize.set(512, 512);
    centerFill.shadow.camera.near = 0.08;
    centerFill.shadow.bias = -0.004;
    centerFill.shadow.normalBias = 0.03;
    centerFill.shadow.radius = 7;
    this.group.add(centerFill);
  }

  update(time) {
    this.shafts.userData.tick(time);
    const hands = this.clock?.userData.hands;
    if (!hands) return;
    const now = new Date();
    const sec = now.getSeconds();
    const min = now.getMinutes() + sec / 60;
    hands[0].rotation.z = -((now.getHours() % 12) + min / 60) * (Math.PI / 6);
    hands[1].rotation.z = -min * (Math.PI / 30);
    hands[2].rotation.z = -sec * (Math.PI / 30);
  }

  /** What lights the room, for roomLight.js. */
  lightPlan() {
    return {
      box: new THREE.Box3(new THREE.Vector3(-7.5, 0, -7.5), new THREE.Vector3(7.5, 3.8, 7.5)),
      lamps: {
        at: [-4.2, 0, 4.2].flatMap(x => [-4.6, 0, 4.6].map(z => [x, 3.76, z])),
        size: [0.6, 0.6], color: 0xfff6ea, glow: 29
      },
      windows: { at: [-4.2, 0, 4.2].map(z => [-7.5, 2.1, z]), size: [2.76, 2.16], facing: [1, 0, 0] },
      sky: { color: new THREE.Color(3.6, 4.0, 4.5), ground: new THREE.Color(1.3, 1.4, 1.0), reference: 2 }
    };
  }

  /** Re-allocate the static shadow map for the current device budget. */
  setShadowMapSize(size) {
    const shadow = this.sunLight?.shadow;
    if (!shadow || shadow.mapSize.x === size) return;
    shadow.mapSize.set(size, size);
    if (shadow.map) {
      shadow.map.dispose();
      shadow.map = null;
    }
  }

  setVisible(visible) {
    this.group.visible = visible;
  }
}

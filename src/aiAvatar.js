import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { sound } from './audio.js';

/**
 * Compatibility plugin for Sketchfab / glTF 2.0 models exported with KHR_materials_pbrSpecularGlossiness
 * in Three.js r160+, converting diffuse/glossiness parameters to MeshStandardMaterial.
 */
class SpecularGlossinessPlugin {
  constructor(parser) {
    this.parser = parser;
    this.name = 'KHR_materials_pbrSpecularGlossiness';
  }

  extendMaterialParams(materialIndex, materialParams) {
    const parser = this.parser;
    const materialDef = parser.json.materials[materialIndex];
    if (!materialDef?.extensions?.[this.name]) {
      return Promise.resolve();
    }

    const ext = materialDef.extensions[this.name];
    const pending = [];

    materialParams.color = new THREE.Color(1, 1, 1);
    materialParams.opacity = 1.0;

    if (Array.isArray(ext.diffuseFactor)) {
      materialParams.color.setRGB(ext.diffuseFactor[0], ext.diffuseFactor[1], ext.diffuseFactor[2], THREE.LinearSRGBColorSpace);
      materialParams.opacity = ext.diffuseFactor[3] ?? 1.0;
    }

    if (ext.diffuseTexture !== undefined) {
      pending.push(parser.assignTexture(materialParams, 'map', ext.diffuseTexture, THREE.SRGBColorSpace));
    }

    const glossiness = ext.glossinessFactor !== undefined ? ext.glossinessFactor : 1.0;
    materialParams.metalness = 0.05;
    materialParams.roughness = Math.max(0.35, 1.0 - glossiness * 0.45);

    return Promise.all(pending);
  }
}

export class AIAvatar {
  constructor(scene, basePosition = new THREE.Vector3(0.35, 0, -4.3)) {
    this.scene = scene;
    this.basePosition = basePosition;
    this.group = new THREE.Group();
    this.group.position.copy(basePosition);
    this.scene.add(this.group);

    this.interactiveObjects = [];
    this.adviceIndex = 0;
    this.talkTimer = 0;
    this.targetYaw = 0;
    this.currentMessage = 'สวัสดีครับ! ผม ดร.ไบโอ เริ่มแรกเดินไปหยิบอุปกรณ์จากโต๊ะเบิกอุปกรณ์ด้านหน้าขวา มาวางบนโต๊ะทดลองก่อนนะครับ';

    this.tagData = {
      isAIAvatar: true,
      name: 'ดร.ไบโอ (AI ผู้ช่วยห้องเรียน) — คลิกเพื่อขอคำแนะนำ'
    };

    this.bodyGroup = new THREE.Group();
    this.bodyGroup.userData = this.tagData;
    this.interactiveObjects.push(this.bodyGroup);
    this.group.add(this.bodyGroup);

    this.buildFallbackHumanAvatar();
    this.loadTeacherModel();
    this.createSpeechBubble();
    this.updateSpeechBubble('🤖 ดร.ไบโอ (AI อาจารย์ผู้ช่วย)', this.currentMessage);
  }

  loadTeacherModel() {
    const loader = new GLTFLoader();
    loader.register(parser => new SpecularGlossinessPlugin(parser));

    loader.load(
      './avatar/Teacher%20Joe.glb',
      gltf => {
        const model = gltf.scene;
        model.updateMatrixWorld(true);

        // Hide the vertical Sketchfab backdrop/shadow quad if present (node_id813_6 / Object_6)
        model.traverse(child => {
          if (child.isMesh) {
            const box = new THREE.Box3().setFromObject(child);
            const size = new THREE.Vector3();
            box.getSize(size);
            if (size.z < 0.02 && box.min.y < -0.1) {
              child.visible = false;
              child.userData = {};
              return;
            }
            child.castShadow = true;
            child.receiveShadow = true;
            child.userData = this.tagData;
          }
        });

        // Compute visible character bounds and normalize to ~1.72m standing cleanly at y = 0
        const charBox = new THREE.Box3();
        model.traverse(child => {
          if (child.isMesh && child.visible) {
            charBox.expandByObject(child);
          }
        });

        const charSize = new THREE.Vector3();
        const charCenter = new THREE.Vector3();
        charBox.getSize(charSize);
        charBox.getCenter(charCenter);

        if (charSize.y > 0.1) {
          const targetHeight = 1.72;
          const scale = targetHeight / charSize.y;
          model.scale.setScalar(scale);
          model.position.set(
            -charCenter.x * scale,
            -charBox.min.y * scale,
            -charCenter.z * scale
          );
        }

        // Swap out temporary placeholder once Teacher Joe GLB is ready
        if (this.fallbackGroup) {
          this.bodyGroup.remove(this.fallbackGroup);
          this.fallbackGroup = null;
        }
        this.teacherModel = model;
        this.bodyGroup.add(model);
      },
      undefined,
      err => {
        console.warn('Could not load Teacher Joe.glb, keeping fallback avatar:', err);
      }
    );
  }

  buildFallbackHumanAvatar() {
    this.fallbackGroup = new THREE.Group();
    const tagData = this.tagData;

    const skinMat = new THREE.MeshStandardMaterial({ color: 0xf1c27d, roughness: 0.55 });
    const hairMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.7 });
    const coatMat = new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.45 });
    const shirtMat = new THREE.MeshStandardMaterial({ color: 0x0284c7, roughness: 0.5 });
    const pantsMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.6 });
    const shoeMat = new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.4 });

    const registerPart = mesh => {
      mesh.userData = tagData;
      return mesh;
    };

    // 1. Shoes & Legs (0.0m to 0.82m)
    [-0.095, 0.095].forEach(lx => {
      const shoe = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.07, 0.22), shoeMat);
      shoe.position.set(lx, 0.035, 0.03);
      shoe.castShadow = true;
      this.fallbackGroup.add(shoe);

      const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.068, 0.056, 0.76, 14), pantsMat);
      leg.position.set(lx, 0.44, 0);
      leg.castShadow = true;
      registerPart(leg);
      this.fallbackGroup.add(leg);
    });

    // 2. Torso: Inner Shirt, Tie & White Lab Coat (0.82m to 1.38m)
    const shirt = new THREE.Mesh(new THREE.CylinderGeometry(0.17, 0.145, 0.54, 16), shirtMat);
    shirt.position.set(0, 1.09, 0);
    shirt.scale.set(1.15, 1, 0.72);
    registerPart(shirt);
    this.fallbackGroup.add(shirt);

    const tie = new THREE.Mesh(
      new THREE.BoxGeometry(0.04, 0.26, 0.02),
      new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.4 })
    );
    tie.position.set(0, 1.15, 0.11);
    this.fallbackGroup.add(tie);

    const coatBack = new THREE.Mesh(new THREE.CylinderGeometry(0.19, 0.195, 0.72, 16, 1, false, Math.PI * 0.22, Math.PI * 1.56), coatMat);
    coatBack.position.set(0, 1.0, 0);
    coatBack.scale.set(1.18, 1, 0.78);
    coatBack.castShadow = true;
    registerPart(coatBack);
    this.fallbackGroup.add(coatBack);

    [-0.105, 0.105].forEach(cx => {
      const panel = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.72, 0.11), coatMat);
      panel.position.set(cx, 1.0, 0.06);
      panel.castShadow = true;
      registerPart(panel);
      this.fallbackGroup.add(panel);
    });

    const badge = new THREE.Mesh(
      new THREE.BoxGeometry(0.075, 0.045, 0.012),
      new THREE.MeshBasicMaterial({ color: 0x38bdf8 })
    );
    badge.position.set(0.11, 1.22, 0.125);
    this.fallbackGroup.add(badge);

    // 3. Neck & Expressive Human Head
    const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.052, 0.058, 0.1, 14), skinMat);
    neck.position.set(0, 1.39, 0);
    this.fallbackGroup.add(neck);

    this.headGroup = new THREE.Group();
    this.headGroup.position.set(0, 1.53, 0);

    const head = new THREE.Mesh(new THREE.SphereGeometry(0.125, 20, 18), skinMat);
    head.scale.set(0.92, 1.06, 0.96);
    head.castShadow = true;
    registerPart(head);
    this.headGroup.add(head);

    const hair = new THREE.Mesh(
      new THREE.SphereGeometry(0.128, 18, 14, 0, Math.PI * 2, 0, Math.PI * 0.56),
      hairMat
    );
    hair.position.set(0, 0.015, -0.01);
    hair.rotation.x = -0.18;
    this.headGroup.add(hair);

    const eyeMat = new THREE.MeshBasicMaterial({ color: 0x0f172a });
    const glassMat = new THREE.MeshStandardMaterial({ color: 0x38bdf8, metalness: 0.7, roughness: 0.2 });
    [-0.042, 0.042].forEach(ex => {
      const eye = new THREE.Mesh(new THREE.SphereGeometry(0.012, 10, 10), eyeMat);
      eye.position.set(ex, 0.015, 0.114);
      this.headGroup.add(eye);

      const rim = new THREE.Mesh(new THREE.TorusGeometry(0.024, 0.0035, 8, 18), glassMat);
      rim.position.set(ex, 0.015, 0.124);
      this.headGroup.add(rim);
    });

    const bridge = new THREE.Mesh(new THREE.BoxGeometry(0.036, 0.005, 0.005), glassMat);
    bridge.position.set(0, 0.017, 0.125);
    this.headGroup.add(bridge);

    const nose = new THREE.Mesh(new THREE.ConeGeometry(0.014, 0.036, 10), skinMat);
    nose.rotation.x = Math.PI / 2;
    nose.position.set(0, -0.008, 0.123);
    this.headGroup.add(nose);

    const smile = new THREE.Mesh(
      new THREE.TorusGeometry(0.026, 0.004, 8, 14, Math.PI),
      new THREE.MeshBasicMaterial({ color: 0x991b1b })
    );
    smile.position.set(0, -0.042, 0.118);
    smile.rotation.z = Math.PI;
    this.headGroup.add(smile);

    this.fallbackGroup.add(this.headGroup);

    // 4. Arms & Hands
    this.leftArmGroup = new THREE.Group();
    this.leftArmGroup.position.set(-0.24, 1.31, 0);
    const leftSleeve = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.045, 0.44, 12), coatMat);
    leftSleeve.position.set(0, -0.18, 0.08);
    leftSleeve.rotation.x = -0.55;
    registerPart(leftSleeve);
    this.leftArmGroup.add(leftSleeve);

    const leftHand = new THREE.Mesh(new THREE.SphereGeometry(0.04, 12, 12), skinMat);
    leftHand.position.set(0, -0.34, 0.22);
    this.leftArmGroup.add(leftHand);

    this.fallbackGroup.add(this.leftArmGroup);

    this.rightArmGroup = new THREE.Group();
    this.rightArmGroup.position.set(0.24, 1.31, 0);
    const rightSleeve = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.045, 0.46, 12), coatMat);
    rightSleeve.position.set(0, -0.21, 0.02);
    registerPart(rightSleeve);
    this.rightArmGroup.add(rightSleeve);

    const rightHand = new THREE.Mesh(new THREE.SphereGeometry(0.04, 12, 12), skinMat);
    rightHand.position.set(0, -0.44, 0.02);
    this.rightArmGroup.add(rightHand);

    this.fallbackGroup.add(this.rightArmGroup);
    this.bodyGroup.add(this.fallbackGroup);
  }

  createSpeechBubble() {
    this.bubbleCanvas = document.createElement('canvas');
    this.bubbleCanvas.width = 1024;
    this.bubbleCanvas.height = 300;
    this.bubbleCtx = this.bubbleCanvas.getContext('2d');
    this.bubbleTex = new THREE.CanvasTexture(this.bubbleCanvas);

    const mat = new THREE.MeshBasicMaterial({
      map: this.bubbleTex,
      transparent: true,
      side: THREE.DoubleSide
    });
    this.bubbleMesh = new THREE.Mesh(new THREE.PlaneGeometry(1.75, 0.52), mat);
    this.bubbleMesh.position.set(0, 2.08, 0);
    this.bubbleMesh.userData = {
      isAIAvatar: true,
      name: 'ดร.ไบโอ (AI ผู้ช่วยห้องเรียน) — คลิกเพื่อขอคำแนะนำถัดไป'
    };
    this.interactiveObjects.push(this.bubbleMesh);
    this.group.add(this.bubbleMesh);
  }

  updateSpeechBubble(speakerTitle, message) {
    const ctx = this.bubbleCtx;
    const w = this.bubbleCanvas.width;
    const h = this.bubbleCanvas.height;

    ctx.clearRect(0, 0, w, h);

    // Rounded panel background
    ctx.fillStyle = 'rgba(15, 23, 42, 0.94)';
    if (typeof ctx.roundRect === 'function') {
      ctx.beginPath();
      ctx.roundRect(12, 12, w - 24, h - 24, 28);
      ctx.fill();
      ctx.strokeStyle = '#38bdf8';
      ctx.lineWidth = 6;
      ctx.stroke();
    } else {
      ctx.fillRect(12, 12, w - 24, h - 24);
      ctx.strokeStyle = '#38bdf8';
      ctx.lineWidth = 6;
      ctx.strokeRect(12, 12, w - 24, h - 24);
    }

    // Header Title
    ctx.fillStyle = '#38bdf8';
    ctx.font = 'bold 30px sans-serif';
    ctx.textAlign = 'left';
    ctx.fillText(speakerTitle, 44, 60);

    // Hint tag top-right
    ctx.fillStyle = '#34d399';
    ctx.font = 'bold 22px sans-serif';
    ctx.textAlign = 'right';
    ctx.fillText('💡 คลิกเพื่อรับคำแนะนำเพิ่มเติม', w - 44, 58);

    // Wrapped Thai advice text
    ctx.fillStyle = '#f8fafc';
    ctx.font = '28px sans-serif';
    ctx.textAlign = 'left';
    this.drawWrappedThai(ctx, message, 44, 114, w - 88, 40, 4);

    this.bubbleTex.needsUpdate = true;
  }

  drawWrappedThai(ctx, text, x, y, maxWidth, lineHeight, maxLines) {
    const chars = Array.from(text);
    let line = '';
    let lineCount = 0;

    for (let i = 0; i < chars.length; i++) {
      const ch = chars[i];
      const testLine = line + ch;
      if (ctx.measureText(testLine).width > maxWidth && line.length > 0) {
        ctx.fillText(line, x, y + lineCount * lineHeight);
        line = ch;
        lineCount++;
        if (lineCount >= maxLines) return;
      } else {
        line = testLine;
      }
    }
    if (line && lineCount < maxLines) {
      ctx.fillText(line, x, y + lineCount * lineHeight);
    }
  }

  getNearestStation(playerPos) {
    if (!playerPos) return null;
    const stations = [
      { id: 'microscope', pos: new THREE.Vector3(-2.2, 0, -2.4) },
      { id: 'osmosis', pos: new THREE.Vector3(2.2, 0, -2.4) },
      { id: 'photosynthesis', pos: new THREE.Vector3(-2.2, 0, 1.8) },
      { id: 'blood', pos: new THREE.Vector3(2.2, 0, 1.8) }
    ];
    let best = null;
    let bestDist = Infinity;
    for (const s of stations) {
      const d = Math.hypot(playerPos.x - s.pos.x, playerPos.z - s.pos.z);
      if (d < bestDist) {
        bestDist = d;
        best = s.id;
      }
    }
    return bestDist < 3.6 ? best : null;
  }

  setGuidanceHint(message) {
    if (!message || this.talkTimer > 0.5) return;
    this.currentMessage = message;
    this.updateSpeechBubble('🤖 ดร.ไบโอ (คำแนะนำการทดลอง)', message);
  }

  getContextualAdvice(playerPos, questManager, setupManager) {
    if (setupManager && !setupManager.isAllPlaced()) {
      return setupManager.getGuidanceText();
    }

    const station = this.getNearestStation(playerPos);
    const pendingTask = questManager?.tasks?.find(t => !t.done);

    const tips = [];
    if (pendingTask) {
      tips.push(`ภารกิจถัดไปของคุณคือ "${pendingTask.title}" — ${pendingTask.desc}`);
    } else if (questManager?.isAllCompleted?.()) {
      tips.push('เก่งมากครับ! คุณทำภารกิจกล้องจุลทรรศน์ครบ 7/7 แล้ว ลองสำรวจสถานีออสโมซิส สังเคราะห์แสง และตรวจหมู่เลือด หรือทำแบบทดสอบด้านบนได้เลยครับ');
    }

    if (station === 'microscope') {
      tips.push('ที่โต๊ะกล้องจุลทรรศน์: เลือกสไลด์ทางซ้าย หยดไอโอดีนหรือเมทิลีนบลูทางขวา แล้วคลิกที่ตัวกล้องเพื่อส่องเซลล์และปรับโฟกัสให้ขึ้นสีเขียวครับ');
    } else if (station === 'osmosis') {
      tips.push('ที่โต๊ะออสโมซิส: ลองสลับเซลล์สัตว์ (RBC) กับเซลล์พืช แล้วคลิกบีกเกอร์ Hypotonic (น้ำกลั่น), Isotonic (0.9% NaCl) และ Hypertonic (10% NaCl) เพื่อเทียบความแตกต่างครับ');
    } else if (station === 'photosynthesis') {
      tips.push('ที่โต๊ะสังเคราะห์ด้วยแสง: คลิกแผ่นกรองแสงสีแดง/น้ำเงิน/เขียว และปรับระยะโคมไฟเพื่อเทียบอัตราฟอง O2 จากนั้นคลิกก้านไม้ขีดติดไฟคุเพื่อทดสอบก๊าซออกซิเจนครับ');
    } else if (station === 'blood') {
      tips.push('ที่โต๊ะตรวจหมู่เลือด: ขั้นแรกคลิกหลอดเลือดผู้ป่วยทางซ้ายลงถาด แล้วคลิกขวด Anti-A, Anti-B, Anti-Rh ทางขวาให้ครบทั้ง 3 หลุมเพื่อดูการตกตะกอนครับ');
    }

    tips.push(
      'ห้องเรียนมี 4 สถานีการทดลอง: (1) กล้องจุลทรรศน์หน้าซ้าย (2) ออสโมซิสหน้าขวา (3) สังเคราะห์แสงกลางซ้าย และ (4) ตรวจหมู่เลือดกลางขวา เดินไปใกล้โต๊ะแล้วคลิกหรือกด Trigger เพื่อทดลองได้เลยครับ',
      'เคล็ดลับ: การย้อมสีไอโอดีนช่วยให้เห็นนิวเคลียสและเม็ดแป้งในเซลล์พืชชัดขึ้น ส่วนเมทิลีนบลูเหมาะกับเซลล์เยื่อบุแก้มของสัตว์ครับ',
      'หากใช้แว่น VR: ใช้ก้านอนาล็อกซ้ายเดิน, ก้านขวาหมุนมุมมอง, กดปุ่ม Trigger ที่อุปกรณ์เพื่อใช้งาน และกดปุ่ม Grip เพื่อวาร์ปหรือออกจากกล้องครับ'
    );

    const reply = tips[this.adviceIndex % tips.length];
    this.adviceIndex++;
    return reply;
  }

  answerQuestion(questionText, questManager) {
    const q = (questionText || '').toLowerCase();

    if (q.includes('ขั้นตอน') || q.includes('ต่อไป') || q.includes('ทำอะไร') || q.includes('เควส') || q.includes('next')) {
      const pending = questManager?.tasks?.find(t => !t.done);
      if (pending) {
        return `แนะนำขั้นตอนถัดไปครับ: "${pending.title}" (${pending.desc})`;
      }
      return 'คุณทำภารกิจกล้องจุลทรรศน์ครบแล้วครับ! แนะนำให้ลองทดลองสถานีออสโมซิส, สังเคราะห์ด้วยแสง และตรวจหมู่เลือดต่อ แล้วกด "แบบทดสอบ" เพื่อวัดคะแนนครับ';
    }

    if (q.includes('กล้อง') || q.includes('ส่อง') || q.includes('microscope') || q.includes('โฟกัส') || q.includes('ย้อม')) {
      return 'วิธีใช้กล้องจุลทรรศน์: 1) คลิกเลือกสไลด์ทางซ้ายของโต๊ะ 2) คลิกขวดไอโอดีนหรือเมทิลีนบลูทางขวาเพื่อย้อมนิวเคลียส 3) เปิดสวิตช์ไฟ 4) คลิกที่ตัวกล้องเพื่อเข้ามุมมองส่องกล้อง และปรับโฟกัสจนขึ้นสีเขียวครับ';
    }

    if (q.includes('ออสโม') || q.includes('osmosis') || q.includes('hypo') || q.includes('hyper') || q.includes('iso') || q.includes('แตก') || q.includes('เหี่ยว')) {
      return 'หลักออสโมซิส: น้ำแพร่จากชลศักย์สูงไปต่ำ ในน้ำกลั่น (Hypotonic) น้ำเข้าเซลล์ทำให้เซลล์เม็ดเลือดแดงแตก (Lysis) แต่เซลล์พืชแค่เต่ง (Turgid) เพราะมีผนังเซลล์ ส่วนในน้ำเกลือเข้มข้น (Hypertonic) น้ำออกจนเซลล์เหี่ยวครับ';
    }

    if (q.includes('สังเคราะห์') || q.includes('แสง') || q.includes('photo') || q.includes('สีแดง') || q.includes('สีเขียว') || q.includes('ออกซิเจน')) {
      return 'การสังเคราะห์ด้วยแสง: คลอโรฟิลล์ดูดกลืนแสงสีแดง (660 nm) และสีน้ำเงิน (430 nm) ได้ดีที่สุด จึงเกิดฟอง O2 มากที่สุด ส่วนแสงสีเขียวถูกสะท้อนออกจึงเกิดฟองน้อยมากครับ';
    }

    if (q.includes('เลือด') || q.includes('blood') || q.includes('abo') || q.includes('rh') || q.includes('ตะกอน')) {
      return 'การตรวจหมู่เลือด ABO & Rh: หยดเลือดลงถาด แล้วหยด Anti-A, Anti-B, Anti-Rh ถ้าหลุมไหนตกตะกอนเกาะกลุ่ม แปลว่าเม็ดเลือดแดงมีแอนติเจนชนิดนั้น เช่น ตกตะกอนทั้ง A และ Rh แต่ไม่ตกตะกอน B คือหมู่ A+ ครับ';
    }

    if (q.includes('vr') || q.includes('จอย') || q.includes('ควบคุม') || q.includes('เดิน') || q.includes('oculus')) {
      return 'การควบคุมใน VR: ก้านอนาล็อกซ้ายใช้เดิน, ก้านขวาหมุนมุมมอง 45 องศา, ชี้เลเซอร์ที่อุปกรณ์แล้วกดปุ่ม Trigger เพื่อใช้งาน และในโหมดส่องกล้องใช้ก้านซ้ายเลื่อนสไลด์ ก้านขวาปรับโฟกัสครับ';
    }

    return 'ผมคือ ดร.ไบโอ พร้อมช่วยแนะนำครับ ลองถามเรื่อง กล้องจุลทรรศน์, ออสโมซิส, การสังเคราะห์ด้วยแสง, การตรวจหมู่เลือด หรือวิธีควบคุมใน VR ได้เลยครับ';
  }

  showReply(text) {
    this.currentMessage = text;
    this.talkTimer = 3.5;
    this.updateSpeechBubble('🤖 ดร.ไบโอ (AI อาจารย์ผู้ช่วย)', text);
    sound.playClick();
  }

  interact(playerPos, questManager, setupManager) {
    if (playerPos) {
      const dx = playerPos.x - this.basePosition.x;
      const dz = playerPos.z - this.basePosition.z;
      this.targetYaw = Math.atan2(dx, dz);
    }
    const advice = this.getContextualAdvice(playerPos, questManager, setupManager);
    this.showReply(advice);
    return advice;
  }

  ask(questionText, playerPos, questManager) {
    if (playerPos) {
      const dx = playerPos.x - this.basePosition.x;
      const dz = playerPos.z - this.basePosition.z;
      this.targetYaw = Math.atan2(dx, dz);
    }
    const reply = this.answerQuestion(questionText, questManager);
    this.showReply(reply);
    return reply;
  }

  update(time, delta, playerWorldPos) {
    // Keep speech bubble facing the viewer cleanly
    if (playerWorldPos && this.bubbleMesh) {
      const lookTargetX = playerWorldPos.x;
      const lookTargetZ = playerWorldPos.z;
      const yawToPlayer = Math.atan2(
        lookTargetX - this.basePosition.x,
        lookTargetZ - this.basePosition.z
      );
      this.bubbleMesh.rotation.y = yawToPlayer;
    }

    // Turn gently toward student and gesture only while speaking (zero idle jitter for VR)
    if (this.talkTimer > 0) {
      this.talkTimer = Math.max(0, this.talkTimer - delta);

      // Smoothly rotate human body toward student
      let diff = this.targetYaw - this.bodyGroup.rotation.y;
      while (diff > Math.PI) diff -= Math.PI * 2;
      while (diff < -Math.PI) diff += Math.PI * 2;
      this.bodyGroup.rotation.y += diff * Math.min(1, delta * 5);

      // Natural subtle explaining hand gesture for fallback model
      if (this.fallbackGroup) {
        this.rightArmGroup.rotation.x = -0.35 + Math.sin(time * 5) * 0.12;
        this.headGroup.rotation.x = Math.sin(time * 3) * 0.04;
      }
    } else if (this.fallbackGroup) {
      // Rest calmly when idle
      this.rightArmGroup.rotation.x *= 0.9;
      this.headGroup.rotation.x *= 0.9;
    }
  }
}

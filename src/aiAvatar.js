import { setObstacle } from './collision.js';
import * as THREE from 'three';
import { drawLabel, plain } from './icons.js';
import { sound } from './audio.js';
import { TeacherModel } from './models/teacher.js';

/** Spots at the front of the classroom the teacher strolls between. */
const WAYPOINTS = [[0.35, -4.3], [-1.3, -4.7], [-0.4, -5.7], [1.0, -4.9]];

export class AIAvatar {
  constructor(scene, basePosition = new THREE.Vector3(0.35, 0, -4.3)) {
    this.scene = scene;
    this.group = new THREE.Group();
    this.group.position.copy(basePosition);
    this.scene.add(this.group);

    this.interactiveObjects = [];
    this.adviceIndex = 0;
    this.talkTimer = 0;
    this.replyTimer = 0;
    this.targetYaw = 0;
    this.waypoint = 1;
    this.restTimer = 9;
    this.currentMessage = 'สวัสดีครับ! ผม ดร.ไบโอ เริ่มแรกเดินไปหยิบอุปกรณ์จากโต๊ะเบิกอุปกรณ์ด้านหน้าขวา มาวางบนโต๊ะทดลองก่อนนะครับ';

    this.bodyGroup = new THREE.Group();
    this.bodyGroup.userData = {
      isAIAvatar: true,
      name: 'ดร.ไบโอ (AI ผู้ช่วยห้องเรียน) — คลิกเพื่อขอคำแนะนำ'
    };
    this.teacher = new TeacherModel();
    this.bodyGroup.add(this.teacher.root);
    this.interactiveObjects.push(this.bodyGroup);
    this.group.add(this.bodyGroup);

    this.createSpeechBubble();
    this.updateSpeechBubble(':teacher: ดร.ไบโอ (AI อาจารย์ผู้ช่วย)', this.currentMessage);
    this.teacher.play('wave', 3);
  }

  play(action, duration) {
    this.teacher.play(action, duration);
  }

  createSpeechBubble() {
    this.bubbleCanvas = document.createElement('canvas');
    this.bubbleCanvas.width = 1024;
    this.bubbleCanvas.height = 300;
    this.bubbleCtx = this.bubbleCanvas.getContext('2d');
    this.bubbleTex = new THREE.CanvasTexture(this.bubbleCanvas);
    this.bubbleTex.colorSpace = THREE.SRGBColorSpace;

    const mat = new THREE.MeshBasicMaterial({
      map: this.bubbleTex,
      transparent: true,
      side: THREE.DoubleSide
    });
    this.bubbleMesh = new THREE.Mesh(new THREE.PlaneGeometry(1.3, 0.38), mat);
    this.bubbleMesh.position.set(0, 2.06, 0);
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
    drawLabel(ctx, speakerTitle, 44, 60);

    // Hint tag top-right
    ctx.fillStyle = '#34d399';
    ctx.font = 'bold 22px sans-serif';
    ctx.textAlign = 'right';
    drawLabel(ctx, ':bulb: คลิกเพื่อรับคำแนะนำเพิ่มเติม', w - 44, 58);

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
      { id: 'burn', pos: new THREE.Vector3(2.2, 0, -2.4) },
      { id: 'heart', pos: new THREE.Vector3(-2.2, 0, 1.8) },
      { id: 'dna', pos: new THREE.Vector3(2.2, 0, 1.8) }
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
    // A direct answer stays up briefly; step hints otherwise always refresh
    if (!message || this.replyTimer > 0.5) return;
    message = plain(message);
    this.currentMessage = message;
    // Explain the new step aloud; point at the supply bench when equipment is needed
    this.talkTimer = 3.5;
    if (message.includes('โต๊ะเบิก') && !this.teacher.action) this.teacher.play('point', 2.6);
    this.updateSpeechBubble(':teacher: ดร.ไบโอ (คำแนะนำการทดลอง)', message);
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
      tips.push('เก่งมากครับ! คุณทำภารกิจกล้องจุลทรรศน์ครบ 7/7 แล้ว ลองสำรวจสถานีเผาอาหาร ผ่าหัวใจหมู และสกัด DNA หรือทำแบบทดสอบด้านบนได้เลยครับ');
    }

    if (station === 'microscope') {
      tips.push('ที่โต๊ะกล้องจุลทรรศน์: เลือกสไลด์ทางซ้าย หยดไอโอดีนหรือเมทิลีนบลูทางขวา แล้วคลิกที่ตัวกล้องเพื่อส่องเซลล์และปรับโฟกัสให้ขึ้นสีเขียวครับ');
    } else if (station === 'burn') {
      tips.push('ที่โต๊ะเผาอาหาร: เทน้ำลงหลอด จุดตะเกียงโดยไม่วางของไว้ในวงแดง เสียบถั่วไปจ่อไฟ แล้วรีบนำไปไว้ใต้หลอดครับ ถ้าไฟไหม้โต๊ะ ถังดับเพลิงอยู่ผนังหลังห้อง');
    } else if (station === 'heart') {
      tips.push('ที่โต๊ะหัวใจหมู: ใช้หัววัดแตะหลอดเลือด กรีดผนังด้วยมีด ใช้คีมเปิดผนัง แล้วลากหัววัดตามทางเดินของเลือดครับ');
    } else if (station === 'dna') {
      tips.push('ที่โต๊ะสกัด DNA: ใส่กล้วยลงโกร่ง บด เทน้ำยาสกัด กรอง รินแอลกอฮอล์เย็น แล้วใช้แท่งแก้วม้วน DNA ขึ้นมาครับ');
    }

    tips.push(
      'ห้องเรียนมี 6 สถานีการทดลอง: กล้องจุลทรรศน์หน้าซ้าย เผาอาหารวัดพลังงานหน้าขวา ผ่าหัวใจหมูกลางซ้าย สกัด DNA กลางขวา ปอดหมูหลังซ้าย และผ่ากบหลังขวา เดินไปใกล้โต๊ะแล้วคลิกหรือกด Trigger เพื่อทดลองได้เลยครับ',
      'เคล็ดลับ: การย้อมสีไอโอดีนช่วยให้เห็นนิวเคลียสและเม็ดแป้งในเซลล์พืชชัดขึ้น ส่วนเมทิลีนบลูเหมาะกับเซลล์เยื่อบุแก้มของสัตว์ครับ',
      'หากใช้แว่น VR: ใช้ก้านอนาล็อกซ้ายเดิน, ก้านขวาหมุนมุมมอง, กดปุ่ม Trigger ที่อุปกรณ์เพื่อใช้งาน และกดปุ่ม Grip เพื่อวาร์ปหรือออกจากกล้องครับ'
    );

    const reply = tips[this.adviceIndex % tips.length];
    this.adviceIndex++;
    return reply;
  }

  answerQuestion(questionText, questManager) {
    const q = (questionText || '').toLowerCase();

    if (q.includes('กบ') || q.includes('frog')) {
      return 'ผ่ากบ (เสมือนจริง): 1) ตรึงขาด้วยหมุด 2) ถือมีด กดค้างแล้วกรีดแนวกลางท้อง 3) ดึงผิวหนังออก 4) ใช้กรรไกรตัดกล้ามเนื้อ 5) ดึงกล้ามเนื้อออก แล้วคลิกอวัยวะเพื่อศึกษาครับ';
    }

    if (q.includes('ปอด') || q.includes('หายใจ') || q.includes('lung')) {
      return 'ระบบหายใจ: เมื่อบีบลมเข้า ถุงลมขยายและปอดพอง เมื่อปล่อย ความยืดหยุ่นของปอดจะดันลมออกเอง ลองเทียบปอดปกติ ปอดคนสูบบุหรี่ และปอดพังผืด แล้วหย่อนชิ้นปอดลงน้ำดูว่าลอยหรือจมครับ';
    }

    if (q.includes('ขั้นตอน') || q.includes('ต่อไป') || q.includes('ทำอะไร') || q.includes('เควส') || q.includes('next')) {
      const pending = questManager?.tasks?.find(t => !t.done);
      if (pending) {
        return `แนะนำขั้นตอนถัดไปครับ: "${pending.title}" (${pending.desc})`;
      }
      return 'คุณทำภารกิจกล้องจุลทรรศน์ครบแล้วครับ! แนะนำให้ลองเผาอาหารวัดพลังงาน ผ่าหัวใจหมู และสกัด DNA ต่อ แล้วกด "แบบทดสอบ" เพื่อวัดคะแนนครับ';
    }

    if (q.includes('กล้อง') || q.includes('ส่อง') || q.includes('microscope') || q.includes('โฟกัส') || q.includes('ย้อม')) {
      return 'วิธีใช้กล้องจุลทรรศน์: 1) คลิกเลือกสไลด์ทางซ้ายของโต๊ะ 2) คลิกขวดไอโอดีนหรือเมทิลีนบลูทางขวาเพื่อย้อมนิวเคลียส 3) เปิดสวิตช์ไฟ 4) คลิกที่ตัวกล้องเพื่อเข้ามุมมองส่องกล้อง และปรับโฟกัสจนขึ้นสีเขียวครับ';
    }

    if (['ดับเพลิง', 'ไฟไหม้', 'fire'].some(w => q.includes(w))) {
      return 'ไฟไหม้โต๊ะ: ไปหยิบถังดับเพลิงที่ผนังหลังห้อง ยืนห่างราว 2 เมตร เล็งที่ฐานไฟ แล้วกดค้างพร้อมส่ายไปมาจนดับครับ';
    }

    if (['อาหาร', 'พลังงาน', 'ถั่ว', 'ตะเกียง', 'เผา'].some(w => q.includes(w))) {
      return 'พลังงานในอาหาร: เผาอาหารใต้หลอดน้ำ แล้วคูณมวลน้ำ (g) กับอุณหภูมิที่เพิ่ม (°C) จะได้พลังงานเป็นแคลอรี ถั่วมีไขมันมากจึงให้พลังงานสูงกว่าขนมปังครับ';
    }

    if (['ล้างมือ', 'ป่วย', 'ติดเชื้อ', 'กินยา', 'ตู้ยา'].some(w => q.includes(w))) {
      return 'ล้างมือก่อนและหลังทดลองที่ซิงก์ข้างตู้กบครับ ถ้าไม่ล้างมีโอกาสติดเชื้อ 25% ถ้าป่วยให้เปิดตู้ยาริมหน้าต่างแล้วกินยา';
    }

    if (q.includes('หัวใจ') || q.includes('เลือด') || q.includes('heart')) {
      return 'หัวใจมี 4 ห้อง: เลือดจากร่างกายเข้าห้องบนขวา ลงห้องล่างขวา ไปฟอกที่ปอด กลับเข้าห้องบนซ้าย ลงห้องล่างซ้าย แล้วออกทางเอออร์ตา ห้องล่างซ้ายผนังหนาที่สุดครับ';
    }

    if (q.includes('dna') || q.includes('ดีเอ็นเอ') || q.includes('กล้วย') || q.includes('สกัด')) {
      return 'สกัด DNA: บดกล้วยให้เซลล์แยกกัน น้ำยาล้างจานสลายเยื่อหุ้ม เกลือช่วยให้ DNA จับตัว กรองเอากากออก แล้วแอลกอฮอล์เย็นจะทำให้ DNA ตกตะกอนเป็นเส้นใยสีขาวครับ';
    }

    if (q.includes('vr') || q.includes('จอย') || q.includes('ควบคุม') || q.includes('เดิน') || q.includes('oculus')) {
      return 'การควบคุมใน VR: ก้านอนาล็อกซ้ายใช้เดิน, ก้านขวาหมุนมุมมอง 45 องศา, ชี้เลเซอร์ที่อุปกรณ์แล้วกดปุ่ม Trigger เพื่อใช้งาน และในโหมดส่องกล้องใช้ก้านซ้ายเลื่อนสไลด์ ก้านขวาปรับโฟกัสครับ';
    }

    return 'ผมคือ ดร.ไบโอ พร้อมช่วยแนะนำครับ ลองถามเรื่อง กล้องจุลทรรศน์, พลังงานในอาหาร, หัวใจ, การสกัด DNA หรือวิธีควบคุมใน VR ได้เลยครับ';
  }

  showReply(text) {
    this.currentMessage = text;
    this.talkTimer = 3.5;
    this.replyTimer = 3.5;
    this.updateSpeechBubble(':teacher: ดร.ไบโอ (AI อาจารย์ผู้ช่วย)', text);
    sound.playClick();
  }

  interact(playerPos, questManager, setupManager) {
    const advice = this.getContextualAdvice(playerPos, questManager, setupManager);
    this.showReply(advice);
    this.teacher.play(this.adviceIndex % 3 === 1 ? 'wave' : 'point', 1.8);
    return advice;
  }

  ask(questionText, playerPos, questManager) {
    const reply = this.answerQuestion(questionText, questManager);
    this.showReply(reply);
    return reply;
  }

  /** He strolls about, so what keeps the player from walking through him goes along. */
  standHere() {
    const { x, z } = this.group.position;
    if (this.stood && Math.hypot(x - this.stood.x, z - this.stood.z) < 0.02) return;
    this.stood = { x, z };
    setObstacle('classroom', this, [x - 0.24, x + 0.24, z - 0.2, z + 0.2]);
  }

  update(time, delta, playerWorldPos) {
    const pos = this.group.position;
    this.standHere();
    const talking = this.talkTimer > 0;
    this.talkTimer = Math.max(0, this.talkTimer - delta);
    this.replyTimer = Math.max(0, this.replyTimer - delta);

    let dx = 0;
    let dz = 1;
    let distance = Infinity;
    if (playerWorldPos) {
      dx = playerWorldPos.x - pos.x;
      dz = playerWorldPos.z - pos.z;
      distance = Math.hypot(dx, dz);
      this.bubbleMesh.rotation.y = Math.atan2(dx, dz);
    }

    // Stroll between waypoints, but stop to talk or when a student is close
    let walking = false;
    if (!talking && !this.teacher.action && distance > 2.2) {
      if (this.restTimer > 0) {
        this.restTimer -= delta;
      } else {
        const [tx, tz] = WAYPOINTS[this.waypoint];
        const wx = tx - pos.x;
        const wz = tz - pos.z;
        const left = Math.hypot(wx, wz);
        if (left < 0.05) {
          this.waypoint = (this.waypoint + 1) % WAYPOINTS.length;
          this.restTimer = 6 + Math.random() * 5;
        } else {
          walking = true;
          this.targetYaw = Math.atan2(wx, wz);
          const step = Math.min(left, 0.55 * delta);
          pos.x += (wx / left) * step;
          pos.z += (wz / left) * step;
        }
      }
    }

    if (!walking) {
      this.targetYaw = this.teacher.action === 'point'
        ? Math.atan2(2.4 - pos.x, -5.6 - pos.z) // supply bench
        : Math.atan2(dx, dz);
    }

    const wrap = a => Math.atan2(Math.sin(a), Math.cos(a));
    this.bodyGroup.rotation.y += wrap(this.targetYaw - this.bodyGroup.rotation.y) * Math.min(1, delta * 4);

    const relative = wrap(Math.atan2(dx, dz) - this.bodyGroup.rotation.y);
    const lookYaw = Math.abs(relative) < 2 ? THREE.MathUtils.clamp(relative, -1.1, 1.1) : 0;
    const lookPitch = playerWorldPos
      ? THREE.MathUtils.clamp(Math.atan2(1.6 - playerWorldPos.y, Math.max(0.6, distance)), -0.3, 0.3)
      : 0;

    this.teacher.update(delta, { walking, talking, lookYaw: walking ? 0 : lookYaw, lookPitch });
  }
}

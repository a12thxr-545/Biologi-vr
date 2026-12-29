import * as THREE from 'three';
import { drawLabel } from './icons.js';
import { BIOLOGY_DATA } from './quizData.js';
import { sound } from './audio.js';

export class VRModalPanels {
  constructor(scene, camera) {
    this.scene = scene;
    this.camera = camera;
    this.isOpen = false;
    this.mode = null; // 'notebook' | 'quiz'
    this.quizIndex = 0;
    this.quizScore = 0;
    this.quizAnswered = false;
    this.quizSelected = -1;

    this.interactiveObjects = [];
    this.optionButtons = [];

    this.group = new THREE.Group();
    this.group.visible = false;
    this.scene.add(this.group);

    this.buildPanel();
  }

  buildPanel() {
    // Backing canvas (Header + Main Content)
    this.canvas = document.createElement('canvas');
    this.canvas.width = 1024;
    this.canvas.height = 680;
    this.ctx = this.canvas.getContext('2d');
    this.tex = new THREE.CanvasTexture(this.canvas);

    this.board = new THREE.Mesh(
      new THREE.PlaneGeometry(1.5, 1.0),
      new THREE.MeshBasicMaterial({ map: this.tex, transparent: true })
    );
    this.group.add(this.board);

    // Close Button (Top-Right)
    this.closeBtn = this.createBtn(':close: ปิดหน้าต่าง', 0.56, 0.42, 0.01, 0.28, 0.085, '#991b1b', '#fca5a5', {
      vrModalAction: 'close',
      name: 'ปิดหน้าต่าง VR'
    });

    // 4 Quiz Option Buttons (only visible in quiz mode before answer / during question)
    for (let i = 0; i < 4; i++) {
      const btn = this.createBtn(`ตัวเลือก ${i + 1}`, 0, 0.06 - i * 0.115, 0.01, 1.24, 0.095, '#1e293b', '#38bdf8', {
        vrModalAction: 'quiz_opt',
        optIndex: i,
        name: `เลือกคำตอบข้อ ${i + 1}`
      });
      this.optionButtons.push(btn);
    }

    // Next / Restart Button (bottom center in quiz mode)
    this.nextBtn = this.createBtn('ข้อถัดไป :next:', 0, -0.39, 0.01, 0.46, 0.095, '#0284c7', '#7dd3fc', {
      vrModalAction: 'quiz_next',
      name: 'ไปยังข้อถัดไป'
    });
  }

  createBtn(label, x, y, z, w, h, bgColor, borderColor, userData) {
    const canvas = document.createElement('canvas');
    canvas.width = 640;
    canvas.height = 96;
    const ctx = canvas.getContext('2d');
    const tex = new THREE.CanvasTexture(canvas);

    const mesh = new THREE.Mesh(
      new THREE.PlaneGeometry(w, h),
      new THREE.MeshBasicMaterial({ map: tex, transparent: true })
    );
    mesh.position.set(x, y, z);
    mesh.userData = { ...userData, isVRButton: true };
    mesh._btnState = { canvas, ctx, tex, bgColor, borderColor };
    this.redrawBtn(mesh, label, bgColor, borderColor);

    this.interactiveObjects.push(mesh);
    this.group.add(mesh);
    return mesh;
  }

  redrawBtn(mesh, label, bgColor, borderColor) {
    const { canvas, ctx, tex } = mesh._btnState;
    const w = canvas.width;
    const h = canvas.height;
    ctx.clearRect(0, 0, w, h);

    ctx.fillStyle = bgColor;
    if (typeof ctx.roundRect === 'function') {
      ctx.beginPath();
      ctx.roundRect(4, 4, w - 8, h - 8, 18);
      ctx.fill();
      ctx.strokeStyle = borderColor;
      ctx.lineWidth = 5;
      ctx.stroke();
    } else {
      ctx.fillRect(4, 4, w - 8, h - 8);
      ctx.strokeStyle = borderColor;
      ctx.lineWidth = 5;
      ctx.strokeRect(4, 4, w - 8, h - 8);
    }

    ctx.fillStyle = '#f8fafc';
    ctx.font = 'bold 28px sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    drawLabel(ctx, label, w / 2, h / 2, w - 36);
    tex.needsUpdate = true;
  }

  positionInFrontOfPlayer() {
    const pos = new THREE.Vector3();
    const dir = new THREE.Vector3();
    this.camera.getWorldPosition(pos);
    this.camera.getWorldDirection(dir);

    const horizLen = Math.hypot(dir.x, dir.z);
    const fx = horizLen > 0.01 ? dir.x / horizLen : 0;
    const fz = horizLen > 0.01 ? dir.z / horizLen : -1;

    this.group.position.set(pos.x + fx * 1.45, Math.max(1.25, pos.y - 0.05), pos.z + fz * 1.45);
    this.group.rotation.set(0, Math.atan2(-fx, -fz), 0);
  }

  openNotebook(observations) {
    this.observations = observations || [];
    this.mode = 'notebook';
    this.isOpen = true;
    this.group.visible = true;
    this.positionInFrontOfPlayer();
    this.renderNotebook();
  }

  openQuiz() {
    this.mode = 'quiz';
    this.quizIndex = 0;
    this.quizScore = 0;
    this.quizAnswered = false;
    this.quizSelected = -1;
    this.isOpen = true;
    this.group.visible = true;
    this.positionInFrontOfPlayer();
    this.renderQuiz();
  }

  close() {
    this.isOpen = false;
    this.mode = null;
    this.group.visible = false;
  }

  drawCardBackground(title) {
    const ctx = this.ctx;
    const w = this.canvas.width;
    const h = this.canvas.height;
    ctx.clearRect(0, 0, w, h);

    ctx.fillStyle = 'rgba(10, 18, 36, 0.96)';
    if (typeof ctx.roundRect === 'function') {
      ctx.beginPath();
      ctx.roundRect(8, 8, w - 16, h - 16, 28);
      ctx.fill();
      ctx.strokeStyle = '#38bdf8';
      ctx.lineWidth = 5;
      ctx.stroke();
    } else {
      ctx.fillRect(8, 8, w - 16, h - 16);
      ctx.strokeStyle = '#38bdf8';
      ctx.lineWidth = 5;
      ctx.strokeRect(8, 8, w - 16, h - 16);
    }

    ctx.fillStyle = '#38bdf8';
    ctx.font = 'bold 34px sans-serif';
    ctx.textAlign = 'left';
    drawLabel(ctx, title, 44, 68);
  }

  renderNotebook() {
    this.optionButtons.forEach(b => (b.visible = false));
    this.nextBtn.visible = false;

    const list = this.observations || [];
    this.drawCardBackground(`:book: สมุดบันทึกผลการทดลอง (${list.length} รายการ)`);
    const ctx = this.ctx;

    if (list.length === 0) {
      ctx.fillStyle = '#e2e8f0';
      ctx.font = '28px sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('ยังไม่มีภาพที่บันทึกไว้ในสมุดแล็บ', 512, 300);
      ctx.fillStyle = '#94a3b8';
      ctx.font = '24px sans-serif';
      drawLabel(ctx, 'ส่องกล้องจุลทรรศน์แล้วกด ":camera: บันทึกภาพ" เพื่อเก็บผลที่นี่ครับ', 512, 360);
    } else {
      const recent = list.slice(-5).reverse();
      recent.forEach((obs, idx) => {
        const y = 140 + idx * 96;
        ctx.fillStyle = 'rgba(30, 41, 59, 0.85)';
        ctx.fillRect(44, y, 936, 78);
        ctx.strokeStyle = '#334155';
        ctx.lineWidth = 2;
        ctx.strokeRect(44, y, 936, 78);

        const stainName = obs.stain === 'none' ? 'ไม่ย้อมสี' : obs.stain === 'iodine' ? 'ไอโอดีน' : 'เมทิลีนบลู';
        ctx.fillStyle = '#38bdf8';
        ctx.font = 'bold 26px sans-serif';
        ctx.textAlign = 'left';
        ctx.fillText(`${list.length - idx}. ${obs.specimenName}`, 68, y + 34);

        ctx.fillStyle = '#cbd5e1';
        ctx.font = '22px sans-serif';
        ctx.fillText(`กำลังขยาย ${obs.mag}x  |  สีย้อม: ${stainName}  |  เวลา: ${obs.timestamp}`, 68, y + 64);
      });
    }

    this.tex.needsUpdate = true;
  }

  renderQuiz() {
    const total = BIOLOGY_DATA.quiz.length;

    if (this.quizIndex >= total) {
      this.optionButtons.forEach(b => (b.visible = false));
      this.nextBtn.visible = true;
      this.redrawBtn(this.nextBtn, ':refresh: ทำแบบทดสอบอีกครั้ง', '#0284c7', '#7dd3fc');
      this.nextBtn.userData.vrModalAction = 'quiz_restart';

      this.drawCardBackground(':award: สรุปผลแบบทดสอบชีววิทยา');
      const ctx = this.ctx;
      ctx.fillStyle = '#34d399';
      ctx.font = 'bold 54px sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(`คะแนนของคุณ: ${this.quizScore} / ${total}`, 512, 290);
      ctx.fillStyle = '#e2e8f0';
      ctx.font = '26px sans-serif';
      ctx.fillText('ยอดเยี่ยมมาก! ทดลองสถานีอื่นๆ ต่อในห้องเรียนได้เลยครับ', 512, 370);
      this.tex.needsUpdate = true;
      return;
    }

    const q = BIOLOGY_DATA.quiz[this.quizIndex];
    this.drawCardBackground(`:quiz: แบบทดสอบข้อที่ ${this.quizIndex + 1} / ${total}`);
    const ctx = this.ctx;

    ctx.fillStyle = '#f8fafc';
    ctx.font = 'bold 28px sans-serif';
    ctx.textAlign = 'left';
    this.drawWrapped(ctx, q.question, 44, 125, 936, 38);

    this.optionButtons.forEach((btn, i) => {
      if (i < q.options.length) {
        btn.visible = true;
        let bg = '#1e293b';
        let border = '#38bdf8';
        if (this.quizAnswered) {
          if (i === q.correctIndex) {
            bg = '#065f46';
            border = '#34d399';
          } else if (i === this.quizSelected) {
            bg = '#7f1d1d';
            border = '#f87171';
          }
        }
        this.redrawBtn(btn, `${i + 1}. ${q.options[i]}`, bg, border);
      } else {
        btn.visible = false;
      }
    });

    if (this.quizAnswered) {
      const ok = this.quizSelected === q.correctIndex;
      ctx.fillStyle = ok ? '#34d399' : '#fbbf24';
      ctx.font = 'bold 24px sans-serif';
      drawLabel(ctx, ok ? ':check: ถูกต้อง!' : ':close: ยังไม่ถูกต้อง — ดูคำอธิบายด้านล่าง', 44, 540);
      this.nextBtn.visible = true;
      this.redrawBtn(this.nextBtn, this.quizIndex + 1 >= total ? 'ดูผลคะแนน :next:' : 'ข้อถัดไป :next:', '#0284c7', '#7dd3fc');
      this.nextBtn.userData.vrModalAction = 'quiz_next';
    } else {
      this.nextBtn.visible = false;
    }

    this.tex.needsUpdate = true;
  }

  drawWrapped(ctx, text, x, y, maxWidth, lineHeight) {
    const chars = Array.from(text);
    let line = '';
    let row = 0;
    for (const ch of chars) {
      if (ctx.measureText(line + ch).width > maxWidth && line.length > 0) {
        ctx.fillText(line, x, y + row * lineHeight);
        line = ch;
        row++;
      } else {
        line += ch;
      }
    }
    if (line) ctx.fillText(line, x, y + row * lineHeight);
  }

  handleClick(obj) {
    const data = obj?.userData;
    if (!data?.vrModalAction) return false;

    if (data.vrModalAction === 'close') {
      sound.playClick();
      this.close();
      return true;
    }

    if (data.vrModalAction === 'quiz_opt' && !this.quizAnswered) {
      const q = BIOLOGY_DATA.quiz[this.quizIndex];
      this.quizAnswered = true;
      this.quizSelected = data.optIndex;
      if (data.optIndex === q.correctIndex) {
        this.quizScore++;
        sound.playAtpSparkle();
      } else {
        sound.playMechanicalKnob();
      }
      this.renderQuiz();
      return true;
    }

    if (data.vrModalAction === 'quiz_next') {
      sound.playClick();
      this.quizIndex++;
      this.quizAnswered = false;
      this.quizSelected = -1;
      this.renderQuiz();
      return true;
    }

    if (data.vrModalAction === 'quiz_restart') {
      sound.playClick();
      this.openQuiz();
      return true;
    }

    return false;
  }
}

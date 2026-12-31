import * as THREE from 'three';
import { sound } from './audio.js';
import { text } from './panelKit.js';
import { LabStation, microTube, plate } from './labStation.js';
import { compact } from './models/compact.js';
import { mat, ownMat, chrome, darkSteel, glassMat, put, rbox, cylinder, tube } from './models/kit.js';

/**
 * DNA fingerprinting for upper secondary school: put four samples in a gel,
 * switch the current on, and see whose bands match the evidence. The profiles
 * and the culprit differ on every run.
 */
const STEPS = [
  { title: 'หยอด DNA ลงหลุมเจลให้ครบ 4 หลุม', help: 'หยิบไมโครปิเปตต์ → ดูด DNA จากหลอด → หยอดลงหลุมเจล ทำให้ครบทั้ง 4 หลอด' },
  { title: 'เปิดไฟให้ DNA วิ่ง', help: 'กดปุ่มเปิดไฟ DNA มีประจุลบ จึงวิ่งเข้าหาขั้วบวก (สีแดง) ชิ้นเล็กวิ่งได้ไกลกว่า' },
  { title: 'ใครมีแถบตรงกับหลักฐาน', help: 'ดูตามเส้นประ คนที่ใช่ต้องมีแถบตรงกับหลักฐานทุกแถบ' },
  { title: 'ปิดคดีสำเร็จ!', help: 'กดชื่อหัวข้อเพื่ออ่านความรู้เพิ่ม' }
];

const PARTS = {
  gel: { name: 'ทำไม DNA วิ่งในเจล', info: 'DNA มีประจุลบ เมื่อเปิดไฟจึงวิ่งเข้าหาขั้วบวก เนื้อเจลเป็นรูเล็ก ๆ คล้ายตาข่าย ชิ้นเล็กลอดได้ง่ายจึงไปไกลกว่าชิ้นใหญ่' },
  print: { name: 'ลายพิมพ์ DNA', info: 'DNA บางช่วงยาวไม่เท่ากันในแต่ละคน เมื่อแยกด้วยเจลจึงได้แถบต่างกัน ยกเว้นแฝดร่วมไข่ที่เกือบเหมือนกัน' },
  use: { name: 'นำไปใช้อะไรได้', info: 'ใช้หาผู้กระทำผิด พิสูจน์ความเป็นพ่อแม่ลูก และระบุตัวผู้ประสบภัย งานจริงตรวจ DNA หลายตำแหน่งเพื่อให้แน่ใจ' }
};

const SIZES = [[180, 240, 310, 380], [450, 560, 680, 820]]; // base pairs, two places on the DNA
const NAMES = ['หลักฐาน', 'ก', 'ข', 'ค'];
const CAPS = [0xdc2626, 0x2563eb, 0x16a34a, 0xf59e0b];
const DYE = 0x3b82f6;
const RUN_TIME = 8; // s

const STRIP = new THREE.Vector3(-0.42, 0.028, 0.12);
const GEL = { x: 0.05, y: 0.052, z: 0.11, w: 0.24, d: 0.2 };
const GAP = 0.07;
const tubeX = i => STRIP.x + (i - 1.5) * GAP;
const wellX = i => GEL.x + ((i + 0.5) / 4 - 0.5) * GEL.w;
const pick = list => list[Math.floor(Math.random() * list.length)];
const pair = list => {
  const a = pick(list);
  return [a, pick(list.filter(v => v !== a))];
};
/** Share of the gel a piece has crossed once `run` is 1. */
const reach = size => 0.92 - 0.67 * Math.log10(size / 100);

export class GelStation extends LabStation {
  constructor(room, basePosition) {
    super(room, basePosition, { title: 'ใครคือคนร้าย? สืบด้วย DNA', accent: '#1e4e8c', steps: STEPS, parts: PARTS });
    this.buildTubes();
    this.buildTank();
    this.micropipette([0.33, 0.03, 0.1]);
    compact(this.group, [this.ring]);
    this.onReset();
    this.refresh();
  }

  buildTubes() {
    put(this.group, rbox(0.32, 0.024, 0.075, 0.006), mat(0x94a3b8, 0.4, 0.3), STRIP.x, 0.032, STRIP.z);
    this.tubes = CAPS.map((cap, i) => {
      const t = microTube(cap, 1.3);
      t.position.set(tubeX(i), 0.036, STRIP.z);
      this.group.add(t);
      this.targets.push({ x: tubeX(i), y: 0.104, z: STRIP.z, r: 0.036, on: () => this.step === 0 && !this.lanes.includes(i), use: () => this.draw(i) });
      return t;
    });
    plate(this.group, NAMES, GAP * 4, 0.032, STRIP.x, 0.2);
  }

  /** Small lit read-out on a machine. */
  display(parent, w, h, x, y, z) {
    const canvas = document.createElement('canvas');
    canvas.width = 256;
    canvas.height = Math.round((256 * h) / w);
    const texture = new THREE.CanvasTexture(canvas);
    texture.colorSpace = THREE.SRGBColorSpace;
    const mesh = put(parent, new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ map: texture, toneMapped: false }), x, y, z);
    mesh.castShadow = false;
    let shown = null;
    return big => {
      if (shown === big) return;
      shown = big;
      const ctx = canvas.getContext('2d');
      ctx.fillStyle = '#06131c';
      ctx.fillRect(0, 0, 256, canvas.height);
      ctx.textAlign = 'center';
      ctx.fillStyle = '#4ade80';
      ctx.font = 'bold 46px monospace';
      ctx.fillText(big, 128, canvas.height / 2 + 16, 240);
      texture.needsUpdate = true;
    };
  }

  buildTank() {
    const { x, z, w, d } = GEL;
    const clear = glassMat(0xdbeafe, 0.22);
    const wall = (ww, dd, px, pz) => (put(this.group, rbox(ww, 0.05, dd, 0.003), clear, px, 0.047, pz).castShadow = false);
    put(this.group, rbox(w + 0.07, 0.008, d + 0.11, 0.004), mat(0xdfe7ee, 0.4), x, 0.026, z);
    [-1, 1].forEach(s => {
      wall(0.006, d + 0.1, x + s * (w / 2 + 0.028), z);
      wall(w + 0.06, 0.006, x, z + s * (d / 2 + 0.048));
      // Electrodes: minus behind the wells, plus at the far end of the run
      const colour = s < 0 ? 0x111827 : 0xdc2626;
      put(this.group, rbox(w + 0.03, 0.005, 0.005, 0.002), chrome(), x, 0.046, z + s * (d / 2 + 0.03));
      put(this.group, cylinder(0.007, 0.007, 0.022, 14), mat(colour, 0.4), x + w / 2 + 0.028, 0.08, z + s * (d / 2 + 0.03));
      put(this.group, tube([[x + w / 2 + 0.028, 0.09, z + s * (d / 2 + 0.03)], [x + w / 2 + 0.045, 0.12, z - 0.03 + s * 0.04], [x + 0.09, 0.1, -0.12], [x + 0.03 + s * 0.022, 0.07, -0.172]], 0.0035, 30, 8), mat(colour, 0.5));
    });
    const buffer = ownMat(0xbfe3f5, 0.08);
    Object.assign(buffer, { transparent: true, opacity: 0.22, depthWrite: false });
    put(this.group, new THREE.PlaneGeometry(w + 0.052, d + 0.09), buffer, x, 0.062, z).rotation.x = -Math.PI / 2;
    put(this.group, rbox(w + 0.01, 0.02, d + 0.01, 0.003), mat(0xc9d6de, 0.3), x, 0.04, z);

    const canvas = document.createElement('canvas');
    canvas.width = 480;
    canvas.height = 400;
    const map = new THREE.CanvasTexture(canvas);
    map.colorSpace = THREE.SRGBColorSpace;
    map.anisotropy = 8;
    this.gel = { ctx: canvas.getContext('2d'), map };
    const face = put(this.group, new THREE.PlaneGeometry(w, d), new THREE.MeshBasicMaterial({ map, toneMapped: false }), x, GEL.y, z);
    face.rotation.x = -Math.PI / 2;
    face.castShadow = false;
    this.addClick(face, { name: 'เจลอะกาโรส', part: 'gel' });
    for (let i = 0; i < 4; i++) this.targets.push({ x: wellX(i), y: 0.066, z: z - d / 2 + 0.014, r: 0.029, on: () => this.step === 0 && this.lanes[i] === null, use: () => this.load(i) });
    plate(this.group, ['1', '2', '3', '4'], w, 0.02, x, z + d / 2 + 0.078);

    // Power supply behind the tank
    put(this.group, rbox(0.2, 0.1, 0.13, 0.01), mat(0x334155, 0.45, 0.2), 0.08, 0.072, -0.24);
    this.volt = this.display(this.group, 0.12, 0.045, 0.08, 0.09, -0.174);
    [-1, 1].forEach(s => (put(this.group, cylinder(0.006, 0.006, 0.012, 12), mat(s < 0 ? 0x111827 : 0xdc2626, 0.4), 0.13 + s * 0.022, 0.05, -0.172).rotation.x = Math.PI / 2));
    put(this.group, cylinder(0.004, 0.004, 0.004, 10), darkSteel(), 0.02, 0.05, -0.174).rotation.x = Math.PI / 2;
  }

  /* ---------------- doing it ---------------- */

  draw(i) {
    if (this.loadIn !== null) return this.hint(`หยอด DNA ของ ${NAMES[this.loadIn]} ลงหลุมเจลก่อน`);
    this.loadIn = i;
    this.showDrop(DYE);
    this.tubes[i].fill(DYE, 0.4);
    sound.playStir();
  }

  load(well) {
    if (this.loadIn === null) return this.hint('ดูด DNA จากหลอดก่อน');
    this.lanes[well] = this.loadIn;
    this.loadIn = null;
    this.showDrop(null);
    sound.playLiquidDrop();
    this.paintGel();
    if (this.lanes.every(l => l !== null)) this.goStep(1);
  }

  controls() {
    if (this.step === 1) return [this.running ? { label: 'กำลังวิ่ง…', off: true } : { label: ':bolt: เปิดไฟ', on: true, fn: () => (this.running = true) }];
    if (this.step === 2) return [1, 2, 3].map(i => ({ label: `คือ ${NAMES[i]}`, on: true, fn: () => this.accuse(i) }));
    return [];
  }

  accuse(i) {
    if (i === this.culprit) return this.goStep(3);
    this.note = `ไม่ใช่ ${NAMES[i]}: มีแถบที่ไม่ตรงกับหลักฐาน`;
    this.dirty = true;
    this.say(this.note, undefined, '#b45309');
  }

  /* ---------------- the gel ---------------- */

  drawGel(ctx, x, y, w, h) {
    const glow = this.step >= 2; // under UV light
    ctx.fillStyle = glow ? '#150a26' : '#c7d9e4';
    ctx.fillRect(x, y, w, h);
    const top = y + h * 0.07;
    const lane = w / 4;
    const wide = lane * 0.62;
    const down = size => top + reach(size) * this.run * h * 0.93;
    const bar = (cx, at, thick, rgb) => {
      const fade = ctx.createLinearGradient(0, at - thick, 0, at + thick);
      fade.addColorStop(0, `rgba(${rgb},0)`);
      fade.addColorStop(0.5, `rgba(${rgb},1)`);
      fade.addColorStop(1, `rgba(${rgb},0)`);
      ctx.fillStyle = fade;
      ctx.fillRect(cx - wide / 2, at - thick, wide, thick * 2);
    };
    if (glow) {
      // Lines to follow across from the evidence
      ctx.strokeStyle = 'rgba(148,197,255,0.45)';
      ctx.lineWidth = 2;
      ctx.setLineDash([8, 8]);
      this.samples[0].forEach(size => {
        ctx.beginPath();
        ctx.moveTo(x, down(size));
        ctx.lineTo(x + w, down(size));
        ctx.stroke();
      });
      ctx.setLineDash([]);
    }
    this.lanes.forEach((who, i) => {
      const cx = x + (i + 0.5) * lane;
      ctx.fillStyle = glow ? '#2b1b45' : '#93aebf';
      ctx.fillRect(cx - wide / 2, top - h * 0.025, wide, h * 0.025);
      if (who === null) return;
      if (glow) this.samples[who].forEach(size => bar(cx, down(size), h * 0.024, '255,176,92'));
      else [[120, '37,99,235'], [900, '14,165,190']].forEach(([size, rgb]) => bar(cx, down(size), h * 0.026, rgb)); // only the dye shows
    });
  }

  paintGel() {
    this.drawGel(this.gel.ctx, 0, 0, 480, 400);
    this.gel.map.needsUpdate = true;
  }

  drawResult(ctx) {
    const [x, y, w, h] = [40, 200, 520, 290];
    this.drawGel(ctx, x, y, w, h);
    ctx.textAlign = 'center';
    this.lanes.forEach((who, i) => text(ctx, who === null ? '–' : NAMES[who], x + (i + 0.5) * (w / 4), 186, 30, who === 0 ? '#b91c1c' : '#132033', true, w / 4 - 8));
    ctx.textAlign = 'left';
    const lines = [
      ['1. ดูด DNA จากหลอด', '2. หยอดลงหลุมเจล', `หยอดแล้ว ${this.lanes.filter(l => l !== null).length}/4 หลุม`],
      ['DNA มีประจุลบ', 'วิ่งเข้าหาขั้วบวก', 'ชิ้นเล็กวิ่งไกลกว่า'],
      ['เทียบกับ “หลักฐาน”', 'ใครมีแถบตรงกัน', 'ทุกแถบ?'],
      [`คนร้ายคือ ${NAMES[this.culprit]}`, 'แถบ DNA ตรงกับ', 'หลักฐานทุกแถบ']
    ][this.step];
    lines.forEach((line, i) => text(ctx, line, 600, 240 + i * 52, 36, '#132033', i === 0, 400));
    if (this.note) this.note.split(': ').forEach((line, i) => text(ctx, line, 600, 420 + i * 44, 31, '#b45309', i === 0, 400));
    return true;
  }

  /* ---------------- running ---------------- */

  stepProgress() {
    return (this.step + [this.lanes.filter(l => l !== null).length / 4, this.run, 0][this.step]) / 3;
  }

  tick(time, delta) {
    if (this.running) {
      this.run = Math.min(1, this.run + delta / RUN_TIME);
      this.gelClock += delta;
      if (this.gelClock > 0.12) {
        this.gelClock = 0;
        this.paintGel();
      }
      if (this.run >= 1) {
        this.running = false;
        this.goStep(2);
      }
    }
    this.volt(this.running ? '100 V' : '0 V');
    this.live = this.running;
  }

  refresh() {
    super.refresh();
    if (this.gel && this.lanes) this.paintGel();
    this.note = '';
  }

  onReset() {
    // Three suspects with different profiles; one of them was there
    const people = [];
    while (people.length < 3) {
      const bands = SIZES.flatMap(pair).sort((a, b) => a - b);
      if (!people.some(p => p.join() === bands.join())) people.push(bands);
    }
    this.culprit = 1 + Math.floor(Math.random() * 3);
    this.samples = [people[this.culprit - 1], ...people];
    Object.assign(this, { lanes: Array(4).fill(null), loadIn: null, running: false, run: 0, gelClock: 0, note: '', live: false });
    this.tubes.forEach(t => t.fill(DYE, 1));
    this.showDrop(null);
    this.paintGel();
  }
}

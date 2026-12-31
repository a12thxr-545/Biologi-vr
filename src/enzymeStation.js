import * as THREE from 'three';
import { sound } from './audio.js';
import { text } from './panelKit.js';
import { LabStation, microTube, plate } from './labStation.js';
import { compact } from './models/compact.js';
import { mat, ownMat, enamel, put, rbox, lathe } from './models/kit.js';

/**
 * Amylase and temperature for upper secondary school. Starch with iodine is
 * blue-black; the enzyme breaks the starch down and the colour fades. Five
 * tubes are kept at five temperatures, and the palest shows the best one.
 */
const STEPS = [
  { title: 'หยดเอนไซม์ลงหลอดแป้งทั้ง 5', help: 'หยิบไมโครปิเปตต์ → ดูดเอนไซม์อะไมเลส 1 ครั้ง → หยดลงหลอดแป้งให้ครบ 5 หลอด' },
  { title: 'แช่หลอดที่อุณหภูมิต่างกัน 5 นาที', help: 'กดปุ่มเริ่ม แล้วดูสีน้ำเงินจางลง สีน้ำเงินคือแป้งที่ยังไม่ถูกย่อย' },
  { title: 'อุณหภูมิใดเอนไซม์ทำงานดีที่สุด', help: 'หลอดที่สีจางที่สุดคือหลอดที่แป้งถูกย่อยไปมากที่สุด' },
  { title: 'สรุปผลสำเร็จ!', help: 'กดชื่อหัวข้อเพื่ออ่านความรู้เพิ่ม' }
];

const PARTS = {
  amylase: { name: 'อะไมเลสคืออะไร', info: 'เอนไซม์ในน้ำลายและตับอ่อน ย่อยแป้งให้เป็นน้ำตาลมอลโทส อมข้าวไว้นาน ๆ แล้วรู้สึกหวานก็เพราะเอนไซม์นี้' },
  iodine: { name: 'ทำไมสีจางลง', info: 'ไอโอดีนทำปฏิกิริยากับแป้งได้สีน้ำเงินเข้ม เมื่อแป้งถูกย่อยเป็นน้ำตาล สีน้ำเงินจึงจางลง' },
  heat: { name: 'ผลของอุณหภูมิ', info: 'เย็นไป โมเลกุลเคลื่อนที่ช้าจึงชนกันน้อย ร้อนไป เอนไซม์เสียรูปร่าง (เสียสภาพ) จนจับกับแป้งไม่ได้ เอนไซม์ในคนทำงานดีที่ราว 37°C' }
};

// How much starch is gone after five minutes
const BATHS = [
  { temp: 10, gone: 0.16, color: 0x2563eb, why: 'เย็นไป เอนไซม์ทำงานช้า' },
  { temp: 25, gone: 0.55, color: 0x0ea5b7, why: 'ทำงานได้ แต่ยังไม่เร็วที่สุด' },
  { temp: 37, gone: 0.97, color: 0x16a34a },
  { temp: 50, gone: 0.6, color: 0xf59e0b, why: 'ร้อนไป เอนไซม์เริ่มเสียสภาพ' },
  { temp: 70, gone: 0.04, color: 0xdc2626, why: 'ร้อนมาก เอนไซม์เสียสภาพแล้ว' }
];
const BEST = 2;
const MINUTES = 5;
const WAIT = 9; // s played for those minutes
const BLUE = new THREE.Color(0x16205c);
const CLEAR = new THREE.Color(0xf3e6bd);
const ENZYME = 0x5eead4;
const ROW = { x: -0.17, z: 0.08, gap: 0.11 };
const STOCK = { x: -0.62, z: 0.1 };
const tubeX = i => ROW.x + (i - 2) * ROW.gap;

export class EnzymeStation extends LabStation {
  constructor(room, basePosition) {
    super(room, basePosition, { title: 'เอนไซม์กับอุณหภูมิ', accent: '#0f6b5c', steps: STEPS, parts: PARTS });
    this.buildBlock();
    this.buildStock();
    this.micropipette([0.3, 0.03, 0.1]);
    compact(this.group, [this.ring]);
    this.onReset();
    this.refresh();
  }

  /** Heating block: one hole for each temperature. */
  buildBlock() {
    put(this.group, rbox(0.6, 0.07, 0.15, 0.01), enamel(), ROW.x, 0.057, ROW.z);
    const glass = new THREE.MeshStandardMaterial({ color: 0xeaf3f7, transparent: true, opacity: 0.28, roughness: 0.1, depthWrite: false });
    this.tubes = BATHS.map((bath, i) => {
      const x = tubeX(i);
      put(this.group, rbox(0.09, 0.006, 0.12, 0.003), mat(bath.color, 0.45), x, 0.094, ROW.z);
      const g = new THREE.Group();
      g.position.set(x, 0.094, ROW.z);
      put(g, lathe([[0.017, 0], [0.017, 0.1], [0.0195, 0.104]], 24), glass).castShadow = false;
      const liquid = put(g, lathe([[0.0001, 0], [0.0155, 0], [0.0155, 0.068], [0.0001, 0.068]], 24), ownMat(0x16205c, 0.25));
      this.hitBox(g, 0.06, 0.12, 0.06, 0, 0.05, 0);
      this.group.add(g);
      this.addClick(g, { name: `แป้ง + ไอโอดีน ที่ ${bath.temp}°C`, part: 'iodine' });
      this.targets.push({ x, y: 0.2, z: ROW.z, r: 0.052, on: () => this.step === 0 && !this.dosed[i], use: () => this.dose(i) });
      return liquid;
    });
    plate(this.group, BATHS.map(b => `${b.temp}°C`), ROW.gap * 5, 0.04, ROW.x, 0.185);
  }

  buildStock() {
    put(this.group, rbox(0.1, 0.034, 0.09, 0.008), mat(0x94a3b8, 0.4, 0.3), STOCK.x, 0.038, STOCK.z);
    const t = microTube(0x0f766e, 1.7);
    t.position.set(STOCK.x, 0.036, STOCK.z);
    t.fill(ENZYME, 1);
    this.group.add(t);
    this.targets.push({ x: STOCK.x, y: 0.125, z: STOCK.z, r: 0.06, on: () => this.step === 0, use: () => this.draw() });
    plate(this.group, ['เอนไซม์อะไมเลส'], 0.18, 0.032, STOCK.x, 0.185);
  }

  /* ---------------- doing it ---------------- */

  draw() {
    if (this.loaded) return this.hint('ดูดแล้ว นำไปหยดลงหลอดแป้งได้เลย');
    this.loaded = true;
    this.showDrop(ENZYME);
    sound.playStir();
  }

  dose(i) {
    if (!this.loaded) return this.hint('ดูดเอนไซม์จากหลอดฝาเขียวก่อน');
    this.dosed[i] = true;
    sound.playLiquidDrop();
    if (!this.dosed.every(Boolean)) return;
    this.loaded = false;
    this.showDrop(null);
    this.goStep(1);
  }

  controls() {
    if (this.step === 1) return [this.running ? { label: 'กำลังแช่…', off: true } : { label: ':check: เริ่ม', on: true, fn: () => (this.running = true) }];
    if (this.step === 2) return BATHS.map((b, i) => ({ label: `${b.temp}°C`, on: true, fn: () => this.answer(i) }));
    return [];
  }

  answer(i) {
    if (i === BEST) return this.goStep(3);
    this.note = `${BATHS[i].temp}°C: ${BATHS[i].why}`;
    this.dirty = true;
    this.say(this.note, undefined, '#b45309');
  }

  /** Share of the starch broken down in tube i so far. */
  gone(i) {
    const { gone } = BATHS[i];
    return this.time >= 1 ? gone : gone * (1 - (1 - this.time) ** 1.6);
  }

  /* ---------------- result screen ---------------- */

  drawResult(ctx) {
    const [x, y, w, h] = [50, 190, 520, 240];
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(x, y, w, h);
    ctx.textAlign = 'center';
    BATHS.forEach((b, i) => {
      const cx = x + (i + 0.5) * (w / 5);
      const share = this.gone(i);
      const tall = share * (h - 44);
      ctx.fillStyle = `#${mix(share).getHexString()}`;
      ctx.fillRect(cx - 34, y + h - tall, 68, tall);
      ctx.strokeStyle = '#94a3b8';
      ctx.lineWidth = 2;
      ctx.strokeRect(cx - 34, y + h - tall, 68, tall);
      if (this.step > 0) text(ctx, `${Math.round(share * 100)}%`, cx, y + h - tall - 10, 26, '#132033', true);
      text(ctx, `${b.temp}°C`, cx, y + h + 36, 29, '#132033', true);
    });
    ctx.fillStyle = '#5b687c';
    ctx.fillRect(x, y + h, w, 3);
    text(ctx, 'แป้งที่ถูกย่อย (%)', x + w / 2, y + h + 72, 27, '#5b687c');
    ctx.textAlign = 'left';
    const lines = [
      ['1. ดูดเอนไซม์', '2. หยดลงหลอดแป้ง', `หยดแล้ว ${this.dosed.filter(Boolean).length}/5 หลอด`],
      [`เวลา ${(this.time * MINUTES).toFixed(1)} นาที`, 'สีน้ำเงิน = ยังมีแป้ง', 'สีจาง = ย่อยแล้ว'],
      ['หลอดใดสีจางที่สุด?', 'กดปุ่มอุณหภูมิ', 'เพื่อตอบ'],
      ['ดีที่สุดที่ 37°C', 'เย็นไป: ทำงานช้า', 'ร้อนไป: เสียสภาพ']
    ][this.step];
    lines.forEach((line, i) => text(ctx, line, 610, 240 + i * 52, 36, '#132033', i === 0, 390));
    if (this.note) this.note.split(': ').forEach((line, i) => text(ctx, line, 610, 420 + i * 44, 31, '#b45309', i === 0, 390));
    return true;
  }

  /* ---------------- running ---------------- */

  stepProgress() {
    return (this.step + [this.dosed.filter(Boolean).length / 5, this.time, 0][this.step]) / 3;
  }

  tick(time, delta) {
    this.live = this.running;
    if (!this.running) return;
    this.time = Math.min(1, this.time + delta / WAIT);
    this.paint();
    if (this.time < 1) return;
    this.running = false;
    this.goStep(2);
  }

  paint() {
    this.tubes.forEach((liquid, i) => liquid.material.color.copy(mix(this.gone(i))));
  }

  refresh() {
    super.refresh();
    this.note = '';
  }

  onReset() {
    Object.assign(this, { dosed: BATHS.map(() => false), loaded: false, running: false, time: 0, note: '', live: false });
    this.paint();
    this.showDrop(null);
  }
}

const mixed = new THREE.Color();
function mix(share) {
  return mixed.copy(BLUE).lerp(CLEAR, share ** 1.4);
}

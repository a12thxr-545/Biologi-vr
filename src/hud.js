import { EQUIPMENT_ITEMS, EQUIPMENT_COUNT } from './equipmentSetup.js';
import { icon, labelHtml } from './icons.js';
import { labQuest } from './labQuest.js';
import { BIOLOGY_DATA } from './quizData.js';
import { LUNG_CONDITIONS } from './lungStation.js';
import { FROG_STEPS, FROG_HELP, SYSTEMS, ORGANS } from './frogStation.js';

/**
 * Desktop/touch experiment dock and panel. Opening it never moves the view. It reads station state a few times a second and
 * drives the experiments through the same click path as the 3D objects, so
 * both ways of playing stay in step.
 */

const STATIONS = [
  { id: 'microscope', key: 'microStation', icon: 'microscope', tab: 'กล้อง' },
  { id: 'burn', key: 'burnStation', icon: 'flame', tab: 'เผาอาหาร' },
  { id: 'heart', key: 'heartStation', icon: 'heart', tab: 'ผ่าหัวใจ' },
  { id: 'dna', key: 'dnaStation', icon: 'dna', tab: 'สกัด DNA' },
  { id: 'lungs', key: 'lungStation', icon: 'lungs', tab: 'ปอดหมู' },
  { id: 'frog', key: 'frogStation', icon: 'frog', tab: 'ผ่ากบ' },
  { id: 'gel', key: 'gelStation', room: 'lab', icon: 'search', tab: 'คดี DNA' },
  { id: 'enzyme', key: 'enzymeStation', room: 'lab', icon: 'chart', tab: 'เอนไซม์' }
];

const roomOf = s => s.room || 'classroom';

export class MissionHUD {
  constructor(app) {
    this.app = app;
    this.root = document.getElementById('mission');
    this.tabs = document.getElementById('mission-tabs');
    this.body = document.getElementById('mission-body');
    this.selected = 'microscope';
    this.nearby = null;
    this.clock = 1;
    this.html = '';
    this.actions = [];
    this.open = false;
    document.getElementById('mission-toggle').addEventListener('click', () => this.setOpen(false));
    this.setupMenu();
    this.setupGuidance();

    this.tabs.addEventListener('click', e => {
      const tab = e.target.closest('[data-tab]');
      if (tab) this.choose(tab.dataset.tab);
    });
    this.body.addEventListener('click', e => {
      const button = e.target.closest('[data-act]');
      if (button) this.run(Number(button.dataset.act));
    });
    window.addEventListener('keydown', e => {
      const n = /^Digit([1-9])$/.exec(e.code);
      if (!n || !this.open || e.repeat || e.target.tagName === 'INPUT' || app.isLookingThroughEyepiece) return;
      if (document.querySelector('#quiz-modal:not(.hidden), #lab-notebook-modal:not(.hidden)')) return;
      this.run(Number(n[1]) - 1);
    });

    // The VR button reports missing support in its label; hide it in that case
    const vr = document.getElementById('vr-button');
    const syncVR = () => {
      const missing = /NOT|UNAVAILABLE|NEEDS|BLOCKED/i.test(vr.textContent);
      vr.toggleAttribute('data-unsupported', missing);
      document.body.classList.toggle('has-vr', !missing);
    };
    if (vr) {
      new MutationObserver(syncVR).observe(vr, { childList: true, characterData: true, subtree: true });
      syncVR();
    }
    this.render();
  }

  /** Header menu and the controls help it opens. */
  setupMenu() {
    const button = document.getElementById('menu-btn');
    const menu = document.getElementById('app-menu');
    const hint = document.getElementById('walk-hint');
    const set = open => {
      menu.classList.toggle('open', open);
      button.setAttribute('aria-expanded', open);
    };
    button.addEventListener('click', () => set(!menu.classList.contains('open')));
    menu.addEventListener('click', e => {
      if (e.target.closest('#help-btn')) hint.classList.add('open');
      set(false);
    });
    window.addEventListener('pointerdown', e => {
      if (!e.target.closest('#classroom-header')) set(false);
    });
    hint.addEventListener('click', () => hint.classList.remove('open'));
  }

  /** The step hint appears when it changes, then gets out of the way. */
  setupGuidance() {
    const banner = document.getElementById('guidance-banner');
    let timer;
    const flash = () => {
      banner.classList.add('show');
      clearTimeout(timer);
      timer = setTimeout(() => banner.classList.remove('show'), 7000);
    };
    new MutationObserver(flash).observe(banner, { childList: true, characterData: true, subtree: true });
    flash();
  }

  /** Dock click: show that experiment's panel without moving the view. */
  choose(id) {
    if (this.open && this.selected === id) return this.setOpen(false);
    this.selected = id;
    this.setOpen(true);
  }

  setOpen(open) {
    this.open = open;
    this.root.classList.toggle('closed', !open);
    this.render();
  }

  run(index) {
    const action = this.actions[index];
    if (!action || action.disabled) return;
    action.fn();
    this.app.refreshShadowsSoon();
    this.render();
  }

  /** Activate a station object exactly as if it had been clicked in 3D. */
  use(station, match) {
    const object = station.interactiveObjects.find(o => match(o.userData));
    if (object) this.app.activateInteractiveObject(object);
  }

  button(label, fn, { on = false, primary = false, disabled = false } = {}) {
    const i = this.actions.push({ fn, disabled }) - 1;
    const key = i < 9 ? ` title="คีย์ ${i + 1}"` : '';
    return `<button class="act${on ? ' on' : ''}${primary ? ' primary' : ''}" data-act="${i}"${key}${disabled ? ' disabled' : ''}>${labelHtml(label)}</button>`;
  }

  goTo(x, z, pitch = -0.42, eye = 1.65, yaw = 0) {
    const app = this.app;
    app.handsOn?.putBack();
    app.playerPosition.set(x, 0, z);
    app.playerEyeHeight = eye;
    app.yaw = yaw;
    app.pitch = pitch;
    app.cameraAnimation = null;
    app.updateCameraTransform();
  }

  update(delta) {
    this.clock += delta;
    if (this.clock < 0.2) return;
    this.clock = 0;

    // Walking up to a table opens its panel; walking away closes it
    const p = this.app.playerPosition;
    let near = null;
    let best = 1.7;
    STATIONS.filter(s => roomOf(s) === this.app.activeRoom).forEach(s => {
      const b = this.app[s.key].basePosition;
      const d = Math.hypot(p.x - b.x, p.z - b.z);
      if (d < best) [near, best] = [s.id, d];
    });
    if (near !== this.nearby) {
      this.nearby = near;
      if (near) this.selected = near;
      this.open = Boolean(near);
      this.root.classList.toggle('closed', !this.open);
    }
    this.render();
  }

  render() {
    this.actions = [];
    const { activeRoom } = this.app;
    // Changing rooms closes the other room's panel
    if (this.open && roomOf(STATIONS.find(s => s.id === this.selected)) !== activeRoom) {
      this.open = false;
      this.root.classList.add('closed');
    }
    const tabs = STATIONS.filter(s => roomOf(s) === activeRoom).map(s => `<button class="tab${this.open && s.id === this.selected ? ' active' : ''}${this.app[s.key].isPlaced ? '' : ' todo'}" data-tab="${s.id}"><b>${icon(s.icon)}</b>${s.tab}</button>`).join('');
    let body = '';
    if (this.open) {
      const info = STATIONS.find(s => s.id === this.selected);
      const station = this.app[info.key];
      body = station.isPlaced ? this[info.id](station) : this.setup(info);
    }
    // Only touch the DOM when something changed, so hover and focus survive
    if (tabs !== this.tabsHtml) this.tabs.innerHTML = this.tabsHtml = tabs;
    if (body !== this.html) this.body.innerHTML = this.html = body;
  }

  setup(info) {
    const manager = this.app.setupManager;
    const holding = manager.heldItemId;
    const item = EQUIPMENT_ITEMS[info.id];
    const count = `(${manager.getPlacedCount()}/${EQUIPMENT_COUNT})`;
    const how = item.cabinet
      ? `${info.id === 'frog' ? 'เปิดฝาตู้แล้วจับกบ' : 'เปิดตู้เย็นแล้วหยิบปอดหมู'} จาก${item.from} แล้วนำไปวางบนจุดวางที่โต๊ะ`
      : `หยิบ${info.icon} จากโต๊ะเบิกด้านหน้าขวา แล้วนำไปวางบนจุดวางที่โต๊ะ`;
    // Stand in front of wherever the thing is fetched from
    const spot = { frog: [6.35, 0.1, -Math.PI / 2, -0.5], lungs: [6.25, -1.4, -Math.PI / 2, -0.4] }[info.id];
    const label = info.id === 'frog' ? 'ไปที่ตู้กบ' : info.id === 'lungs' ? 'ไปที่ตู้เย็น' : 'ไปที่โต๊ะเบิกอุปกรณ์';
    const go = () => (spot ? this.goTo(spot[0], spot[1], spot[3], 1.65, spot[2]) : this.goTo(2.4, -3.9, -0.45));
    return `<h3>${item.cabinet ? 'ยังไม่ได้นำตัวอย่างมา' : 'ยังไม่ได้ตั้งอุปกรณ์'}</h3>
      <p>${how} ${count}</p>
      <div class="row" style="margin-top:10px">${this.button(holding === info.id ? 'ถืออยู่: เดินไปวางที่โต๊ะ' : label, go, { primary: true, disabled: holding === info.id })}</div>`;
  }

  microscope(st) {
    const done = labQuest.tasks.filter(t => t.done).length;
    const next = labQuest.tasks.find(t => !t.done);
    return `<span class="score">${done}/${labQuest.tasks.length}</span><h3>ส่องดูเซลล์</h3>
      <p>${next ? 'ขั้นต่อไป: ' + next.title : 'ครบทุกขั้นแล้ว เยี่ยมมาก!'}</p>
      <div class="progress"><i style="width:${(done / labQuest.tasks.length) * 100}%"></i></div>
      <div class="row">
        ${this.button(st.lightOn ? 'ปิดไฟ' : 'เปิดไฟ', () => this.use(st, d => d.isPowerSwitch), { on: st.lightOn })}
        ${this.button('เปลี่ยนสไลด์', () => { st.setSpecimen(this.nextSpecimen(st)); labQuest.completeTask('slide'); })}
        ${this.button('หยดสีย้อม', () => { st.applyStain(st.currentStain === 'iodine' ? 'methyleneBlue' : 'iodine'); labQuest.completeTask('stain'); }, { on: st.currentStain !== 'none' })}
        ${this.button(`เลนส์ ${st.currentObjective}x`, () => this.use(st, d => d.isNosepiece))}
        ${this.button(':eye: ก้มส่องกล้อง', () => this.app.toggleEyepieceView(true), { primary: true })}
      </div>
      <div class="note">ตัวอย่าง: ${BIOLOGY_DATA.specimens[st.currentSpecimen]?.nameTh ?? st.currentSpecimen}</div>`;
  }

  nextSpecimen(st) {
    const list = Object.keys(BIOLOGY_DATA.specimens);
    return list[(list.indexOf(st.currentSpecimen) + 1) % list.length];
  }

  burn(st) {
    return this.bench(st);
  }

  heart(st) {
    return this.bench(st);
  }

  dna(st) {
    return this.bench(st);
  }

  gel(st) {
    return this.bench(st);
  }

  enzyme(st) {
    return this.bench(st);
  }

  /** Panel shared by the step-by-step bench experiments. */
  bench(st) {
    const again = this.button('เริ่มใหม่', () => { this.app.handsOn?.putBack(); st.reset(); });
    if (!st.done) {
      // The same keys as on the bench console
      const keys = (st.controls?.() || []).map((k, i) => this.button(k.label, () => st.press(i), { primary: k.on, disabled: k.off })).join('');
      return `<h3>${st.title}</h3>
        <div class="progress"><i style="width:${Math.round(st.progress * 100)}%"></i></div>
        <p><b>ขั้นที่ ${st.step + 1}/${st.steps.length - 1}: ${st.steps[st.step].title}</b></p>
        <div class="note">${st.steps[st.step].help}</div>
        ${keys && `<div class="row" style="margin-top:10px">${keys}</div>`}
        <div class="row" style="margin-top:10px">${again}</div>
        <p style="margin-top:8px">คลิกซ้ำเร็ว ๆ เพื่อวางเครื่องมือ · Esc หรือคลิกขวาเพื่อเก็บเข้าที่</p>`;
    }
    const part = st.selected && st.parts[st.selected];
    return `<h3>${part ? part.name : 'สำเร็จแล้ว! เลือกหัวข้อเพื่ออ่าน'}</h3>
      ${part ? `<div class="note">${part.info}</div>` : ''}
      <div class="row" style="margin-top:10px">${Object.entries(st.parts).map(([id, p]) => this.button(p.name, () => st.select(id), { on: st.selected === id })).join('')}</div>
      <div class="row" style="margin-top:10px">${again}</div>`;
  }

  resetFrog(st) {
    this.app.handsOn?.putBack();
    st.reset();
  }

  lungs(st) {
    const bars = Object.entries(LUNG_CONDITIONS).map(([id, c]) => {
      const peak = Math.round((st.peaks[id] || 0) / 100) * 100;
      return `<div class="bar"><span>${c.label}</span><i><span style="width:${(peak / 2400) * 100}%;background:#9d3f52"></span></i><b>${peak || '?'}</b></div>`;
    }).join('');
    const rates = [12, 20, 40];
    return `<h3>ปอดหมูหายใจได้อย่างไร</h3>
      <p>กดค้างที่ลูกยางสีดำเพื่อบีบลมเข้า ปล่อยเมื่อไรลมจะออก</p>
      <div class="row" style="margin-top:8px">
        ${this.button('หายใจอัตโนมัติ', () => st.toggleAuto(), { on: st.auto })}
        ${this.button(`${st.rate} ครั้ง/นาที`, () => (st.rate = rates[(rates.indexOf(st.rate) + 1) % 3]))}
      </div>
      <h4>สภาพปอด</h4><div class="row">${Object.entries(LUNG_CONDITIONS).map(([id, c]) => this.button(c.label, () => st.setCondition(id), { on: st.condition === id })).join('')}</div>
      <div class="note">${LUNG_CONDITIONS[st.condition].note}</div>
      <h4>ปริมาตรลมสูงสุด (mL, ค่าจำลอง)</h4>${bars}
      <h4>สำรวจต่อ</h4><div class="row">${this.button('ดูหลอดลมและถุงลม', () => st.toggleAirways(), { on: st.airways })}${this.button(':lungs: หยิบปอดคืน', () => this.app.takeLungsBack())}</div>
      <div class="note">ลากชิ้นปอดและชิ้นตับจากจานไปหย่อนในบีกเกอร์ แล้วสังเกตว่าชิ้นไหนลอย</div>`;
  }

  frog(st) {
    if (st.step < 5) {
      return `<h3>ผ่าศึกษากบด้วยมือคุณเอง</h3>
        <div class="progress"><i style="width:${Math.round(st.progress * 100)}%"></i></div>
        <p><b>ขั้นที่ ${st.step + 1}/6: ${FROG_STEPS[st.step]}</b></p>
        <div class="note">${FROG_HELP[st.step]}</div>
        <div class="row" style="margin-top:10px">${this.button('เริ่มใหม่', () => this.resetFrog(st))}
          ${st.cutStarted ? '' : this.button(':frog: หยิบกบคืน', () => this.app.takeFrogBack())}</div>
        <p style="margin-top:8px">คลิกซ้ำเร็ว ๆ เพื่อวางเครื่องมือ · Esc หรือคลิกขวาเพื่อเก็บเข้าที่</p>`;
    }
    if (st.quiz) {
      const answered = st.quiz.answer !== null;
      return `<span class="score">ตอบถูก ${st.score.right}/${st.score.total}</span><h3>หา “${ORGANS[st.quiz.target].name}”</h3>
        <p>${answered ? labelHtml(st.quiz.answer === st.quiz.target ? ':check: ถูกต้อง!' : `:close: ที่คลิกคือ${ORGANS[st.quiz.answer].name}`) : 'คลิกอวัยวะบนตัวกบ'}</p>
        <div class="row" style="margin-top:10px">${this.button('ข้อต่อไป', () => st.startQuiz(), { primary: true })}${this.button('เลิกทาย', () => st.endQuiz())}</div>`;
    }
    const organ = st.selected && ORGANS[st.selected];
    return `<span class="score">ดูแล้ว ${st.found.size}/${Object.keys(ORGANS).length} อวัยวะ</span><h3>${organ ? organ.name : 'คลิกอวัยวะเพื่อดูข้อมูล'}</h3>
      ${organ ? `<div class="note">${organ.info}</div>` : ''}
      <h4>ระบบอวัยวะ (กดเพื่อซ่อน/แสดง)</h4><div class="row">${Object.entries(SYSTEMS).map(([id, label]) => this.button(label.replace('ระบบ', ''), () => st.toggleSystem(id), { on: !st.hidden.has(id) })).join('')}</div>
      <h4>เครื่องมือ</h4><div class="row">
        ${this.button('ป้ายชื่อ', () => st.toggleLabels(), { on: st.showLabels })}
        ${this.button('ทายอวัยวะ', () => st.startQuiz(), { primary: true })}
        ${this.button('เริ่มใหม่', () => this.resetFrog(st))}</div>
      <h4>เลือกจากรายชื่อ</h4><div class="row">${Object.entries(ORGANS).map(([id, o]) => this.button(o.name, () => st.select(id), { on: st.selected === id })).join('')}</div>`;
  }
}

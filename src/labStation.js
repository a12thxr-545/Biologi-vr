import * as THREE from 'three';
import { sound } from './audio.js';
import { BenchStation } from './benchStation.js';
import { panelBase, text } from './panelKit.js';
import { drawLabel, plain } from './icons.js';
import { compact } from './models/compact.js';
import { mat, ownMat, chrome, darkSteel, put, rbox, cylinder, lathe } from './models/kit.js';

/**
 * Base for the research-lab experiments: a micropipette that snaps to tubes
 * and wells, a console whose keys change with the step, and a wide result
 * screen. Keys are pressed with the pointer or with the pipette in hand; the
 * side panel shows the same ones.
 */
const KEYS = 6;
const CONSOLE = new THREE.Vector3(0.69, 0.055, 0.24);
const KEY_W = 0.156;

export class LabStation extends BenchStation {
  constructor(room, basePosition, options) {
    super(room, basePosition, options);
    this.room = 'lab';
    this.targets = []; // { x, y, z, r, on?(), use() } the pipette can go to
    this.aimAt = null;
    this.live = false; // the result screen is moving
    this.clock = 0;
    this.screen.stand.position.set(0.63, 0, -0.33);
    this.screen.stand.rotation.y = -0.2;
    this.screen.stand.scale.setScalar(0.98);
    this.buildConsole();
    this.ring = put(this.group, new THREE.TorusGeometry(0.017, 0.0022, 8, 28), new THREE.MeshBasicMaterial({ color: 0x22c55e }));
    this.ring.rotation.x = Math.PI / 2;
    this.ring.castShadow = false;
    this.ring.visible = false;
    this.ring.raycast = () => {};
  }

  /** Keys for the present step: { label, fn, on?, off? }; `off` only shows a value. */
  controls() {
    return [];
  }

  buildConsole() {
    const g = new THREE.Group();
    g.position.copy(CONSOLE);
    g.rotation.x = 0.32;
    put(g, rbox(0.5, 0.03, 0.19, 0.01), mat(0x27313d, 0.5, 0.2), 0, -0.017, 0);
    put(this.group, rbox(0.44, 0.04, 0.1, 0.008), mat(0x1c242e, 0.6, 0.2), CONSOLE.x, 0.035, CONSOLE.z - 0.03);
    this.group.add(g);
    this.keys = Array.from({ length: KEYS }, (_, i) => {
      const canvas = document.createElement('canvas');
      canvas.width = 256;
      canvas.height = 128;
      const texture = new THREE.CanvasTexture(canvas);
      texture.colorSpace = THREE.SRGBColorSpace;
      texture.anisotropy = 4;
      const mesh = put(g, new THREE.PlaneGeometry(KEY_W - 0.008, 0.078), new THREE.MeshBasicMaterial({ map: texture, toneMapped: false }), ((i % 3) - 1) * KEY_W, 0.0015, (Math.floor(i / 3) - 0.5) * 0.086);
      mesh.rotation.x = -Math.PI / 2;
      mesh.castShadow = false;
      this.addClick(mesh, { name: '', key: i });
      g.updateMatrix();
      const at = mesh.position.clone().applyMatrix4(g.matrix);
      this.targets.push({ x: at.x, y: at.y + 0.004, z: at.z, r: 0.045, key: true, on: () => Boolean(this.pads?.[i] && !this.pads[i].off), use: () => this.press(i) });
      return { mesh, canvas, texture, shown: null };
    });
  }

  press(i) {
    const pad = this.controls()[i];
    if (!pad || pad.off) return;
    sound.playMechanicalKnob();
    pad.fn();
    this.dirty = true;
    this.drawKeys();
  }

  drawKeys() {
    this.pads = this.controls();
    this.keys.forEach((key, i) => {
      const pad = this.pads[i];
      const look = pad ? `${pad.label}|${pad.on}|${pad.off}` : '';
      if (look === key.shown) return;
      key.shown = look;
      key.mesh.visible = Boolean(pad);
      if (!pad) return;
      key.mesh.userData.name = plain(pad.label);
      const ctx = key.canvas.getContext('2d');
      ctx.fillStyle = '#27313d';
      ctx.fillRect(0, 0, 256, 128);
      ctx.fillStyle = pad.off ? '#0b1420' : pad.on ? '#0f7b6c' : '#e8edf2';
      ctx.beginPath();
      ctx.roundRect(4, 4, 248, 120, 20);
      ctx.fill();
      ctx.fillStyle = pad.off ? '#7dd3fc' : pad.on ? '#ffffff' : '#132033';
      ctx.font = 'bold 42px sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      drawLabel(ctx, pad.label, 128, 66, 226);
      key.texture.needsUpdate = true;
    });
  }

  /** The target being pointed at: anywhere from the foot of a tube to its mouth counts. */
  nearest(p) {
    let best = null;
    let least = Infinity;
    const { from, to } = (this.aimAt && this.sight) || {};
    const miss = t => {
      if (!from || from.y <= t.y) return Math.hypot(p.x - t.x, p.z - t.z);
      let d = Infinity;
      for (let i = 0; i <= 4; i++) {
        const k = (from.y - THREE.MathUtils.lerp(Math.min(0.05, t.y), t.y, i / 4)) / (from.y - to.y);
        d = Math.min(d, Math.hypot(from.x + (to.x - from.x) * k - t.x, from.z + (to.z - from.z) * k - t.z));
      }
      return d;
    };
    this.targets.forEach(t => {
      const d = miss(t);
      if (d < t.r && d < least && (!t.on || t.on())) [best, least] = [t, d];
    });
    return best;
  }

  /** Adjustable pipette. One press does one thing at whatever it points to. */
  micropipette(home) {
    let used = false;
    // Post it hangs on
    put(this.group, cylinder(0.03, 0.034, 0.012, 24), darkSteel(), home[0], 0.029, home[2] - 0.035);
    put(this.group, cylinder(0.004, 0.004, 0.2, 10), chrome(), home[0], 0.13, home[2] - 0.045);
    put(this.group, rbox(0.03, 0.012, 0.03, 0.004), darkSteel(), home[0], 0.215, home[2] - 0.035);
    const group = this.tool({
      name: 'ไมโครปิเปตต์',
      home,
      height: 0.06,
      upright: true,
      lift: 0.05,
      view: { pos: [0.15, -0.21, -0.46], rot: [0.12, 0, 0.12] },
      surface: p => this.nearest(p)?.y ?? 0.04,
      enabled: () => !this.done,
      build: g => {
        this.tip = new THREE.Group();
        put(this.tip, lathe([[0.0008, 0], [0.0022, 0.012], [0.0052, 0.05], [0.0056, 0.056]], 14), ownMat(0xf2ead2, 0.35));
        this.drop = put(this.tip, lathe([[0.0011, 0.001], [0.0026, 0.012], [0.0046, 0.034], [0.0001, 0.034]], 12), ownMat(0x60a5fa, 0.2));
        this.drop.scale.set(1.12, 1, 1.12);
        g.add(this.tip);
        put(g, lathe([[0.004, 0.046], [0.0055, 0.09], [0.011, 0.105], [0.0135, 0.13], [0.0135, 0.2], [0.011, 0.212], [0.0001, 0.213]], 20), mat(0xe9edf1, 0.4));
        put(g, rbox(0.017, 0.045, 0.012, 0.004), mat(0x1d4ed8, 0.4), 0, 0.165, 0.009);
        put(g, rbox(0.034, 0.012, 0.018, 0.005), mat(0xe9edf1, 0.4), 0.014, 0.198, 0);
        put(g, cylinder(0.0045, 0.0045, 0.03, 12), chrome(), 0, 0.225, 0);
        put(g, cylinder(0.0085, 0.0085, 0.008, 18), mat(0x1d4ed8, 0.4), 0, 0.242, 0);
        this.hitBox(g, 0.06, 0.25, 0.06, 0, 0.125, 0);
      },
      down: (p, g) => {
        const t = this.nearest(p);
        if (t) g.position.set(t.x, t.y - 0.006, t.z);
        if (used) return;
        used = true;
        if (t) t.use();
        else this.hint('เล็งที่หลอด หลุม หรือปุ่มให้วงเขียวขึ้นก่อน');
        this.dirty = true;
      },
      up: () => (used = false)
    });
    compact(group, [this.tip]);
    const item = this.grabbables.at(-1);
    const { hold, putBack } = item;
    item.hold = p => {
      this.aimAt = p;
      hold(p);
    };
    item.putBack = () => {
      this.aimAt = null;
      putBack();
    };
    // A quick click on a tube is a use, not a failed attempt to put it down
    item.quiet = p => Boolean(this.nearest(p));
    return group;
  }

  /** What the tip holds: null or a colour. */
  showDrop(color) {
    this.drop.visible = color !== null;
    if (color !== null) this.drop.material.color.setHex(color);
  }

  handleClick(obj) {
    const d = obj.userData;
    if (d.owner !== this) return false;
    if (d.key !== undefined) {
      this.press(d.key);
      return true;
    }
    return super.handleClick(obj);
  }

  /** Draw the result below the heading; false leaves the list of steps. */
  drawResult() {
    return false;
  }

  updateScreen() {
    this.drawKeys();
    const { ctx, canvas, texture } = this.screen;
    if (this.done && this.selected) return super.updateScreen();
    panelBase(ctx, canvas.width, canvas.height, this.accent, this.title);
    if (this.drawResult(ctx) === false) return super.updateScreen();
    text(ctx, `${this.done ? '' : `${this.step + 1}. `}${this.steps[this.step].title}`, 32, 132, 32, '#132033', true, 960);
    texture.needsUpdate = true;
  }

  update(time, delta) {
    const t = this.aimAt && this.nearest(this.aimAt);
    this.ring.visible = Boolean(t && !t.key);
    if (t) this.ring.position.set(t.x, t.y + 0.002, t.z);
    this.clock += delta;
    if (this.live && this.clock > 0.2) {
      this.clock = 0;
      this.dirty = true;
    }
    super.update(time, delta);
  }
}

/** Snap-lid sample tube standing at the origin; `.fill(color, share)` shows what is in it. */
export function microTube(capColor, scale = 1) {
  const g = new THREE.Group();
  const wall = new THREE.MeshStandardMaterial({ color: 0xeaf3f7, transparent: true, opacity: 0.38, roughness: 0.15, depthWrite: false });
  put(g, lathe([[0.0001, 0], [0.004, 0.002], [0.0095, 0.02], [0.0105, 0.046], [0.0125, 0.047], [0.0125, 0.05]], 20), wall).castShadow = false;
  const inside = put(g, lathe([[0.0001, 0.0015], [0.0034, 0.003], [0.0085, 0.02], [0.0088, 0.024], [0.0001, 0.024]], 18), ownMat(0x93c5fd, 0.25));
  inside.castShadow = false;
  // Lid hinged open behind the mouth
  put(g, rbox(0.022, 0.022, 0.004, 0.003), mat(capColor, 0.45), 0, 0.061, -0.014).rotation.x = -0.25;
  g.scale.setScalar(scale);
  g.fill = (color, share = 1) => {
    inside.visible = share > 0;
    inside.scale.y = Math.max(0.05, share);
    if (color !== undefined && color !== null) inside.material.color.setHex(color);
  };
  return g;
}

/** Small printed plate lying on the bench. */
export function plate(parent, words, w, h, x, z, { bg = '#f8fafc', fg = '#132033', y = 0.026, tilt = 0.5 } = {}) {
  const canvas = document.createElement('canvas');
  canvas.width = Math.min(1024, Math.round(w * 4200));
  canvas.height = Math.round((canvas.width * h) / w);
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.fillStyle = fg;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = `bold ${Math.round(canvas.height * 0.62)}px sans-serif`;
  words.forEach((word, i) => ctx.fillText(word, (canvas.width * (i + 0.5)) / words.length, canvas.height * 0.54, (canvas.width / words.length) * 0.84));
  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = 8;
  const mesh = put(parent, new THREE.PlaneGeometry(w, h), new THREE.MeshStandardMaterial({ map, roughness: 0.7 }), x, y + (Math.sin(tilt) * h) / 2, z);
  mesh.rotation.x = tilt - Math.PI / 2;
  mesh.castShadow = false;
  return mesh;
}

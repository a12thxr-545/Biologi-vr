import * as THREE from 'three';
import { compact } from './compact.js';
import { specimen } from './specimens.js';
import {
  mat, chrome, rubber, glassMat, liquidMat, put, rbox, cylinder, sphere, lathe, tube, canvasTexture
} from './kit.js';

/** Laboratory glassware and containers. All sit with their base at y = 0. */

/** Print and trim too fine to see across the room: LooseProps hides it from afar. */
function closeUp(mesh) {
  mesh.userData.closeUp = true;
  return mesh;
}

/** Beaker with rolled lip, printed graduations and optional liquid. */
export function beaker(radius, height, { liquid = null, fill = 0.7, opacity = 0.55 } = {}) {
  const g = new THREE.Group();
  const r = radius;
  const shell = put(g, lathe([
    [0.0001, 0.004], [r * 0.9, 0.004], [r * 0.98, r * 0.1], [r, r * 0.2],
    [r, height * 0.96], [r * 1.07, height], [r * 1.03, height], [r * 0.955, height * 0.955],
    [r * 0.955, r * 0.22], [r * 0.87, r * 0.12], [0.0001, r * 0.1]
  ], 40), glassMat(0xe6f4f6, 0.16));
  shell.castShadow = false;

  const lip = put(g, new THREE.TorusGeometry(r * 1.07, r * 0.028, 8, 40), glassMat(0xffffff, 0.65), 0, height, 0);
  lip.rotation.x = Math.PI / 2;
  closeUp(lip);

  const scale = canvasTexture(128, 256, ctx => {
    ctx.strokeStyle = 'rgba(255,255,255,0.95)';
    ctx.fillStyle = 'rgba(255,255,255,0.95)';
    ctx.font = 'bold 20px sans-serif';
    for (let i = 1; i <= 8; i++) {
      const y = 256 - i * 28;
      ctx.lineWidth = i % 2 ? 2 : 4;
      ctx.beginPath();
      ctx.moveTo(20, y);
      ctx.lineTo(i % 2 ? 58 : 80, y);
      ctx.stroke();
      if (i % 2 === 0) ctx.fillText(String(i * 50), 86, y + 7);
    }
  });
  const marks = new THREE.Mesh(
    new THREE.CylinderGeometry(r * 1.004, r * 1.004, height * 0.82, 16, 1, true, -0.55, 1.1),
    new THREE.MeshBasicMaterial({ map: scale, transparent: true, depthWrite: false })
  );
  marks.position.y = height * 0.47;
  marks.userData.noShadow = true;
  closeUp(marks);
  g.add(marks);

  if (liquid !== null) {
    const h = height * fill;
    const body = put(g, cylinder(r * 0.95, r * 0.93, h, 32), liquidMat(liquid, opacity), 0, h / 2 + 0.008, 0);
    body.castShadow = false;
    g.userData.liquid = body;
  }
  return g;
}

/** Amber / coloured dropper bottle with pipette cap. Height about 0.14 m. */
export function dropperBottle(color, labelText) {
  const g = new THREE.Group();
  const body = put(g, lathe([
    [0.0001, 0], [0.029, 0.001], [0.034, 0.008], [0.034, 0.068],
    [0.026, 0.08], [0.014, 0.086], [0.014, 0.096]
  ]), liquidMat(color, 0.9));
  body.material.roughness = 0.08;

  if (labelText) {
    const tex = canvasTexture(256, 128, ctx => {
      ctx.fillStyle = '#fbfaf5';
      ctx.fillRect(0, 0, 256, 128);
      ctx.fillStyle = '#0f172a';
      ctx.font = 'bold 30px sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(labelText, 128, 74, 236);
    });
    const wrap = new THREE.Mesh(
      new THREE.CylinderGeometry(0.0345, 0.0345, 0.036, 20, 1, true, -1.2, 2.4),
      new THREE.MeshStandardMaterial({ map: tex, roughness: 0.6 })
    );
    wrap.position.y = 0.038;
    g.add(wrap);
  }

  const capMat = mat(0x111827, 0.4);
  put(g, cylinder(0.018, 0.018, 0.02, 20), capMat, 0, 0.104, 0);
  put(g, lathe([[0.012, 0], [0.008, 0.008], [0.013, 0.022], [0.011, 0.032], [0.0001, 0.036]], 16), rubber(), 0, 0.114, 0);
  return compact(g);
}

/** Stoppered specimen / blood tube. */
export function testTube(liquidColor, capColor, height = 0.11, radius = 0.017) {
  const g = new THREE.Group();
  const profile = [[0.0001, 0], [radius * 0.7, radius * 0.25], [radius, radius], [radius, height]];
  const shell = put(g, lathe(profile, 20), glassMat(0xffffff, 0.3));
  shell.castShadow = false;
  const r = radius * 0.84;
  put(g, lathe([
    [0.0001, 0.003], [r * 0.7, r * 0.3], [r, r], [r, height * 0.72], [0.0001, height * 0.72]
  ], 16), mat(liquidColor, 0.2));
  put(g, cylinder(radius * 1.15, radius * 1.05, 0.022, 20), mat(capColor, 0.45), 0, height + 0.006, 0);
  return compact(g);
}

/** Plastic transfer pipette standing upright. */
export function pipette(bulbColor = 0xef4444) {
  const g = new THREE.Group();
  put(g, lathe([[0.0015, 0], [0.003, 0.04], [0.007, 0.06], [0.007, 0.15], [0.009, 0.155]], 14), mat(0xe8eef0, 0.3));
  put(g, lathe([[0.009, 0], [0.014, 0.012], [0.013, 0.03], [0.0001, 0.04]], 16), mat(bulbColor, 0.5), 0, 0.152, 0);
  return compact(g);
}

/** Test-tube rack: two drilled boards on end posts. */
export function tubeRack(width, color = 0x8a5a2b) {
  const g = new THREE.Group();
  const wood = mat(color, 0.55);
  put(g, rbox(width, 0.018, 0.13, 0.006), wood, 0, 0.009, 0);
  put(g, rbox(width, 0.012, 0.075, 0.004), wood, 0, 0.076, -0.03);
  [-1, 1].forEach(s => {
    put(g, cylinder(0.007, 0.007, 0.07, 12), chrome(), s * (width / 2 - 0.014), 0.048, -0.03);
  });
  return compact(g);
}

const REAGENTS = [['NaCl', 'โซเดียมคลอไรด์'], ['HCl 1M', 'กรดไฮโดรคลอริก'], ['Iodine', 'สารละลายไอโอดีน'], ['Ethanol', 'เอทานอล 95%'],
  ['NaOH', 'โซเดียมไฮดรอกไซด์'], ['Glucose', 'กลูโคส 5%'], ['Benedict', 'สารละลายเบเนดิกต์'], ['Methylene', 'เมทิลีนบลู']];
const reagentLabels = [];

function reagentLabel(i) {
  if (!reagentLabels[i]) {
    const [name, thai] = REAGENTS[i];
    const map = canvasTexture(256, 160, (ctx, w, h) => {
      ctx.fillStyle = '#fbfaf4';
      ctx.fillRect(0, 0, w, h);
      ctx.fillStyle = ['#0f766e', '#b91c1c', '#92400e', '#1d4ed8'][i % 4];
      ctx.fillRect(0, 0, w, 30);
      ctx.fillStyle = '#0f172a';
      ctx.textAlign = 'center';
      ctx.font = 'bold 46px sans-serif';
      ctx.fillText(name, w / 2, 84, 230);
      ctx.font = '22px sans-serif';
      ctx.fillText(thai, w / 2, 122, 230);
    });
    reagentLabels[i] = new THREE.MeshStandardMaterial({ map, roughness: 0.65 });
  }
  return reagentLabels[i];
}

/** Name and Thai name printed on reagent bottle number `i`. */
export const reagentName = i => REAGENTS[i % REAGENTS.length];

/** Reagent bottle with rounded shoulder, printed label and ribbed screw cap. */
export function reagentBottle(color, height, capColor, label = null, plastic = false) {
  const g = new THREE.Group();
  const side = height * 0.66;
  const profile = [[0.0001, 0.002], [0.036, 0], [0.043, 0.004], [0.046, 0.012], [0.046, side]];
  for (let i = 1; i <= 6; i++) {
    const a = (i / 6) * (Math.PI / 2);
    profile.push([0.02 + 0.026 * Math.cos(a), side + height * 0.2 * Math.sin(a)]);
  }
  profile.push([0.02, height], [0.0225, height + 0.002]);
  const body = put(g, lathe(profile, 36), plastic ? mat(color, 0.35) : liquidMat(color, 0.78));
  if (!plastic) body.material.roughness = 0.06;
  // What is left inside, below the shoulder
  if (!plastic) put(g, cylinder(0.0415, 0.04, side * 0.8, 24), mat(new THREE.Color(color).multiplyScalar(0.62).getHex(), 0.3), 0, side * 0.4 + 0.006, 0);
  const cap = lathe([[0.0245, 0], [0.026, 0.002], [0.026, 0.026], [0.023, 0.03], [0.0001, 0.031]], 30);
  const pos = cap.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const a = Math.round((Math.atan2(pos.getZ(i), pos.getX(i)) / (Math.PI * 2)) * 30);
    if (a % 2 === 0 && Math.hypot(pos.getX(i), pos.getZ(i)) > 0.0255) pos.setXYZ(i, pos.getX(i) * 0.95, pos.getY(i), pos.getZ(i) * 0.95);
  }
  cap.computeVertexNormals();
  put(g, cap, mat(capColor, 0.45), 0, height - 0.004, 0);
  if (label !== null) {
    put(g, new THREE.CylinderGeometry(0.0464, 0.0464, side * 0.6, 24, 1, true, -1.25, 2.5), mat(0xe9e6dc, 0.65), 0, side * 0.5, 0);
    closeUp(put(g, new THREE.CylinderGeometry(0.0468, 0.0468, side * 0.6, 24, 1, true, -1.25, 2.5), reagentLabel(label % REAGENTS.length), 0, side * 0.5, 0));
  }
  return compact(g);
}

const jarLabels = {};
function jarLabel({ key, th, latin }) {
  return (jarLabels[key] ??= new THREE.MeshStandardMaterial({
    roughness: 0.8,
    map: canvasTexture(384, 160, (ctx, w, h) => {
      ctx.fillStyle = '#f5edd6';
      ctx.fillRect(0, 0, w, h);
      // Old paper: stained towards the edges
      const age = ctx.createRadialGradient(w / 2, h / 2, 40, w / 2, h / 2, w * 0.6);
      age.addColorStop(0, 'rgba(150,105,45,0)');
      age.addColorStop(1, 'rgba(150,105,45,0.32)');
      ctx.fillStyle = age;
      ctx.fillRect(0, 0, w, h);
      ctx.strokeStyle = '#6d4a22';
      ctx.lineWidth = 4;
      ctx.strokeRect(9, 9, w - 18, h - 18);
      ctx.lineWidth = 1.5;
      ctx.strokeRect(16, 16, w - 32, h - 32);
      ctx.fillStyle = '#33230f';
      ctx.textAlign = 'center';
      ctx.font = 'bold 52px sans-serif';
      ctx.fillText(th, w / 2, 76, w - 50);
      ctx.font = 'italic 34px serif';
      ctx.fillText(latin, w / 2, 126, w - 50);
    })
  }));
}

/** Tall specimen jar: thick glass, preserving fluid, ribbed lid and a sample (models/specimens.js) inside. */
export function specimenJar(info, turn = 0) {
  const g = new THREE.Group();
  put(g, lathe([[0.0001, 0], [0.08, 0.001], [0.088, 0.006], [0.09, 0.016], [0.09, 0.262], [0.087, 0.276], [0.076, 0.286], [0.073, 0.296]], 40), glassMat(info.tint, 0.1)).castShadow = false;
  // Fluid, with its surface a little below the shoulder
  put(g, lathe([[0.0001, 0.008], [0.082, 0.009], [0.0855, 0.018], [0.0855, 0.254], [0.084, 0.2525], [0.0001, 0.2515]], 32), liquidMat(info.tint, 0.13)).castShadow = false;
  const lid = lathe([[0.0755, 0], [0.079, 0.002], [0.079, 0.026], [0.076, 0.031], [0.06, 0.032], [0.058, 0.0305], [0.0001, 0.0305]], 48);
  const p = lid.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const tooth = Math.round((Math.atan2(p.getZ(i), p.getX(i)) / (Math.PI * 2)) * 48) % 2;
    if (tooth && Math.hypot(p.getX(i), p.getZ(i)) > 0.0785) p.setXYZ(i, p.getX(i) * 0.982, p.getY(i), p.getZ(i) * 0.982);
  }
  lid.computeVertexNormals();
  put(g, lid, mat(0x20262d, 0.42, 0.2), 0, 0.287, 0);
  put(g, new THREE.CylinderGeometry(0.0905, 0.0905, 0.05, 20, 1, true, -0.62, 1.24), mat(0xe6dfc8, 0.8), 0, 0.038, 0);
  closeUp(put(g, new THREE.CylinderGeometry(0.0911, 0.0911, 0.05, 20, 1, true, -0.62, 1.24), jarLabel(info), 0, 0.038, 0));
  const body = specimen(info.key, turn);
  body.position.y = 0.006;
  g.add(body);
  return compact(g);
}

import * as THREE from 'three';
import { compact } from './compact.js';
import {
  mat, chrome, rubber, glassMat, liquidMat, put, rbox, cylinder, sphere, lathe, tube, canvasTexture
} from './kit.js';

/** Laboratory glassware and containers. All sit with their base at y = 0. */

/** Beaker with rolled lip, printed graduations and optional liquid. */
export function beaker(radius, height, { liquid = null, fill = 0.7, opacity = 0.55 } = {}) {
  const g = new THREE.Group();
  const r = radius;
  const shell = put(g, lathe([
    [0.0001, 0.004], [r * 0.9, 0.004], [r * 0.98, r * 0.1], [r, r * 0.2],
    [r, height * 0.96], [r * 1.07, height]
  ], 36), glassMat());
  shell.castShadow = false;

  const lip = put(g, new THREE.TorusGeometry(r * 1.07, r * 0.028, 8, 40), glassMat(0xffffff, 0.65), 0, height, 0);
  lip.rotation.x = Math.PI / 2;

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
  put(g, lathe([[0.0015, 0], [0.003, 0.04], [0.007, 0.06], [0.007, 0.15], [0.009, 0.155]], 14), glassMat(0xffffff, 0.55));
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

/** Reagent bottle with shoulder and screw cap. */
export function reagentBottle(color, height, capColor) {
  const g = new THREE.Group();
  put(g, lathe([
    [0.0001, 0], [0.04, 0.001], [0.046, 0.01], [0.046, height * 0.72],
    [0.022, height * 0.9], [0.022, height]
  ]), liquidMat(color, 0.82));
  put(g, cylinder(0.027, 0.027, 0.03, 20), mat(capColor, 0.45), 0, height + 0.014, 0);
  return compact(g);
}

/** Specimen jar with lid and a preserved sample floating inside. */
export function specimenJar(tint, variant) {
  const g = new THREE.Group();
  put(g, lathe([[0.0001, 0], [0.082, 0.002], [0.09, 0.015], [0.09, 0.21], [0.07, 0.232]]), glassMat(tint, 0.3));
  put(g, cylinder(0.084, 0.082, 0.19, 24), liquidMat(tint, 0.22), 0, 0.105, 0);
  put(g, cylinder(0.074, 0.074, 0.028, 28), mat(0x20262d, 0.4, 0.3), 0, 0.246, 0);
  const flesh = mat([0xd98b7a, 0xc9b458, 0x8fae6b][variant % 3], 0.65);
  if (variant % 3 === 0) {
    put(g, tube([[0, 0.04, 0], [0.025, 0.08, 0.01], [-0.02, 0.12, 0], [0.01, 0.165, 0]], 0.018), flesh);
  } else if (variant % 3 === 1) {
    const body = put(g, sphere(0.035), flesh, 0, 0.11, 0);
    body.scale.set(0.8, 1.45, 0.8);
    for (let i = 0; i < 5; i++) {
      const a = (i / 5) * Math.PI * 2;
      put(g, tube([[0, 0.085, 0], [Math.cos(a) * 0.04, 0.055, Math.sin(a) * 0.04], [Math.cos(a) * 0.05, 0.03, Math.sin(a) * 0.05]], 0.004, 8, 6), flesh);
    }
  } else {
    put(g, cylinder(0.004, 0.005, 0.16, 8), flesh, 0, 0.1, 0);
    for (let i = 0; i < 8; i++) {
      const leaf = put(g, sphere(0.022, 10, 8), flesh, (i % 2 ? 0.025 : -0.025), 0.045 + i * 0.018, 0);
      leaf.scale.set(1.3, 0.35, 0.7);
      leaf.rotation.z = i % 2 ? 0.5 : -0.5;
    }
  }
  return compact(g);
}

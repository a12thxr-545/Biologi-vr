import * as THREE from 'three';
import { canvasTexture } from './kit.js';
import { surface, smears, noise } from '../textures.js';

/**
 * Wet tissue: near-white detail multiplied with a colour, so one drawing of
 * mottling and fine blood vessels serves every organ.
 */

/** A vessel that wanders and splits, thinning as it goes. */
function vessel(ctx, x, y, angle, width, colour, left) {
  ctx.strokeStyle = colour;
  while (width > 0.5 && left-- > 0) {
    ctx.lineWidth = width;
    ctx.beginPath();
    ctx.moveTo(x, y);
    angle += (Math.random() - 0.5) * 0.7;
    x += Math.cos(angle) * 13;
    y += Math.sin(angle) * 13;
    ctx.lineTo(x, y);
    ctx.stroke();
    if (Math.random() < 0.22) vessel(ctx, x, y, angle + (Math.random() < 0.5 ? 0.8 : -0.8), width * 0.65, colour, left);
    width *= 0.955;
  }
}

const KINDS = {
  organ: { base: '#f4ecea', mottle: ['rgba(120,20,20,0.1)', 'rgba(255,255,255,0.22)'], veins: 9, vein: 'rgba(110,10,20,0.3)' },
  muscle: { base: '#c9716c', mottle: ['rgba(110,20,25,0.16)', 'rgba(255,190,175,0.2)'], veins: 8, vein: 'rgba(120,15,25,0.35)', fibres: true },
  lining: { base: '#8c3f42', mottle: ['rgba(50,5,10,0.28)', 'rgba(220,130,120,0.16)'], veins: 14, vein: 'rgba(70,5,15,0.5)' },
  lung: { base: '#f0d3d2', mottle: ['rgba(150,50,60,0.16)', 'rgba(255,240,236,0.4)'], veins: 6, vein: 'rgba(150,40,55,0.22)', cells: true }
};
const maps = {};
let relief;

export function tissue(kind, options = {}) {
  const look = KINDS[kind];
  maps[kind] ??= canvasTexture(512, 512, (ctx, w) => {
    ctx.fillStyle = look.base;
    ctx.fillRect(0, 0, w, w);
    for (let i = 0; i < 260; i++) {
      const r = 6 + Math.random() * 34, x = Math.random() * w, y = Math.random() * w;
      const g = ctx.createRadialGradient(x, y, 0, x, y, r);
      const c = look.mottle[i % 2];
      g.addColorStop(0, c);
      g.addColorStop(1, c.replace(/[\d.]+\)$/, '0)'));
      ctx.fillStyle = g;
      ctx.fillRect(x - r, y - r, r * 2, r * 2);
    }
    if (look.fibres) for (let i = 0; i < 700; i++) {
      ctx.fillStyle = i % 2 ? 'rgba(255,215,205,0.1)' : 'rgba(90,10,15,0.1)';
      ctx.fillRect(Math.random() * w, Math.random() * w - 60, 1.4, 60 + Math.random() * 160);
    }
    if (look.cells) for (let i = 0; i < 420; i++) { // lobules, outlined like cracked glaze
      const x = Math.random() * w, y = Math.random() * w, r = 9 + Math.random() * 12;
      ctx.strokeStyle = 'rgba(150,60,70,0.13)';
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      for (let k = 0; k <= 6; k++) ctx.lineTo(x + Math.cos(k * 1.047) * r, y + Math.sin(k * 1.047) * r);
      ctx.stroke();
    }
    for (let i = 0; i < look.veins; i++) vessel(ctx, Math.random() * w, Math.random() * w, Math.random() * 6.3, 3.4, look.vein, 40);
  });
  relief ??= surface(256, 2, (c, s) => {
    noise(c, s, 128, 60, 2600, 3);
    smears(c, s, 40, 0.2);
  }, 1.1, [1.15, 0.8]);
  return new THREE.MeshPhysicalMaterial({
    map: maps[kind], normalMap: relief.normalMap, roughnessMap: relief.roughnessMap, normalScale: new THREE.Vector2(0.3, 0.3), clearcoatRoughness: 0.25, ...options
  });
}

import * as THREE from 'three';

/**
 * Procedural surface detail, applied once after the scene is built.
 * Textures are multiplied with each material's own colour, so they stay near
 * white and one texture serves every shade of wood, stone or cloth.
 */

function texture(size, repeat, draw, colorSpace = THREE.SRGBColorSpace) {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  draw(canvas.getContext('2d'), size);
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repeat, repeat);
  tex.colorSpace = colorSpace;
  tex.anisotropy = 8;
  return tex;
}

function noise(ctx, size, base, spread, count, dot) {
  ctx.fillStyle = `rgb(${base},${base},${base})`;
  ctx.fillRect(0, 0, size, size);
  for (let i = 0; i < count; i++) {
    const v = Math.round(base + (Math.random() - 0.5) * spread);
    ctx.fillStyle = `rgb(${v},${v},${v})`;
    ctx.fillRect(Math.random() * size, Math.random() * size, dot, dot);
  }
}

function wood(ctx, size) {
  ctx.fillStyle = '#eee4d8';
  ctx.fillRect(0, 0, size, size);
  for (let i = 0; i < 90; i++) {
    const y = Math.random() * size;
    const wave = 2 + Math.random() * 7;
    ctx.strokeStyle = `rgba(96, 56, 28, ${0.08 + Math.random() * 0.22})`;
    ctx.lineWidth = 0.6 + Math.random() * 2.6;
    ctx.beginPath();
    for (let x = 0; x <= size; x += 16) {
      const py = y + Math.sin((x / size) * Math.PI * 2 + i) * wave;
      if (x === 0) ctx.moveTo(x, py);
      else ctx.lineTo(x, py);
    }
    ctx.stroke();
  }
}

const hsl = { h: 0, s: 0, l: 0 };

export function enrichMaterials(root) {
  const grain = texture(512, 1, wood);
  const speckle = texture(256, 3, (c, s) => noise(c, s, 225, 60, 5000, 1.6));
  // Height maps for gentle surface relief
  const plaster = texture(256, 4, (c, s) => noise(c, s, 128, 90, 5000, 2), THREE.NoColorSpace);
  const cloth = texture(128, 6, (c, s) => {
    noise(c, s, 128, 40, 1500, 1);
    c.fillStyle = 'rgba(0,0,0,0.18)';
    for (let i = 0; i < s; i += 4) {
      c.fillRect(i, 0, 1, s);
      c.fillRect(0, i, s, 1);
    }
  }, THREE.NoColorSpace);

  const done = new Set();
  root.traverse(obj => {
    if (!obj.isMesh) return;
    const materials = Array.isArray(obj.material) ? obj.material : [obj.material];
    for (const m of materials) {
      if (!m?.isMeshStandardMaterial || done.has(m) || m.transparent || m.map) continue;
      done.add(m);
      m.color.getHSL(hsl, THREE.SRGBColorSpace);
      const metal = m.metalness > 0.45;
      const isWood = !metal && hsl.h > 0.04 && hsl.h < 0.12 && hsl.s > 0.3 && hsl.l > 0.14 && hsl.l < 0.48 && m.roughness > 0.3;
      if (isWood) {
        m.map = grain;
        m.roughness = 0.45;
      } else if (!metal && hsl.l < 0.2 && m.roughness < 0.5) {
        m.map = speckle; // epoxy worktops
      } else if (!metal && m.roughness >= 0.6 && hsl.l > 0.75) {
        m.bumpMap = hsl.s < 0.12 ? cloth : plaster;
        m.bumpScale = 0.6;
      } else if (!metal && m.roughness >= 0.6) {
        m.bumpMap = cloth;
        m.bumpScale = 0.8;
      } else continue;
      m.needsUpdate = true;
    }
  });
}

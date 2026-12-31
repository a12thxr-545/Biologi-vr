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

export function noise(ctx, size, base, spread, count, dot) {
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
  // Broad growth bands, then rings, then a mass of hair-fine pores
  for (let i = 0; i < 620; i++) {
    const kind = i < 26 ? 0 : i < 150 ? 1 : 2;
    const y = Math.random() * size;
    const wave = kind === 2 ? 1 + Math.random() * 2 : 3 + Math.random() * 8;
    ctx.strokeStyle = `rgba(96, 56, 28, ${[0.05, 0.1, 0.13][kind] * (0.5 + Math.random())})`;
    ctx.lineWidth = [12 + Math.random() * 26, 0.8 + Math.random() * 1.6, 0.5][kind];
    ctx.beginPath();
    for (let x = 0; x <= size; x += 16) {
      const py = y + Math.sin((x / size) * Math.PI * 2 + i) * wave;
      if (x === 0) ctx.moveTo(x, py);
      else ctx.lineTo(x, py);
    }
    ctx.stroke();
  }
}

/** Polished terrazzo in 4 × 4 tiles, as laid in most Thai schools. */
export function terrazzo() {
  return texture(1024, 1, (ctx, size) => {
    const tile = size / 4;
    const chips = ['#8f8a80', '#b9b1a3', '#6f6e6a', '#cfc7b6', '#a58f78', '#f3efe6'];
    for (let ty = 0; ty < 4; ty++) for (let tx = 0; tx < 4; tx++) {
      const tone = 212 + Math.random() * 9;
      ctx.save();
      ctx.beginPath();
      ctx.rect(tx * tile, ty * tile, tile, tile);
      ctx.clip();
      ctx.fillStyle = `rgb(${tone},${tone - 3},${tone - 11})`;
      ctx.fillRect(tx * tile, ty * tile, tile, tile);
      for (let i = 0; i < 2600; i++) {
        const r = 0.5 + Math.random() ** 4 * 3.4;
        ctx.globalAlpha = 0.25 + Math.random() * 0.4;
        ctx.fillStyle = chips[Math.floor(Math.random() * chips.length)];
        ctx.beginPath();
        ctx.ellipse(tx * tile + Math.random() * tile, ty * tile + Math.random() * tile, r, r * (0.5 + Math.random() * 0.5), Math.random() * 3, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }
    ctx.strokeStyle = '#8d887c';
    ctx.lineWidth = 3;
    for (let i = 0; i <= 4; i++) {
      ctx.beginPath();
      ctx.moveTo(i * tile, 0);
      ctx.lineTo(i * tile, size);
      ctx.moveTo(0, i * tile);
      ctx.lineTo(size, i * tile);
      ctx.stroke();
    }
  });
}

/** Cream wall with a sage band up to window height and a painted line above it. */
export function paintedWall() {
  const tex = texture(1024, 1, (ctx, size) => {
    ctx.fillStyle = '#f1ece0';
    ctx.fillRect(0, 0, size, size);
    const band = size * (1 - 0.95 / 3.8);
    ctx.fillStyle = '#b3c4b4';
    ctx.fillRect(0, band, size, size - band);
    ctx.fillStyle = '#6f8d7b';
    ctx.fillRect(0, band - 7, size, 7);
    // Roller marks and scuffs
    for (let i = 0; i < 5000; i++) {
      ctx.fillStyle = Math.random() > 0.5 ? 'rgba(255,255,255,0.03)' : 'rgba(60,60,40,0.012)';
      ctx.fillRect(Math.random() * size, Math.random() * size, 1.5, 6 + Math.random() * 22);
    }
    for (let i = 0; i < 40; i++) {
      ctx.fillStyle = 'rgba(40,50,45,0.06)';
      ctx.fillRect(Math.random() * size, size - Math.random() * 90, 6 + Math.random() * 26, 1.5);
    }
  });
  return tex;
}

/** Soft darkening where walls and ceiling meet, as an ambient-occlusion map. */
export function edgeShade() {
  return texture(256, 1, (ctx, size) => {
    ctx.fillStyle = '#fff';
    ctx.fillRect(0, 0, size, size);
    [[0, 0, 1, 0], [1, 0, 0, 0], [0, 0, 0, 1], [0, 1, 0, 0]].forEach(([x0, y0, x1, y1]) => {
      const g = ctx.createLinearGradient(x0 * size, y0 * size, x1 * size, y1 * size);
      g.addColorStop(0, 'rgba(0,0,0,0.5)');
      g.addColorStop(0.05, 'rgba(0,0,0,0.27)');
      g.addColorStop(0.16, 'rgba(0,0,0,0.09)');
      g.addColorStop(0.34, 'rgba(0,0,0,0)');
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, size, size);
    });
  }, THREE.NoColorSpace);
}

/** The same for a square floor `span` metres wide, plus the gloom under furniture. */
export function floorShade(span, footprints, depth = span) {
  const tex = texture(512, 1, (ctx, size) => {
    ctx.fillStyle = '#fff';
    ctx.fillRect(0, 0, size, size);
    const sx = size / span;
    const sz = size / depth;
    ctx.filter = `blur(${0.22 * sx}px)`;
    ctx.fillStyle = 'rgba(0,0,0,0.5)';
    footprints.forEach(([x0, x1, z0, z1]) => ctx.fillRect((x0 + span / 2) * sx, (z0 + depth / 2) * sz, (x1 - x0) * sx, (z1 - z0) * sz));
    ctx.lineWidth = 0.7 * sx;
    ctx.strokeStyle = 'rgba(0,0,0,0.38)';
    ctx.strokeRect(0.35 * sx, 0.35 * sz, size - 0.7 * sx, size - 0.7 * sz);
    ctx.filter = 'none';
  }, THREE.NoColorSpace);
  return tex;
}

/* ------------------------------------------------------------------ */
/* PBR surfaces: one height drawing gives a normal map and a roughness  */
/* map, so relief and shine always agree with each other.               */
/* ------------------------------------------------------------------ */

/**
 * @param draw   paints heights, white is high
 * @param relief how steep the bumps are
 * @param shine  [roughness of the lowest points, of the highest], times the material's own roughness
 */
export function surface(size, repeat, draw, relief, [low, high]) {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  draw(ctx, size);
  const height = ctx.getImageData(0, 0, size, size).data;
  const bumps = new Uint8Array(size * size * 4);
  const rough = new Uint8Array(size * size * 4);
  const at = (x, y) => height[(((y + size) % size) * size + ((x + size) % size)) * 4] / 255;
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const i = (y * size + x) * 4;
      const dx = (at(x - 1, y) - at(x + 1, y)) * relief;
      const dy = (at(x, y + 1) - at(x, y - 1)) * relief;
      const n = 1 / Math.hypot(dx, dy, 1);
      bumps[i] = (dx * n * 0.5 + 0.5) * 255;
      bumps[i + 1] = (dy * n * 0.5 + 0.5) * 255;
      bumps[i + 2] = (n * 0.5 + 0.5) * 255;
      rough[i] = bumps[i + 3] = rough[i + 3] = 255;
      rough[i + 1] = (low + (high - low) * at(x, y)) * 255; // three.js reads green
    }
  }
  const upload = data => {
    const tex = new THREE.DataTexture(data, size, size);
    tex.flipY = true; // rows run top to bottom, as they do in a canvas
    tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(...(Array.isArray(repeat) ? repeat : [repeat, repeat]));
    tex.magFilter = THREE.LinearFilter;
    tex.minFilter = THREE.LinearMipmapLinearFilter;
    tex.generateMipmaps = true;
    tex.anisotropy = 8;
    tex.needsUpdate = true;
    return tex;
  };
  return { normalMap: upload(bumps), roughnessMap: upload(rough) };
}

function dress(material, { normalMap, roughnessMap }, strength = 1) {
  if (normalMap) {
    material.normalMap = normalMap;
    material.normalScale.set(strength, strength);
  }
  if (roughnessMap) material.roughnessMap = roughnessMap;
  material.needsUpdate = true;
}

/** Large soft patches, as left by mopping, wiping and wear. */
export function smears(ctx, size, count, alpha) {
  for (let i = 0; i < count; i++) {
    const r = size * (0.06 + Math.random() * 0.16);
    const x = Math.random() * size, y = Math.random() * size;
    const tone = Math.random() > 0.5 ? 255 : 0;
    // Repeat across the edges so the texture tiles
    for (const ox of [-size, 0, size]) for (const oy of [-size, 0, size]) {
      const g = ctx.createRadialGradient(x + ox, y + oy, 0, x + ox, y + oy, r);
      g.addColorStop(0, `rgba(${tone},${tone},${tone},${alpha})`);
      g.addColorStop(1, `rgba(${tone},${tone},${tone},0)`);
      ctx.fillStyle = g;
      ctx.fillRect(x + ox - r, y + oy - r, r * 2, r * 2);
    }
  }
}

/** Polished floor: glossy tiles with matt, sunken joints. `tiles` per repeat, 0 for seamless vinyl. */
export function dressFloor(material, repeat, tiles = 4) {
  dress(material, surface(512, repeat, (c, s) => {
    noise(c, s, 200, 14, 6000, 2);
    smears(c, s, 22, 0.035);
    c.strokeStyle = '#000';
    c.lineWidth = 2.5;
    for (let i = 0; i <= tiles && tiles; i++) {
      c.beginPath();
      c.moveTo((i * s) / tiles, 0);
      c.lineTo((i * s) / tiles, s);
      c.moveTo(0, (i * s) / tiles);
      c.lineTo(s, (i * s) / tiles);
      c.stroke();
    }
  }, 1.1, [2.6, 0.62]), 0.5);
}

/** Roller-painted plaster. */
export function dressWall(material, repeatX, repeatY) {
  dress(material, surface(256, [repeatX, repeatY], (c, s) => {
    noise(c, s, 128, 80, 9000, 2);
    smears(c, s, 14, 0.08);
  }, 0.8, [1.1, 0.8]), 0.4);
}

/** Pitted acoustic ceiling tiles. */
export function dressCeiling(material, repeat) {
  dress(material, { normalMap: surface(256, repeat, (c, s) => {
    noise(c, s, 220, 16, 3000, 1);
    c.fillStyle = '#333';
    for (let i = 0; i < 700; i++) c.fillRect(Math.random() * s, Math.random() * s, 1 + Math.random() * 2, 1 + Math.random() * 2);
  }, 1.6, [1, 1]).normalMap }, 0.6);
}

const hsl = { h: 0, s: 0, l: 0 };

export function enrichMaterials(root) {
  const grain = texture(512, 1, wood);
  const speckle = texture(256, 3, (c, s) => noise(c, s, 225, 60, 5000, 1.6));
  const plaster = surface(256, 4, (c, s) => noise(c, s, 128, 90, 5000, 2), 0.9, [1, 0.85]);
  const planks = surface(512, 1, wood, 1.5, [1.7, 0.85]);
  const epoxy = surface(256, 1, (c, s) => {
    noise(c, s, 190, 22, 3000, 1.5);
    smears(c, s, 16, 0.14);
  }, 0.35, [1.9, 0.75]);
  // Fine lines all running one way, as on rolled steel
  const brushed = surface(256, 1, (c, s) => {
    noise(c, s, 150, 0, 0, 1);
    for (let i = 0; i < 1500; i++) {
      const v = Math.random() * 255;
      c.fillStyle = `rgba(${v},${v},${v},0.16)`;
      c.fillRect(0, Math.random() * s, s, 1);
    }
    smears(c, s, 10, 0.12);
  }, 0.12, [1.7, 0.6]);
  // Enamel, plastic and lacquer: flat, but never evenly shiny
  const handled = surface(256, 1, (c, s) => {
    noise(c, s, 150, 20, 2500, 1.5);
    smears(c, s, 18, 0.16);
  }, 0.1, [1.5, 0.65]);
  const cloth = surface(128, 6, (c, s) => {
    noise(c, s, 128, 40, 1500, 1);
    c.fillStyle = 'rgba(0,0,0,0.18)';
    for (let i = 0; i < s; i += 4) {
      c.fillRect(i, 0, 1, s);
      c.fillRect(0, i, s, 1);
    }
  }, 1.4, [1.05, 0.9]);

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
        dress(m, planks, 0.22);
      } else if (!metal && hsl.l < 0.2 && m.roughness < 0.5) {
        m.map = speckle; // epoxy worktops
        dress(m, epoxy, 0.5);
      } else if (!metal && m.roughness >= 0.6 && hsl.l > 0.75) {
        dress(m, hsl.s < 0.12 ? cloth : plaster, 0.45);
      } else if (!metal && m.roughness >= 0.6) {
        dress(m, cloth, 0.55);
      } else if (metal) {
        dress(m, brushed, 0.6);
      } else {
        dress(m, { roughnessMap: handled.roughnessMap });
      }
      m.needsUpdate = true;
    }
  });
}

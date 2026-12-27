/**
 * Specimen drawings for the eyepiece. Every shape comes from a seeded random
 * number, so the slide looks organic but stays put while the stage moves.
 */

const rand = (a, b = 0, c = 0) => {
  const n = Math.sin(a * 127.1 + b * 311.7 + c * 74.7) * 43758.5453;
  return n - Math.floor(n);
};

/** Irregular closed outline around (x, y). */
function blob(ctx, x, y, rx, ry, seed, wobble = 0.14, points = 14) {
  const at = i => {
    const k = ((i % points) + points) % points;
    const a = (k / points) * Math.PI * 2;
    const r = 1 + (rand(seed, k) - 0.5) * wobble * 2;
    return [x + Math.cos(a) * rx * r, y + Math.sin(a) * ry * r];
  };
  const mid = i => {
    const [ax, ay] = at(i);
    const [bx, by] = at(i + 1);
    return [(ax + bx) / 2, (ay + by) / 2];
  };
  ctx.beginPath();
  ctx.moveTo(...mid(-1));
  for (let i = 0; i < points; i++) ctx.quadraticCurveTo(...at(i), ...mid(i));
  ctx.closePath();
}

function grains(ctx, x, y, rx, ry, seed, count, color, size) {
  ctx.fillStyle = color;
  // One path for all dots: thousands of separate fills can crash the GPU
  ctx.beginPath();
  for (let i = 0; i < count; i++) {
    const a = rand(seed, i, 1) * Math.PI * 2;
    const r = Math.sqrt(rand(seed, i, 2));
    const px = x + Math.cos(a) * rx * r;
    const py = y + Math.sin(a) * ry * r;
    const pr = size * (0.5 + rand(seed, i, 3));
    ctx.moveTo(px + pr, py);
    ctx.arc(px, py, pr, 0, Math.PI * 2);
  }
  ctx.fill();
}

/** Visit the grid cells that are on screen, however far the stage has moved. */
function tiles(w, h, pan, cw, ch, visit) {
  const c0 = Math.floor((-pan.x - cw * 2) / cw);
  const c1 = Math.ceil((w - pan.x + cw) / cw);
  const r0 = Math.floor((-pan.y - ch * 2) / ch);
  const r1 = Math.ceil((h - pan.y + ch) / ch);
  for (let r = r0; r <= r1; r++) for (let c = c0; c <= c1; c++) visit(c, r);
}

const nucleusInk = (stainId, alpha) =>
  stainId === 'iodine' ? `rgba(146, 64, 14, ${alpha})`
    : stainId === 'methyleneBlue' ? `rgba(30, 58, 160, ${alpha})`
      : `rgba(90, 100, 110, ${alpha})`;

export function onion(ctx, w, h, mag, stain, stainId, pan) {
  const s = (mag / 10) * 1.15;
  const cw = 190 * s;
  const ch = 62 * s;
  tiles(w, h, pan, cw, ch, (c, r) => {
    const shift = rand(r, 7) * cw;
    const seed = rand(c, r) * 1000;
    // Corners are shared with neighbours, so walls meet without gaps
    const corner = (i, j) => [
      i * cw + shift + (rand(i, j, 3) - 0.5) * 26 * s,
      j * ch + (rand(i, j, 4) - 0.5) * 9 * s
    ];
    const pts = [corner(c, r), [corner(c, r)[0] + cw * 0.5, r * ch - 3 * s], corner(c + 1, r), corner(c + 1, r + 1), [corner(c, r + 1)[0] + cw * 0.5, (r + 1) * ch + 3 * s], corner(c, r + 1)];
    ctx.beginPath();
    pts.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)));
    ctx.closePath();
    ctx.fillStyle = `rgba(255, 252, 235, ${0.15 + rand(seed) * 0.35})`;
    ctx.fill();
    ctx.lineJoin = 'round';
    ctx.strokeStyle = 'rgba(96, 104, 52, 0.75)';
    ctx.lineWidth = 3.4 * s;
    ctx.stroke();
    ctx.strokeStyle = 'rgba(245, 248, 215, 0.6)';
    ctx.lineWidth = s;
    ctx.stroke();

    const x = shift + c * cw;
    const y = r * ch;
    grains(ctx, x + cw / 2, y + ch / 2, cw * 0.42, ch * 0.34, seed, mag < 10 ? 8 : 26, 'rgba(120, 112, 60, 0.22)', 1.4 * s);
    const nx = x + cw * (0.18 + rand(seed, 1) * 0.64);
    const ny = y + ch * (0.3 + rand(seed, 2) * 0.4);
    ctx.fillStyle = nucleusInk(stainId, stain.nucleusVisibility * 0.85);
    blob(ctx, nx, ny, 13 * s, 10 * s, seed, 0.08);
    ctx.fill();
    grains(ctx, nx, ny, 9 * s, 7 * s, seed + 5, mag >= 40 ? 18 : mag < 10 ? 3 : 8, nucleusInk(stainId, stain.nucleusVisibility), 1.2 * s);
  });
}

export function cheek(ctx, w, h, mag, stain, stainId, pan) {
  const s = mag / 10;
  const gap = 230 * s;
  tiles(w, h, pan, gap, gap, (c, r) => {
    const seed = rand(c, r, 9) * 1000;
    if (rand(seed) < 0.22) return;
    const x = c * gap + (rand(seed, 1) - 0.5) * gap * 0.55;
    const y = r * gap + (rand(seed, 2) - 0.5) * gap * 0.55;
    const R = (62 + rand(seed, 3) * 34) * s;
    blob(ctx, x, y, R, R * 0.82, seed, 0.2, 11);
    ctx.fillStyle = stainId === 'methyleneBlue' ? 'rgba(110, 160, 235, 0.32)' : 'rgba(180, 170, 160, 0.2)';
    ctx.fill();
    ctx.strokeStyle = 'rgba(70, 90, 140, 0.55)';
    ctx.lineWidth = 1.8 * s;
    ctx.stroke();
    // A folded edge, as flat cheek cells often show
    ctx.beginPath();
    ctx.moveTo(x - R * 0.6, y - R * 0.2);
    ctx.quadraticCurveTo(x - R * 0.2, y - R * 0.55, x + R * 0.35, y - R * 0.45);
    ctx.stroke();
    grains(ctx, x, y, R * 0.75, R * 0.6, seed + 2, 70, 'rgba(60, 80, 130, 0.3)', 1.3 * s);
    ctx.fillStyle = nucleusInk(stainId, stain.nucleusVisibility);
    blob(ctx, x + R * 0.08, y + R * 0.04, 15 * s, 13 * s, seed + 3, 0.07);
    ctx.fill();
    grains(ctx, x + R * 0.02, y + R * 0.1, 60 * s, 45 * s, seed + 4, 14, 'rgba(35, 40, 90, 0.5)', 1.6 * s); // bacteria
  });
}

const CELL_SPRITE = 128;
let redCells = null;

function redCellSprites() {
  return (redCells ||= [11, 37, 59, 83, 101, 131].map(seed => {
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = CELL_SPRITE;
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    const mid = CELL_SPRITE / 2;
    const R = mid * 0.92;
    const g = ctx.createRadialGradient(mid, mid, 0, mid, mid, R);
    g.addColorStop(0, 'rgba(252, 215, 214, 0.9)');
    g.addColorStop(0.35, 'rgba(235, 145, 148, 0.92)');
    g.addColorStop(0.72, 'rgba(196, 66, 86, 0.95)');
    g.addColorStop(1, 'rgba(160, 48, 72, 0.9)');
    ctx.fillStyle = g;
    blob(ctx, mid, mid, R, R * (0.9 + rand(seed, 5) * 0.1), seed, 0.04, 12);
    ctx.fill();
    return canvas;
  }));
}

function redCell(ctx, x, y, R, seed) {
  const sprites = redCellSprites();
  const size = (R * 2) / 0.92;
  ctx.drawImage(sprites[Math.floor(rand(seed, 8) * sprites.length)], x - size / 2, y - size / 2, size, size);
}

export function blood(ctx, w, h, mag, stain, stainId, pan) {
  const s = mag / 10;
  const gap = 39 * s;
  tiles(w, h, pan, gap, gap, (c, r) => {
    const seed = rand(c, r, 17) * 1000;
    if (rand(seed) < 0.16) return;
    const x = c * gap + (rand(seed, 1) - 0.5) * gap * 0.7;
    const y = r * gap + (rand(seed, 2) - 0.5) * gap * 0.7;
    redCell(ctx, x, y, (16 + rand(seed, 3) * 2.5) * s, seed);
    if (rand(seed, 6) < 0.05) grains(ctx, x + 18 * s, y - 8 * s, 6 * s, 6 * s, seed, 4, 'rgba(105, 60, 160, 0.85)', 2 * s);
  });

  // White cells: a neutrophil and a lymphocyte
  const ink = nucleusInk('methyleneBlue', stain.nucleusVisibility);
  const white = (x, y, R, lobes, seed) => {
    ctx.fillStyle = 'rgba(232, 222, 245, 0.97)';
    blob(ctx, x, y, R, R, seed, 0.05);
    ctx.fill();
    grains(ctx, x, y, R * 0.85, R * 0.85, seed, 130, 'rgba(150, 110, 180, 0.45)', s);
    ctx.fillStyle = ink;
    lobes.forEach(([dx, dy, lr], i) => {
      blob(ctx, x + dx * R, y + dy * R, lr * R, lr * R * 0.85, seed + i, 0.2);
      ctx.fill();
    });
    ctx.strokeStyle = ink;
    ctx.lineWidth = 1.1 * s;
    ctx.beginPath();
    lobes.forEach(([dx, dy], i) => (i ? ctx.lineTo(x + dx * R, y + dy * R) : ctx.moveTo(x + dx * R, y + dy * R)));
    ctx.stroke();
  };
  white(w * 0.5, h * 0.5, 34 * s, [[-0.38, -0.2, 0.3], [0.2, -0.36, 0.27], [0.34, 0.24, 0.31], [-0.14, 0.42, 0.24]], 41);
  white(w * 0.76, h * 0.3, 23 * s, [[0.04, 0.02, 0.72]], 77);
}

export function paramecium(ctx, w, h, mag, stain, stainId, pan) {
  const s = mag / 10;
  const now = performance.now() * 0.001;
  // Drifting debris and bacteria in the pond water
  tiles(w, h, pan, 110 * s, 110 * s, (c, r) => {
    const seed = rand(c, r, 23) * 1000;
    grains(ctx, c * 110 * s, r * 110 * s, 60 * s, 60 * s, seed, 5, 'rgba(70, 110, 80, 0.35)', 1.8 * s);
  });

  const swimmer = (x, y, size, angle, seed) => {
    const L = 135 * size;
    const W = 46 * size;
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(angle);
    const outline = () => {
      ctx.beginPath();
      ctx.moveTo(-L, 0);
      ctx.bezierCurveTo(-L * 0.8, -W * 1.15, L * 0.35, -W * 1.2, L, -W * 0.25);
      ctx.bezierCurveTo(L * 1.12, W * 0.35, L * 0.5, W * 0.95, L * 0.05, W * 0.72);
      ctx.bezierCurveTo(-L * 0.35, W * 0.55, -L * 0.9, W * 0.75, -L, 0);
    };
    // Cilia beat in a travelling wave
    ctx.strokeStyle = 'rgba(40, 100, 75, 0.55)';
    ctx.lineWidth = size;
    for (let i = 0; i < 130; i++) {
      const a = (i / 130) * Math.PI * 2;
      const bx = Math.cos(a) * L * 0.98;
      const by = Math.sin(a) * W * (Math.sin(a) > 0 ? 0.74 : 0.94);
      const beat = Math.sin(now * 14 + i * 0.7) * 0.45;
      ctx.beginPath();
      ctx.moveTo(bx, by);
      ctx.lineTo(bx + Math.cos(a + beat) * 11 * size, by + Math.sin(a + beat) * 11 * size);
      ctx.stroke();
    }
    outline();
    ctx.fillStyle = 'rgba(176, 214, 180, 0.75)';
    ctx.fill();
    ctx.strokeStyle = 'rgba(36, 92, 68, 0.85)';
    ctx.lineWidth = 3 * size;
    ctx.stroke();
    grains(ctx, 0, 0, L * 0.8, W * 0.62, seed, 170, 'rgba(62, 98, 50, 0.4)', 2.2 * size);
    // Oral groove
    ctx.strokeStyle = 'rgba(36, 92, 68, 0.6)';
    ctx.lineWidth = 6 * size;
    ctx.beginPath();
    ctx.moveTo(L * 0.6, W * 0.5);
    ctx.quadraticCurveTo(L * 0.2, W * 0.05, -L * 0.12, W * 0.16);
    ctx.stroke();
    ctx.fillStyle = nucleusInk(stainId, stain.nucleusVisibility * 0.9);
    blob(ctx, -L * 0.1, -W * 0.14, 34 * size, 19 * size, seed, 0.1);
    ctx.fill();
    blob(ctx, L * 0.13, -W * 0.36, 8 * size, 8 * size, seed + 1, 0.1);
    ctx.fill();
    // Contractile vacuoles fill and empty
    [-0.6, 0.58].forEach((px, i) => {
      const r = (10 + Math.sin(now * 2 + i * Math.PI) * 5) * size;
      ctx.fillStyle = 'rgba(235, 250, 255, 0.9)';
      ctx.beginPath();
      ctx.arc(L * px, -W * 0.08, r, 0, Math.PI * 2);
      ctx.fill();
      ctx.lineWidth = 1.5 * size;
      ctx.stroke();
    });
    for (let i = 0; i < 6; i++) {
      ctx.fillStyle = 'rgba(190, 120, 50, 0.55)';
      ctx.beginPath();
      ctx.arc((rand(seed, i, 8) - 0.6) * L, (rand(seed, i, 9) - 0.3) * W, (4 + rand(seed, i) * 5) * size, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  };
  swimmer(w * 0.5 + Math.sin(now * 0.7) * 12 * s, h * 0.5 + Math.cos(now * 0.9) * 8 * s, s * 1.4, -0.2 + Math.sin(now * 0.5) * 0.08, 11);
  swimmer(w * 0.18, h * 0.22, s * 0.55, 0.9, 29);
}

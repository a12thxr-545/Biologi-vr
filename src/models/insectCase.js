import * as THREE from 'three';
import { mat, put, rbox, canvasTexture } from './kit.js';

/** Framed collections on the back wall of the cabinet: butterflies, beetles or pressed leaves. */

const TITLES = [['ใบไม้อัดแห้ง', 'Herbarium'], ['ด้วงปีกแข็ง', 'Coleoptera'], ['ผีเสื้อ', 'Lepidoptera']];
const [W, H] = [1536, 384];

const mirror = (c, draw) => [-1, 1].forEach(s => {
  c.save();
  c.scale(s, 1);
  draw();
  c.restore();
});

function butterfly(c, [base, edge, spot], seed) {
  const wing = (path, tone) => {
    const shade = c.createRadialGradient(6, 0, 6, 30, 0, 110);
    shade.addColorStop(0, edge);
    shade.addColorStop(0.25, tone);
    shade.addColorStop(0.75, tone);
    shade.addColorStop(1, edge);
    const p = new Path2D(path);
    c.fillStyle = shade;
    c.fill(p);
    c.save();
    c.clip(p);
    c.strokeStyle = edge;
    c.lineWidth = 1.6;
    for (let i = -7; i < 9; i++) {
      c.beginPath();
      c.moveTo(4, 0);
      c.quadraticCurveTo(45, i * 9, 118, i * 19);
      c.stroke();
    }
    c.lineWidth = 13;
    c.stroke(p);
    c.fillStyle = spot;
    for (let i = 0; i < 9; i++) {
      const a = -1.05 + i * 0.27;
      c.beginPath();
      c.ellipse(4 + Math.cos(a) * (88 - (i > 4) * 22), Math.sin(a) * 84, 3.6, 2.6, a, 0, 7);
      c.fill();
    }
    c.restore();
    c.strokeStyle = 'rgba(20,12,8,0.7)';
    c.lineWidth = 1.5;
    c.stroke(p);
  };
  mirror(c, () => {
    wing('M4 2 C 40 6, 78 14, 74 48 C 70 78, 44 88, 30 70 C 18 54, 8 26, 4 2 Z', base);
    if (seed % 2) wing('M34 66 C 38 80, 36 92, 42 104 C 34 104, 27 88, 26 66 Z', base);
    wing('M4 0 C 18 -44, 62 -84, 104 -82 C 112 -58, 92 -14, 60 4 C 38 12, 14 10, 4 0 Z', base);
    c.strokeStyle = '#1d130d';
    c.lineWidth = 2;
    c.beginPath();
    c.moveTo(1, -26);
    c.quadraticCurveTo(10, -52, 24, -64);
    c.stroke();
    c.beginPath();
    c.arc(24, -65, 3, 0, 7);
    c.fillStyle = '#1d130d';
    c.fill();
  });
  const body = c.createLinearGradient(-7, 0, 7, 0);
  body.addColorStop(0, '#1b110b');
  body.addColorStop(0.45, '#6b5038');
  body.addColorStop(1, '#1b110b');
  c.fillStyle = body;
  [[0, -22, 5, 6], [0, -6, 6.5, 13], [0, 26, 4.8, 24]].forEach(e => {
    c.beginPath();
    c.ellipse(...e, 0, 0, 7);
    c.fill();
  });
}

function beetle(c, [light, dark], seed) {
  c.strokeStyle = '#17110c';
  c.lineCap = 'round';
  mirror(c, () => {
    [[-24, -58, -78], [4, 8, 28], [26, 52, 88]].forEach(([y, k, e]) => {
      c.lineWidth = 6;
      c.beginPath();
      c.moveTo(20, y);
      c.lineTo(50, k);
      c.stroke();
      c.lineWidth = 3.5;
      c.lineTo(64, e);
      c.stroke();
    });
    // Stag beetles carry jaws, the others feelers
    c.lineWidth = seed % 2 ? 7 : 2.5;
    c.beginPath();
    c.moveTo(8, -70);
    if (seed % 2) c.bezierCurveTo(34, -86, 28, -112, 8, -116);
    else c.quadraticCurveTo(30, -92, 46, -88);
    c.stroke();
  });
  const shell = (x, y, w, h) => {
    const g = c.createRadialGradient(x - w * 0.35, y - h * 0.4, 2, x, y, Math.max(w, h) * 1.1);
    g.addColorStop(0, '#ffffff');
    g.addColorStop(0.14, light);
    g.addColorStop(1, dark);
    c.fillStyle = g;
    c.beginPath();
    c.ellipse(x, y, w, h, 0, 0, 7);
    c.fill();
  };
  shell(0, -66, 15, 12);
  shell(0, -42, 27, 20);
  shell(0, 24, 35, 54);
  c.strokeStyle = 'rgba(0,0,0,0.65)';
  c.lineWidth = 2.5;
  c.beginPath();
  c.moveTo(0, -28);
  c.lineTo(0, 77);
  c.stroke();
  c.lineWidth = 1;
  c.strokeStyle = 'rgba(0,0,0,0.28)';
  mirror(c, () => [9, 17, 25].forEach(x => {
    c.beginPath();
    c.moveTo(x, -20);
    c.quadraticCurveTo(x * 1.25, 28, x * 0.5, 70);
    c.stroke();
  }));
}

function leaf(c, [light, dark], seed) {
  const lobes = [1, 5, 1, 3, 1, 7][seed % 6];
  c.strokeStyle = '#5b4426';
  c.lineWidth = 4;
  c.beginPath();
  c.moveTo(0, 60);
  c.quadraticCurveTo(4, 90, -6, 116);
  c.stroke();
  for (let i = 0; i < lobes; i++) {
    c.save();
    c.translate(0, 58);
    c.rotate(((i - (lobes - 1) / 2) * 2.5) / Math.max(3, lobes));
    const long = lobes === 1 ? 168 : 138 - Math.abs(i - (lobes - 1) / 2) * 16;
    const wide = lobes === 1 ? 44 + (seed % 4) * 8 : 24;
    const g = c.createLinearGradient(-wide, 0, wide, 0);
    g.addColorStop(0, dark);
    g.addColorStop(0.49, light);
    g.addColorStop(0.52, dark);
    g.addColorStop(1, light);
    c.fillStyle = g;
    c.beginPath();
    c.moveTo(0, 0);
    c.bezierCurveTo(-wide * 1.3, -long * 0.3, -wide * 0.8, -long * 0.75, 0, -long);
    c.bezierCurveTo(wide * 0.8, -long * 0.75, wide * 1.3, -long * 0.3, 0, 0);
    c.fill();
    c.strokeStyle = 'rgba(235,225,180,0.6)';
    c.lineWidth = 2;
    c.beginPath();
    c.moveTo(0, 0);
    c.lineTo(0, -long * 0.95);
    c.stroke();
    c.lineWidth = 1;
    for (let k = 1; k < 9; k++) mirror(c, () => {
      const w = wide * 0.85 * Math.sin(Math.min(1, k / 9 + 0.12) * Math.PI);
      c.beginPath();
      c.moveTo(0, -long * k * 0.1);
      c.quadraticCurveTo(w * 0.5, -long * (k * 0.1 + 0.03), w, -long * (k * 0.1 + 0.1));
      c.stroke();
    });
    c.restore();
  }
}

const KINDS = [
  { draw: leaf, scale: 1.05, y: 20, colours: [['#8a9a4e', '#56682c'], ['#a8683a', '#6e3a1d'], ['#6f8a52', '#3f5a30'], ['#b48a3c', '#7d5a20'], ['#7c8f58', '#4c5f33'], ['#97503a', '#5c2a1e']] },
  { draw: beetle, scale: 0.98, y: 14, colours: [['#3f7f56', '#0b2417'], ['#5a3a24', '#160c07'], ['#3c6f9c', '#0a1b33'], ['#7a2f22', '#1f0906'], ['#a5842c', '#33240a'], ['#454a55', '#0b0d12']] },
  { draw: butterfly, scale: 1.18, y: 4, colours: [['#d9822b', '#1d130d', '#f7f0df'], ['#efe2a8', '#2a2118', '#c4502e'], ['#3f86c9', '#0d1626', '#dfeefa'], ['#f1ede0', '#4a4238', '#2d2a26'], ['#4f9a77', '#0e1f1a', '#e9e07a'], ['#8f3d2a', '#1f0f0b', '#f0c67c']] }
];

export function insectCase(kind) {
  const g = new THREE.Group();
  const map = canvasTexture(W, H, c => {
    c.fillStyle = '#f3eddc';
    c.fillRect(0, 0, W, H);
    for (let i = 0; i < 2500; i++) {
      c.fillStyle = `rgba(120,95,55,${Math.random() * 0.09})`;
      c.fillRect(Math.random() * W, Math.random() * H, 2, 2);
    }
    const { draw, scale, y, colours } = KINDS[kind];
    colours.forEach((set, i) => {
      c.save();
      c.translate(W * ((i + 0.5) / 6), H * 0.44 + y);
      c.scale(scale, scale);
      c.shadowColor = 'rgba(50,35,15,0.45)';
      c.shadowBlur = 9;
      c.shadowOffsetX = 5;
      c.shadowOffsetY = 7;
      draw(c, set, i);
      c.restore();
      // Pin and number slip
      if (kind) {
        c.fillStyle = '#c9ced3';
        c.beginPath();
        c.arc(W * ((i + 0.5) / 6), H * 0.44, 4, 0, 7);
        c.fill();
      }
      c.fillStyle = '#fffdf5';
      c.fillRect(W * ((i + 0.5) / 6) - 34, H - 44, 68, 24);
      c.fillStyle = '#4a3820';
      c.font = '17px sans-serif';
      c.textAlign = 'center';
      c.fillText(`No. ${kind * 6 + i + 1}`, W * ((i + 0.5) / 6), H - 26);
    });
    c.fillStyle = '#4a3820';
    c.textAlign = 'left';
    c.font = 'bold 24px sans-serif';
    c.fillText(TITLES[kind][0], 16, 32);
    c.font = 'italic 20px serif';
    c.fillText(TITLES[kind][1], 16, 56);
  });
  const [w, h] = [1.08, 0.27];
  put(g, new THREE.PlaneGeometry(w, h), new THREE.MeshStandardMaterial({ map, roughness: 0.85 }), 0, 0, 0.012).castShadow = false;
  const wood = mat(0x3a2618, 0.5);
  [-1, 1].forEach(s => {
    put(g, rbox(w + 0.04, 0.022, 0.03, 0.005), wood, 0, s * (h / 2 + 0.009), 0.012);
    put(g, rbox(0.022, h, 0.03, 0.005), wood, s * (w / 2 + 0.009), 0, 0.012);
  });
  return g;
}

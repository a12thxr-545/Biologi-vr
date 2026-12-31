import * as THREE from 'three';
import { compact } from './compact.js';
import {
  mat, chrome, steel, darkSteel, rubber, brass, put, rbox, cylinder, sphere, lathe, tube, bone, merged, glassMat
} from './kit.js';
import { specimenJar } from './vessels.js';
import { SPECIMENS } from './specimens.js';
import { insectCase } from './insectCase.js';
import { fuse, loose } from './props.js';

/** Height-adjustable stool with a padded seat and five-star caster base. */
export function labStool() {
  const g = new THREE.Group();
  put(g, lathe([
    [0.0001, 0.595], [0.17, 0.595], [0.2, 0.61], [0.205, 0.64], [0.19, 0.66], [0.11, 0.668], [0.0001, 0.66]
  ], 32), mat(0x1f5f7a, 0.6));
  put(g, cylinder(0.11, 0.09, 0.035, 24), darkSteel(), 0, 0.575, 0);
  put(g, cylinder(0.022, 0.022, 0.24, 20), chrome(), 0, 0.45, 0);
  put(g, cylinder(0.034, 0.038, 0.28, 20), darkSteel(), 0, 0.21, 0);
  const ring = put(g, new THREE.TorusGeometry(0.17, 0.012, 10, 36), chrome(), 0, 0.27, 0);
  ring.rotation.x = Math.PI / 2;

  const spokes = [];
  const legs = [];
  const casters = [];
  for (let i = 0; i < 5; i++) {
    const a = (i / 5) * Math.PI * 2;
    const c = Math.cos(a);
    const s = Math.sin(a);
    spokes.push(tube([[0, 0.27, 0], [c * 0.17, 0.27, s * 0.17]], 0.007, 2, 8));
    legs.push(tube([[0, 0.11, 0], [c * 0.14, 0.085, s * 0.14], [c * 0.29, 0.055, s * 0.29]], 0.018, 8, 8));
    const wheel = new THREE.CylinderGeometry(0.03, 0.03, 0.032, 14);
    wheel.rotateZ(Math.PI / 2);
    wheel.rotateY(-a);
    wheel.translate(c * 0.29, 0.03, s * 0.29);
    casters.push(wheel);
  }
  merged(g, spokes, chrome());
  merged(g, legs, darkSteel());
  merged(g, casters, rubber());
  return compact(g);
}

/**
 * Wet-lab bench. Origin is the middle of the worktop; `height` reaches the floor.
 */
export function labBench(width, depth, height, topMaterial) {
  const g = new THREE.Group();
  put(g, rbox(width, 0.06, depth, 0.018, 3), topMaterial);
  put(g, rbox(width - 0.1, 0.085, depth - 0.12, 0.008), mat(0xdbe1e6, 0.5, 0.15), 0, -0.07, 0);

  const legGeos = [];
  const feet = [];
  [-1, 1].forEach(sx => {
    [-1, 1].forEach(sz => {
      const x = sx * (width / 2 - 0.08);
      const z = sz * (depth / 2 - 0.08);
      const leg = rbox(0.055, height - 0.05, 0.055, 0.012);
      leg.translate(x, -height / 2 - 0.005, z);
      legGeos.push(leg);
      const foot = new THREE.CylinderGeometry(0.035, 0.042, 0.03, 16);
      foot.translate(x, -height + 0.015, z);
      feet.push(foot);
    });
    const rail = rbox(0.04, 0.04, depth - 0.16, 0.008);
    rail.translate(sx * (width / 2 - 0.08), -height + 0.14, 0);
    legGeos.push(rail);
  });
  const back = rbox(width - 0.16, 0.04, 0.04, 0.008);
  back.translate(0, -height + 0.14, -(depth / 2 - 0.08));
  legGeos.push(back);
  merged(g, legGeos, steel());
  merged(g, feet, rubber());

  // Modesty panel and power sockets at the back
  put(g, rbox(width - 0.22, 0.28, 0.018, 0.006), mat(0x9fb4c2, 0.55, 0.1), 0, -0.27, -(depth / 2 - 0.08));
  [-0.3, 0.3].forEach(f => {
    put(g, rbox(0.11, 0.065, 0.012, 0.004), mat(0xf4f6f7, 0.4), f * width, -0.075, depth / 2 - 0.056);
    [-0.022, 0.022].forEach(dx => {
      put(g, cylinder(0.01, 0.01, 0.004, 12), rubber(), f * width + dx, -0.075, depth / 2 - 0.048).rotation.x = Math.PI / 2;
    });
  });
  return compact(g);
}

/** Gooseneck laboratory faucet with a small sink insert. Base at y = 0. */
export function faucet({ lever: fixed = true, insert = true } = {}) {
  const g = new THREE.Group();
  if (insert) {
    put(g, rbox(0.2, 0.008, 0.15, 0.003), steel(), 0, 0.004, 0.11);
    put(g, rbox(0.16, 0.004, 0.11, 0.002), darkSteel(), 0, 0.01, 0.11);
  }
  put(g, cylinder(0.022, 0.028, 0.04, 18), chrome(), 0, 0.02, 0);
  put(g, tube([[0, 0.03, 0], [0, 0.2, 0], [0, 0.26, 0.03], [0, 0.25, 0.09], [0, 0.19, 0.11]], 0.01), chrome());
  if (fixed) put(g, rbox(0.07, 0.012, 0.018, 0.005), mat(0x1d4ed8, 0.35, 0.4), 0.04, 0.055, 0).rotation.z = 0.25;
  return compact(g);
}

/** Full articulated anatomy skeleton on a wheeled stand. Base at floor level. */
export function skeleton() {
  const g = new THREE.Group();
  const b = mat(0xece3cc, 0.62, 0);
  const dark = mat(0x3a3128, 0.9, 0);

  put(g, lathe([[0.0001, 0.02], [0.3, 0.02], [0.32, 0.045], [0.24, 0.07], [0.03, 0.085]], 32), darkSteel());
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * Math.PI * 2 + 0.4;
    put(g, sphere(0.028, 10, 8), rubber(), Math.cos(a) * 0.27, 0.025, Math.sin(a) * 0.27);
  }
  put(g, cylinder(0.014, 0.014, 1.84, 12), chrome(), 0, 0.98, -0.09);
  put(g, tube([[0, 1.9, -0.09], [0, 1.93, -0.03], [0, 1.88, 0.01]], 0.007, 10, 8), chrome());

  // Skull
  put(g, sphere(0.095, 28, 22), b, 0, 1.77, 0).scale.set(0.9, 1, 1.02);
  put(g, rbox(0.105, 0.052, 0.075, 0.024, 3), b, 0, 1.705, 0.035);
  put(g, tube([[-0.055, 1.705, 0.02], [-0.04, 1.662, 0.07], [0, 1.652, 0.085], [0.04, 1.662, 0.07], [0.055, 1.705, 0.02]], 0.011, 20, 8), b);
  [-1, 1].forEach(s => put(g, sphere(0.024, 14, 10), dark, s * 0.033, 1.765, 0.08).scale.set(1, 0.9, 0.55));
  put(g, new THREE.ConeGeometry(0.012, 0.026, 3), dark, 0, 1.732, 0.093);
  for (let i = -4; i <= 4; i++) {
    put(g, rbox(0.0075, 0.013, 0.006, 0.002), mat(0xfaf7ee, 0.3), i * 0.009, 1.682, 0.083 - Math.abs(i) * 0.0022);
  }

  // Spine
  for (let i = 0; i < 20; i++) {
    const y = 1.01 + i * 0.033;
    const z = -0.035 + Math.sin(i * 0.3) * 0.022;
    put(g, cylinder(0.026 - i * 0.0005, 0.028 - i * 0.0005, 0.024, 14), b, 0, y, z);
    put(g, rbox(0.012, 0.012, 0.035, 0.005), b, 0, y - 0.006, z - 0.035);
  }

  // Rib cage, sternum and clavicles
  for (let i = 0; i < 9; i++) {
    const y = 1.52 - i * 0.034;
    const w = 0.095 + Math.sin((i / 9) * Math.PI * 0.85 + 0.35) * 0.06;
    [-1, 1].forEach(s => {
      put(g, tube([
        [0, y + 0.012, -0.05], [s * w * 0.75, y, -0.045], [s * w, y - 0.012, 0.015],
        [s * w * 0.72, y - 0.03, 0.078], [s * (i < 7 ? 0.015 : 0.07), y - 0.036, 0.088]
      ], 0.0062, 20, 6), b);
    });
  }
  put(g, rbox(0.032, 0.21, 0.014, 0.006), b, 0, 1.39, 0.09);
  [-1, 1].forEach(s => {
    bone(g, [s * 0.015, 1.515, 0.082], [s * 0.19, 1.55, 0.01], 0.008, b);
    const scapula = put(g, new THREE.ConeGeometry(0.052, 0.13, 3), b, s * 0.11, 1.45, -0.07);
    scapula.rotation.set(Math.PI, s * 0.4, 0);
    scapula.scale.z = 0.2;
    // Arm
    put(g, sphere(0.024, 12, 10), b, s * 0.2, 1.53, 0);
    bone(g, [s * 0.205, 1.52, 0], [s * 0.245, 1.22, 0], 0.013, b);
    bone(g, [s * 0.25, 1.215, 0.006], [s * 0.278, 0.955, 0.02], 0.008, b);
    bone(g, [s * 0.235, 1.215, -0.008], [s * 0.255, 0.955, 0.008], 0.007, b);
    put(g, rbox(0.04, 0.035, 0.02, 0.008), b, s * 0.27, 0.93, 0.015);
    for (let f = 0; f < 4; f++) {
      const x = s * (0.252 + f * 0.012);
      bone(g, [x, 0.915, 0.016], [x + s * 0.008, 0.835 + Math.abs(f - 1.5) * 0.012, 0.022], 0.0035, b);
    }
    // Pelvis
    const ilium = put(g, sphere(0.07, 18, 14), b, s * 0.07, 0.975, -0.015);
    ilium.scale.set(0.95, 1.05, 0.34);
    ilium.rotation.set(-0.2, s * 0.55, -s * 0.25);
    put(g, tube([[s * 0.11, 0.95, 0], [s * 0.07, 0.89, 0.04], [0, 0.9, 0.05]], 0.012, 12, 8), b);
    // Leg
    put(g, sphere(0.027, 12, 10), b, s * 0.095, 0.915, 0);
    bone(g, [s * 0.105, 0.915, 0], [s * 0.085, 0.52, 0.008], 0.017, b);
    put(g, sphere(0.022, 12, 10), b, s * 0.085, 0.505, 0.035).scale.z = 0.6;
    bone(g, [s * 0.083, 0.5, 0.006], [s * 0.083, 0.14, 0], 0.014, b);
    bone(g, [s * 0.112, 0.48, -0.006], [s * 0.108, 0.15, -0.008], 0.006, b);
    put(g, rbox(0.05, 0.035, 0.055, 0.015), b, s * 0.085, 0.12, 0.005);
    for (let f = 0; f < 4; f++) {
      const x = s * (0.064 + f * 0.014);
      bone(g, [x, 0.115, 0.02], [x + s * (f - 1.5) * 0.004, 0.095, 0.12 - f * 0.008], 0.005, b);
    }
  });
  put(g, new THREE.ConeGeometry(0.045, 0.12, 8), b, 0, 0.955, -0.035).rotation.x = Math.PI + 0.25;
  return compact(g);
}

// What stands on each shelf, by its place in SPECIMENS
const SHELVES = [[0, 6, 4, 2], [3, 1, 0, 5], [7, 2, 0, 1]];

/** Specimen cabinet with jars and mounted collections. Faces +Z. */
export function specimenCabinet() {
  const g = new THREE.Group();
  const wood = mat(0x6d4c33, 0.55);
  put(g, rbox(2.4, 2.6, 0.04, 0.008), mat(0x4b3423, 0.65), 0, 0, -0.26);
  // Slate blue lining: pale squid and dark centipede both stand out against it
  put(g, rbox(2.33, 2.36, 0.008, 0.002), mat(0x58707c, 0.9), 0, 0.13, -0.237);
  [-1.2, 1.2].forEach(x => put(g, rbox(0.06, 2.66, 0.5, 0.012), wood, x, 0, -0.01));
  put(g, rbox(2.52, 0.07, 0.54, 0.016), wood, 0, 1.33, 0);
  put(g, rbox(2.6, 0.03, 0.58, 0.012), wood, 0, 1.38, 0.005); // cornice
  [-0.95, -0.25, 0.45].forEach((y, row) => {
    put(g, rbox(2.36, 0.035, 0.47, 0.008), wood, 0, y, 0);
    put(g, rbox(2.3, 0.006, 0.006, 0.002), brass(), 0, y, 0.236);
    SHELVES[row].forEach((kind, i) => {
      const info = SPECIMENS[kind];
      const jar = fuse(specimenJar(info, row * 1.7 + i));
      loose(jar, `โหลดอง${info.th}`, info.fact, { glass: true });
      jar.scale.setScalar(1.2);
      jar.position.set(-0.75 + i * 0.5, y + 0.018, 0.02);
      g.add(jar);
    });
    const frame = insectCase(row);
    frame.position.set(0, y + (row === 2 ? 0.62 : 0.535), -0.228);
    g.add(frame);
  });
  // Closed base cupboard
  put(g, rbox(2.36, 0.5, 0.48, 0.012), wood, 0, -1.34, 0);
  [-0.59, 0.59].forEach(x => {
    put(g, rbox(1.12, 0.42, 0.02, 0.008), mat(0x7d5a3e, 0.5), x, -1.34, 0.245);
    put(g, rbox(0.94, 0.27, 0.012, 0.005), wood, x, -1.34, 0.252);
    put(g, rbox(0.14, 0.018, 0.022, 0.006), brass(), x * 0.2, -1.165, 0.265);
  });
  // Sliding glass front: two panes in a brass track
  [-0.58, 0.58].forEach((x, i) => {
    const pane = put(g, new THREE.PlaneGeometry(1.18, 2.2), glassMat(0xffffff, 0.04), x, 0.2, 0.243 + i * 0.006);
    pane.castShadow = false;
  });
  [-0.9, 1.29].forEach(y => put(g, rbox(2.34, 0.014, 0.022, 0.003), brass(), 0, y, 0.247));
  return compact(g);
}

/** Window with frame and mullions. Faces +Z, centred on the origin. */
export function windowUnit(width, height) {
  const g = new THREE.Group();
  const frame = mat(0xe9eef2, 0.35, 0.1);
  const pane = put(g, new THREE.PlaneGeometry(width - 0.1, height - 0.1), windowGlass(), 0, 0, 0);
  pane.castShadow = false;
  [-1, 1].forEach(s => {
    put(g, rbox(width + 0.08, 0.09, 0.1, 0.015), frame, 0, s * (height / 2), 0.02);
    put(g, rbox(0.09, height, 0.1, 0.015), frame, s * (width / 2), 0, 0.02);
    // Plastered sides of the hole in the wall
    put(g, new THREE.BoxGeometry(width, 0.02, 0.24), mat(0xe4e2da, 0.85), 0, s * (height / 2 - 0.03), -0.14);
    put(g, new THREE.BoxGeometry(0.02, height, 0.24), mat(0xe4e2da, 0.85), s * (width / 2 - 0.03), 0, -0.14);
  });
  put(g, rbox(0.05, height, 0.06, 0.01), frame, 0, 0, 0.015);
  put(g, rbox(width, 0.045, 0.055, 0.01), frame, 0, height * 0.18, 0.012);
  put(g, rbox(width + 0.2, 0.05, 0.2, 0.012), mat(0xcfd6dc, 0.4), 0, -height / 2 - 0.06, 0.07);
  [-0.05, 0.05].forEach(x => put(g, rbox(0.018, 0.13, 0.03, 0.007), darkSteel(), x, -0.1, 0.065));
  return compact(g);
}

let paneMaterial = null;
/** Clear glazing: a faint sheen, so the view stays crisp. */
export function windowGlass() {
  if (!paneMaterial) {
    paneMaterial = new THREE.MeshStandardMaterial({
      color: 0xffffff, roughness: 0.05, metalness: 0, transparent: true, opacity: 0.05, depthWrite: false
    });
  }
  return paneMaterial;
}

/** Flat wall facing +Z with real openings: [centreX, centreY, width, height] from the wall's middle. */
export function openWall(width, height, openings, material) {
  const rect = (path, x, y, w, h) => {
    path.moveTo(x - w / 2, y - h / 2);
    path.lineTo(x + w / 2, y - h / 2);
    path.lineTo(x + w / 2, y + h / 2);
    path.lineTo(x - w / 2, y + h / 2);
    path.closePath();
    return path;
  };
  const shape = rect(new THREE.Shape(), 0, 0, width, height);
  openings.forEach(o => shape.holes.push(rect(new THREE.Path(), ...o)));
  const geo = new THREE.ShapeGeometry(shape);
  const uv = geo.attributes.uv;
  for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) / width + 0.5, uv.getY(i) / height + 0.5);
  return new THREE.Mesh(geo, material);
}

/** Wall clock with real hands. Faces +Z. */
export function wallClock(radius, faceTexture) {
  const g = new THREE.Group();
  put(g, cylinder(radius, radius, 0.045, 48), mat(0x2b3440, 0.35, 0.4)).rotation.x = Math.PI / 2;
  put(g, new THREE.CircleGeometry(radius * 0.92, 48), new THREE.MeshBasicMaterial({ map: faceTexture }), 0, 0, 0.024);
  put(g, new THREE.TorusGeometry(radius * 0.95, radius * 0.055, 12, 56), chrome(), 0, 0, 0.024);
  const hand = (len, width, color, z) => {
    const pivot = new THREE.Group();
    pivot.position.z = z;
    put(pivot, rbox(width, len, 0.005, 0.002), mat(color, 0.4), 0, len * 0.38, 0);
    g.add(pivot);
    return pivot;
  };
  g.userData.hands = [
    hand(radius * 0.5, 0.02, 0x0f172a, 0.031),
    hand(radius * 0.72, 0.012, 0x0f172a, 0.037),
    hand(radius * 0.8, 0.005, 0xdc2626, 0.043)
  ];
  put(g, sphere(0.016, 12, 10), brass(), 0, 0, 0.046);
  return g;
}

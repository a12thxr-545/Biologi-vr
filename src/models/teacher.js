import * as THREE from 'three';
import { compact } from './compact.js';
import { mat, put, rbox, cylinder, sphere, lathe, limbGeo, tube, labelPlane } from './kit.js';
import { addContactShadow } from '../visualRealism.js';

/**
 * Jointed teacher character with procedural animation: idle breathing, blinking,
 * head tracking, walking, talking, waving, pointing and cheering.
 * Faces +Z. "L" joints are on +X, "R" joints on -X.
 */

const joint = (parent, x = 0, y = 0, z = 0) => {
  const g = new THREE.Group();
  g.position.set(x, y, z);
  parent.add(g);
  return g;
};

export class TeacherModel {
  constructor() {
    this.root = new THREE.Group();
    this.time = 0;
    this.walkPhase = 0;
    this.blinkIn = 2;
    this.blink = 0;
    this.action = null;
    this.actionTime = 0;
    this.build();
    // Merge each joint's own meshes; joints and animated face parts stay separate
    const animated = [this.mouth, this.lowerLip, ...this.brows, ...this.eyes, ...Object.values(this.j)];
    [...Object.values(this.j), ...this.eyes].forEach(joint => compact(joint, animated));
    this.root.traverse(o => {
      if (o.isMesh) o.userData.noShadow = true; // baked shadows would freeze in place
    });
    addContactShadow(this.root, 0.8, 0.65, 0.012, 0.42);
  }

  build() {
    const skin = mat(0xd9a47c, 0.6, 0);
    const skinDark = mat(0xc78f68, 0.65, 0);
    const hair = mat(0x2a1d16, 0.55, 0.05);
    const coat = mat(0xf4f6f8, 0.62, 0);
    const coatShade = mat(0xdfe4ea, 0.65, 0);
    const shirt = mat(0x6ea8d8, 0.6, 0);
    const tie = mat(0x1e2a4a, 0.45, 0.05);
    const pants = mat(0x2b3342, 0.7, 0);
    const shoe = mat(0x3a2418, 0.3, 0.1);
    const frame = mat(0x1f2933, 0.25, 0.8);
    const white = mat(0xfbfbfb, 0.25, 0);
    const iris = mat(0x3b2614, 0.2, 0);
    const lip = mat(0xa5564d, 0.45, 0);
    const mouthDark = mat(0x3d1512, 0.8, 0);

    const j = (this.j = {});

    // Pelvis and legs
    j.hips = joint(this.root, 0, 0.93, 0);
    const pelvis = put(j.hips, sphere(0.13), pants, 0, 0.0, 0);
    pelvis.scale.set(1.0, 0.8, 0.72);
    put(j.hips, cylinder(0.142, 0.142, 0.035, 28), mat(0x17100c, 0.4), 0, 0.055, 0).scale.z = 0.74;

    for (const [side, s] of [['L', 1], ['R', -1]]) {
      const hip = (j['hip' + side] = joint(j.hips, s * 0.085, -0.02, 0));
      put(hip, limbGeo(0.082, 0.058, 0.42), pants);
      const knee = (j['knee' + side] = joint(hip, 0, -0.43, 0));
      put(knee, limbGeo(0.06, 0.047, 0.39), pants);
      const ankle = (j['ankle' + side] = joint(knee, 0, -0.42, 0));
      put(ankle, rbox(0.105, 0.065, 0.24, 0.032, 4), shoe, 0, -0.028, 0.055);
      put(ankle, rbox(0.11, 0.022, 0.248, 0.01), mat(0x14100e, 0.8), 0, -0.055, 0.055);
    }

    // Torso
    j.spine = joint(j.hips, 0, 0.06, 0);
    const waist = put(j.spine, lathe([[0.135, 0], [0.128, 0.09], [0.142, 0.19]]), coat);
    waist.scale.z = 0.72;
    j.chest = joint(j.spine, 0, 0.17, 0);
    const torso = put(j.chest, lathe([
      [0.14, 0], [0.174, 0.11], [0.198, 0.2], [0.2, 0.255], [0.165, 0.295], [0.1, 0.322], [0.055, 0.336]
    ], 36), coat);
    torso.scale.z = 0.7;

    // Coat tails open at the front
    const tail = put(j.spine, new THREE.CylinderGeometry(0.16, 0.195, 0.5, 32, 1, true, 0.32, Math.PI * 2 - 0.64), coat, 0, -0.2, 0);
    tail.scale.z = 0.76;
    tail.material = coat.clone();
    tail.material.side = THREE.DoubleSide;

    // Shirt V, tie, lapels, pocket, buttons
    const vShape = new THREE.Shape();
    vShape.moveTo(-0.058, 0.31);
    vShape.lineTo(0.058, 0.31);
    vShape.lineTo(0, 0.02);
    vShape.closePath();
    put(j.chest, new THREE.ShapeGeometry(vShape), shirt, 0, 0.0, 0.134).rotation.x = -0.02;
    put(j.chest, rbox(0.034, 0.03, 0.016, 0.006), tie, 0, 0.29, 0.138);
    const tieShape = new THREE.Shape();
    tieShape.moveTo(-0.012, 0.28);
    tieShape.lineTo(0.012, 0.28);
    tieShape.lineTo(0.026, 0.09);
    tieShape.lineTo(0, 0.05);
    tieShape.lineTo(-0.026, 0.09);
    tieShape.closePath();
    put(j.chest, new THREE.ShapeGeometry(tieShape), tie, 0, 0, 0.138);
    [-1, 1].forEach(s => {
      const lapel = put(j.chest, rbox(0.04, 0.27, 0.012, 0.005), coatShade, s * 0.052, 0.18, 0.132);
      lapel.rotation.z = -s * 0.2;
      const collar = put(j.chest, rbox(0.052, 0.024, 0.014, 0.006), shirt, s * 0.035, 0.322, 0.09);
      collar.rotation.set(-0.3, 0, s * 0.5);
    });
    put(j.chest, rbox(0.072, 0.072, 0.01, 0.004), coatShade, 0.102, 0.11, 0.119).rotation.y = 0.35;
    put(j.chest, cylinder(0.005, 0.005, 0.07, 8), mat(0x1d4ed8, 0.3, 0.5), 0.09, 0.165, 0.127);
    put(j.spine, sphere(0.009, 10, 8), frame, 0.022, 0.06, 0.104);
    put(j.spine, sphere(0.009, 10, 8), frame, 0.022, 0.15, 0.104);
    const badge = labelPlane(['ดร.ไบโอ'], 0.072, 0.032, { px: 256 });
    badge.position.set(-0.09, 0.17, 0.13);
    badge.rotation.y = -0.3;
    j.chest.add(badge);

    // Arms and hands
    for (const [side, s] of [['L', 1], ['R', -1]]) {
      const shoulder = (j['shoulder' + side] = joint(j.chest, s * 0.188, 0.24, 0));
      put(shoulder, sphere(0.058), coat, -s * 0.014, -0.008, 0).scale.set(1.05, 1.05, 0.95);
      put(shoulder, limbGeo(0.055, 0.042, 0.26), coat);
      const elbow = (j['elbow' + side] = joint(shoulder, 0, -0.27, 0));
      put(elbow, limbGeo(0.043, 0.033, 0.22), coat);
      put(elbow, cylinder(0.038, 0.038, 0.025, 20), coatShade, 0, -0.215, 0);
      const wrist = (j['wrist' + side] = joint(elbow, 0, -0.245, 0));
      put(wrist, rbox(0.032, 0.078, 0.064, 0.015, 3), skin, 0, -0.035, 0);
      const fingers = (j['fingers' + side] = joint(wrist, 0, -0.07, 0));
      [-0.022, -0.0073, 0.0073, 0.022].forEach((fz, i) => {
        put(fingers, limbGeo(0.0082, 0.007, i === 0 || i === 3 ? 0.038 : 0.048, 8), skin, 0, 0, fz);
      });
      const thumb = (j['thumb' + side] = joint(wrist, -s * 0.008, -0.018, 0.033));
      put(thumb, limbGeo(0.0105, 0.0085, 0.042, 8), skin);
      thumb.rotation.x = -0.55;
    }

    // Neck and head
    j.neck = joint(j.chest, 0, 0.32, 0);
    put(j.neck, cylinder(0.046, 0.052, 0.09, 20), skin, 0, 0.035, 0);
    j.head = joint(j.neck, 0, 0.075, 0);
    const skull = put(j.head, sphere(0.108, 32, 26), skin, 0, 0.078, 0);
    skull.scale.set(0.93, 1.08, 0.98);
    const jaw = put(j.head, sphere(0.078, 24, 18), skin, 0, 0.033, 0.02);
    jaw.scale.set(1.02, 0.72, 1.0);

    [-1, 1].forEach(s => {
      const ear = put(j.head, sphere(0.022, 12, 10), skinDark, s * 0.1, 0.072, -0.004);
      ear.scale.set(0.45, 1.05, 0.75);
    });
    const nose = put(j.head, limbGeo(0.008, 0.015, 0.032, 12), skin, 0, 0.088, 0.103);
    nose.rotation.x = -0.28;

    // Eyes (lids scale down to blink)
    this.eyes = [-1, 1].map(s => {
      const eye = joint(j.head, s * 0.036, 0.095, 0.092);
      const ball = put(eye, sphere(0.015, 16, 12), white);
      ball.scale.set(1.15, 0.8, 0.6);
      put(eye, sphere(0.0072, 12, 10), iris, 0, 0, 0.0088);
      put(eye, sphere(0.002, 6, 6), white, 0.0025, 0.0028, 0.0155);
      return eye;
    });
    this.brows = [-1, 1].map(s => {
      const brow = put(j.head, rbox(0.038, 0.007, 0.01, 0.003), hair, s * 0.037, 0.122, 0.101);
      brow.rotation.z = -s * 0.08;
      return brow;
    });

    // Glasses
    [-1, 1].forEach(s => {
      const rim = put(j.head, new THREE.TorusGeometry(0.026, 0.0024, 8, 28), frame, s * 0.037, 0.095, 0.114);
      rim.scale.y = 0.8;
      put(j.head, tube([[s * 0.063, 0.098, 0.112], [s * 0.098, 0.1, 0.06], [s * 0.104, 0.09, -0.004]], 0.0022, 10, 6), frame);
    });
    put(j.head, tube([[-0.011, 0.1, 0.115], [0, 0.105, 0.119], [0.011, 0.1, 0.115]], 0.0022, 8, 6), frame);

    // Mouth: upper lip fixed, lower lip and opening animate
    put(j.head, tube([[-0.027, 0.047, 0.094], [0, 0.049, 0.103], [0.027, 0.047, 0.094]], 0.0036, 12, 8), lip);
    this.mouth = put(j.head, sphere(0.02, 14, 10), mouthDark, 0, 0.042, 0.091);
    this.mouth.scale.set(1.1, 0.08, 0.4);
    this.lowerLip = put(j.head, tube([[-0.023, 0.043, 0.094], [0, 0.04, 0.101], [0.023, 0.043, 0.094]], 0.0037, 12, 8), lip);

    // Hair: cap, fringe and sideburns
    const cap = put(j.head, new THREE.SphereGeometry(0.115, 32, 20, 0, Math.PI * 2, 0, Math.PI * 0.52), hair, 0, 0.09, -0.008);
    cap.rotation.x = -0.42;
    cap.scale.set(0.95, 1.08, 1.02);
    const fringe = put(j.head, sphere(0.06, 20, 14), hair, 0.022, 0.175, 0.047);
    fringe.scale.set(1.35, 0.42, 0.95);
    fringe.rotation.z = -0.18;
    const back = put(j.head, sphere(0.092, 24, 18), hair, 0, 0.09, -0.037);
    back.scale.set(1.05, 0.95, 0.82);
    [-1, 1].forEach(s => put(j.head, rbox(0.014, 0.055, 0.035, 0.006), hair, s * 0.096, 0.108, 0.028));
  }

  /** Play a one-off gesture: 'wave', 'point' or 'cheer'. */
  play(action, duration = 2.4) {
    this.action = action;
    this.actionTime = duration;
  }

  /**
   * @param {number} delta seconds
   * @param {{walking:boolean, talking:boolean, lookYaw:number, lookPitch:number}} state
   */
  update(delta, { walking = false, talking = false, lookYaw = 0, lookPitch = 0 } = {}) {
    this.time += delta;
    const t = this.time;
    const pose = {};
    const set = (name, x = 0, y = 0, z = 0) => (pose[name] = [x, y, z]);

    const breathe = Math.sin(t * 1.7);
    const sway = Math.sin(t * 0.55);

    // Base standing pose
    set('hips', 0, sway * 0.035, sway * 0.012);
    set('spine', 0.015, 0, -sway * 0.012);
    set('chest', breathe * 0.012, 0, 0);
    set('neck', lookPitch * 0.35, lookYaw * 0.4, 0);
    set('head', lookPitch * 0.65 + Math.sin(t * 0.9) * 0.012, lookYaw * 0.6, Math.sin(t * 0.4) * 0.018);
    for (const [side, s] of [['L', 1], ['R', -1]]) {
      set('shoulder' + side, 0.02 + breathe * 0.008, 0, s * (0.1 + breathe * 0.008));
      set('elbow' + side, -0.16);
      set('wrist' + side);
      set('fingers' + side, 0, 0, -s * 0.22);
      set('hip' + side, 0, 0, s * 0.015);
      set('knee' + side, 0.02);
      set('ankle' + side, -0.02, 0, -s * 0.015);
    }
    let hipY = 0.93 + breathe * 0.002;

    if (walking) {
      this.walkPhase += delta * 5.2;
      const p = this.walkPhase;
      for (const [side, s] of [['L', 1], ['R', -1]]) {
        const swing = Math.sin(p) * s;
        const lift = Math.max(0, Math.cos(p) * s);
        set('hip' + side, -swing * 0.42 - lift * 0.12, 0, 0);
        set('knee' + side, 0.08 + lift * 0.85);
        set('ankle' + side, swing * 0.18 - lift * 0.15);
        set('shoulder' + side, swing * 0.34, 0, s * 0.11);
        set('elbow' + side, -0.28 - Math.max(0, -swing) * 0.25);
      }
      set('chest', 0.03, Math.sin(p) * 0.06, 0);
      hipY = 0.915 + Math.abs(Math.cos(p)) * 0.022;
    }

    if (talking) {
      const a = Math.sin(t * 2.3);
      const b = Math.sin(t * 3.1 + 1.2);
      set('shoulderR', -0.42 + a * 0.16, 0.1, -0.18 - b * 0.08);
      set('elbowR', -1.15 + b * 0.28);
      set('wristR', 0, -1.1 + a * 0.3, 0);
      set('fingersR', 0, 0, 0.1);
      set('shoulderL', -0.22 + b * 0.1, -0.1, 0.16 + a * 0.05);
      set('elbowL', -0.85 + a * 0.22);
      set('wristL', 0, 0.9 - b * 0.25, 0);
      pose.head[0] += Math.sin(t * 4.2) * 0.035;
    }

    if (this.actionTime > 0) {
      this.actionTime -= delta;
      if (this.action === 'wave') {
        set('shoulderR', -0.15, 0, -1.35);
        set('elbowR', 0, 0, -1.45 + Math.sin(t * 9) * 0.42);
        set('wristR', 0, -1.5, 0);
        set('fingersR', 0, 0, 0);
        pose.head[2] = 0.09;
      } else if (this.action === 'point') {
        set('shoulderR', -1.42, 0, -0.12);
        set('elbowR', -0.08);
        set('wristR', 0, -1.4, 0);
        set('fingersR', 0, 0, 1.3);
      } else if (this.action === 'cheer') {
        for (const [side, s] of [['L', 1], ['R', -1]]) {
          set('shoulder' + side, -2.5 + Math.sin(t * 10) * 0.12, 0, s * 0.35);
          set('elbow' + side, -0.55);
          set('fingers' + side, 0, 0, -s * 1.4);
        }
        hipY += Math.abs(Math.sin(t * 7)) * 0.045;
      }
    } else {
      this.action = null;
    }

    // Ease every joint toward its target pose
    const k = 1 - Math.exp(-delta * (walking ? 16 : 9));
    for (const name in pose) {
      const r = this.j[name].rotation;
      const [x, y, z] = pose[name];
      r.x += (x - r.x) * k;
      r.y += (y - r.y) * k;
      r.z += (z - r.z) * k;
    }
    this.j.hips.position.y += (hipY - this.j.hips.position.y) * k;
    this.j.chest.scale.z = 1 + breathe * 0.018;

    // Blink
    this.blinkIn -= delta;
    if (this.blinkIn <= 0) {
      this.blink = 0.14;
      this.blinkIn = 2 + Math.random() * 3.5;
    }
    this.blink = Math.max(0, this.blink - delta);
    const lid = this.blink > 0 ? 0.12 : 1;
    this.eyes.forEach(e => (e.scale.y = lid));

    // Lip movement
    const open = talking ? Math.abs(Math.sin(t * 11) * Math.sin(t * 4.3 + 0.8)) : 0;
    this.mouth.scale.y = 0.08 + open * 0.55;
    this.lowerLip.position.y = -open * 0.012;
    const browLift = talking || this.action ? 0.004 : 0;
    this.brows.forEach(b => (b.position.y = 0.122 + browLift));
  }
}

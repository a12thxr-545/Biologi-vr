import * as THREE from 'three';
import { bindRoomLight } from '../roomLight.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { mat, put, rbox, cylinder, labelPlane } from './kit.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { tailorCoat, underCoat } from './labCoat.js';
import { addContactShadow } from '../visualRealism.js';

/**
 * Dr. Bio: the "Teacher Joe" model given a skeleton, a lab coat, eyelids and a
 * jaw here, since the file is a statue. Procedural animation: idle breathing,
 * blinking, head tracking, walking, talking, waving, pointing and cheering.
 * Faces +Z. "L" joints are on +X, "R" joints on -X.
 *
 * Model: "Teacher_Joe" by Joe chakrapong (sketchfab.com/chakrapong), CC BY 4.0.
 */
const FILE = 'avatar/Teacher%20Joe.glb';
const SCALE = 0.95;
const HIP_Y = 0.974;
const smooth = THREE.MathUtils.smoothstep;
const SPEC_GLOSS = 'KHR_materials_pbrSpecularGlossiness';

// The pieces of the file, in order
const PIECES = ['shadow', 'eye', 'eye', 'face', 'teeth', 'hands', 'trousers', 'shoes', 'shirt', 'hair', 'glasses'];
const ROUGHNESS = { eye: 0.18, face: 0.58, teeth: 0.35, hands: 0.6, trousers: 0.85, shoes: 0.45, shirt: 0.8, hair: 0.62, glasses: 0.25 };

/** Joint positions measured on the model as it stands, arms held out. */
const JOINTS = {
  hips: [null, 0, HIP_Y, 0],
  spine: ['hips', 0, 1.06, 0.01],
  chest: ['spine', 0, 1.24, 0.01],
  neck: ['chest', 0, 1.535, -0.018],
  head: ['neck', 0, 1.625, 0.0],
  shoulderL: ['chest', 0.166, 1.468, -0.045],
  elbowL: ['shoulderL', 0.304, 1.242, -0.043],
  wristL: ['elbowL', 0.445, 1.074, 0.03],
  fingersL: ['wristL', 0.498, 0.972, 0.078],
  hipL: ['hips', 0.09, 0.934, 0],
  kneeL: ['hipL', 0.122, 0.515, -0.004],
  ankleL: ['kneeL', 0.152, 0.1, -0.045]
};
for (const name of Object.keys(JOINTS).filter(n => n.endsWith('L'))) {
  const [parent, x, y, z] = JOINTS[name];
  JOINTS[name.slice(0, -1) + 'R'] = [parent.replace(/L$/, 'R'), -x, y, z];
}
// The limb each joint carries, so that a rotation of zero means hanging straight down
const LIMB_END = { shoulder: 'elbow', elbow: 'wrist', wrist: 'fingers', fingers: 'fingers', hip: 'knee', knee: 'ankle' };
const NAMES = Object.keys(JOINTS);
const point = name => new THREE.Vector3(...JOINTS[name].slice(1));

/** The file's materials predate glTF's metal-rough model; keep their colour maps. */
function colourMaps(parser) {
  return {
    name: SPEC_GLOSS,
    getMaterialType: () => THREE.MeshStandardMaterial,
    extendMaterialParams(index, params) {
      const old = parser.json.materials[index].extensions?.[SPEC_GLOSS];
      params.metalness = 0;
      return old?.diffuseTexture ? parser.assignTexture(params, 'map', old.diffuseTexture, THREE.SRGBColorSpace) : Promise.resolve();
    }
  };
}

/** Which joints move a point of a piece, as { joint: weight }. */
function influences(piece, p) {
  const side = p.x >= 0 ? 'L' : 'R';
  const x = Math.abs(p.x);
  const w = {};
  const add = (name, value) => value > 0.001 && (w[name] = (w[name] || 0) + value);

  const torso = share => {
    const chest = smooth(p.y, 1.13, 1.3);
    const spine = smooth(p.y, 1.0, 1.1) * (1 - chest);
    const neck = smooth(p.y, 1.555, 1.62) * smooth(0.13 - x, 0, 0.03) * 0.5;
    add('chest', chest * (1 - neck) * share);
    add('neck', chest * neck * share);
    add('spine', spine * share);
    add('hips', (1 - chest - spine) * share);
  };
  const legs = (from, to, share) => {
    const leg = smooth(from - p.y, 0, from - to) * share;
    const left = smooth(p.x, -0.035, 0.035);
    add('hipL', leg * left);
    add('hipR', leg * (1 - left));
    return leg;
  };

  if (['eye', 'teeth', 'hair', 'glasses'].includes(piece)) add('head', 1);
  else if (piece === 'face') {
    // The throat bends; everything from the jaw up is rigid
    const high = p.z > 0.045 ? 1 : smooth(p.y, 1.565, 1.64);
    add('head', high);
    const neck = (1 - high) * smooth(p.y, 1.515, 1.555);
    add('neck', neck);
    add('chest', 1 - high - neck);
  } else if (piece === 'shoes') add('ankle' + side, 1);
  else if (piece === 'hands') {
    const along = new THREE.Vector3(x, p.y, p.z).sub(point('wristL')).dot(point('fingersL').sub(point('wristL')).normalize());
    const thumb = p.z > 0.104 && p.y > 0.955;
    const curl = thumb ? 0 : smooth(along, 0.085, 0.15);
    add('fingers' + side, curl);
    add('wrist' + side, 1 - curl);
  } else if (piece === 'trousers') {
    const leg = legs(1.0, 0.84, 1);
    add('hips', 1 - leg);
    const knee = smooth(0.565 - p.y, 0, 0.1);
    if (knee > 0) {
      delete w.hipL;
      delete w.hipR;
      add('hip' + side, 1 - knee);
      const ankle = smooth(0.13 - p.y, 0, 0.05) * 0.6;
      add('knee' + side, knee * (1 - ankle));
      add('ankle' + side, knee * ankle);
    }
  } else if (piece === 'skirt') {
    const leg = legs(0.98, 0.62, 0.62);
    torso(1 - leg);
  } else {
    // Shirt and coat: is this point on the arm, and how far down?
    const q = new THREE.Vector3(x, p.y, p.z);
    const shoulder = point('shoulderL');
    const elbow = point('elbowL');
    const upper = elbow.clone().sub(shoulder);
    const length = upper.length();
    upper.normalize();
    const rel = q.clone().sub(shoulder);
    const t = rel.dot(upper);
    const away = rel.addScaledVector(upper, -t).length();
    let arm = smooth(t, -0.055, 0.06) * smooth(0.135 - away, 0, 0.05);
    if (x > 0.235) arm = 1;
    const fore = smooth(t, length - 0.055, length + 0.055);
    add('shoulder' + side, arm * (1 - fore));
    add('elbow' + side, arm * fore);
    torso(1 - arm);
  }
  return w;
}

function skin(geometry, piece) {
  const p = new THREE.Vector3();
  const { position } = geometry.attributes;
  const index = new Uint16Array(position.count * 4);
  const weight = new Float32Array(position.count * 4);
  for (let i = 0; i < position.count; i++) {
    p.fromBufferAttribute(position, i);
    const list = Object.entries(influences(piece, p)).sort((a, b) => b[1] - a[1]).slice(0, 4);
    const total = list.reduce((sum, [, value]) => sum + value, 0);
    list.forEach(([name, value], k) => {
      index[i * 4 + k] = NAMES.indexOf(name);
      weight[i * 4 + k] = value / total;
    });
  }
  geometry.setAttribute('skinIndex', new THREE.BufferAttribute(index, 4));
  geometry.setAttribute('skinWeight', new THREE.BufferAttribute(weight, 4));
  return geometry;
}

/** Morph shapes for the face: eyelids shut, jaw open, smile. */
function expressions(geometry) {
  const { position, normal } = geometry.attributes;
  const shapes = [0, 1, 2].map(() => new Float32Array(position.count * 3));
  const [blink, talk, smile] = shapes;
  for (let i = 0; i < position.count; i++) {
    const x = Math.abs(position.getX(i));
    const s = Math.sign(position.getX(i));
    const y = position.getY(i);
    const z = position.getZ(i);
    if (z < 0.03) continue;

    // Upper lid slides down over the eyeball
    const e = (x - 0.0355) / 0.0162;
    if (Math.abs(e) < 1 && z > 0.09) {
      const open = 0.0132 * (1 - e * e);
      const low = 1.7152 + e * e * 0.004;
      if (y > low + open * 0.55) {
        const fall = 1 - smooth(y, low + open + 0.003, low + open + 0.016);
        blink[i * 3 + 1] = -open * fall;
        blink[i * 3 + 2] = 0.0028 * (1 - e * e) * fall;
      }
    }

    // Lower lip and chin drop; the corners of the mouth hold the two lips together
    const lower = y < 1.6495 || (y < 1.6555 && normal.getY(i) > 0.05);
    if (lower && y > 1.585) {
      const lip = Math.max(0, 1 - (x / 0.0275) ** 2);
      const chin = 1 - smooth(x, 0.018, 0.062);
      const w = THREE.MathUtils.lerp(lip, chin, smooth(1.6495 - y, 0, 0.022)) * smooth(z, 0.05, 0.1) * smooth(y, 1.585, 1.612);
      talk[i * 3 + 1] = -0.0115 * w;
      talk[i * 3 + 2] = -0.004 * w;
    }

    const corner = Math.exp(-(((x - 0.029) / 0.0125) ** 2 + ((y - 1.653) / 0.013) ** 2));
    smile[i * 3] = s * 0.0034 * corner;
    smile[i * 3 + 1] = 0.0052 * corner;
    smile[i * 3 + 2] = -0.0014 * corner;
  }
  geometry.morphAttributes.position = shapes.map(a => new THREE.BufferAttribute(a, 3));
  geometry.morphTargetsRelative = true;
}

export class TeacherModel {
  constructor() {
    this.root = new THREE.Group();
    this.root.scale.setScalar(SCALE);
    this.time = 0;
    this.walkPhase = 0;
    this.blinkIn = 2;
    this.blink = 0;
    this.jaw = 0;
    this.smile = 0.5;
    this.action = null;
    this.actionTime = 0;
    this.buildSkeleton();
    this.buildTarget();
    addContactShadow(this.root, 0.8, 0.65, 0.012, 0.42);
    this.ready = this.dress().catch(err => console.warn('[teacher] model could not be loaded', err));
  }

  /** Bones in the pose the statue was sculpted in. */
  buildSkeleton() {
    this.j = {};
    const facing = {};
    const down = new THREE.Vector3(0, -1, 0);
    this.bones = NAMES.map(name => {
      const bone = new THREE.Bone();
      bone.name = name;
      this.j[name] = bone;
      return bone;
    });
    // Parents first: "R" names were added after every "L" name, still in order
    for (const name of NAMES) {
      const [parent] = JOINTS[name];
      const kind = name.replace(/[LR]$/, '');
      const end = LIMB_END[kind];
      const world = new THREE.Quaternion();
      if (end) {
        const side = name.slice(-1);
        const [from, to] = kind === 'fingers' ? ['wrist' + side, name] : [name, end + side];
        world.setFromUnitVectors(down, point(to).sub(point(from)).normalize());
      }
      facing[name] = world;
      const bone = this.j[name];
      if (!parent) {
        bone.position.copy(point(name));
        this.root.add(bone);
        continue;
      }
      const undo = facing[parent].clone().invert();
      bone.position.copy(point(name).sub(point(parent)).applyQuaternion(undo));
      bone.quaternion.copy(undo.multiply(world));
      this.j[parent].add(bone);
    }
    const rest = new THREE.Group();
    rest.add(this.j.hips); // measured without the root's scale
    rest.updateMatrixWorld(true);
    this.skeleton = new THREE.Skeleton(this.bones);
    this.root.add(this.j.hips);
  }

  /** A simple shape to click on: testing a skinned mesh every glance is slow. */
  buildTarget() {
    const target = new THREE.Mesh(new THREE.CapsuleGeometry(0.27, 1.35, 4, 10), new THREE.MeshBasicMaterial({ transparent: true, opacity: 0, depthWrite: false }));
    target.position.y = 0.95;
    target.userData.noShadow = true;
    this.root.add(target);
  }

  wear(geometry, material) {
    const mesh = new THREE.SkinnedMesh(geometry, material);
    mesh.bind(this.skeleton, new THREE.Matrix4());
    mesh.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 1, 0), 1.35);
    mesh.raycast = () => {};
    mesh.receiveShadow = true;
    mesh.userData.noShadow = true; // baked shadows would freeze in place
    this.root.add(mesh);
    return mesh;
  }

  async dress() {
    const loader = new GLTFLoader();
    loader.register(colourMaps);
    const { scene } = await loader.loadAsync(FILE);
    const pieces = [];
    scene.traverse(o => o.isMesh && pieces.push(o));
    let shirt = null;
    pieces.forEach(({ geometry, material }, i) => {
      const piece = PIECES[i];
      if (piece === 'shadow') return;
      material.roughness = ROUGHNESS[piece];
      if (piece === 'hands') material.color.setRGB(1.12, 1.28, 1.36); // painted redder than the face
      if (piece === 'shirt') shirt = geometry;
      const seen = piece === 'shirt' ? underCoat(geometry) : geometry;
      if (piece === 'face') expressions(geometry);
      const mesh = this.wear(skin(seen, piece), material);
      if (piece === 'face') this.face = mesh;
    });
    const white = new THREE.MeshStandardMaterial({ color: 0xd3d9de, roughness: 0.85, side: THREE.DoubleSide });
    const cloth = white.clone();
    cloth.vertexColors = true;
    // The lining sits in the shade
    cloth.onBeforeCompile = shader => {
      bindRoomLight(shader);
      shader.fragmentShader = shader.fragmentShader.replace('#include <color_fragment>', '#include <color_fragment>\n  if (!gl_FrontFacing) diffuseColor.rgb *= 0.38;');
    };
    const coat = tailorCoat(shirt);
    this.wear(mergeGeometries([skin(coat.body, 'coat'), skin(coat.skirt, 'skirt')]), cloth);
    this.trim(coat, white);
  }

  /** Buttons, pockets, pens and the name badge, fixed to the nearest joint. */
  trim({ front, skirtRadius }, white) {
    const on = (joint, build) => {
      const g = new THREE.Group();
      build(g);
      const bone = this.bones.indexOf(this.j[joint]);
      g.applyMatrix4(this.skeleton.boneInverses[bone]);
      g.traverse(o => {
        if (!o.isMesh) return;
        o.raycast = () => {};
        o.userData.noShadow = true;
      });
      this.j[joint].add(g);
    };
    /** Lay something flat on the coat. */
    const lay = (parent, object, x, y, lift) => {
      const a = front(x - 0.012, y), b = front(x + 0.012, y), c = front(x, y - 0.012), d = front(x, y + 0.012);
      const n = b.sub(a).cross(d.sub(c)).normalize();
      object.position.copy(front(x, y)).addScaledVector(n, lift);
      object.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), n);
      parent.add(object);
      return object;
    };
    const button = () => {
      const g = new THREE.Group();
      put(g, cylinder(0.0075, 0.0075, 0.004, 20), mat(0x8b969f, 0.35)).rotation.x = Math.PI / 2;
      return g;
    };
    const edge = mat(0x9aa5ad, 0.85);
    // Hand pockets on the skirt
    [['hipL', 1], ['hipR', -1]].forEach(([joint, s]) => on(joint, g => {
      const pocket = new THREE.Group();
      put(pocket, rbox(0.108, 0.13, 0.004, 0.0018), edge);
      put(pocket, rbox(0.104, 0.126, 0.007, 0.003), white);
      put(pocket, rbox(0.106, 0.018, 0.0095, 0.003), white, 0, 0.056, 0);
      put(pocket, rbox(0.106, 0.002, 0.0098, 0.0008), edge, 0, 0.046, 0);
      const a = s * 0.62;
      const r = skirtRadius(Math.abs(a), 0.86);
      pocket.position.set(Math.sin(a) * r, 0.86, 0.018 + Math.cos(a) * r);
      pocket.rotation.y = a;
      g.add(pocket);
    }));
    on('spine', g => [1.115, 1.175].forEach(y => lay(g, button(), 0.004, y, 0.004)));
    on('chest', g => {
      const pocket = new THREE.Group();
      put(pocket, rbox(0.086, 0.092, 0.004, 0.0018), edge);
      put(pocket, rbox(0.082, 0.088, 0.007, 0.0028), white);
      put(pocket, rbox(0.084, 0.014, 0.008, 0.003), white, 0, 0.04, 0);
      [[-0.012, 0x1d4ed8], [0.004, 0xc62828]].forEach(([x, color]) => {
        put(pocket, cylinder(0.0038, 0.0038, 0.045, 12), mat(color, 0.35), x, 0.052, 0.0005);
        put(pocket, rbox(0.0026, 0.03, 0.003, 0.001), mat(0xd9dee3, 0.25, 0.9), x, 0.052, 0.0062);
      });
      lay(g, pocket, 0.112, 1.3, 0.003);
      const badge = new THREE.Group();
      put(badge, rbox(0.074, 0.03, 0.004, 0.002), mat(0xf8fafc, 0.4));
      const name = labelPlane(['ดร.ไบโอ'], 0.07, 0.026, { px: 384, bg: '#f8fafc', fg: '#0f4c5c', accent: '#0f766e' });
      name.position.z = 0.0026;
      badge.add(name);
      lay(g, badge, -0.112, 1.335, 0.004);
    });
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
      set('shoulder' + side, 0.02 + breathe * 0.008, 0, s * (0.15 + breathe * 0.008));
      set('elbow' + side, -0.16);
      set('wrist' + side);
      set('fingers' + side, 0, 0, -s * 0.12);
      set('hip' + side, 0, 0, s * 0.015);
      set('knee' + side, 0.02);
      set('ankle' + side, -0.02, 0, -s * 0.015);
    }
    let hipY = HIP_Y + breathe * 0.002;

    if (walking) {
      this.walkPhase += delta * 5.2;
      const p = this.walkPhase;
      for (const [side, s] of [['L', 1], ['R', -1]]) {
        const swing = Math.sin(p) * s;
        const lift = Math.max(0, Math.cos(p) * s);
        set('hip' + side, -swing * 0.42 - lift * 0.12, 0, 0);
        set('knee' + side, 0.08 + lift * 0.85);
        set('ankle' + side, swing * 0.18 - lift * 0.15);
        set('shoulder' + side, swing * 0.34, 0, s * 0.15);
        set('elbow' + side, -0.28 - Math.max(0, -swing) * 0.25);
      }
      set('chest', 0.03, Math.sin(p) * 0.06, 0);
      hipY = HIP_Y - 0.015 + Math.abs(Math.cos(p)) * 0.022;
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
        set('fingersR', 0, 0, 0.1);
      } else if (this.action === 'cheer') {
        for (const [side, s] of [['L', 1], ['R', -1]]) {
          set('shoulder' + side, -2.5 + Math.sin(t * 10) * 0.12, 0, s * 0.35);
          set('elbow' + side, -0.55);
          set('fingers' + side, 0, 0, -s * 0.8);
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

    // Blink
    this.blinkIn -= delta;
    if (this.blinkIn <= 0) {
      this.blink = 0.16;
      this.blinkIn = 2 + Math.random() * 3.5;
    }
    this.blink = Math.max(0, this.blink - delta);
    if (!this.face) return;
    // Blink, lips and expression ease in and out
    const open = talking ? 0.12 + Math.abs(Math.sin(t * 11) * Math.sin(t * 4.3 + 0.8)) * 0.88 : 0;
    this.jaw += (open - this.jaw) * Math.min(1, delta * 26);
    const mood = this.action ? 1.25 : talking ? 0.75 : 0.65;
    this.smile += (mood - this.smile) * Math.min(1, delta * 5);
    const shut = Math.sin(Math.min(1, this.blink / 0.16) * Math.PI);
    this.face.morphTargetInfluences[0] = Math.min(1, shut * 1.3);
    this.face.morphTargetInfluences[1] = this.jaw;
    this.face.morphTargetInfluences[2] = this.smile;
  }
}

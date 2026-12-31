import * as THREE from 'three';
import { glassRim } from './models/kit.js';

/**
 * A headset draws the room twice per frame, and every separate mesh costs time each
 * time. While a headset is on, everything standing still is drawn as a few big meshes.
 *
 * The real meshes stay where they are for clicking and for the experiments; they only
 * move to a layer the cameras do not see. Each frame `update()` looks for meshes that
 * moved, or changed colour or shape. Those are left out of the big mesh and drawn by
 * themselves again, until they have been still for a while. What is hidden or out of view
 * is skipped, and the rest goes from near to far, so covered surfaces are not shaded.
 */

export const HIDDEN = 5; // layer of meshes drawn as part of a batch (three.js uses 1 and 2 for the eyes)
const TURNS = 3; // each mesh is looked at every third frame
const STILL = 30; // looks without a change before a mesh goes back into its batch
const MAPS = ['map', 'emissiveMap', 'alphaMap']; // fine grain and painted-on shade are left out

const plain = THREE.Material.prototype;
// The parts of a batch are picked with three.js's multi-draw path, without its per-part matrices
const partsOnly = shader => (shader.vertexShader = `#undef USE_BATCHING\n${shader.vertexShader}`);
/** Cheaper light: small differences in looks, a good deal less work per pixel. */
function lighter(shader) {
  const chunk = THREE.ShaderChunk;
  // The four-read shadow from roomLight.js on every device
  shader.fragmentShader = `#undef SHADOWMAP_TYPE_PCF\n#undef SHADOWMAP_TYPE_PCF_SOFT\n${shader.fragmentShader}`
    // One blur level of the reflection instead of a mix of two
    .replace('#include <cube_uv_reflection_fragment>', chunk.cube_uv_reflection_fragment
      .replace('float mipF = fract( mip );', 'float mipF = 0.0;').replace('float mipInt = floor( mip );', 'float mipInt = floor( mip + 0.5 );'))
    // The room light replaces this read anyway
    .replace('#include <lights_fragment_maps>', chunk.lights_fragment_maps
      .replace('iblIrradiance += getIBLIrradiance( geometryNormal );', 'if ( giOn < 0.5 ) iblIrradiance += getIBLIrradiance( geometryNormal );'));
}
const depth = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking });
depth.onBeforeCompile = partsOnly;
depth.customProgramCacheKey = () => 'vr-batch-depth';
const white = new THREE.Color(1, 1, 1);

/** Colour, roughness, metalness and reflection strength come from the vertices, the rest must match. */
function keyOf(mesh) {
  const m = mesh.material;
  const maps = MAPS.map(k => m[k]?.uuid || '').join();
  const glow = m.emissive && m.emissiveIntensity > 0 && m.emissive.getHex() ? [...m.emissive.toArray(), m.emissiveIntensity].map(v => v.toFixed(3)).join() : '';
  return [
    m.isMeshBasicMaterial ? 'basic' : m.userData.glass ? 'glass' : 'standard', maps, glow, m.side, m.transparent, m.opacity.toFixed(2), m.depthWrite, m.depthTest, m.alphaTest,
    m.blending, m.toneMapped, m.fog, m.flatShading, m.polygonOffset && [m.polygonOffsetFactor, m.polygonOffsetUnits],
    mesh.renderOrder, mesh.castShadow, mesh.receiveShadow
  ].join('|');
}

function suits(mesh) {
  const m = mesh.material;
  const g = mesh.geometry;
  if (mesh.layers.mask !== 1) return false; // already in another room's batch
  if (!mesh.isMesh || mesh.isInstancedMesh || mesh.isSkinnedMesh || Array.isArray(m) || g.morphAttributes.position) return false;
  if (!(m.isMeshStandardMaterial || m.isMeshBasicMaterial) || m.visible === false || m.lightMap || m.transmission > 0 || m.wireframe) return false;
  if ((m.onBeforeCompile !== plain.onBeforeCompile && !m.userData.glass) || mesh.onBeforeRender !== THREE.Object3D.prototype.onBeforeRender) return false;
  // See-through things that write depth depend on the order they are drawn in
  if (m.transparent && m.depthWrite) return false;
  if (!g.attributes.position || g.drawRange.count !== Infinity || g.attributes.position.isInterleavedBufferAttribute) return false;
  for (let o = mesh; o; o = o.parent) if (o.userData.closeUp || o.isSprite) return false; // fine print comes and goes
  return true;
}

function batchMaterial(source) {
  const basic = source.isMeshBasicMaterial;
  const m = basic ? new THREE.MeshBasicMaterial() : new THREE.MeshStandardMaterial();
  MAPS.forEach(k => k in m && source[k] && (m[k] = source[k]));
  ['side', 'transparent', 'opacity', 'depthWrite', 'depthTest', 'alphaTest', 'blending', 'toneMapped', 'fog', 'polygonOffset', 'polygonOffsetFactor', 'polygonOffsetUnits'].forEach(k => (m[k] = source[k]));
  m.vertexColors = true;
  m.onBeforeCompile = partsOnly;
  m.customProgramCacheKey = () => 'vr-batch-basic';
  if (basic) return m;
  m.flatShading = source.flatShading;
  m.emissive.copy(source.emissive);
  m.emissiveIntensity = source.emissiveIntensity;
  const { glass } = source.userData;
  m.onBeforeCompile = shader => {
    plain.onBeforeCompile.call(m, shader);
    partsOnly(shader);
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nattribute vec3 finish; varying vec3 vFinish;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvFinish = finish;');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vFinish;')
      .replace('#include <envmap_physical_pars_fragment>', THREE.ShaderChunk.envmap_physical_pars_fragment.replaceAll('envMapIntensity', '(vFinish.z * 4.0)'))
      .replace('#include <roughnessmap_fragment>', THREE.ShaderChunk.roughnessmap_fragment.replace('= roughness;', '= vFinish.x;'))
      .replace('#include <metalnessmap_fragment>', THREE.ShaderChunk.metalnessmap_fragment.replace('= metalness;', '= vFinish.y;'));
    lighter(shader);
    if (glass) glassRim(shader);
  };
  m.customProgramCacheKey = () => (glass ? 'vr-batch-glass' : 'vr-batch');
  return m;
}

/** What a material looked like when it was copied; anything else means it is being animated. */
const lookOf = m => [m.color.r, m.color.g, m.color.b, m.opacity, m.map, m.emissive?.r, m.emissive?.g, m.emissive?.b, m.emissiveIntensity, m.roughness, m.metalness, m.visible, m.version];

class Batch {
  constructor(meshes) {
    this.items = [];
    let vertices = 0;
    let corners = 0;
    for (const mesh of meshes) {
      const g = mesh.geometry;
      const n = g.attributes.position.count;
      const count = g.index ? g.index.count : n;
      this.items.push({ mesh, first: vertices, n, start: corners, count });
      vertices += n;
      corners += count;
    }
    const geometry = (this.geometry = new THREE.BufferGeometry());
    const add = (name, size, Type, normalized) => {
      const a = new THREE.BufferAttribute(new Type(vertices * size), size, normalized);
      a.setUsage(THREE.DynamicDrawUsage);
      geometry.setAttribute(name, a);
      return a;
    };
    this.position = add('position', 3, Float32Array);
    this.normal = add('normal', 4, Int8Array, true);
    this.color = add('color', 3, Float32Array);
    if (MAPS.some(k => meshes[0].material[k])) this.uv = add('uv', 2, Float32Array);
    if (!meshes[0].material.isMeshBasicMaterial) this.finish = add('finish', 4, Uint8Array, true);
    this.index = new THREE.BufferAttribute(new Uint32Array(corners), 1);
    geometry.setIndex(this.index);

    this.mesh = new THREE.Mesh(geometry, batchMaterial(meshes[0].material));
    this.mesh.castShadow = meshes[0].castShadow;
    this.mesh.receiveShadow = meshes[0].receiveShadow;
    this.mesh.renderOrder = meshes[0].renderOrder;
    this.mesh.frustumCulled = false; // spans the room
    this.mesh.matrixAutoUpdate = false;
    this.mesh.raycast = () => {};
    this.mesh.name = 'vr-batch';
    this.mesh.customDepthMaterial = depth;
    const lists = () => ({ starts: new Int32Array(meshes.length), counts: new Int32Array(meshes.length), length: 0 });
    this.all = lists();
    this.seen = lists();
    this.mesh.isBatchedMesh = true;
    this.use(this.all);
    this.mesh.onBeforeShadow = () => this.use(this.all);
    this.mesh.onBeforeRender = (renderer, scene, camera) => this.use(camera.parent?.type === 'CubeCamera' ? this.all : this.seen);
    this.items.forEach(item => this.paint(item));
  }

  use({ starts, counts, length }) {
    this.mesh._multiDrawStarts = starts;
    this.mesh._multiDrawCounts = counts;
    this.mesh._multiDrawCount = length;
  }

  /** Pick the parts to draw. */
  select(frustum, eye, sort) {
    if (sort) {
      this.items.forEach(item => (item.far = item.ball.center.distanceToSquared(eye)));
      this.items.sort((a, b) => a.far - b.far);
    }
    const { all, seen } = this;
    all.length = seen.length = 0;
    for (const item of this.items) {
      if (!item.shown) continue;
      all.starts[all.length] = item.start * 4;
      all.counts[all.length++] = item.count;
      if (!frustum.intersectsSphere(item.ball)) continue;
      seen.starts[seen.length] = item.start * 4;
      seen.counts[seen.length++] = item.count;
    }
    this.mesh.visible = all.length > 0;
  }

  /** Colours, texture coordinates and finish: these stay with the mesh. */
  paint({ mesh, first, n }) {
    const { material: m, geometry: g } = mesh;
    const tint = m.vertexColors && g.attributes.color;
    const c = new THREE.Color();
    // Lacquer is a second shading layer; here it is only a smoother surface
    const rough = Math.min(1, (m.roughness ?? 1) * (1 - 0.45 * (m.clearcoat || 0)) * (m.roughnessMap ? 0.85 : 1));
    for (let i = 0; i < n; i++) {
      if (tint) c.fromBufferAttribute(tint, i).multiply(m.color);
      else c.copy(m.color ?? white);
      this.color.setXYZ(first + i, c.r, c.g, c.b);
      if (this.uv && g.attributes.uv) this.uv.setXY(first + i, g.attributes.uv.getX(i), g.attributes.uv.getY(i));
      if (this.finish) this.finish.setXYZ(first + i, rough, m.metalness, Math.min(1, m.envMapIntensity / 4));
    }
  }

  /** Copy the mesh in where it stands now. */
  place(item) {
    const { mesh, first, n } = item;
    const { position, normal } = mesh.geometry.attributes;
    const world = mesh.matrixWorld;
    const turn = new THREE.Matrix3().getNormalMatrix(world);
    const v = new THREE.Vector3();
    for (let i = 0; i < n; i++) {
      v.fromBufferAttribute(position, i).applyMatrix4(world);
      this.position.setXYZ(first + i, v.x, v.y, v.z);
      if (normal) v.fromBufferAttribute(normal, i).applyMatrix3(turn).normalize();
      this.normal.setXYZ(first + i, v.x, v.y, v.z);
    }
    this.sent(this.position, first * 3, n * 3);
    this.sent(this.normal, first * 4, n * 4);
    item.world = world.clone();
    if (!mesh.geometry.boundingSphere) mesh.geometry.computeBoundingSphere();
    item.ball = mesh.geometry.boundingSphere.clone().applyMatrix4(world);

    // Mirrored models have their triangles the other way round
    const flipped = world.determinant() < 0;
    if (flipped === item.flipped) return;
    item.flipped = flipped;
    const { index } = mesh.geometry;
    for (let i = 0; i < item.count; i++) {
      const from = flipped && i % 3 ? i + 3 - 2 * (i % 3) : i;
      this.index.array[item.start + i] = first + (index ? index.getX(from) : from);
    }
    this.sent(this.index, item.start, item.count);
  }

  sent(attribute, start, count) {
    if (this.live) attribute.addUpdateRange(start, count);
    attribute.needsUpdate = true;
  }

  dispose() {
    this.geometry.dispose();
    this.mesh.material.dispose();
    this.mesh.removeFromParent();
  }
}

const visible = o => {
  for (; o; o = o.parent) if (!o.visible) return false;
  return true;
};

export class VrBatch {
  /** Everything under `scene` except `skip` (animated groups, the other room). */
  constructor(scene, skip) {
    this.group = new THREE.Group();
    this.group.name = 'vr-batches';
    const sorted = new Map();
    const visit = o => {
      if (skip.includes(o)) return;
      if (o.isMesh && suits(o)) {
        const key = keyOf(o);
        if (!sorted.has(key)) sorted.set(key, []);
        sorted.get(key).push(o);
      }
      o.children.forEach(visit);
    };
    visit(scene);
    this.batches = [...sorted.values()].map(list => new Batch(list));
    this.items = this.batches.flatMap(batch => batch.items.map(item => Object.assign(item, { batch })));
    this.looks = new Map();
    this.animated = new Set();
    this.items.forEach(item => {
      const { mesh } = item;
      if (!this.looks.has(mesh.material)) this.looks.set(mesh.material, lookOf(mesh.material));
      Object.assign(item, { material: mesh.material, geometry: mesh.geometry, shape: mesh.geometry.attributes.position.version, cast: mesh.castShadow, still: 0, out: false, layers: mesh.layers.mask });
      item.batch.place(item);
      item.shown = visible(mesh);
      mesh.layers.set(HIDDEN);
    });
    this.batches.forEach(batch => {
      this.group.add(batch.mesh);
      batch.live = true;
    });
    scene.add(this.group);
  }

  /** After the world matrices are up to date, before drawing. */
  update(frustum, eye) {
    this.turns = (this.turns ?? -1) + 1;
    if (this.turns % TURNS === 0) {
      this.looks.forEach((look, material) => {
        const now = lookOf(material);
        if (!now.some((v, i) => v !== look[i])) return;
        this.animated.add(material);
        this.looks.delete(material);
      });
    }
    const { animated } = this;
    for (let i = this.turns % TURNS; i < this.items.length; i += TURNS) {
      const item = this.items[i];
      const { mesh, batch } = item;
      if (item.gone) continue;
      if (animated.has(item.material) || mesh.material !== item.material || mesh.geometry !== item.geometry || mesh.geometry.attributes.position.version !== item.shape) {
        // It is being animated: from now on it draws itself
        item.gone = true;
        item.shown = false;
        mesh.layers.mask = item.layers;
        continue;
      }
      const moved = !item.world.equals(mesh.matrixWorld);
      if (moved || mesh.castShadow !== item.cast) {
        if (moved) item.world.copy(mesh.matrixWorld);
        item.still = 0;
        if (item.out) continue;
        item.out = true;
        item.shown = false;
        mesh.layers.mask = item.layers;
      } else if (item.out) {
        if (++item.still < STILL) continue;
        item.out = false;
        batch.place(item);
        mesh.layers.set(HIDDEN);
        item.shown = visible(mesh);
      } else {
        item.shown = visible(mesh);
      }
    }
    const sort = this.turns % 15 === 0;
    this.batches.forEach(batch => batch.select(frustum, eye, sort));
  }

  dispose() {
    this.items.forEach(item => (item.mesh.layers.mask = item.layers));
    this.batches.forEach(batch => batch.dispose());
    this.group.removeFromParent();
  }
}

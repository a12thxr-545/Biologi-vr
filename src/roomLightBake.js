import * as THREE from 'three';
import { CELL, BRIGHTEST, roomGrid } from './roomLight.js';

/**
 * Makes light/<room>.bin. Loaded only for ?bake=1, never while playing.
 *
 * The room is turned into 12.5 cm blocks. A shader then follows rays from every
 * empty block to the windows, the lamps and the surfaces they light, a few
 * bounces deep.
 */

const MAX_LAMPS = 9;
const MAX_WINDOWS = 3;

/* ------------------------------------------------------------------ */
/* Turning the room into blocks                                         */
/* ------------------------------------------------------------------ */

const swatches = new Map();

/** A texture shrunk to 32 × 32 linear colours. */
function swatch(texture) {
  if (swatches.has(texture)) return swatches.get(texture);
  let out = null;
  const image = texture.image;
  if (image?.width && !texture.isDataTexture) {
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = 32;
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(image, 0, 0, 32, 32);
    const data = ctx.getImageData(0, 0, 32, 32).data;
    out = Float32Array.from(data, v => (v / 255) ** 2.2);
  }
  swatches.set(texture, out);
  return out;
}

function voxelise(scene, skip, min, cells) {
  const [nx, ny, nz] = cells.toArray();
  const sums = new Float32Array(nx * ny * nz * 4);
  const ball = new THREE.Sphere();
  const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3();
  const wrap = v => ((Math.floor(v * 32) % 32) + 32) % 32;

  const add = mesh => {
    const m = Array.isArray(mesh.material) ? mesh.material[0] : mesh.material;
    if (!m?.visible || m.transparent || !m.colorWrite || !m.isMeshStandardMaterial || mesh.isInstancedMesh || mesh.isSkinnedMesh) return;
    const geo = mesh.geometry;
    if (!geo.boundingSphere) geo.computeBoundingSphere();
    ball.copy(geo.boundingSphere).applyMatrix4(mesh.matrixWorld);
    if (!(ball.radius > 0.24)) return; // small things get carried about
    const pos = geo.attributes.position, uv = geo.attributes.uv, index = geo.index;
    const map = m.map && uv ? swatch(m.map) : null;
    const { r, g, b: blue } = m.color;
    const count = index ? index.count : pos.count;
    for (let t = 0; t < count; t += 3) {
      const i = index ? index.getX(t) : t, j = index ? index.getX(t + 1) : t + 1, k = index ? index.getX(t + 2) : t + 2;
      a.fromBufferAttribute(pos, i).applyMatrix4(mesh.matrixWorld);
      b.fromBufferAttribute(pos, j).applyMatrix4(mesh.matrixWorld);
      c.fromBufferAttribute(pos, k).applyMatrix4(mesh.matrixWorld);
      const n = Math.ceil(Math.max(a.distanceTo(b), b.distanceTo(c), c.distanceTo(a)) / (CELL * 0.6));
      const weight = Math.max(a.distanceTo(b) * a.distanceTo(c) / (n * n), 1e-7);
      for (let u = 0; u < n; u++) for (let v = 0; v < n - u; v++) {
        const fb = (u + 1 / 3) / n, fc = (v + 1 / 3) / n, fa = 1 - fb - fc;
        const x = Math.floor((a.x * fa + b.x * fb + c.x * fc - min.x) / CELL);
        const y = Math.floor((a.y * fa + b.y * fb + c.y * fc - min.y) / CELL);
        const z = Math.floor((a.z * fa + b.z * fb + c.z * fc - min.z) / CELL);
        if (x < 0 || y < 0 || z < 0 || x >= nx || y >= ny || z >= nz) continue;
        let tr = 1, tg = 1, tb = 1;
        if (map) {
          const s = (uv.getX(i) * fa + uv.getX(j) * fb + uv.getX(k) * fc) * m.map.repeat.x;
          const q = (uv.getY(i) * fa + uv.getY(j) * fb + uv.getY(k) * fc) * m.map.repeat.y;
          const at = ((31 - wrap(q)) * 32 + wrap(s)) * 4;
          tr = map[at]; tg = map[at + 1]; tb = map[at + 2];
        }
        const o = ((z * ny + y) * nx + x) * 4;
        sums[o] += r * tr * weight;
        sums[o + 1] += g * tg * weight;
        sums[o + 2] += blue * tb * weight;
        sums[o + 3] += weight;
      }
    }
  };
  const visit = o => {
    if (!o.visible || skip.includes(o) || o.name === 'see-through') return;
    if (o.isMesh) add(o);
    o.children.forEach(visit);
  };
  visit(scene);

  const data = new Uint8Array(sums.length);
  for (let o = 0; o < sums.length; o += 4) {
    const w = sums[o + 3];
    if (!w) continue;
    for (let i = 0; i < 3; i++) data[o + i] = Math.min(sums[o + i] / w, 0.92) * 255;
    data[o + 3] = 255;
  }
  const texture = new THREE.Data3DTexture(data, nx, ny, nz);
  texture.minFilter = texture.magFilter = THREE.NearestFilter;
  texture.unpackAlignment = 1;
  texture.needsUpdate = true;
  return texture;
}

/* ------------------------------------------------------------------ */
/* Following the light                                                  */
/* ------------------------------------------------------------------ */

const vertexShader = 'void main() { gl_Position = vec4(position.xy, 0.0, 1.0); }';

const common = `
  precision highp float;
  precision highp int;
  precision highp sampler3D;
  uniform sampler3D blocks;
  uniform ivec3 cells;
  uniform vec3 corner;
  uniform int slice;
  uniform vec3 toSun;
  uniform vec3 lamps[${MAX_LAMPS}];
  uniform int lampCount;
  uniform vec2 lampSize;
  uniform vec3 lampGlow;
  out vec4 result;

  bool outside(ivec3 c) { return any(lessThan(c, ivec3(0))) || any(greaterThanEqual(c, cells)); }

  // Walk block by block. True on a hit; 'last' is the empty block before it
  bool walk(vec3 from, vec3 dir, float reach, out ivec3 hit, out ivec3 last, out vec3 normal) {
    ivec3 c = ivec3(floor(from));
    vec3 inv = 1.0 / (abs(dir) + 1e-6);
    ivec3 stride = ivec3(sign(dir));
    vec3 side = (sign(dir) * (vec3(c) - from) + sign(dir) * 0.5 + 0.5) * inv;
    last = c; hit = c; normal = vec3(0.0);
    for (int i = 0; i < 260; i++) {
      vec3 mask = step(side.xyz, side.yzx) * step(side.xyz, side.zxy);
      if (dot(mask, vec3(1.0)) > 1.5) mask = mask.x > 0.5 ? vec3(1, 0, 0) : vec3(0, 1, 0);
      if (dot(side, mask) > reach) return false;
      last = c;
      side += mask * inv;
      c += ivec3(mask) * stride;
      if (outside(c)) return false;
      if (texelFetch(blocks, c, 0).a > 0.5) { hit = c; normal = -mask * sign(dir); return true; }
    }
    return false;
  }

  // Light from lamp i on a surface turned towards it
  vec3 lamp(int i, vec3 at, out vec3 way) {
    vec3 middle = (lamps[i] - corner) / ${CELL};
    float seen = 0.0;
    ivec3 h, l; vec3 n;
    for (int s = 0; s < 4; s++) {
      vec2 off = (vec2(s & 1, s >> 1) - 0.5) * 0.6 * lampSize / ${CELL};
      vec3 d = middle + vec3(off.x, 0.0, off.y) - at;
      float len = length(d);
      seen += walk(at, d / len, len - 1.8, h, l, n) ? 0.0 : 0.25;
    }
    vec3 d = lamps[i] - (corner + at * ${CELL});
    float far = max(dot(d, d), 0.09);
    way = d / sqrt(far);
    return lampGlow * (lampSize.x * lampSize.y * max(way.y, 0.0) / far * seen);
  }
`;

// First pass: what the lamps and the sun reach directly
const directShader = `${common}
  void main() {
    ivec3 c = ivec3(ivec2(gl_FragCoord.xy), slice);
    result = vec4(0.0);
    if (texelFetch(blocks, c, 0).a > 0.5) return;
    vec3 at = vec3(c) + 0.5, way;
    for (int i = 0; i < lampCount; i++) result.rgb += lamp(i, at, way);
    ivec3 h, l; vec3 n;
    result.a = walk(at, toSun, 1e6, h, l, n) ? 0.0 : 1.0;
  }`;

// Next passes: gather from all round. Lower half of the texture holds the mean, upper half the direction
const gatherShader = `${common}
  uniform sampler3D direct;
  uniform sampler3D before;
  uniform vec3 sunGlow, sky, ground;
  uniform int rays;
  uniform ivec2 panes;
  uniform int windowCount;
  uniform vec3 windows[${MAX_WINDOWS}];
  uniform vec2 windowSize;
  uniform vec3 windowFacing;
  uniform float spin;

  vec3 bounced(ivec3 c, vec3 n) {
    vec4 a = texelFetch(before, c, 0);
    vec4 b = texelFetch(before, c + ivec3(0, cells.y, 0), 0);
    float lum = max(dot(a.rgb, vec3(0.2126, 0.7152, 0.0722)), 1e-4);
    return a.rgb * max(1.0 + dot(b.rgb, n) / lum, 0.12);
  }

  void main() {
    ivec3 c = ivec3(ivec2(gl_FragCoord.xy), slice);
    bool flow = c.y >= cells.y;
    if (flow) c.y -= cells.y;
    ivec3 half0 = ivec3(0, flow ? cells.y : 0, 0);
    if (texelFetch(blocks, c, 0).a > 0.5) {
      // Inside something solid: a trace of its neighbours, used only when nothing else is near
      vec4 sum = vec4(0.0);
      for (int i = 0; i < 6; i++) {
        ivec3 o = ivec3(0); o[i / 2] = (i & 1) * 2 - 1;
        if (!outside(c + o)) sum += texelFetch(before, c + o + half0, 0);
      }
      result = sum * 0.004;
      return;
    }
    vec3 at = vec3(c) + 0.5, mean = vec3(0.0), stream = vec3(0.0);
    const vec3 LUM = vec3(0.2126, 0.7152, 0.0722);
    float share = 12.5663706 / float(rays);
    for (int i = 0; i < rays; i++) {
      float y = 1.0 - (2.0 * float(i) + 1.0) / float(rays);
      float a = float(i) * 2.39996323 + spin;
      vec3 dir = vec3(cos(a) * sqrt(1.0 - y * y), y, sin(a) * sqrt(1.0 - y * y));
      ivec3 hit, last; vec3 n, light;
      if (walk(at, dir, 1e6, hit, last, n)) {
        vec4 d = texelFetch(direct, last, 0);
        vec3 e = d.rgb * 0.6 + sunGlow * d.a * max(dot(n, toSun), 0.0) + bounced(last, n);
        light = texelFetch(blocks, hit, 0).rgb * e / 3.14159265;
      } else continue; // out of a window, counted below
      mean += light;
      stream += dir * dot(light, LUM);
    }
    mean *= share * 0.25;
    stream *= share * 0.5;
    // Daylight, taken from a grid of points in each window so that it fades evenly
    vec3 along = vec3(abs(windowFacing.z), 0.0, abs(windowFacing.x)), here = corner + at * ${CELL};
    float area = windowSize.x * windowSize.y / float(panes.x * panes.y);
    for (int w = 0; w < windowCount; w++) for (int i = 0; i < panes.x * panes.y; i++) {
      vec2 g = (vec2(i % panes.x, i / panes.x) + 0.5) / vec2(panes) - 0.5;
      vec3 d = windows[w] + along * g.x * windowSize.x + vec3(0.0, g.y * windowSize.y, 0.0) - here;
      float far = dot(d, d), len = sqrt(far);
      vec3 dir = d / len;
      float slant = max(-dot(dir, windowFacing), 0.0);
      ivec3 hit, last; vec3 n;
      if (slant < 0.01 || walk(at, dir, len / ${CELL} + 0.7, hit, last, n)) continue;
      vec3 e = (dir.y > 0.0 ? sky * (1.0 - 0.35 * dir.y) : mix(sky, ground, min(-dir.y * 8.0, 1.0))) * (slant * area / (far + area));
      mean += e * 0.25;
      stream += dir * dot(e, LUM) * 0.5;
    }
    for (int i = 0; i < lampCount; i++) {
      vec3 way, e = lamp(i, at, way);
      mean += e * 0.25;
      stream += way * dot(e, LUM) * 0.5;
    }
    result = vec4(flow ? stream : mean, 1.0);
  }`;

// Last pass: even out what is left of the ray pattern, without reaching through walls
const smoothShader = `${common}
  uniform sampler3D before;
  void main() {
    ivec3 c = ivec3(ivec2(gl_FragCoord.xy), slice);
    ivec3 half0 = ivec3(0, c.y >= cells.y ? cells.y : 0, 0);
    ivec3 low = c - half0;
    vec4 own = texelFetch(before, c, 0);
    if (texelFetch(blocks, low, 0).a > 0.5) { result = own; return; }
    vec4 sum = vec4(0.0);
    for (int i = 0; i < 27; i++) {
      ivec3 o = ivec3(i % 3, (i / 3) % 3, i / 9) - 1;
      ivec3 p = low + o;
      if (outside(p) || texelFetch(blocks, p, 0).a > 0.5) continue;
      sum += texelFetch(before, p + half0, 0) * exp2(-float(o.x * o.x + o.y * o.y + o.z * o.z));
    }
    result = sum / sum.a;
  }`;

/** Read the finished volume back and squeeze it into bytes: root of the brightness, then its lean. */
function pack(renderer, target, { x: nx, y: ny, z: nz }) {
  const gl = renderer.getContext();
  const layer = new Uint16Array(nx * ny * 2 * 4);
  const bytes = new Uint8Array(nx * ny * 2 * nz * 4);
  const half = THREE.DataUtils.fromHalfFloat;
  const byte = v => Math.max(0, Math.min(255, Math.round(v * 255)));
  for (let z = 0; z < nz; z++) {
    renderer.setRenderTarget(target, z);
    gl.readPixels(0, 0, nx, ny * 2, gl.RGBA, gl.HALF_FLOAT, layer);
    for (let i = 0; i < nx * ny; i++) {
      const a = i * 4, b = a + nx * ny * 4, o = z * nx * ny * 2 * 4;
      const weight = half(layer[a + 3]);
      if (!weight) continue;
      const solid = weight < 0.5;
      const alpha = solid ? 90 / 255 : 1; // solid blocks count for less
      const rgb = [0, 1, 2].map(k => half(layer[a + k]) / weight);
      const lum = Math.max(rgb[0] * 0.2126 + rgb[1] * 0.7152 + rgb[2] * 0.0722, 1e-4);
      for (let k = 0; k < 3; k++) {
        bytes[o + a + k] = byte(Math.min(Math.sqrt(rgb[k] / BRIGHTEST), 1) * alpha);
        const lean = half(layer[b + k]) / weight / lum;
        bytes[o + b + k] = byte(Math.max(0, Math.min(1, lean / 4 + 0.5)) * alpha);
      }
      bytes[o + a + 3] = bytes[o + b + 3] = byte(alpha);
    }
  }
  renderer.setRenderTarget(null);
  return bytes;
}

/**
 * @param box   inner faces of the walls, floor and ceiling
 * @param sun   the room's DirectionalLight
 * @param lamps { at: [[x, y, z]], size: [w, d], color, glow }
 * @param windows { at: [[x, y, z]], size: [w, h], facing } holes in the walls
 * @param sky   { color, ground } seen through the windows, { reference } brightness of a well-lit spot
 */
export function bakeRoomLight(renderer, scene, { box, sun, lamps, windows, sky, skip = [] }) {
  const { min, cells } = roomGrid(box);
  const [nx, ny, nz] = cells.toArray();
  const blocks = voxelise(scene, skip, min, cells);

  const volume = height => {
    const target = new THREE.WebGL3DRenderTarget(nx, height, nz);
    Object.assign(target.texture, {
      type: THREE.HalfFloatType, format: THREE.RGBAFormat, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, generateMipmaps: false
    });
    return target;
  };
  const shared = {
    blocks: { value: blocks }, cells: { value: cells }, corner: { value: min }, slice: { value: 0 },
    toSun: { value: sun.position.clone().sub(sun.target.position).normalize() },
    lamps: { value: Array.from({ length: MAX_LAMPS }, (_, i) => new THREE.Vector3(...(lamps.at[i] ?? [0, 0, 0]))) },
    lampCount: { value: lamps.at.length },
    lampSize: { value: new THREE.Vector2(...lamps.size) },
    lampGlow: { value: new THREE.Color(lamps.color).multiplyScalar(lamps.glow) }
  };
  const pass = (fragmentShader, extra = {}) => new THREE.ShaderMaterial({
    glslVersion: THREE.GLSL3, vertexShader, fragmentShader, uniforms: { ...shared, ...extra }, depthTest: false, depthWrite: false, blending: THREE.NoBlending
  });

  const direct = volume(ny);
  let front = volume(ny * 2), back = volume(ny * 2);
  const first = pass(directShader);
  const gather = pass(gatherShader, {
    direct: { value: direct.texture }, before: { value: back.texture },
    sunGlow: { value: sun.color.clone().multiplyScalar(sun.intensity) },
    sky: { value: sky.color }, ground: { value: sky.ground }, rays: { value: 0 }, spin: { value: 0 },
    panes: { value: new THREE.Vector2() },
    windows: { value: Array.from({ length: MAX_WINDOWS }, (_, i) => new THREE.Vector3(...(windows.at[i] ?? [0, 0, 0]))) },
    windowCount: { value: windows.at.length }, windowSize: { value: new THREE.Vector2(...windows.size) },
    windowFacing: { value: new THREE.Vector3(...windows.facing) }
  });

  const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), first);
  quad.frustumCulled = false;
  const stage = new THREE.Scene().add(quad);
  const eye = new THREE.Camera();
  const xr = renderer.xr.enabled, target0 = renderer.getRenderTarget();
  const shadows = renderer.shadowMap.needsUpdate;
  renderer.xr.enabled = false;
  renderer.shadowMap.needsUpdate = false;
  const fill = (material, target) => {
    quad.material = material;
    for (let z = 0; z < nz; z++) {
      shared.slice.value = z;
      material.uniformsNeedUpdate = true;
      renderer.setRenderTarget(target, z);
      renderer.render(stage, eye);
    }
  };
  const blank = pass('out vec4 result; void main() { result = vec4(0.0); }');
  fill(blank, back);
  fill(first, direct);
  [[96, 8, 6], [96, 8, 6], [96, 8, 6], [400, 18, 14]].forEach(([rays, across, up], i) => {
    gather.uniforms.panes.value.set(across, up);
    gather.uniforms.rays.value = rays;
    gather.uniforms.spin.value = i * 1.7;
    gather.uniforms.before.value = back.texture;
    fill(gather, front);
    [front, back] = [back, front];
  });

  const even = pass(smoothShader, { before: { value: null } });
  for (let i = 0; i < 2; i++) {
    even.uniforms.before.value = back.texture;
    fill(even, front);
    [front, back] = [back, front];
  }

  renderer.setRenderTarget(target0);
  renderer.xr.enabled = xr;
  renderer.shadowMap.needsUpdate = shadows;

  const bytes = pack(renderer, back, cells);
  [blocks, direct, front, back, first, gather, even, blank, quad.geometry].forEach(o => o.dispose());
  return bytes;
}

/** Compress and hand over as a download. */
export async function saveRoomLight(bytes, room) {
  const packed = await new Response(new Blob([bytes]).stream().pipeThrough(new CompressionStream('gzip'))).blob();
  const link = document.createElement('a');
  link.href = URL.createObjectURL(packed);
  link.download = `${room}.bin`;
  link.click();
  return packed;
}

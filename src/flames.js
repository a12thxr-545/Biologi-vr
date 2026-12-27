import * as THREE from 'three';

/**
 * Fire, its glow, smoke and extinguisher powder, drawn in three draw calls.
 *
 * Flames are immediate-mode: whoever is burning calls `flames.flame()` every
 * frame. Puffs (smoke, powder, soap) are thrown once and drift by themselves.
 */
const MAX_FLAMES = 48;
const MAX_PUFFS = 220;
const MAX_GLOWS = 12;

const NOISE = `
  float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
  float noise(vec2 p) {
    vec2 i = floor(p), f = fract(p);
    f = f * f * (3.0 - 2.0 * f);
    return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y);
  }`;

function sprites(count, attributes, vertexShader, fragmentShader, order) {
  const plane = new THREE.PlaneGeometry(1, 1);
  const geometry = new THREE.InstancedBufferGeometry();
  geometry.index = plane.index;
  geometry.setAttribute('position', plane.attributes.position);
  geometry.setAttribute('uv', plane.attributes.uv);
  for (const [name, size] of Object.entries(attributes)) {
    const attribute = new THREE.InstancedBufferAttribute(new Float32Array(count * size), size);
    attribute.setUsage(THREE.DynamicDrawUsage);
    geometry.setAttribute(name, attribute);
  }
  geometry.instanceCount = 0;
  const material = new THREE.ShaderMaterial({ uniforms: { time: { value: 0 } }, vertexShader, fragmentShader, transparent: true, depthWrite: false, side: THREE.DoubleSide });
  const mesh = new THREE.Mesh(geometry, material);
  mesh.frustumCulled = false;
  mesh.renderOrder = order;
  mesh.raycast = () => {};
  mesh.userData.noShadow = true;
  return mesh;
}

class Flames {
  constructor() {
    this.count = 0;
    this.glows = 0;
    this.puffs = [];
    // Upright cards that turn to face the viewer
    this.fire = sprites(MAX_FLAMES, { at: 3, size: 2, look: 2 }, `
      attribute vec3 at; attribute vec2 size; attribute vec2 look;
      varying vec2 vUv; varying vec2 vLook;
      void main() {
        vUv = uv; vLook = look;
        vec4 base = viewMatrix * vec4(at, 1.0);
        vec3 up = normalize((viewMatrix * vec4(0.0, 1.0, 0.0, 0.0)).xyz);
        vec3 right = normalize(cross(up, -base.xyz));
        // Seen from above a card would vanish, so it leans back a little
        vec3 rise = normalize(up + vec3(0.0, 0.25, 0.0));
        gl_Position = projectionMatrix * vec4(base.xyz + right * position.x * size.x + rise * (position.y + 0.5) * size.y, 1.0);
      }`, `
      uniform float time; varying vec2 vUv; varying vec2 vLook;
      ${NOISE}
      void main() {
        float y = vUv.y, t = time * 1.9 + vLook.x * 17.0;
        float n = noise(vec2(vUv.x * 3.0 + vLook.x * 9.0, y * 2.4 - t)) * 0.65 + noise(vec2(vUv.x * 7.0, y * 5.0 - t * 1.7)) * 0.35;
        float x = (vUv.x - 0.5) * 2.0 + (n - 0.5) * y * 1.3;
        float wide = 0.72 * pow(1.0 - y, 0.75) * smoothstep(-0.08, 0.22, y);
        float body = 1.0 - abs(x) / max(wide, 0.001);
        float heat = clamp(body * 1.25 + (n - 0.55) * 0.9 * y - y * 0.25, 0.0, 1.0);
        vec3 color = mix(vec3(0.7, 0.04, 0.0), vec3(1.0, 0.24, 0.015), smoothstep(0.05, 0.5, heat));
        color = mix(color, vec3(1.0, 0.68, 0.16), smoothstep(0.5, 1.0, heat));
        // A spirit flame is blue at the wick
        color = mix(color, vec3(0.12, 0.35, 1.0), vLook.y * smoothstep(0.5, 0.0, y) * 0.85);
        float a = smoothstep(0.02, 0.32, heat) * mix(0.95, 0.72, vLook.y);
        if (a < 0.01) discard;
        gl_FragColor = vec4(color * 1.1, a);
        #include <colorspace_fragment>
      }`, 6);
    this.mist = sprites(MAX_PUFFS, { at: 3, size: 1, tint: 4 }, `
      attribute vec3 at; attribute float size; attribute vec4 tint;
      varying vec2 vUv; varying vec4 vTint; varying float vSeed;
      void main() {
        vUv = uv; vTint = tint; vSeed = fract(float(gl_InstanceID) * 0.618);
        vec4 base = viewMatrix * vec4(at, 1.0);
        gl_Position = projectionMatrix * vec4(base.xyz + vec3(position.xy * size, 0.0), 1.0);
      }`, `
      varying vec2 vUv; varying vec4 vTint; varying float vSeed;
      ${NOISE}
      void main() {
        float r = length(vUv - 0.5) * 2.0;
        float a = smoothstep(1.0, 0.15, r + noise(vUv * 4.0 + vSeed * 40.0) * 0.5) * vTint.a;
        if (a < 0.004) discard;
        gl_FragColor = vec4(vTint.rgb, a);
        #include <colorspace_fragment>
      }`, 7);
    // Light scattered by the hot air: added on top, so it never darkens anything
    this.halo = sprites(MAX_GLOWS, { at: 3, glow: 2 }, `
      attribute vec3 at; attribute vec2 glow;
      varying vec2 vUv; varying float vPower;
      void main() {
        vUv = uv; vPower = glow.y;
        vec4 base = viewMatrix * vec4(at, 1.0);
        // Nudged toward the viewer so the table does not slice it in half
        base.xyz *= 1.0 - min(0.3 * glow.x / max(length(base.xyz), 0.01), 0.5);
        gl_Position = projectionMatrix * vec4(base.xyz + vec3(position.xy * glow.x, 0.0), 1.0);
      }`, `
      varying vec2 vUv; varying float vPower;
      void main() {
        float a = max(1.0 - length(vUv - 0.5) * 2.0, 0.0);
        gl_FragColor = vec4(vec3(1.0, 0.5, 0.16) * a * a * vPower, 1.0);
      }`, 8);
    this.halo.material.blending = THREE.AdditiveBlending;
  }

  init(scene) {
    scene.add(this.fire, this.mist, this.halo);
  }

  /** One tongue of flame standing on `at` this frame; `blue` 0..1 for a clean burner. */
  flame(at, width, height, seed = 0, blue = 0) {
    if (this.count >= MAX_FLAMES) return;
    const { at: position, size, look } = this.fire.geometry.attributes;
    position.setXYZ(this.count, at.x, at.y, at.z);
    size.setXY(this.count, width, height);
    look.setXY(this.count, seed, blue);
    this.count++;
  }

  /** A soft halo around something burning, `size` metres across, this frame only. */
  glow(at, size, power) {
    if (this.glows >= MAX_GLOWS) return;
    this.halo.geometry.attributes.at.setXYZ(this.glows, at.x, at.y, at.z);
    this.halo.geometry.attributes.glow.setXY(this.glows, size, power);
    this.glows++;
  }

  /** A soft puff. `grow` is metres per second, `drag` slows it down. */
  puff(at, velocity, { color = 0x555555, alpha = 0.35, size = 0.06, grow = 0.18, life = 1.6, drag = 0.5 } = {}) {
    if (this.puffs.length >= MAX_PUFFS) this.puffs.shift();
    this.puffs.push({ at: at.clone(), velocity: velocity.clone(), color: new THREE.Color(color), alpha, size, grow, life, drag, age: 0 });
  }

  smoke(at, strength = 1) {
    const drift = new THREE.Vector3((Math.random() - 0.5) * 0.12, 0.35 + Math.random() * 0.25, (Math.random() - 0.5) * 0.12);
    this.puff(at, drift, { color: 0x3a3836, alpha: 0.3 * strength, size: 0.06 + 0.1 * strength, grow: 0.12 + 0.2 * strength, life: 1.4 + strength, drag: 0.2 });
  }

  /** Send this frame's flames and puffs to the graphics card. */
  update(time, delta, visible) {
    this.fire.visible = visible && this.count > 0;
    this.fire.material.uniforms.time.value = time % 1000;
    this.fire.geometry.instanceCount = this.count;
    if (this.count) Object.values(this.fire.geometry.attributes).forEach(a => a.isInstancedBufferAttribute && (a.needsUpdate = true));
    this.count = 0;

    this.halo.visible = visible && this.glows > 0;
    this.halo.geometry.instanceCount = this.glows;
    if (this.glows) Object.values(this.halo.geometry.attributes).forEach(a => a.isInstancedBufferAttribute && (a.needsUpdate = true));
    this.glows = 0;

    this.puffs = this.puffs.filter(p => (p.age += delta) < p.life);
    const { at, size, tint } = this.mist.geometry.attributes;
    this.puffs.forEach((p, i) => {
      p.velocity.multiplyScalar(Math.max(0, 1 - p.drag * delta));
      p.at.addScaledVector(p.velocity, delta);
      const t = p.age / p.life;
      at.setXYZ(i, p.at.x, p.at.y, p.at.z);
      size.setX(i, p.size + p.grow * p.age);
      tint.setXYZW(i, p.color.r, p.color.g, p.color.b, p.alpha * Math.min(1, t * 8) * (1 - t));
    });
    this.mist.geometry.instanceCount = this.puffs.length;
    this.mist.visible = visible && this.puffs.length > 0;
    if (this.puffs.length) [at, size, tint].forEach(a => (a.needsUpdate = true));
  }
}

export const flames = new Flames();

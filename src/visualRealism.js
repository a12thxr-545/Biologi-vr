import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';

/**
 * Sprint 1 – Visual Realism Foundation
 * -------------------------------------------------
 * VR-safe upgrades that do not add per-frame cost:
 *  1. Filmic tone mapping + sRGB output
 *  2. Baked image-based lighting (IBL) from a procedural room probe
 *  3. Static shadow baking + contact (blob) shadows for grounding
 *  4. Lightweight performance HUD for the Quest frame budget
 */

let _blobTexture = null;

/** Soft radial falloff texture shared by every contact shadow. */
export function getBlobShadowTexture() {
  if (_blobTexture) return _blobTexture;

  const canvas = document.createElement('canvas');
  canvas.width = 128;
  canvas.height = 128;
  const ctx = canvas.getContext('2d');
  const grad = ctx.createRadialGradient(64, 64, 2, 64, 64, 64);
  grad.addColorStop(0.0, 'rgba(0, 0, 0, 0.9)');
  grad.addColorStop(0.45, 'rgba(0, 0, 0, 0.5)');
  grad.addColorStop(0.75, 'rgba(0, 0, 0, 0.16)');
  grad.addColorStop(1.0, 'rgba(0, 0, 0, 0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 128, 128);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.minFilter = THREE.LinearFilter;
  tex.magFilter = THREE.LinearFilter;
  _blobTexture = tex;
  return tex;
}

/**
 * A soft fake shadow used to ground objects that cannot afford a real
 * shadow map pass (held equipment, invisible/transparent props, VR).
 */
export function createContactShadow(width = 0.6, depth = width, opacity = 0.32) {
  const mat = new THREE.MeshBasicMaterial({
    map: getBlobShadowTexture(),
    transparent: true,
    opacity,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -2,
    toneMapped: false
  });
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(width, depth), mat);
  mesh.rotation.x = -Math.PI / 2;
  mesh.renderOrder = 1;
  mesh.userData.isContactShadow = true;
  mesh.userData.noShadow = true;
  return mesh;
}

/** Add a contact shadow as a child of `parent`, at a given local height. */
export function addContactShadow(parent, width, depth, y = 0.002, opacity = 0.32) {
  const shadow = createContactShadow(width, depth, opacity);
  shadow.position.y = y;
  parent.add(shadow);
  return shadow;
}

/**
 * Filmic pipeline + baked IBL. Everything here runs once at startup, so it
 * costs no framerate on the Quest.
 */
export function setupRealisticRendering(renderer, scene, options = {}) {
  const { exposure = 1.0, environmentIntensity = 1.0 } = options;

  // Filmic tone mapping is the single biggest "not a cartoon" change.
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = exposure;
  renderer.outputColorSpace = THREE.SRGBColorSpace;

  // Bake a neutral studio-room probe for physically based reflections.
  let envRT = null;
  if (!scene.environment) {
    try {
      const pmrem = new THREE.PMREMGenerator(renderer);
      pmrem.compileEquirectangularShader?.();
      const room = new RoomEnvironment();
      envRT = pmrem.fromScene(room, 0.04);
      scene.environment = envRT.texture;
      if (typeof room.dispose === 'function') room.dispose();
      pmrem.dispose();
    } catch (err) {
      console.warn('[realism] IBL probe unavailable, continuing without environment map', err);
    }
  }

  return { envRT, environmentIntensity };
}

/**
 * Photograph the finished room into a reflection probe, so metal, glass and
 * polished floors mirror the real windows and lamps instead of a stock studio.
 */
export function bakeRoomProbe(renderer, scene, height = 1.7) {
  const target = new THREE.WebGLCubeRenderTarget(256, { type: THREE.HalfFloatType });
  const camera = new THREE.CubeCamera(0.1, 140, target);
  camera.position.set(0, height, 0);
  camera.updateMatrixWorld(true);
  // Small things vanish in a blurred reflection, so leave them out: far fewer shaders to build
  const hidden = [];
  const ball = new THREE.Sphere();
  scene.traverseVisible(o => {
    if (!o.isMesh && !o.isPoints) return;
    if (!o.geometry.boundingSphere) o.geometry.computeBoundingSphere();
    ball.copy(o.geometry.boundingSphere).applyMatrix4(o.matrixWorld);
    if (!(ball.radius > 0.45) || o.material.transparent) hidden.push(o);
  });
  hidden.forEach(o => o.layers.disable(0));
  const xr = renderer.xr.enabled;
  renderer.xr.enabled = false;
  camera.update(renderer, scene);
  hidden.forEach(o => o.layers.enable(0));
  const pmrem = new THREE.PMREMGenerator(renderer);
  const probe = pmrem.fromCubemap(target.texture);
  pmrem.dispose();
  target.dispose();
  renderer.xr.enabled = xr;
  return probe.texture;
}

/** Light spilling onto the ceiling around each lamp, so the panels read as glowing. */
export function lampHalos(spots, y, width, depth = width, color = 0xdfeaff, strength = 0.34) {
  const plane = new THREE.PlaneGeometry(width, depth).rotateX(Math.PI / 2);
  const mesh = new THREE.InstancedMesh(plane, new THREE.ShaderMaterial({
    uniforms: { color: { value: new THREE.Color(color) }, strength: { value: strength } },
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    vertexShader: 'varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * instanceMatrix * vec4(position, 1.0); }',
    fragmentShader: `
      uniform vec3 color; uniform float strength; varying vec2 vUv;
      void main() {
        float a = max(1.0 - length(vUv - 0.5) * 2.0, 0.0);
        gl_FragColor = vec4(color * a * a * strength, 1.0);
      }`
  }), spots.length);
  const m = new THREE.Matrix4();
  spots.forEach(([x, z], i) => mesh.setMatrixAt(i, m.makeTranslation(x, y, z)));
  mesh.frustumCulled = false;
  mesh.raycast = () => {};
  mesh.renderOrder = 3;
  mesh.userData.noShadow = true;
  return mesh;
}

/**
 * Per-material IBL balance. Called after the scene is built, once.
 * Metals get strong reflections, matte surfaces get only a soft ambient lift.
 */
export function tuneMaterials(root, intensity = 1.0) {
  root.traverse(obj => {
    if (!obj.isMesh) return;
    const materials = Array.isArray(obj.material) ? obj.material : [obj.material];
    for (const mat of materials) {
      if (!mat || mat.isMeshBasicMaterial || mat.isMeshLambertMaterial) continue;

      if (mat.transparent) {
        mat.envMapIntensity = 1.3 * intensity;
      } else if ((mat.metalness ?? 0) > 0.35) {
        mat.envMapIntensity = 1.35 * intensity;
      } else {
        mat.envMapIntensity = 0.6 * intensity;
      }
    }
  });
}

/**
 * Enable static shadow casting for furniture/props (not room shells).
 * Walls/floors/ceilings are skipped by bounding size so daylight is not
 * accidentally blocked by the opaque room shell.
 */
export function enableStaticShadows(root) {
  const box = new THREE.Box3();
  const size = new THREE.Vector3();

  root.traverse(obj => {
    if (!obj.isMesh || obj.userData?.isContactShadow) return;

    const materials = Array.isArray(obj.material) ? obj.material : [obj.material];
    const isBasic = materials.some(m => !m || m.isMeshBasicMaterial);
    const isTransparent = materials.some(m => m && m.transparent && m.opacity < 0.85);

    // Everything can receive light/shadow; only solid props cast.
    obj.receiveShadow = true;

    if (isBasic || isTransparent || obj.userData?.noShadow) {
      obj.castShadow = false;
      return;
    }

    box.setFromObject(obj);
    box.getSize(size);
    // Room shells (walls, floor, ceiling) and huge props never cast, otherwise
    // they block the window daylight entirely.
    const isRoomShell = !obj.userData?.merged && (size.x > 5 || size.z > 5 || size.y > 3.2);
    obj.castShadow = !isRoomShell || Boolean(obj.userData?.blocksSun);
  });
}

/**
 * Unseen shutters just outside the walls and ceiling. They keep the sun from
 * leaking in where two surfaces meet, which shadow bias alone leaves as a bright line.
 */
export function sunShutters(shell) {
  const material = new THREE.MeshStandardMaterial({ colorWrite: false, depthWrite: false });
  shell.forEach(wall => {
    const shutter = new THREE.Mesh(wall.geometry, material);
    shutter.quaternion.copy(wall.quaternion);
    shutter.position.copy(wall.position).addScaledVector(new THREE.Vector3(0, 0, -1).applyQuaternion(wall.quaternion), 0.06);
    shutter.scale.set(1.02, 1.02, 1);
    shutter.userData.blocksSun = true;
    shutter.raycast = () => {};
    wall.parent.add(shutter);
  });
}

function makeElement(tag, style) {
  const el = document.createElement(tag);
  Object.assign(el.style, style);
  return el;
}

/** Minimal FPS / draw-call / triangle HUD, enabled with ?debug=1 (or F3). */
export class PerfHUD {
  constructor(renderer) {
    this.renderer = renderer;
    this.fps = 0;
    this.acc = 0;
    this.frames = 0;
    this.el = null;
    this.enabled = new URLSearchParams(location.search).get('debug') === '1';

    window.addEventListener('keydown', e => {
      if (e.code === 'F3') {
        e.preventDefault();
        this.toggle();
      }
    });

    if (this.enabled) this.mount();
  }

  mount() {
    if (this.el) {
      this.el.style.display = 'block';
      return;
    }
    this.el = makeElement('div', {
      position: 'fixed',
      right: '14px',
      bottom: '14px',
      zIndex: '50',
      padding: '8px 12px',
      borderRadius: '10px',
      background: 'rgba(2, 6, 23, 0.82)',
      border: '1px solid rgba(56, 189, 248, 0.35)',
      color: '#e2e8f0',
      font: '12px/1.5 ui-monospace, SFMono-Regular, Menlo, monospace',
      pointerEvents: 'none',
      whiteSpace: 'pre',
      boxShadow: '0 6px 24px rgba(0,0,0,0.4)'
    });
    this.el.textContent = 'perf…';
    document.body.appendChild(this.el);
  }

  toggle() {
    this.enabled = !this.enabled;
    if (this.enabled) {
      this.mount();
    } else if (this.el) {
      this.el.style.display = 'none';
    }
  }

  update(delta) {
    if (!this.enabled || !this.el) return;
    this.acc += delta;
    this.frames += 1;
    if (this.acc < 0.25) return; // refresh 4×/second, no per-frame DOM churn

    this.fps = Math.round(this.frames / this.acc);
    this.acc = 0;
    this.frames = 0;

    const info = this.renderer.info;
    const xr = this.renderer.xr?.isPresenting ? 'VR' : 'Desktop';
    this.el.textContent =
      `${this.fps} fps · ${xr}\n` +
      `${info.render.calls} draws · ${(info.render.triangles / 1000).toFixed(1)}k tris\n` +
      `${info.memory.geometries} geo · ${info.memory.textures} tex · ${info.programs?.length ?? 0} shaders`;
  }
}

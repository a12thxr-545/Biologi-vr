import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { bindRoomLight } from '../roomLight.js';

/**
 * Shared procedural model kit. Every 3D object in the app is assembled from
 * these parts, so the style stays consistent and nothing is downloaded.
 */

const materialCache = new Map();

/** Cached PBR material. Do not mutate the result; use `ownMat` for that. */
export function mat(color, roughness = 0.5, metalness = 0.05) {
  const key = `${color}|${roughness}|${metalness}`;
  if (!materialCache.has(key)) {
    materialCache.set(key, new THREE.MeshStandardMaterial({ color, roughness, metalness }));
  }
  return materialCache.get(key);
}

export function ownMat(color, roughness = 0.5, metalness = 0.05) {
  return new THREE.MeshStandardMaterial({ color, roughness, metalness });
}

export const steel = () => mat(0xc7ccd2, 0.24, 0.95);
export const darkSteel = () => mat(0x3b424b, 0.34, 0.85);
export const chrome = () => mat(0xe8edf2, 0.12, 1.0);
export const brass = () => mat(0xb8934a, 0.28, 0.95);
export const rubber = () => mat(0x1b1f24, 0.85, 0.0);
export const enamel = () => mat(0xf1f4f6, 0.35, 0.08);

/** Transparent glass without transmission (which costs an extra pass on Quest). */
export function glassMat(color = 0xdff3f6, opacity = 0.24) {
  const material = new THREE.MeshPhysicalMaterial({
    color,
    transparent: true,
    opacity,
    roughness: 0.04,
    metalness: 0,
    clearcoat: 1,
    clearcoatRoughness: 0.05,
    side: THREE.DoubleSide,
    depthWrite: false
  });
  // Real glass is clearest face-on and reflective at the edges (Fresnel)
  material.onBeforeCompile = shader => {
    bindRoomLight(shader);
    glassRim(shader);
  };
  material.userData.glass = true;
  return material;
}

export function glassRim(shader) {
  shader.fragmentShader = shader.fragmentShader.replace('#include <opaque_fragment>', `
      float rim = pow(1.0 - abs(dot(normalize(vViewPosition), normal)), 2.5);
      diffuseColor.a = clamp(diffuseColor.a + rim * 0.55, 0.0, 1.0);
      outgoingLight += vec3(rim * 0.35);
      #include <opaque_fragment>`);
}

export function liquidMat(color, opacity = 0.6) {
  return new THREE.MeshStandardMaterial({ color, transparent: true, opacity, roughness: 0.12 });
}

/** Add a mesh to `parent` at a position. */
export function put(parent, geometry, material, x = 0, y = 0, z = 0) {
  const mesh = new THREE.Mesh(geometry, material);
  mesh.position.set(x, y, z);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  parent.add(mesh);
  return mesh;
}

/** Box with rounded edges. */
export function rbox(w, h, d, r = 0.01, seg = 2) {
  r = Math.min(r, w / 2, h / 2, d / 2);
  const n = seg * 2 + 1;
  const geo = new THREE.BoxGeometry(1, 1, 1, n, n, n);
  const pos = geo.attributes.position;
  const nor = geo.attributes.normal;
  const half = [w / 2, h / 2, d / 2];
  const p = [0, 0, 0];
  const dir = new THREE.Vector3();
  const k = [0, 0, 0];
  for (let v = 0; v < pos.count; v++) {
    const src = [pos.getX(v), pos.getY(v), pos.getZ(v)];
    for (let a = 0; a < 3; a++) {
      const i = Math.round((src[a] + 0.5) * n);
      const low = i <= seg;
      k[a] = low ? -(seg - i) / seg : (i - seg - 1) / seg;
      p[a] = (low ? -1 : 1) * (half[a] - r);
    }
    dir.set(k[0], k[1], k[2]).normalize();
    pos.setXYZ(v, p[0] + dir.x * r, p[1] + dir.y * r, p[2] + dir.z * r);
    nor.setXYZ(v, dir.x, dir.y, dir.z);
  }
  return geo;
}

export function cylinder(rTop, rBottom, h, seg = 24, open = false) {
  return new THREE.CylinderGeometry(rTop, rBottom, h, seg, 1, open);
}

export function sphere(r, w = 20, h = 16) {
  return new THREE.SphereGeometry(r, w, h);
}

export function lathe(profile, seg = 28) {
  return new THREE.LatheGeometry(profile.map(([x, y]) => new THREE.Vector2(x, y)), seg);
}

/** Smooth tube through a list of [x, y, z] points. */
export function tube(points, radius, seg = 24, radial = 10) {
  const curve = new THREE.CatmullRomCurve3(points.map(p => new THREE.Vector3(...p)));
  return new THREE.TubeGeometry(curve, seg, radius, radial, false);
}

/** Tapered capsule hanging from y = 0 down to y = -len. */
export function limbGeo(rTop, rBottom, len, seg = 16) {
  const profile = [];
  for (let i = 0; i <= 5; i++) {
    const a = (i / 5) * (Math.PI / 2);
    profile.push([Math.sin(a) * rBottom, -len - Math.cos(a) * rBottom * 0.7]);
  }
  for (let i = 5; i >= 0; i--) {
    const a = (i / 5) * (Math.PI / 2);
    profile.push([Math.sin(a) * rTop, Math.cos(a) * rTop * 0.7]);
  }
  return lathe(profile, seg);
}

/** Bone: shaft with two knobby ends, between two points. */
export function bone(parent, from, to, radius, material) {
  const a = new THREE.Vector3(...from);
  const b = new THREE.Vector3(...to);
  const len = a.distanceTo(b);
  const geo = lathe([
    [0.0001, 0], [radius * 1.7, radius * 0.6], [radius, radius * 2.4],
    [radius * 0.75, len / 2], [radius, len - radius * 2.4],
    [radius * 1.7, len - radius * 0.6], [0.0001, len]
  ], 10);
  const mesh = put(parent, geo, material, ...from);
  mesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), b.sub(a).normalize());
  return mesh;
}

/** Merge many geometries that share one material into a single draw call. */
export function merged(parent, geometries, material) {
  const geo = mergeGeometries(geometries);
  geometries.forEach(g => g.dispose());
  return put(parent, geo, material);
}

export function canvasTexture(width, height, draw) {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  draw(canvas.getContext('2d'), width, height);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

/** Flat printed label or sign. */
export function labelPlane(lines, w, h, { bg = '#f8fafc', fg = '#0f172a', accent = '#0284c7', px = 512 } = {}) {
  const ph = Math.max(32, Math.round((px * h) / w));
  const tex = canvasTexture(px, ph, (ctx, cw, ch) => {
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, cw, ch);
    ctx.strokeStyle = accent;
    ctx.lineWidth = Math.max(4, ch * 0.06);
    ctx.strokeRect(0, 0, cw, ch);
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    const size = (ch / (lines.length + 0.6)) * 0.82;
    lines.forEach((line, i) => {
      ctx.fillStyle = i === 0 && lines.length > 1 ? accent : fg;
      ctx.font = `bold ${Math.round(size * (i === 0 ? 1 : 0.75))}px 'IBM Plex Sans Thai', 'Noto Sans Thai', 'Sukhumvit Set', Thonburi, sans-serif`;
      ctx.fillText(line, cw / 2, (ch * (i + 0.8)) / (lines.length + 0.6), cw * 0.9);
    });
  });
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ map: tex }));
  mesh.userData.noShadow = true;
  return mesh;
}

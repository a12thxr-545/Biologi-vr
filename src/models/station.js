import * as THREE from 'three';
import { mat, chrome, darkSteel, put, rbox, cylinder } from './kit.js';

/** Parts shared by the animal experiment tables: tray and result screen. */
export function stationTray(group) {
  put(group, rbox(2.1, 0.022, 0.92, 0.01), mat(0x2c3a4d, 0.45, 0.25), 0, 0.011, 0);
  [-1, 1].forEach(side => {
    put(group, rbox(2.1, 0.016, 0.018, 0.007), chrome(), 0, 0.028, side * 0.451);
    put(group, rbox(0.018, 0.016, 0.92, 0.007), chrome(), side * 1.041, 0.028, 0);
  });
}

export function stationScreen(group, x, z, yaw = 0) {
  const canvas = document.createElement('canvas');
  canvas.width = 1024;
  canvas.height = 512;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 8;

  const stand = new THREE.Group();
  stand.position.set(x, 0, z);
  stand.rotation.y = yaw;
  stand.scale.setScalar(0.7);
  const face = put(stand, new THREE.PlaneGeometry(0.76, 0.38),
    new THREE.MeshBasicMaterial({ map: texture, toneMapped: false, color: 0xe8ebef }), 0, 0.36, 0.022);
  face.castShadow = false;
  put(stand, rbox(0.8, 0.42, 0.035, 0.014), mat(0x10151d, 0.35, 0.3), 0, 0.36, 0);
  put(stand, cylinder(0.016, 0.016, 0.24, 14), chrome(), 0, 0.15, -0.015);
  put(stand, rbox(0.22, 0.016, 0.13, 0.007), darkSteel(), 0, 0.032, -0.015);
  group.add(stand);
  return { canvas, ctx, texture, stand };
}

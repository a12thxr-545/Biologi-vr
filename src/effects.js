import * as THREE from 'three';
import { drawLabel, labelWidth } from './icons.js';

/** Short-lived 3D effects shared by all stations: drops, sparks and pop-up labels. */
class Effects {
  constructor() {
    this.scene = null;
    this.items = [];
    this.dropGeo = new THREE.SphereGeometry(0.011, 12, 10);
    this.sparkGeo = new THREE.SphereGeometry(0.0055, 6, 5);
  }

  init(scene) {
    this.scene = scene;
  }

  /** @param step (t 0..1, delta) called every frame; `done` removes the object. */
  animate(object, duration, step, done) {
    if (object) this.scene.add(object);
    this.items.push({ object, duration, age: 0, step, done });
  }

  delay(seconds, fn) {
    this.animate(null, seconds, null, fn);
  }

  /** A droplet falling from `from` to `to` (world space). */
  drop(from, to, color, onLand) {
    const mesh = new THREE.Mesh(this.dropGeo, new THREE.MeshStandardMaterial({ color, roughness: 0.1 }));
    mesh.position.copy(from);
    this.animate(mesh, 0.32, t => {
      mesh.position.lerpVectors(from, to, t * t);
      mesh.scale.set(1 - t * 0.2, 1 + t * 0.9, 1 - t * 0.2);
    }, () => {
      this.ripple(to, color);
      onLand?.();
    });
  }

  ripple(at, color) {
    const mat = new THREE.MeshBasicMaterial({ color, transparent: true, side: THREE.DoubleSide, depthWrite: false });
    const ring = new THREE.Mesh(new THREE.RingGeometry(0.018, 0.026, 28), mat);
    ring.rotation.x = -Math.PI / 2;
    ring.position.copy(at);
    this.animate(ring, 0.45, t => {
      ring.scale.setScalar(1 + t * 3);
      mat.opacity = 1 - t;
    });
  }

  burst(at, color, count = 18, speed = 0.45, gravity = 1.1) {
    const group = new THREE.Group();
    const mat = new THREE.MeshBasicMaterial({ color, transparent: true });
    for (let i = 0; i < count; i++) {
      const p = new THREE.Mesh(this.sparkGeo, mat);
      p.position.copy(at);
      p.userData.v = new THREE.Vector3(Math.random() - 0.5, Math.random() * 0.8, Math.random() - 0.5)
        .normalize().multiplyScalar(speed * (0.5 + Math.random()));
      group.add(p);
    }
    this.animate(group, 0.9, (t, delta) => {
      mat.opacity = 1 - t * t;
      group.children.forEach(p => {
        p.userData.v.y -= gravity * delta;
        p.position.addScaledVector(p.userData.v, delta);
      });
    });
  }

  /** Floating result label that rises and fades. */
  label(at, text, color = '#0f7b6c', size = 1) {
    const canvas = document.createElement('canvas');
    canvas.width = 768;
    canvas.height = 112;
    const ctx = canvas.getContext('2d');
    ctx.font = 'bold 48px sans-serif';
    const w = Math.min(748, labelWidth(ctx, text) + 64);
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.roundRect((768 - w) / 2, 10, w, 92, 46);
    ctx.fill();
    ctx.fillStyle = '#fff';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    drawLabel(ctx, text, 384, 58, 700);
    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    const mat = new THREE.SpriteMaterial({ map: tex, transparent: true, depthTest: false, toneMapped: false });
    const sprite = new THREE.Sprite(mat);
    sprite.scale.set(0.62 * size, 0.09 * size, 1);
    sprite.position.copy(at);
    sprite.renderOrder = 20;
    sprite.raycast = () => {};
    this.animate(sprite, 2.4, t => {
      sprite.position.y = at.y + Math.min(1, t * 3) * 0.08;
      mat.opacity = t > 0.75 ? (1 - t) * 4 : 1;
    });
  }

  update(delta) {
    for (let i = this.items.length - 1; i >= 0; i--) {
      const item = this.items[i];
      item.age += delta;
      const t = Math.min(1, item.age / item.duration);
      item.step?.(t, delta);
      if (t < 1) continue;
      this.items.splice(i, 1);
      if (item.object) {
        item.object.removeFromParent();
        item.object.traverse(o => {
          if (o.geometry && o.geometry !== this.dropGeo && o.geometry !== this.sparkGeo && !o.isSprite) o.geometry.dispose();
          o.material?.map?.dispose();
          o.material?.dispose();
        });
      }
      item.done?.();
    }
  }
}

export const fx = new Effects();

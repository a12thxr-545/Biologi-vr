import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

/**
 * Merge the static meshes under `root` that share a material, so detailed
 * models cost few draw calls on the headset.
 *
 * Left alone: anything listed in `keep`, anything carrying userData (clickable
 * or animated), hidden or transparent meshes, and flat planes (walls, signs).
 */
export function compact(root, keep = []) {
  const skip = new Set(keep);
  const buckets = new Map();
  const toRoot = new THREE.Matrix4();
  root.updateWorldMatrix(true, true);
  const inverse = new THREE.Matrix4().copy(root.matrixWorld).invert();

  const hasData = o => Object.keys(o.userData).some(k => k !== 'noShadow' && k !== 'merged');

  const visit = node => {
    for (const child of node.children) {
      if (skip.has(child) || !child.visible || hasData(child)) continue;
      if (child.isMesh) {
        const m = child.material;
        if (child.children.length || Array.isArray(m) || m.transparent || !m.visible) continue;
        if (child.geometry.type === 'PlaneGeometry') continue;
        const key = `${m.uuid}|${Boolean(child.userData.noShadow)}`;
        if (!buckets.has(key)) buckets.set(key, []);
        buckets.get(key).push(child);
      } else if (child.isGroup) {
        visit(child);
      }
    }
  };
  visit(root);

  for (const meshes of buckets.values()) {
    if (meshes.length < 2) continue;
    const geometries = meshes.map(mesh => {
      toRoot.multiplyMatrices(inverse, mesh.matrixWorld);
      const source = mesh.geometry.index ? mesh.geometry.toNonIndexed() : mesh.geometry.clone();
      return source.applyMatrix4(toRoot);
    });
    const geometry = mergeGeometries(geometries);
    geometries.forEach(g => g.dispose());
    if (!geometry) continue;
    const merged = new THREE.Mesh(geometry, meshes[0].material);
    merged.userData.merged = true;
    if (meshes[0].userData.noShadow) merged.userData.noShadow = true;
    merged.castShadow = true;
    merged.receiveShadow = true;
    meshes.forEach(mesh => mesh.removeFromParent());
    root.add(merged);
  }
  return root;
}

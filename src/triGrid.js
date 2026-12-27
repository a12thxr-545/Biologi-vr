import * as THREE from 'three';

/**
 * The fixed surfaces of a room, sorted into floor cells so a ray only meets the
 * triangles near its path. Casting against the merged room meshes directly
 * would test every triangle in the room, each time.
 */
const CELL = 0.5;
const HALF = 9; // metres from the middle of the room covered by the grid
const N = (HALF * 2) / CELL;

export class TriGrid {
  constructor(roots, skip) {
    const points = [];
    this.cells = Array.from({ length: N * N }, () => []);
    const v = new THREE.Vector3();
    const visit = node => {
      if (skip(node)) return;
      if (node.isMesh && !node.isInstancedMesh) {
        const pos = node.geometry.attributes.position;
        const index = node.geometry.index;
        const count = index ? index.count : pos.count;
        for (let i = 0; i < count; i++) {
          v.fromBufferAttribute(pos, index ? index.getX(i) : i).applyMatrix4(node.matrixWorld);
          points.push(v.x, v.y, v.z);
        }
      }
      node.children.forEach(visit);
    };
    roots.forEach(root => {
      root.updateWorldMatrix(true, true);
      visit(root);
    });
    this.p = new Float32Array(points);
    const cell = x => THREE.MathUtils.clamp(Math.floor((x + HALF) / CELL), 0, N - 1);
    const { p } = this;
    for (let t = 0; t < p.length; t += 9) {
      const x0 = cell(Math.min(p[t], p[t + 3], p[t + 6]));
      const x1 = cell(Math.max(p[t], p[t + 3], p[t + 6]));
      const z0 = cell(Math.min(p[t + 2], p[t + 5], p[t + 8]));
      const z1 = cell(Math.max(p[t + 2], p[t + 5], p[t + 8]));
      for (let x = x0; x <= x1; x++) for (let z = z0; z <= z1; z++) this.cells[z * N + x].push(t);
    }
  }

  /** Nearest surface along a ray: { distance, point, normal } or null. */
  cast(origin, dir, reach) {
    let x = Math.floor((origin.x + HALF) / CELL);
    let z = Math.floor((origin.z + HALF) / CELL);
    const stepX = Math.sign(dir.x);
    const stepZ = Math.sign(dir.z);
    const edge = (o, i, s) => (i + (s > 0 ? 1 : 0)) * CELL - HALF - o;
    let nextX = stepX ? edge(origin.x, x, stepX) / dir.x : Infinity;
    let nextZ = stepZ ? edge(origin.z, z, stepZ) / dir.z : Infinity;
    let best = reach;
    let found = -1;
    while (x >= 0 && z >= 0 && x < N && z < N) {
      for (const t of this.cells[z * N + x]) {
        const d = this.hit(t, origin, dir);
        if (d < best) {
          best = d;
          found = t;
        }
      }
      const leave = Math.min(nextX, nextZ);
      if (best <= leave) break;
      if (nextX < nextZ) {
        x += stepX;
        nextX += CELL / Math.abs(dir.x);
      } else {
        z += stepZ;
        nextZ += CELL / Math.abs(dir.z);
      }
    }
    if (found < 0) return null;
    const { p } = this;
    const a = new THREE.Vector3().fromArray(p, found);
    const normal = new THREE.Vector3().fromArray(p, found + 3).sub(a)
      .cross(new THREE.Vector3().fromArray(p, found + 6).sub(a)).normalize();
    if (normal.dot(dir) > 0) normal.negate();
    return { distance: best, point: origin.clone().addScaledVector(dir, best), normal };
  }

  /** Distance to one triangle from either side, or Infinity. */
  hit(t, o, d) {
    const { p } = this;
    const ax = p[t], ay = p[t + 1], az = p[t + 2];
    const e1x = p[t + 3] - ax, e1y = p[t + 4] - ay, e1z = p[t + 5] - az;
    const e2x = p[t + 6] - ax, e2y = p[t + 7] - ay, e2z = p[t + 8] - az;
    const hx = d.y * e2z - d.z * e2y, hy = d.z * e2x - d.x * e2z, hz = d.x * e2y - d.y * e2x;
    const det = e1x * hx + e1y * hy + e1z * hz;
    if (Math.abs(det) < 1e-12) return Infinity;
    const f = 1 / det;
    const sx = o.x - ax, sy = o.y - ay, sz = o.z - az;
    const u = f * (sx * hx + sy * hy + sz * hz);
    if (u < 0 || u > 1) return Infinity;
    const qx = sy * e1z - sz * e1y, qy = sz * e1x - sx * e1z, qz = sx * e1y - sy * e1x;
    const w = f * (d.x * qx + d.y * qy + d.z * qz);
    if (w < 0 || u + w > 1) return Infinity;
    const dist = f * (e2x * qx + e2y * qy + e2z * qz);
    return dist > 1e-4 ? dist : Infinity;
  }
}

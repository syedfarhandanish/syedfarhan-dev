import * as THREE from 'three';
import { MeshBVH } from 'three-mesh-bvh';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

/**
 * Development tool: works out how much open space each vertex in the room can see and returns one byte per
 * vertex for public/film/room-ao.bin. Run `await __film.bakeShading()` in the console after changing the room.
 */
export async function bakeShading(still: THREE.Mesh[], rays = 56, reach = 1.5) {
  const solid = still
    .filter((m) => !(m.material as THREE.Material).transparent && (m.material as THREE.MeshStandardMaterial).alphaTest === 0)
    .map((m) => {
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', m.geometry.getAttribute('position'));
      const t = m.geometry.index ? new THREE.BufferGeometry().copy(g).setIndex(m.geometry.index).toNonIndexed() : g.clone();
      return t.applyMatrix4(m.matrixWorld);
    });
  const bvh = new MeshBVH(mergeGeometries(solid));
  const dirs = Array.from({ length: rays }, (_, i) => {
    const r = Math.sqrt((i + 0.5) / rays);
    const a = i * 2.39996;
    return new THREE.Vector3(r * Math.cos(a), r * Math.sin(a), Math.sqrt(1 - r * r));
  });
  const total = still.reduce((n, m) => n + m.geometry.attributes.position.count, 0);
  const out = new Uint8Array(total);
  const ray = new THREE.Ray();
  const n = new THREE.Vector3();
  const p = new THREE.Vector3();
  const q = new THREE.Quaternion();
  const spin = new THREE.Quaternion();
  const z = new THREE.Vector3(0, 0, 1);
  let k = 0;
  let last = performance.now();
  for (const m of still) {
    const P = m.geometry.attributes.position;
    const N = m.geometry.attributes.normal;
    for (let i = 0; i < P.count; i++) {
      p.fromBufferAttribute(P, i).applyMatrix4(m.matrixWorld);
      n.fromBufferAttribute(N, i).transformDirection(m.matrixWorld);
      q.setFromUnitVectors(z, n).multiply(spin.setFromAxisAngle(z, (i * 1.7) % 6.283));
      let open = 0;
      for (const d of dirs) {
        ray.direction.copy(d).applyQuaternion(q);
        ray.origin.copy(p).addScaledVector(n, 0.006).addScaledVector(ray.direction, 0.004);
        const hit = bvh.raycastFirst(ray, THREE.DoubleSide, 0, reach);
        open += hit ? Math.pow(hit.distance / reach, 0.8) : 1;
      }
      // Never fully black: real rooms always have some bounce
      out[k++] = Math.round(255 * (0.16 + 0.84 * Math.pow(open / rays, 1.05)));
      if ((i & 255) === 0 && performance.now() - last > 200) {
        await new Promise((r) => setTimeout(r));
        last = performance.now();
      }
    }
  }
  return out;
}

import type { BufferGeometry } from "three";

/** Project a decal from its normalized plane coordinates. The offline flat mesh and
 * the live terrain patch share one layout, including the small depth offset. */
export function layGround(geometry: BufferGeometry, reach: number, x: number, y: number, z: number,
  size: number, ground: (x: number, z: number) => number) {
  const places = geometry.getAttribute("position"), plane = geometry.getAttribute("plane");
  if (plane.count !== places.count || plane.itemSize !== 2 || places.itemSize !== 3) throw Error("Invalid decal geometry");
  for (let k = 0; k < plane.count; k++) {
    const px = plane.getX(k) * reach * size, pz = plane.getY(k) * reach * size;
    // A cliff beside the footprint must not pull the mesh along.
    const delta = ground(x + px, z + pz) - y;
    const height = Number.isFinite(delta) ? Math.max(-1.6, Math.min(1.6, delta)) : 0;
    places.setXYZ(k, px, height + .015, pz);
  }
  places.needsUpdate = true;
  if (geometry.boundingSphere) geometry.computeBoundingSphere();
  if (geometry.boundingBox) geometry.computeBoundingBox();
}

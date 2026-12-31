// The sheet under the broken ground: it lies on the slope and tells the shader how far the cracks have run. How it looks
// stands in vfx/assets/skills/storm/floor.material, when it glows and closes in the parameters of the effect.
import { BufferAttribute, BufferGeometry, DynamicDrawUsage, Object3D, Vector3 } from "three";
import type { Drive } from "../show.ts";
import { beats, burst, worldX, worldZ, type Place } from "./clock.ts";

/** Points along one side of the sheet, and its metres. The picture spans eight, see paint.py. */
const SIDE = 33;
export const SPAN = 7.9;

export function createFloor(fx: Drive) {
  const at = new Float32Array(SIDE * SIDE * 3), index: number[] = [], bed = new Object3D(), own = new Vector3(), seen = [0, 0, 0];
  const position = new BufferAttribute(at, 3).setUsage(DynamicDrawUsage), geometry = new BufferGeometry();
  for (let j = 0; j < SIDE; j++) for (let i = 0; i < SIDE; i++) {
    const o = j * SIDE + i;
    at[o * 3] = (i / (SIDE - 1) - .5) * SPAN;
    at[o * 3 + 2] = (j / (SIDE - 1) - .5) * SPAN;
    if (i < SIDE - 1 && j < SIDE - 1) index.push(o, o + SIDE, o + 1, o + 1, o + SIDE, o + SIDE + 1);
  }
  geometry.setAttribute("position", position);
  geometry.setIndex(index);
  fx.geometry("floor", geometry);
  return {
    /** Lays the sheet on the slope. Once, in the frame of the blow. */
    lay(place: Place) {
      for (let o = 0; o < at.length; o += 3)
        at[o + 1] = place.ground(worldX(place, at[o], at[o + 2]), worldZ(place, at[o], at[o + 2])) - place.y + .022;
      position.needsUpdate = true;
      bed.position.set(place.x, place.y, place.z);
      bed.rotation.y = Math.atan2(place.sin, place.cos);
      bed.updateMatrixWorld();
      fx.slot("ground", bed.matrixWorld);
    },
    update(time: number, eye: Vector3) {
      const t = time - beats.blow;
      if (t < 0) return;
      bed.worldToLocal(own.copy(eye)).toArray(seen);
      fx.set("eye", seen);
      fx.set("front", .35 + 4.9 * burst(t / .19, 2));
    },
    dispose() { geometry.dispose(); },
  };
}

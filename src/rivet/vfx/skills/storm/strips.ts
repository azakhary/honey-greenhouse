// Everything drawn in ink and light: ribbons, torn smoke, flames, sparks and the glow on the sides of the slabs.
// All of it is strips of one mesh, laid anew each frame from the clock. NixieFX has no ribbon that winds round a body and
// tears where it turns its edge to the eye, so they are built here. Their look is vfx/assets/skills/storm/ink.material.
import { DynamicDrawUsage, InterleavedBuffer, InterleavedBufferAttribute, BufferAttribute, BufferGeometry } from "three";

/** What a strip is, as the material reads it. A ribbon adds its tone, smoke its darkness, 0 to .4. */
export const Kind = { ribbon: 0, flame: 1, puff: 2, spark: 3, side: 4 } as const;
const STRIDE = 11, ROWS = 3600;

export function createStrips() {
  const data = new Float32Array(ROWS * 2 * STRIDE), index = new Uint16Array(ROWS * 6);
  const buffer = new InterleavedBuffer(data, STRIDE).setUsage(DynamicDrawUsage), order = new BufferAttribute(index, 1).setUsage(DynamicDrawUsage);
  const geometry = new BufferGeometry();
  for (const [name, size, offset] of [["position", 3, 0], ["at", 2, 3], ["look", 4, 5], ["more", 2, 9]] as const)
    geometry.setAttribute(name, new InterleavedBufferAttribute(buffer, size, offset));
  geometry.setIndex(order);
  let rows = 0, quads = 0, open = false;
  /** How the next rows look. `long` is how often the brush repeats along a strip, or how tall a flame is for its width. */
  const pen = { kind: 0, burnt: 0, /** How much more one rim has burnt than the middle, and the other one less. */ lean: 0, cover: 1, heat: 0, seed: 0, long: 1 };
  return {
    geometry, pen,
    /** Whether there is anything to draw. */
    get drawn() { return quads > 0; },
    begin() { rows = quads = 0; open = false; },
    /** The next row starts a strip of its own. */
    lift() { open = false; },
    /** A point of the middle line, half the width as a vector, and the place along the strip from 0 to 1. */
    row(x: number, y: number, z: number, sx: number, sy: number, sz: number, u: number) {
      if (rows === ROWS) return;
      for (let side = -1, o = rows * 2 * STRIDE; side < 2; side += 2, o += STRIDE) {
        data[o] = x + sx * side; data[o + 1] = y + sy * side; data[o + 2] = z + sz * side;
        data[o + 3] = u; data[o + 4] = side;
        data[o + 5] = pen.kind; data[o + 6] = pen.burnt + pen.lean * side; data[o + 7] = pen.cover; data[o + 8] = pen.heat;
        data[o + 9] = pen.seed; data[o + 10] = pen.long;
      }
      if (open) {
        const a = rows * 2 - 2, o = quads++ * 6;
        index[o] = a; index[o + 1] = a + 1; index[o + 2] = a + 2;
        index[o + 3] = a + 2; index[o + 4] = a + 1; index[o + 5] = a + 3;
      }
      open = true;
      rows++;
    },
    finish() {
      geometry.setDrawRange(0, quads * 6);
      if (!quads) return;
      buffer.clearUpdateRanges(); buffer.addUpdateRange(0, rows * 2 * STRIDE); buffer.needsUpdate = true;
      order.clearUpdateRanges(); order.addUpdateRange(0, quads * 6); order.needsUpdate = true;
    },
    dispose() { geometry.dispose(); },
  };
}
export type Strips = ReturnType<typeof createStrips>;

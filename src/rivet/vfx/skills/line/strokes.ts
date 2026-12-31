// Brush strokes, splashes and chalk lines in the air: ribbons along a curve that turn their face to the eye. The curves
// are laid here. How they are painted, and the colour of every ink, is in skills/shared/strokes.material of the project.
import { BufferAttribute, DynamicDrawUsage, InstancedBufferAttribute, InstancedBufferGeometry, Vector3 } from "three";

/** The sheet, see brush.webp: eight strokes, two chalk lines, sixteen splashes. Cells in pixels. */
export const WET = 6, CHALK = 8, SPLASH = 10;
const cells: [x: number, y: number, w: number, h: number][] = [
  ...Array.from({ length: 8 }, (_, i): [number, number, number, number] => [i % 2 * 512, (i >> 1) * 64, 512, 64]),
  [0, 256, 1024, 32], [0, 288, 1024, 32],
  ...Array.from({ length: 16 }, (_, i): [number, number, number, number] => [i % 8 * 128, 320 + (i >> 3) * 96, 128, 96]),
];
/** The inks of the material, in the order in which its shader lists them. */
export const inks = { black: 0, soot: 1, slate: 2, steel: 3, pale: 4, foam: 5, night: 6, hair: 7, chalk: 8, light: 9 } as const;
export type Ink = typeof inks[keyof typeof inks];

const STEPS = 14;
/** What the next stroke looks like. Fill it in and call `lay`. */
export interface Pen {
  /** Metres from the middle of the cut, in the axes of the world. */
  from: Vector3; via: Vector3; to: Vector3;
  width: number; cell: number;
  /** Metres that it stands nearer to the eye than it is, for the test of depth alone. */
  pull: number;
  /** What it turns to once there is no paper behind it: 0 stays, .33 slate, .67 pale blue, 1 white. -1 is light with a white core. */
  air: number;
  birth: number; grow: number; die: number; gone: number;
  tail: Ink; tip: Ink;
}
export function createStrokes(most: number) {
  const geometry = new InstancedBufferGeometry(), corners = new Float32Array((STEPS + 1) * 6), index: number[] = [];
  for (let i = 0; i <= STEPS; i++) {
    corners.set([i / STEPS, -.5, 0, i / STEPS, .5, 0], i * 6);
    if (i < STEPS) index.push(i * 2, i * 2 + 2, i * 2 + 1, i * 2 + 1, i * 2 + 2, i * 2 + 3);
  }
  geometry.setAttribute("position", new BufferAttribute(corners, 3));
  geometry.setIndex(index);
  geometry.instanceCount = 0;
  const layout = [["from", 3], ["via", 3], ["to", 3], ["cell", 4], ["life", 4], ["dye", 2], ["body", 4]] as const;
  const rows = layout.map(([name, size]) => {
    const row = new InstancedBufferAttribute(new Float32Array(most * size), size);
    row.setUsage(DynamicDrawUsage);
    geometry.setAttribute(name, row);
    return row;
  });
  let count = 0;
  const pen: Pen = {
    from: new Vector3(), via: new Vector3(), to: new Vector3(), width: .1, cell: 0, pull: 0, air: 0,
    birth: 0, grow: .03, die: 1, gone: .1, tail: inks.black, tip: inks.black,
  };
  return {
    geometry, pen,
    clear() { count = geometry.instanceCount = 0; },
    /** `slide` is how far the tail runs after the tip while it dries. */
    lay(slide = 1) {
      if (count === most) return;
      const i = count++, [x, y, w, h] = cells[pen.cell], [from, via, to, cell, life, dye, body] = rows;
      from.setXYZ(i, pen.from.x, pen.from.y, pen.from.z);
      via.setXYZ(i, pen.via.x, pen.via.y, pen.via.z);
      to.setXYZ(i, pen.to.x, pen.to.y, pen.to.z);
      cell.setXYZW(i, x / 1024, y / 512, w / 1024, h / 512);
      life.setXYZW(i, pen.birth, pen.grow, pen.die, pen.gone);
      dye.setXY(i, pen.tail, pen.tip);
      body.setXYZW(i, pen.width, pen.pull, pen.air, slide);
      geometry.instanceCount = count;
    },
    flush() { for (const row of rows) row.needsUpdate = true; },
    dispose() { geometry.dispose(); },
  };
}
export type Strokes = ReturnType<typeof createStrokes>;

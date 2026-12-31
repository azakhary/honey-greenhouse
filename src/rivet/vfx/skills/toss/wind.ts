// The wind round the tree: broad strokes of a dry brush that run down a spiral round the crown, past the viewer along
// the ground, and up over the crown when it blows apart. Laid here, painted by skills/shared/strokes.material.
import type { Vector3 } from "three";
import { createStrokes, WET } from "../line/strokes.ts";
import { beats } from "./clock.ts";

const TURN = Math.PI * 2;
/** Where a stroke begins, in turns from the side of the viewer, and how far it runs. A high one must not cross .25 or
 * .75: there it runs at the eye and folds. Then its distance from the trunk, height at both ends, width, birth,
 * the time it takes, when it dries, how pale it is, and its cell. In the space of the tree, seconds after the hit. */
type Gust = readonly [from: number, run: number, far: number, y0: number, y1: number, width: number, birth: number, grow: number, die: number, pale: number, cell: number];
const { crown, blow } = beats;
const gusts: readonly Gust[] = [
  // Down from the crown and round the trunk. No two at one height or distance, or they would close into a ring.
  [.31, .36, 3.7, 4.6, 3.7, .95, crown + .06, .11, .72, .62, 0], [.27, .31, 4.1, 2.9, 1.3, .7, crown + .13, .10, .79, .66, 7], [.83, .34, 3.5, 1.9, .8, .72, crown + .20, .09, .84, .58, 3],
  [.66, .30, 4.4, .8, 1.7, .56, crown + .26, .09, .88, .64, 6], [.52, .20, 2.7, 3.1, 2.3, .3, crown + .12, .09, .74, .5, 5],
  // Up again with the blow, high over the crown.
  [.04, .3, 3.9, .9, 2.5, .62, blow - .05, .10, .98, .6, 7], [.87, .32, 3.3, 4.5, 5.2, .72, blow - .02, .10, 1.03, .66, 6], [.32, .34, 3.8, 4.1, 4.7, 1.1, blow + .03, .10, 1.07, .62, 0],
  [.36, .3, 3.0, 5.2, 4.8, .6, blow + .08, .10, 1.12, .54, 3], [.50, .27, 4.5, .7, 1.9, .46, blow + .01, .09, 1.02, .52, 5],
];

export function wind() {
  const strokes = createStrokes(gusts.length), { pen, geometry } = strokes;
  return {
    geometry,
    /** Laid once at the hit. `turn` is where the viewer stands, `ground` the height of the land under a point. */
    lay(foot: Vector3, size: number, turn: number, ground: (x: number, z: number) => number) {
      strokes.clear();
      for (const [from, run, far, y0, y1, width, birth, grow, die, pale, cell] of gusts) {
        const a = from * TURN + turn, b = a + run * TURN, middle = (a + b) / 2, reach = far * size;
        // The tangents at both ends meet here: a flat curve through three points that is nearly round.
        const out = reach / Math.cos((b - a) / 2) * .97;
        pen.from.set(Math.cos(a) * reach, y0 * size, Math.sin(a) * reach);
        pen.via.set(Math.cos(middle) * out, (y0 + y1) / 2 * size, Math.sin(middle) * out);
        pen.to.set(Math.cos(b) * reach, y1 * size, Math.sin(b) * reach);
        for (const p of [pen.from, pen.via, pen.to]) p.y = Math.max(p.y, ground(foot.x + p.x, foot.z + p.z) - foot.y + (.2 + width * .37) * size);
        pen.width = width * .74 * size;
        pen.cell = cell % WET;
        pen.air = pale - .1;
        pen.birth = birth; pen.grow = grow; pen.die = die; pen.gone = .2;
        strokes.lay(.8);
      }
      strokes.flush();
    },
    dispose: strokes.dispose,
  };
}

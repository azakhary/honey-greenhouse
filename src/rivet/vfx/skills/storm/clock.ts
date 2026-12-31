// The beats of the Storm Cellar in seconds of the gesture, and the small sums that its parts share.
import floor from "../../../art/skills/storm/floor.json" with { type: "json" };

export const beats = {
  /** The ribbons close round him, the column stands, the blade goes in, the last slab lies, the last spark. */
  close: .42, column: .68, blow: .9, laid: 1.88, length: 2.35,
};
/** The point of his blade in the ground, in his own frame. Everything breaks from here. The floor material names it too. */
export const TIP = { x: .07, z: -.39 };
export const { slabs, vents } = floor as unknown as {
  slabs: { tilt: number; thick: number; rim: [number, number][] }[]; vents: [x: number, z: number, away: number][];
};
export const clamp = (v: number) => v < 0 ? 0 : v > 1 ? 1 : v;
export const mix = (a: number, b: number, t: number) => a + (b - a) * t;
export const smooth = (a: number, b: number, v: number) => { const t = clamp((v - a) / (b - a)); return t * t * (3 - 2 * t); };
/** Fast at first, then settling. */
export const burst = (t: number, power = 3) => 1 - (1 - clamp(t)) ** power;
/** The same dice for everyone who asks with the same number. */
export function dice(seed: number) {
  let state = seed * 0x7fffffff | 0;
  const roll = () => {
    state = state + 0x6d2b79f5 | 0;
    let t = Math.imul(state ^ state >>> 15, 1 | state);
    t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t;
    return ((t ^ t >>> 14) >>> 0) / 4294967296;
  };
  return { roll, between: (a: number, b: number) => a + (b - a) * roll() };
}
/** Where he stands, which way he looks, and how high the ground lies there. */
export interface Place {
  x: number; y: number; z: number; sin: number; cos: number;
  ground(x: number, z: number): number;
}
/** From his own frame, x to his right and z behind him, into the world. */
export const worldX = (p: Place, x: number, z: number) => p.x + x * p.cos + z * p.sin;
export const worldZ = (p: Place, x: number, z: number) => p.z - x * p.sin + z * p.cos;

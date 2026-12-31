// When what happens, in seconds after the acorn has hit. The shaders read the same numbers
// in tree.glsl of the project, and the tracks of the effect begin and end by them. Change both.

/** Metres per second of the acorn, and the shortest time it is in the air. */
export const SPEED = 24, SHORTEST = .12;
export const beats = {
  /** One held breath between the flash and the veins. */
  veins: .1,
  roots: .13,
  trunk: .17,
  crown: .5,
  /** The crown snaps apart, and the trunk burns away from the top. */
  blow: .84,
  burnt: 1.12,
  /** The roots sink first, while the trunk still burns. Nothing of them stays round the body. */
  sink: .9,
  sunk: 1.2,
  /** Then the veins and the grass. */
  pull: .98,
  gone: 1.42,
  /** The last leaf has burnt up. */
  still: 1.68,
};
export const glide = (a: number, b: number, x: number) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

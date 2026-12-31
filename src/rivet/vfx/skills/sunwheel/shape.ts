// The two meshes of Wide Swing. What a corner is stands in `at`: along, across, kind and a draw of the dice.
// A quad that turns to the eye has its middle in `position` and its corner in `at`. `way` is where it flies, in metres
// a second, and its size. `life` is when it is born after the blow, and how long it lives.
import { BufferGeometry, Float32BufferAttribute, Sphere, Vector3 } from "three";
import { FLOOR, REACH, START } from "./beats.ts";

/** As vfx/assets/skills/sunwheel/gold.material reads them. */
export const Kind = { band: 0, wall: 1, rim: 2, floor: 3, dust: 4, spark: 5, blade: 6, flash: 7 } as const;
const TURN = Math.PI * 2;

function pile() {
  const position: number[] = [], at: number[] = [], way: number[] = [], life: number[] = [], index: number[] = [];
  let state = 41;
  const between = (a: number, b: number) => { state = (state * 16807) % 2147483647; return a + (b - a) * state / 2147483647; };
  function corner(x: number, y: number, z: number, u: number, v: number, kind: number, seed: number, fly = [0, 0, 0, 0], lives = [0, 1]) {
    position.push(x, y, z); at.push(u, v, kind, seed); way.push(...fly); life.push(...lives);
    return position.length / 3 - 1;
  }
  return {
    between,
    /** A closed band round him. `place` gives radius and height from 0 to 1 across it. */
    band(kind: number, seed: number, rows: number, spokes: number, place: (v: number) => [number, number]) {
      for (let j = 0; j <= rows; j++) {
        const v = j / rows, [r, y] = place(v);
        for (let i = 0; i <= spokes; i++) {
          const u = i / spokes, a = (u + START) * TURN, k = corner(Math.sin(a) * r, y, -Math.cos(a) * r, u, v, kind, seed);
          if (i < spokes && j < rows) index.push(k, k + spokes + 1, k + 1, k + 1, k + spokes + 1, k + spokes + 2);
        }
      }
    },
    quad(kind: number, [x, y, z]: number[], fly = [0, 0, 0, 0], lives = [0, 1]) {
      const seed = between(0, 1), k = corner(x, y, z, -1, -1, kind, seed, fly, lives);
      corner(x, y, z, 1, -1, kind, seed, fly, lives); corner(x, y, z, 1, 1, kind, seed, fly, lives); corner(x, y, z, -1, 1, kind, seed, fly, lives);
      index.push(k, k + 1, k + 2, k, k + 2, k + 3);
    },
    bake() {
      const geometry = new BufferGeometry();
      for (const [name, list, size] of [["position", position, 3], ["at", at, 4], ["way", way, 4], ["life", life, 2]] as const)
        geometry.setAttribute(name, new Float32BufferAttribute(list, size));
      geometry.setIndex(index);
      geometry.boundingSphere = new Sphere(new Vector3(0, .8, 0), 6);
      return geometry;
    },
  };
}

/** Everything in the air: the ring, its white rims, sparks, the light on the blade and the flash of the hit. */
export function air() {
  const all = pile(), { between } = all;
  // Hollow like a shallow dish, and with a low wall in it, so that it keeps a body for an eye at its own height.
  all.band(Kind.band, 0, 10, 128, v => [REACH - 1.75 + 2.0 * v, .10 * v * v]);
  all.band(Kind.wall, 0, 2, 128, v => [REACH - .16, .07 + (v - .5) * .5]);
  for (const [r, y, wide, seed] of [[.24, .08, .26, 0], [.44, -.04, .18, .42], [.12, .24, .12, .71]])
    all.band(Kind.rim, seed, 2, 96, v => [REACH + r + (v - .5) * wide, y]);
  for (let i = 0; i < 64; i++) {
    const a = between(0, TURN), r = between(2.5, 3.3), out = between(1.2, 5), round = between(1, 5), s = Math.sin(a), c = Math.cos(a);
    all.quad(Kind.spark, [s * r, between(-.1, .2), -c * r], [s * out + c * round, between(-.4, 2.6), -c * out + s * round, between(.012, .03)], [between(-.04, .42), between(.25, .6)]);
  }
  all.quad(Kind.blade, [0, 0, 0]);
  all.quad(Kind.flash, [0, 0, 0]);
  return all.bake();
}

/** What lies on the ground: the rings of light, dust that rolls outwards, and motes that rise. Flat until it is laid. */
export function ground() {
  const all = pile(), { between } = all, dust = 34;
  all.band(Kind.floor, 0, 14, 64, v => [FLOOR * v, 0]);
  for (let i = 0; i < dust; i++) {
    const a = (i + between(-.4, .4)) / dust * TURN, r = between(2.8, 3.3), out = between(1.6, 3.2), s = Math.sin(a), c = Math.cos(a);
    all.quad(Kind.dust, [s * r, .12, -c * r], [s * out, between(.1, .4), -c * out, between(.42, .8)], [between(-.02, .14), between(.6, .95)]);
  }
  for (let i = 0; i < 22; i++) {
    const a = between(0, TURN), r = i % 2 ? 1.42 : 1.95;
    all.quad(Kind.spark, [Math.sin(a) * r, .05, -Math.cos(a) * r], [0, between(.12, .7), 0, between(.018, .036)], [between(.05, .4), between(.5, .8)]);
  }
  return all.bake();
}

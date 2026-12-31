// Blue-white fire out of the cracks: flat tongues that lean outwards, each with its own height and hour. Scraps of
// it drift off at the end. The small sparks in the column and the last red embers are drawn here as well.
import type { Vector3 } from "three";
import { beats, burst, dice, mix, smooth, TIP, worldX, worldZ, type Place } from "./clock.ts";
import { Kind, type Strips } from "./strips.ts";

const { roll, between } = dice(.31), TAU = Math.PI * 2;
/** Foot in his own frame, height and half width in metres, lean outwards in degrees, start and end after the blow, picture. */
const tongues: [x: number, z: number, tall: number, wide: number, lean: number, late: number, end: number, cell: number][] = [
  [1.17, 1.29, 2.55, .64, 46, .10, .84, 0], [-.30, 2.07, 1.15, .29, 42, .24, .70, 2], [-1.52, 1.66, 2.05, .52, 26, .06, .74, 1],
  [.22, .53, 1.05, .24, 18, .13, .82, 2], [1.13, -.51, .82, .29, 14, .04, .98, 3], [.08, -2.23, 2.85, .66, 44, .08, .90, 3],
  [-1.20, -1.64, 1.10, .28, 38, .27, .72, 0], [-2.25, -.86, 2.50, .56, 28, .17, 1.00, 1], [-1.03, -.63, 1.40, .30, 16, .05, .62, 2],
  [1.95, 2.45, .80, .30, 40, .20, .62, 3], [2.72, .55, 1.75, .42, 36, .22, .94, 1], [2.55, -1.75, .78, .29, 34, .31, .76, 0],
  [.70, -3.05, .72, .27, 36, .25, .66, 2], [-2.95, .75, .95, .31, 34, .33, .86, 3], [-2.05, -2.35, .62, .24, 30, .21, .60, 1],
];
const STEPS = 7;
const scraps = Array.from({ length: 16 }, (_, i) => {
  const [x, z, tall, , lean] = tongues[i % tongues.length], d = Math.hypot(x, z) || 1, out = Math.sin(lean * Math.PI / 180) * tall;
  return { x: x + x / d * out * between(.4, .9), z: z + z / d * out * between(.4, .9), y: tall * Math.cos(lean * Math.PI / 180) * between(.45, .95), size: between(.10, .24), late: between(.56, .8), last: between(.28, .48), turn: between(-1.2, 1.2), seed: roll() };
});
const embers = Array.from({ length: 13 }, () => ({ angle: between(0, TAU), away: between(.6, 3.2), late: between(.35, .85), last: between(.5, .9), up: between(.25, .8), size: between(.011, .021), sway: between(-.3, .3) }));

/** A piece of fire from its foot along a leaning way, its face to the eye. */
function tongue(strips: Strips, eye: Vector3, x: number, y: number, z: number, dx: number, dy: number, dz: number, tall: number, wide: number, bow: number) {
  strips.lift();
  for (let i = 0; i < STEPS; i++) {
    const u = i / (STEPS - 1), h = u * tall, up = bow * u * u * tall, px = x + dx * h, py = y + dy * h + up, pz = z + dz * h;
    const ax = dx, ay = dy + 2 * bow * u, az = dz, vx = eye.x - px, vy = eye.y - py, vz = eye.z - pz;
    const sx = ay * vz - az * vy, sy = az * vx - ax * vz, sz = ax * vy - ay * vx, n = wide * (.55 + .45 * smooth(0, .3, u)) / (Math.hypot(sx, sy, sz) || 1);
    strips.row(px, py, pz, sx * n, sy * n, sz * n, u);
  }
}
/** 1 for a flame in the open. Smaller in front of the lens, and low before anybody the eye has to find. */
function room(eye: Vector3, x: number, z: number, who: readonly ({ x: number; z: number } | undefined)[]) {
  const away = Math.hypot(x - eye.x, z - eye.z);
  let left = mix(.30, 1, smooth(2.2, 5.8, away));
  for (const p of who) if (p) {
    const dx = p.x - eye.x, dz = p.z - eye.z, d = Math.hypot(dx, dz) || 1, along = ((x - eye.x) * dx + (z - eye.z) * dz) / d, beside = Math.abs((x - eye.x) * dz - (z - eye.z) * dx) / d;
    if (along < d) left *= mix(1, .5, smooth(.95, .35, beside));
  }
  return left;
}
/** Drawn far ones first. */
const order = tongues.map((_, i) => i), far = new Float32Array(tongues.length);

export function drawFire(strips: Strips, place: Place, eye: Vector3, time: number, who: readonly ({ x: number; z: number } | undefined)[]) {
  const { pen } = strips, t = time - beats.blow;
  if (t <= 0) return;
  pen.kind = Kind.flame; pen.cover = 1;
  if (t < 1.02) {
    for (let i = 0; i < far.length; i++) far[i] = (worldX(place, tongues[i][0], tongues[i][1]) - eye.x) ** 2 + (worldZ(place, tongues[i][0], tongues[i][1]) - eye.z) ** 2;
    order.sort((a, b) => far[b] - far[a]);
    for (const i of order) {
      const [ox, oz, tall, wide, lean, late, end, cell] = tongues[i], k = t - late;
      if (k <= 0 || t > end + .06) continue;
      const x = worldX(place, ox, oz), z = worldZ(place, ox, oz), d = Math.hypot(x - place.x, z - place.z) || 1;
      const open = room(eye, x, z, who), grown = open * burst(k / (.14 + tall * .05), 3) * (1 + .15 * Math.sin(k * 15 + i * 2.3)), a = (lean + 5 * Math.sin(k * 9 + i)) * Math.PI / 180, flat = Math.sin(a), drift = .35 * smooth(end - .35, end, t);
      pen.burnt = mix(.18, 0, smooth(0, .10, k)) + .72 * smooth(end - .36, end + .05, t);
      pen.heat = (1 - .85 * smooth(end - .5, end - .05, t)) * mix(.45, 1, open);
      pen.seed = (cell + .13 + (i * .37 % 1) * .7) / 4 + i;
      pen.long = tall / wide * .45;
      const cx = (x - place.x) / d, cz = (z - place.z) / d;
      tongue(strips, eye, x + cx * drift * .5, place.ground(x, z) - .03 + drift, z + cz * drift * .5, cx * flat, Math.cos(a), cz * flat, tall * grown, wide * mix(.5, 1, open) * (.55 + .45 * Math.min(grown, 1)), .10);
    }
  }
  if (t > .5 && t < 1.35) for (const s of scraps) {
    const k = (t - s.late) / s.last;
    if (k <= 0 || k >= 1) continue;
    const x = worldX(place, s.x, s.z), z = worldZ(place, s.x, s.z), lean = s.turn + k * s.turn;
    pen.burnt = .06 + .5 * k; pen.heat = .55 - .6 * k; pen.seed = s.seed * 4; pen.long = 1;
    tongue(strips, eye, x + lean * .1, place.ground(place.x, place.z) + s.y + k * .42, z, Math.sin(lean) * .8, Math.cos(lean), Math.sin(lean * 1.7) * .5, s.size * 2.2, s.size * .9, 0);
  }
}

/** Crooked little lines of light, new ones twenty times a second. */
export function drawSparks(strips: Strips, place: Place, eye: Vector3, time: number, seed: number) {
  const { pen } = strips, t = time - beats.blow;
  pen.kind = Kind.spark; pen.cover = 1; pen.burnt = 0; pen.long = 1;
  if (time > .46 && t < .12) {
    const beat = Math.floor(time * 20), some = time > .62 ? 4 : 2;
    for (let i = 0; i < some; i++) {
      const { between: b } = dice((beat * .0713 + i * .317 + seed) % 1);
      if (b(0, 1) < .25) continue;
      let a = b(0, TAU), h = i === 0 ? b(.1, .7) : b(.3, 2.1), r = b(.42, .62) + .05 * h;
      const step = b(-.26, .26), climb = b(-.07, .09), wide = b(.008, .016) * (t > 0 ? 1.5 : 1);
      pen.heat = b(.75, 1.25);
      strips.lift();
      for (let j = 0; j < 7; j++) {
        const x = place.x + Math.cos(a) * r, z = place.z + Math.sin(a) * r, y = place.y + Math.max(h, .04), vx = eye.x - x, vz = eye.z - z, n = wide / (Math.hypot(vx, vz) || 1), up = wide * .9;
        strips.row(x, y, z, vz * n, up, -vx * n, j / 6);
        a += step * b(.2, 1); h += climb + b(-.09, .09); r += b(-.05, .05);
      }
    }
  }
  // The point of the blade as it goes in.
  if (t > -.03 && t < .16) {
    const x = worldX(place, TIP.x, TIP.z), z = worldZ(place, TIP.x, TIP.z), y = place.ground(x, z);
    pen.heat = 1.3 * (1 - smooth(.04, .16, t));
    for (let i = 0; i < 7; i++) {
      const { between: b } = dice((i * .139 + seed) % 1), a = b(0, TAU), up = b(.35, 1.1), out = burst((t + .03) / .14) * b(.35, .8), c = Math.cos(a), s = Math.sin(a), vx = eye.x - x, vz = eye.z - z, n = .013 / (Math.hypot(vx, vz) || 1);
      strips.lift();
      for (let j = 0; j < 3; j++) { const q = out * (.35 + j * .32); strips.row(x + c * q, y + up * q + .03, z + s * q, vz * n, .006, -vx * n, j / 2); }
    }
  }
  if (t > .3) {
    pen.heat = -1;
    const flat = Math.hypot(eye.x - place.x, eye.z - place.z) || 1, rx = (eye.z - place.z) / flat, rz = -(eye.x - place.x) / flat;
    for (const e of embers) {
      const k = (t - e.late) / e.last;
      if (k <= 0 || k >= 1) continue;
      const a = e.angle + e.sway * k, x = place.x + Math.cos(a) * e.away, z = place.z + Math.sin(a) * e.away, y = place.ground(x, z) + .06 + e.up * k + .04 * Math.sin(k * 11 + e.angle), w = e.size * (1 - k * k) * (.75 + .25 * Math.sin(k * 40 + e.angle));
      strips.lift();
      strips.row(x - rx * w * 1.6, y - w * .8, z - rz * w * 1.6, 0, w, 0, 0);
      strips.row(x + rx * w * 1.6, y + w * .8, z + rz * w * 1.6, 0, w, 0, 1);
    }
  }
}

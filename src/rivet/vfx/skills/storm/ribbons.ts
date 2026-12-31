// The storm itself: charcoal ribbons that sweep in along the ground, close round him and stand as a column, and what
// is left of them after the blow: smoke torn flat outwards, black splinters, and low clouds that stay behind.
import type { Vector3 } from "three";
import { beats, burst, clamp, dice, mix, smooth, type Place } from "./clock.ts";
import { Kind, type Strips } from "./strips.ts";

const POINTS = 46, { roll, between } = dice(.52), TAU = Math.PI * 2;
/** `high` is its place in the column, `low` where it sweeps in. The first ones stay near the ground. */
const ribbons = Array.from({ length: 22 }, (_, i) => {
  const far = i % 4 === 3;
  return {
    phase: i * 2.399 + between(-.3, .3), ring: far ? between(2.6, 3.7) : between(1.65, 2.6), low: far ? between(1.2, 2.5) : between(.12, .75), high: (i * 7 % 22) / 21 * 3.15 + between(-.08, .08),
    late: between(0, .17), wide: between(.23, .44) * (far ? 1.15 : 1), sway: between(.06, .34), tilt: between(.55, 1.15), arc: between(2.6, 4.4), pace: between(.88, 1.14), climb: between(.05, .2), seed: roll(), long: between(.45, .8), near: between(.80, 1.30), tone: [.02, .10, .20][i % 3], flare: (i % 2 ? 1 : -1) * between(.25, .70),
  };
});
/** Metres from his axis to the wall of the column at a height. */
const wall = (h: number) => .50 + .06 * h + .072 * h * h;
const torn = Array.from({ length: 22 }, (_, i) => ({ angle: i / 22 * TAU + between(-.13, .13), far: between(2.9, 4.6), wide: between(.50, .98), late: between(0, .035), rise: between(.06, .42), seed: roll(), bend: between(-.25, .25), stay: between(.22, .44) }));
const splinters = Array.from({ length: 13 }, (_, i) => ({ angle: i / 13 * TAU + between(-.3, .3), from: between(1.1, 1.9), far: between(2.3, 3.7), up: between(1., 3.1), long: between(.22, .62), wide: between(.03, .07), seed: roll(), stay: between(.3, .62) }));
const clouds = Array.from({ length: 17 }, (_, i) => ({ angle: i / 17 * TAU + between(-.2, .2), from: between(1.8, 2.4), far: between(3.0, 3.9), up: between(.18, .60), size: between(.75, 1.35), late: between(0, .16), seed: roll(), last: between(1.0, 1.42), drift: between(-.25, .25) }));

/** The blow itself: broad soft marks that race outwards, low over the ground, and hide it while it breaks. */
const blast = Array.from({ length: 20 }, (_, i) => ({ angle: i / 20 * TAU + between(-.16, .16), far: between(2.8, 4.3), wide: between(.55, 1.0), up: between(.15, .75), late: between(0, .02), stay: between(.17, .32), bend: between(-.2, .2), seed: roll() }));

const rims = new Float64Array(6);
/** How far a rim of a ribbon has to tear, 1.25 at the most, because the ribbon turns its edge to the eye there. */
function folds(side: number, i: number, x: number, y: number, z: number, wx: number, wy: number, wz: number, eye: Vector3, floor: number, torn: number) {
  const o = side < 0 ? 0 : 3, ax = x + wx * side, ay = y + wy * side, az = z + wz * side, tx = ax - rims[o], ty = ay - rims[o + 1], tz = az - rims[o + 2];
  rims[o] = ax; rims[o + 1] = ay; rims[o + 2] = az;
  if (!i) return 0; // The end is torn anyway.
  const nx = ty * wz - tz * wy, ny = tz * wx - tx * wz, nz = tx * wy - ty * wx, vx = eye.x - ax, vy = eye.y - floor - ay, vz = eye.z - az;
  return 1.25 * smooth(mix(.52, .36, torn), .14, Math.abs(nx * vx + ny * vy + nz * vz) / (Math.hypot(nx, ny, nz) * Math.hypot(vx, vy, vz) || 1));
}

export function drawStorm(strips: Strips, place: Place, eye: Vector3, time: number) {
  const { pen } = strips, t = time - beats.blow, away = Math.hypot(eye.x - place.x, eye.z - place.z) || 1, ex = (eye.x - place.x) / away, ez = (eye.z - place.z) / away;
  pen.heat = 0;
  // --- Ribbons
  if (t < .16) for (const r of ribbons) {
    const k = time - r.late;
    if (k <= 0) continue;
    const close = smooth(beats.close - .04 + r.high * .028, beats.column + r.high * .03, time), sweep = burst(k / .42, 2), after = Math.max(t, 0), fling = after > 0 ? 3.4 * burst(after / .16, 2) : 0, torn = burst(after / .055, 2);
    const arc = r.arc * mix(smooth(0, .34, k) * .82 + .1, 1.25, close), head = r.phase - r.pace * (2.2 * k + 10.5 * k * k * (1 - .30 * smooth(.55, .9, k)));
    pen.kind = Kind.ribbon + r.tone;
    pen.seed = r.seed + time * .12;
    pen.long = r.long * mix(1.15, .72, close);
    pen.heat = .75 * smooth(.5, .72, time);
    const born = 1 - smooth(0, .16, k), gone = after > 0 ? clamp(after / (.09 + .06 * r.seed)) : 0;
    const wide = r.wide * mix(mix(.55, 1.45, smooth(.05, .42, k)), .78 + .20 * r.high, close) * (1 + after * 5);
    strips.lift();
    for (let i = 0; i < POINTS; i++) {
      // The blow pulls every ribbon straight: what was wound round him now points away from him.
      const u = i / (POINTS - 1), a = head + arc * mix(u, .5 + (u - .5) * .10, torn), c = Math.cos(a), s = Math.sin(a);
      const lowY = r.low * mix(.45, 1, sweep) + r.sway * Math.sin(a * 1.0 + r.seed * 9) * (.5 + r.low) + .3 * u * r.low, colY = r.high + (u - .5) * arc * r.climb;
      const y = Math.max(mix(lowY, colY, close), .03) * (1 - .62 * torn) + fling * .05 * (1 - u);
      const ringR = mix(5.2, r.ring, sweep) * (1 + .13 * Math.sin(a * 2 + r.seed * 20)) + u * .55 * (1 - close), colR = wall(Math.max(colY, 0)) * r.near * (1 + .08 * Math.sin(a * 3 + time * 9 + r.seed * 30) + (.25 + .75 * r.seed) * smooth(.66, 1, u) ** 1.5 + .16 * smooth(.2, 0, u));
      const d = mix(ringR, colR, close) + fling * mix(.95 + .4 * r.seed, .10, u), x = place.x + c * d, z = place.z + s * d;
      const body = wide * (.35 + .65 * Math.sin(Math.PI * clamp(u * .92 + .08)) ** .6), slant = mix(r.tilt, r.flare + .35 * Math.sin(a * 2.3 + r.seed * 30), close) + after * 5;
      // Nothing thick stays between the eye and his head and chest.
      const ahead = c * ex + s * ez, beside = Math.abs(c * ez - s * ex) * d, off = Math.abs(y - 1.4 - (eye.y - place.y - 1.4) * Math.min(1, ahead * d / away));
      const window = ahead > 0 ? smooth(.56, .26, beside) * smooth(.82, .52, off) * smooth(.12, .3, time) : 0;
      // And over his head the near side of the funnel is only shreds, so that the camera sees into it.
      const shreds = close * (1 - torn) * (.02 + .13 * Math.sin(a * 4.1 + r.seed * 40) + .36 * smooth(.05, .6, ahead) * smooth(1.6, 2.1, y));
      pen.burnt = Math.max(born, gone) * .95 + window * 1.15 + shreds + .9 * smooth(3.3, 1.7, Math.hypot(x - eye.x, place.y + y - eye.y, z - eye.z));
      const lie = Math.sin(slant) * (1 - torn), stand = Math.cos(slant) * (1 - .8 * torn), across = torn * (.55 + .25 * d), n = 1 / Math.hypot(lie, stand, across);
      const wx = (c * lie - s * across) * n, wy = stand * n, wz = (s * lie + c * across) * n;
      // Where it turns its edge to the eye it would show a straight fold. It tears open there instead.
      const left = folds(-1, i, x, y, z, wx * body, wy * body, wz * body, eye, place.y, torn), right = folds(1, i, x, y, z, wx * body, wy * body, wz * body, eye, place.y, torn);
      pen.burnt += (left + right) / 2; pen.lean = (right - left) / 2;
      strips.row(x, place.ground(x, z) * (1 - close) + place.y * close + y, z, wx * body, wy * body, wz * body, u);
    }
  }
  pen.lean = 0;
  if (t <= 0) return;
  // --- Smoke torn flat over the ground
  if (t < .62) for (const p of torn) {
    const k = t - p.late;
    if (k <= 0) continue;
    const out = burst(k / .2, 3), head = mix(.5, p.far, out) + k * .5, tail = mix(.2, p.far * .72, smooth(.03, .3, k));
    pen.kind = Kind.ribbon; pen.seed = p.seed; pen.long = .30; pen.heat = .8 * (1 - smooth(.04, .26, k));
    pen.burnt = .75 * smooth(.07, p.stay, k);
    if (pen.burnt >= .75) continue;
    strips.lift();
    for (let i = 0; i < 11; i++) {
      const u = i / 10, d = mix(tail, head, u), a = p.angle + p.bend * u * u - k * .25, c = Math.cos(a), s = Math.sin(a), x = place.x + c * d, z = place.z + s * d, w = p.wide * (.35 + .28 * d) * (1.05 - .55 * u);
      const y = .09 + p.rise * (d / 3.4) ** 2.4 * smooth(0, .16, k);
      strips.row(x, place.ground(x, z) + y, z, -s * w, w * .06, c * w, u * .86 + .07);
    }
  }
  // --- The dark burst
  if (t < .36) for (const p of blast) {
    const k = t - p.late;
    if (k <= 0 || k > p.stay) continue;
    const out = burst(k / .13, 2), head = mix(.8, p.far, out) + k * 1.2, tail = mix(.1, p.far * .45, smooth(.02, .2, k)), low = smooth(.35, .8, Math.cos(p.angle) * ex + Math.sin(p.angle) * ez);
    pen.kind = Kind.puff + .35; pen.seed = p.seed; pen.long = 1; pen.heat = 0; pen.burnt = .8 * smooth(.08, p.stay, k); pen.cover = .97 * smooth(0, .02, k) * (1 - smooth(p.stay - .1, p.stay, k));
    strips.lift();
    for (let i = 0; i < 6; i++) {
      const u = i / 5, d = mix(tail, head, u), a = p.angle + p.bend * u, c = Math.cos(a), s = Math.sin(a), x = place.x + c * d, z = place.z + s * d, w = p.wide * (.45 + .3 * d);
      strips.row(x, place.ground(x, z) + .22 + p.up * (1 - .7 * low) * d / 3.4, z, -s * w, w * .22, c * w, u);
    }
  }
  pen.cover = 1;
  // --- Splinters that hang in the air
  if (t < .72) for (const p of splinters) {
    const out = burst(t / .3, 3), d = mix(p.from * .4, p.far, out) + t * .25, y = mix(.3, p.up, out) + .12 * t, c = Math.cos(p.angle), s = Math.sin(p.angle), rise = p.up / p.far;
    if (c * ex + s * ez > .72) continue; // None between him and the eye.
    pen.kind = Kind.ribbon; pen.seed = p.seed; pen.long = .3; pen.heat = 0; pen.burnt = -.5 + 1.4 * smooth(.16, p.stay, t);
    if (pen.burnt > .88) continue;
    strips.lift();
    for (let i = 0; i < 5; i++) {
      const u = i / 4, q = (u - .5) * p.long * (1 + .5 * smooth(0, .1, t) * (1 - smooth(.1, .3, t))), x = place.x + c * (d + q * .75), z = place.z + s * (d + q * .75), h = y + q * (.55 + rise), w = p.wide * (1 - u) ** .7 * smooth(-.12, .3, u);
      // Across the splinter, facing the eye.
      const vx = eye.x - x, vy = eye.y - place.y - h, vz = eye.z - z, ax = c * .75, ay = .55 + rise, az = s * .75, sx = ay * vz - az * vy, sy = az * vx - ax * vz, sz = ax * vy - ay * vx, n = w / (Math.hypot(sx, sy, sz) || 1);
      strips.row(x, place.y + h, z, sx * n, sy * n, sz * n, .24 + u * .44);
    }
  }
}

/** Low smoke. Behind the fire, so it comes before it. */
export function drawClouds(strips: Strips, place: Place, eye: Vector3, time: number) {
  const { pen } = strips, t = time - beats.blow;
  if (t <= 0) return;
  const flat = Math.hypot(eye.x - place.x, eye.z - place.z) || 1, rx = (eye.z - place.z) / flat, rz = -(eye.x - place.x) / flat;
  pen.kind = Kind.puff; pen.long = 1;
  for (const p of clouds) {
    const k = t - p.late;
    if (k <= 0) continue;
    const out = burst(k / .55, 2), d = mix(p.from, p.far, out) + k * .22, a = p.angle + p.drift * k, x = place.x + Math.cos(a) * d, z = place.z + Math.sin(a) * d, w = p.size * (.55 + .6 * out + .25 * k);
    pen.seed = p.seed; pen.heat = .10 * (1 - smooth(.3, .8, t)); pen.burnt = .10 * smooth(0, .1, k) + .85 * smooth(.45, p.last, t); pen.cover = .60 * smooth(0, .12, k) * (1 - smooth(p.last - .35, p.last, t));
    if (pen.cover <= .01) continue;
    const h = w * .60, y = place.ground(x, z) + h * .72 + p.up * .4 * out + .10 * k;
    strips.lift();
    strips.row(x - rx * w, y, z - rz * w, 0, h, 0, 0);
    strips.row(x + rx * w, y, z + rz * w, 0, h, 0, 1);
  }
  pen.cover = 1;
}

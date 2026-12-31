// Everything that grows out of the ground in one mesh: roots, the twisted trunk, boughs and grass.
// Each vertex knows its place on the middle line and how far it stands off it, so the shader
// can let a shoot run along its line. See grown.glsl in vfx/assets/skills/toss for the attributes.
import { BufferGeometry, CatmullRomCurve3, Float32BufferAttribute, Sphere, Vector3 } from "three";
export function stream(seed: number) {
  let a = seed | 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
import { beats } from "./clock.ts";

/** The fork of the trunk, in metres at the size of a grown man. */
export const FORK = 2.15;
/** Bounds of every mesh of the tree. The light is sorted by their middle, so two throws at one place must share it. */
export const AROUND = new Sphere(new Vector3(0, 2.5, 0), 7);
type Rgb = readonly [number, number, number];
const TAU = Math.PI * 2;
const mix = (a: number, b: number, t: number) => a + (b - a) * t;
const blend = (a: Rgb, b: Rgb, t: number): Rgb => [mix(a[0], b[0], t), mix(a[1], b[1], t), mix(a[2], b[2], t)];

/** Collects vertices. One list for each attribute. */
class Sheet {
  /** Share of the rows and sides that a tube gets. */
  readonly detail: number;
  constructor(detail = 1) { this.detail = detail; }
  position: number[] = []; normal: number[] = []; arm: number[] = []; grow: number[] = []; coat: number[] = []; bark: number[] = []; index: number[] = [];
  put(at: Vector3, normal: Vector3, arm: Vector3, grow: readonly number[], coat: readonly number[], bark: readonly number[]) {
    this.position.push(at.x, at.y, at.z);
    this.normal.push(normal.x, normal.y, normal.z);
    this.arm.push(arm.x, arm.y, arm.z);
    this.grow.push(...grow);
    this.coat.push(...coat);
    this.bark.push(...bark);
    return this.position.length / 3 - 1;
  }
  finish(name: string) {
    const geometry = new BufferGeometry();
    geometry.name = name;
    for (const [key, size] of [["position", 3], ["normal", 3], ["arm", 3], ["grow", 4], ["coat", 4], ["bark", 3]] as const)
      geometry.setAttribute(key, new Float32BufferAttribute(this[key], size));
    geometry.setIndex(this.index);
    geometry.boundingSphere = AROUND;
    return geometry;
  }
}

interface Shoot {
  points: Vector3[]; rows: number; sides: number;
  /** Radius at a share of the length. */
  radius(s: number): number;
  start: number; time: number;
  /** Seconds later than the first that it goes back into the ground. */
  late?: number;
  coat: Rgb; tip: Rgb;
  /** How many ridges run round the bark, and how many turns they make along it. */
  ridges?: number; turns?: number; seam: number;
}

/** A tapered, twisted, ribbed tube along a curve. */
function tube(sheet: Sheet, dice: () => number, { points, rows: fullRows, sides: fullSides, radius, start, time, late = 0, coat, tip, ridges = 3, turns = 1.2, seam }: Shoot) {
  const rows = Math.ceil(fullRows * sheet.detail), sides = Math.max(3, Math.ceil(fullSides * sheet.detail));
  const curve = new CatmullRomCurve3(points, false, "centripetal"), length = curve.getLength();
  const axis = new Vector3(), side = new Vector3(), across = new Vector3(), at = new Vector3(), out = new Vector3(), n = new Vector3();
  const phase = dice() * TAU, knots = Array.from({ length: 4 }, () => [dice(), dice() * TAU, .05 + dice() * .1]);
  const first = sheet.position.length / 3;
  const form = (s: number, a: number) => {
    const turn = a + phase + s * turns * TAU;
    // Two broad ribs with a sharp furrow between them, and a few knots.
    let r = 1 + .13 * Math.sin(turn * ridges) - .16 * Math.pow(Math.max(0, Math.cos(turn * ridges * .5)), 14) + .05 * Math.sin(turn * 7 + s * 9);
    for (const [where, round, high] of knots) r += high * Math.exp(-((s - where) ** 2) * 260 - (1 - Math.cos(a - round)) * 5);
    return radius(s) * r;
  };
  for (let i = 0; i <= rows; i++) {
    const s = i / rows;
    curve.getPointAt(s, at);
    curve.getTangentAt(s, axis);
    if (!i) side.set(Math.abs(axis.y) > .9 ? 1 : 0, Math.abs(axis.y) > .9 ? 0 : 1, 0);
    side.addScaledVector(axis, -side.dot(axis)).normalize();
    across.crossVectors(axis, side);
    for (let j = 0; j <= sides; j++) {
      const a = j / sides * TAU, r = form(s, a), e = .06;
      out.copy(side).multiplyScalar(Math.cos(a)).addScaledVector(across, Math.sin(a));
      // The slope of the ribs bends the normal, so that they take light and shade.
      const round = (form(s, a + e) - form(s, a - e)) / (2 * e * r), along = (form(Math.min(1, s + .01), a) - form(Math.max(0, s - .01), a)) / (.02 * length);
      n.copy(out).addScaledVector(side, Math.sin(a) * round).addScaledVector(across, -Math.cos(a) * round).addScaledVector(axis, -along).normalize();
      out.multiplyScalar(r);
      const furrow = r / radius(s), color = blend(coat, tip, s), dark = mix(.52, 1.12, Math.min(1, Math.max(0, (furrow - .84) / .3)));
      sheet.put(at, n, out, [s, start, time, late], [color[0] * dark, color[1] * dark, color[2] * dark, 1], [a / TAU * sides, s * length, seam]);
      if (i && j) {
        const k = first + i * (sides + 1) + j, b = k - sides - 1;
        sheet.index.push(b - 1, b, k, b - 1, k, k - 1);
      }
    }
  }
}

const brown: Rgb = [.135, .064, .045], dusk: Rgb = [.082, .032, .034], pale: Rgb = [.18, .098, .06];
/** Metres from the axis to the strands, from the ground up to the fork. */
const WAIST = [.50, .45, .45, .42, .37, .33, .31, .38];
const ring = (angle: number, radius: number, y: number) => new Vector3(Math.cos(angle) * radius, y, Math.sin(angle) * radius);

/** Roots over the ground, a trunk of strands that wind round whoever stands there, and boughs. */
function wood(sheet: Sheet, dice: () => number) {
  // The strands: they come up out of the ground, wind round the middle and leave gaps to look through.
  const STRANDS = 7, TWIST = 3.8;
  for (let i = 0; i < STRANDS; i++) {
    const thin = i % 3 === 2, from = i / STRANDS * TAU + (dice() - .5) * .3, twist = TWIST * (.9 + dice() * .22), points: Vector3[] = [];
    const foot = .66 + dice() * .2, bulge = .88 + dice() * .2;
    points.push(ring(from - .5, foot + .2, -.2), ring(from - .3, foot, .06 + dice() * .06), ring(from - .1, foot * .84, .2 + dice() * .08));
    for (let k = 0; k < 8; k++) {
      const u = k / 7, y = mix(.42, FORK, u);
      // Wide round the body, narrow above it, open again at the fork.
      const r = WAIST[k] * mix(bulge, 1, u);
      points.push(ring(from + .1 + twist * Math.pow(u, .86), r * (thin ? 1.1 : 1), y));
    }
    const last = from + .1 + twist;
    points.push(ring(last + .22, .66 + dice() * .1, FORK + .36), ring(last + .3, 1.0 + dice() * .25, FORK + .62 + dice() * .25));
    const thick = thin ? .058 : .098 + dice() * .032;
    tube(sheet, dice, {
      points, rows: 84, sides: 14, start: beats.trunk + dice() * .07, time: .35 + dice() * .07, late: .1 + dice() * .06, coat: blend(brown, pale, dice() * .8), tip: dusk, seam: dice(), turns: 2.2,
      radius: s => thick * (.55 + .42 * Math.exp(-(((s - .16) / .16) ** 2)) + .46 * Math.sin(Math.PI * Math.min(1, s * 1.25)) ) * (1 - .78 * Math.max(0, (s - .72) / .28)),
    });
  }
  // Roots that snake over the ground, with a knee where they leave the trunk.
  const ROOTS = 9;
  for (let i = 0; i < ROOTS; i++) {
    const from = (i + .5) / ROOTS * TAU + (dice() - .5) * .35, reach = 1.5 + dice() * .7, points: Vector3[] = [], bend = dice() < .5 ? -1 : 1;
    points.push(ring(from - .7 * bend, .46, .5), ring(from - .35 * bend, .68, .46 + dice() * .14), ring(from, .92, .16 + dice() * .08));
    for (let k = 1; k <= 5; k++) {
      const u = k / 5;
      points.push(ring(from + bend * .34 * Math.sin(u * 5.2 + i) * (.4 + u * .6), mix(1, reach, u), k === 5 ? -.14 : .03 + .22 * Math.max(0, Math.sin(u * 7.4 + i * 2.1)) * (1 - u * .4)));
    }
    const thick = .085 + dice() * .045;
    tube(sheet, dice, {
      points, rows: 44, sides: 12, start: beats.roots + dice() * .06, time: .2 + dice() * .06, late: dice() * .12, coat: blend(brown, pale, dice()), tip: brown, seam: dice(),
      radius: s => thick * (1.12 - .82 * s * s + .16 * Math.sin(s * 11 + i)),
    });
  }
  // Boughs into the crown. Their bare tips are the last that one sees glow before it opens.
  for (let i = 0; i < 11; i++) {
    const from = i / 11 * TAU + dice() * .4, high = i % 3 === 0, points = [ring(from - .7, .26, FORK - .16), ring(from - .3, .42, FORK + .16)];
    const out = high ? .55 + dice() * .3 : 1.05 + dice() * .5, up = high ? 1.5 + dice() * .4 : .5 + dice() * .5;
    points.push(ring(from, out * .55, FORK + up * .5), ring(from + .25 + dice() * .3, out * .85, FORK + up * .72), ring(from + dice() * .5, out, FORK + up));
    tube(sheet, dice, { points, rows: 20, sides: 6, start: beats.trunk + .22 + dice() * .06, time: .2, coat: dusk, tip: dusk, ridges: 2, seam: dice(), radius: s => .062 * (1 - .86 * s) });
    for (let k = 0; k < 2; k++) {
      const base = new CatmullRomCurve3(points).getPointAt(.5 + .2 * k), tip = base.clone().add(ring(from + (k ? -1 : 1) * (.8 + dice()), .3 + dice() * .3, .16 + dice() * .3));
      tube(sheet, dice, { points: [base, base.clone().lerp(tip, .5).add(ring(from, .05, .09)), tip], rows: 9, sides: 5, start: beats.trunk + .32, time: .16, coat: dusk, tip: dusk, ridges: 2, seam: dice(), radius: s => .026 * (1 - .85 * s) });
    }
  }
}

const shoots: Rgb = [.03, .095, .012], blades: Rgb = [.085, .24, .022], straw: Rgb = [.19, .36, .035];
/** Grass in tufts round the foot. A blade is a flat shoot, and its normal looks up, so that a tuft shades as one. */
function grass(sheet: Sheet, dice: () => number) {
  const at = new Vector3(), arm = new Vector3(), n = new Vector3(), ROWS = 4;
  for (let i = 0; i < 70; i++) {
    // In clumps with bare ground between them, some far out: never an even wreath.
    const clump = i % 11, angle = clump * 2.39996 + (dice() - .5) * .62, far = Math.min(1, .12 + .62 * ((clump * 7) % 11) / 11 + dice() * .34), radius = .95 + 1.05 * far + dice() * .1, middle = ring(angle, radius, 0), tall = (.24 + dice() * .2) * (1.15 - .4 * far);
    const count = 13 + Math.floor(dice() * 6), start = beats.roots + .1 + far * .2;
    for (let b = 0; b < count; b++) {
      const lean = dice() * TAU, off = Math.sqrt(dice()) * .15, base = ring(lean, off, -.03).add(middle), bow = .15 + off * 2.4 + dice() * .3, high = tall * (.62 + dice() * .55), wide = .015 + dice() * .009;
      const first = sheet.position.length / 3, warm = dice() * .5;
      for (let r = 0; r <= ROWS; r++) {
        const u = r / ROWS, width = wide * (1 - u * u * .96);
        at.copy(base).add(ring(lean, bow * high * u * u, high * (u - .16 * bow * u * u)));
        n.copy(ring(lean, .45, .9)).normalize();
        const c = u < .5 ? blend(shoots, blades, u * 2) : blend(blades, straw, (u - .5) * 2 * (.35 + warm));
        for (const side of [-1, 1]) {
          arm.set(-Math.sin(lean) * width * side, 0, Math.cos(lean) * width * side);
          sheet.put(at, n, arm, [u, start + dice() * .02, .2, .05 + .2 * (1 - far)], [...c, .975], [0, 0, -1]);
        }
        if (r) { const k = first + r * 2; sheet.index.push(k - 2, k - 1, k + 1, k - 2, k + 1, k); }
      }
    }
  }
}

/** Roots, trunk and boughs with few rows and no grass: what the editor shows in place of the tree. */
export function sketchWood() {
  const sheet = new Sheet(.25);
  wood(sheet, stream(4711));
  return sheet.finish("Oak, sketch");
}

/** 2.5 MB of vertices, so it is grown here and not loaded. */
export function growWood() {
  const sheet = new Sheet(), dice = stream(4711);
  wood(sheet, dice);
  const solid = sheet.index.length;
  grass(sheet, dice);
  const geometry = sheet.finish("Oak of light");
  // The light on the bark leaves out the grass.
  const bark = geometry.clone();
  bark.setDrawRange(0, solid);
  for (const [name, attribute] of Object.entries(geometry.attributes)) bark.setAttribute(name, attribute);
  bark.setIndex(geometry.index);
  return { all: geometry, bark };
}

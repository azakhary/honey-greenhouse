import * as THREE from 'three';
import { createNeedleMotion } from './motion/needle.js';

// Needle, the lance hornet. Metres, +Z forward, ground y = 0.
// Every hard part is rigidly skinned into one geometry: fill + ink + membranes = 3 draws.
// Parts are authored in the space of their own bone. Geometry is shared by all copies.

const { PI, sin, cos, abs, min, max, sign } = Math;
const TAU = PI * 2;
const V3 = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
const lerp = THREE.MathUtils.lerp;
const SIDES = [1, -1];

// ---------------------------------------------------------------- paint

const YEL = 0, ORG = 1, BRS = 2, DRK = 3, STL = 4, VIS = 5, TEA = 6, INK = 7, GLI = 8, NDL = 9, SCF = 10, GLO = 11;
const PALETTE = [            // base, shade, light
  ['#f2b22f', '#c06f1f', '#ffdc62'],   // yellow enamel
  ['#e0502a', '#97291d', '#fb8447'],   // orange enamel
  ['#bd8b3d', '#6f4722', '#f4d283'],   // brass
  ['#57443f', '#30242a', '#8d766a'],   // dark joints
  ['#7b6656', '#40312f', '#c9b397'],   // stinger steel
  ['#0b1118', '#04060a', '#33454f'],   // visor
  ['#39b9b8', '#176a78', '#a8fff4'],   // belly lamp
  ['#2c1410', '#2c1410', '#2c1410'],   // drawn line
  ['#fff1b0', '#fff1b0', '#fff1b0'],   // drawn glint on yellow and brass
  ['#c8943f', '#744a23', '#ffe39a'],   // needle: brass that heats up
  ['#a85c1c', '#a85c1c', '#a85c1c'],   // scuffs on yellow
  ['#ffb27a', '#ffb27a', '#ffb27a'],   // drawn glint on orange
].flat().map(hex => new THREE.Color(hex));

// ---------------------------------------------------------------- rig table

const HOVER = 0.72;
const RIG = [];
const joint = (parent, x, y, z, order = 'XYZ') => RIG.push({ parent, x, y, z, order }) - 1;

const BODY = joint(-1, 0, HOVER, 0, 'YXZ');
const HEAD = joint(BODY, 0, 0.015, 0.225, 'YXZ');
const LANCE_AT = [0, -0.135, 0.05], LANCE_PITCH = 0.2;
const LANCE = joint(BODY, ...LANCE_AT);

// Abdomen: a chain of five armour rings along local +Z. Local -Y is the back of the animal.
const RINGS = [               // length, radii at start / middle / end, paint
  [0.080, 0.072, 0.098, 0.108, YEL],
  [0.082, 0.106, 0.117, 0.120, YEL],
  [0.082, 0.120, 0.122, 0.116, ORG],
  [0.075, 0.112, 0.106, 0.094, YEL],
  [0.068, 0.088, 0.072, 0.046, ORG],
];
const TAIL = [];
RINGS.forEach((r, i) => TAIL.push(i ? joint(TAIL[i - 1], 0, 0, RINGS[i - 1][0]) : joint(BODY, 0, -0.055, -0.11)));
const STING = joint(TAIL[4], 0, 0, RINGS[4][0]);

// Limbs hang along local -Y. Angles: upper swing, splay, middle bend, end bend.
const LIMBS = [
  { at: [0.072, -0.082, 0.062], len: [0.085, 0.100],
    rest: [-0.30, 0.30, -0.50, 0.30], tuck: [1.05, 0.20, 0.45, 0.25], cock: [-0.90, 0.60, -1.20, -0.30], curl: [-0.2, 0.05, -1.7, -0.9] },
  { at: [0.096, -0.078, 0.000], len: [0.090, 0.105],
    rest: [0.05, 0.42, -0.60, 0.30], tuck: [1.10, 0.30, 0.35, 0.20], cock: [-0.50, 0.75, -1.10, -0.20], curl: [0.1, 0.10, -1.7, -0.9] },
  { at: [0.116, -0.028, -0.028], len: [0.100, 0.060],
    rest: [0.30, 0.38, 0.95, -1.25], tuck: [1.15, 0.25, 0.30, -0.05], cock: [0.10, 0.70, 1.25, -1.60], curl: [0.4, 0.10, 0.6, -2.1] },
];
const LIMB_BONES = LIMBS.map(({ at: [x, y, z], len }) => SIDES.map(s => {
  const upper = joint(BODY, s * x, y, z, 'ZXY');
  const fore = joint(upper, 0, -len[0], 0);
  return [upper, fore, joint(fore, 0, -len[1], 0)];
}));

// Wings: +X (mirrored) along the span, -Z toward the trailing edge. Sample 0 is crisp, the others are its trail.
const TRAIL = 4;
const WINGS = [
  { at: [0.100, 0.075, -0.010], L: 0.52, W: 0.150, bolt: 0.034, roll: 0.72, sweep: 0.50, feather: -0.55, dash: [0.36, 1.12] },
  { at: [0.108, 0.036, -0.062], L: 0.31, W: 0.088, bolt: 0.022, roll: 0.28, sweep: 0.74, feather: -0.45, dash: [0.12, 1.22] },
];
const WING_BONES = WINGS.map(({ at: [x, y, z] }) => SIDES.map(s =>
  Array.from({ length: TRAIL }, () => joint(BODY, s * x, y, z, 'YZX'))));
const leadEdge = (w, t) => w.L * (0.07 * sin(PI * t * 0.9) - 0.10 * t ** 7);
const chord = (w, t) => w.W * 1.08 * t ** 0.75 * max(1 - t ** 6, 0) ** 0.55;

// ---------------------------------------------------------------- sculpting

function sculptor() {
  const data = { position: [], normal: [], hull: [], look: [], skinIndex: [], skinWeight: [] };
  const fill = [], ink = [];
  const vertex = (bone, p, n, h, kind, width, open) => {
    data.position.push(p.x, p.y, p.z); data.normal.push(n.x, n.y, n.z); data.hull.push(h.x, h.y, h.z);
    data.look.push(kind, width, open); data.skinIndex.push(bone, 0, 0, 0); data.skinWeight.push(1, 0, 0, 0);
  };

  /** Loft: knots [s, r, paint] swept round by place(angle, s, r). Hard corners stay hard, the ink hull stays closed. */
  function loft(bone, knots, n, place, { ink: width = 0.006, open = 1, ref } = {}) {
    const segs = knots.length - 1, start = data.position.length / 3;
    const at = (a, i, t) => place(a, lerp(knots[i][0], knots[i + 1][0], t), lerp(knots[i][1], knots[i + 1][1], t));
    const N = [], P = [], H = [];
    for (let i = 0; i < segs; i++) for (let e = 0; e < 2; e++) {
      const row = [], pts = [], t = e ? 0.95 : 0.05;
      for (let j = 0; j <= n; j++) {
        const a = TAU * j / n;
        pts.push(at(a, i, e));
        const round = at(a + 0.01, i, t).sub(at(a - 0.01, i, t));
        row.push(round.cross(at(a, i, t + 0.04).sub(at(a, i, t - 0.04))).normalize());
      }
      N.push(row); P.push(pts);
    }
    for (let k = 0; k <= segs; k++) {
      const before = N[2 * k - 1], after = N[2 * k], hull = [];
      for (let j = 0; j <= n; j++) {
        const h = V3();
        if (before) h.add(before[j]);
        if (after) h.add(after[j]);
        h.normalize();
        if (before && after && before[j].dot(after[j]) > 0.75) { before[j] = h; after[j] = h; }
        hull.push(h);
      }
      const ring = P[min(2 * k, 2 * segs - 1)];
      if (ring[0].distanceTo(ring[n >> 1]) < 1e-4) {     // a pole shares one normal
        const mean = hull.reduce((m, h) => m.add(h), V3()).normalize();
        hull.fill(mean);
      }
      if (before) H[2 * k - 1] = hull;
      if (after) H[2 * k] = hull;
    }
    const middle = ref ?? P.flat().reduce((m, p) => m.add(p), V3()).multiplyScalar(1 / (2 * segs * (n + 1)));
    let volume = 0;
    const tris = [], A = V3(), B = V3(), C = V3();
    for (let i = 0; i < segs; i++) for (let j = 0; j < n; j++) {
      const lo = 2 * i, a = lo * (n + 1) + j, c = a + n + 1;
      for (const [u, v, w] of [[a, a + 1, c + 1], [a, c + 1, c]]) {
        const get = (out, q) => out.copy(P[Math.floor(q / (n + 1))][q % (n + 1)]).sub(middle);
        const area = get(B, v).cross(get(C, w)).dot(get(A, u));
        volume += area;
        tris.push([u, v, w]);
      }
    }
    const face = volume < 0 ? -1 : 1;
    let kind = knots[0][2] ?? YEL;
    for (let i = 0; i < segs; i++) {
      kind = knots[i][2] ?? kind;
      for (let e = 0; e < 2; e++) for (let j = 0; j <= n; j++) {
        const q = 2 * i + e;
        vertex(bone, P[q][j], N[q][j].clone().multiplyScalar(face), H[q][j].clone().multiplyScalar(face), kind, width, open);
      }
    }
    for (const [a, b, c] of tris) {
      const t = face > 0 ? [start + a, start + b, start + c] : [start + a, start + c, start + b];
      fill.push(...t);
      if (width > 0) ink.push(...t);
    }
  }

  /** Raised armour plate on surf(a, b, height), with a drawn line round its foot. */
  function plate(bone, surf, { a = 0, b = 0, ha, hb, h = 0.006, p = 0.65, kind, n = 18, Ra = 0.12, Rb = 0.12, taper = 0, rows = [0, 0.5], open }) {
    const soft = x => sign(x) * abs(x) ** p;
    const knots = [...rows.map(r => [r, h, kind]), [0.88, h, kind], [0.97, h * 0.7, kind], [1, h * 0.35, INK], [1.0045, -0.003, INK]];
    loft(bone, knots, n, (ang, rad, height) => {
      const r = min(rad, 1), off = max(rad - 1, 0), y = soft(sin(ang));
      return surf(a + soft(cos(ang)) * (ha * r + off / Ra) * (1 + taper * y), b + y * (hb * r + off / Rb), height);
    }, { ink: 0, ref: surf(a, b, -0.05), open });
  }

  /** Tapered pen stroke lying on surf, through [a, b] points. */
  function stroke(bone, surf, path, width, kind = INK, h = 0.0012) {
    const start = data.position.length / 3, last = path.length - 1;
    const pts = path.map(([a, b]) => surf(a, b, h));
    path.forEach(([a, b], i) => {
      const n = surf(a, b, h + 0.004).sub(pts[i]).normalize();
      const side = pts[min(i + 1, last)].clone().sub(pts[max(i - 1, 0)]).cross(n).normalize();
      const w = width * 0.5 * (0.25 + 0.75 * sin(PI * (0.12 + 0.76 * i / last)));
      for (const s of SIDES) vertex(bone, pts[i].clone().addScaledVector(side, s * w), n, n, kind, 0, 1);
      if (i < last) { const q = start + i * 2; fill.push(q, q + 2, q + 3, q, q + 3, q + 1); }
    });
  }

  function build() {
    const make = index => {
      const g = new THREE.BufferGeometry();
      for (const [name, attribute] of Object.entries(attributes)) g.setAttribute(name, attribute);
      return g.setIndex(index);
    };
    const size = { skinIndex: 4, skinWeight: 4 }, attributes = {};
    for (const [name, values] of Object.entries(data)) attributes[name] = name === 'skinIndex'
      ? new THREE.Uint16BufferAttribute(values, 4) : new THREE.Float32BufferAttribute(values, size[name] ?? 3);
    return { fill: make(fill), ink: make(ink) };
  }
  return { loft, plate, stroke, build };
}

const shell = (cx, cy, cz, rx, ry, rz) => (a, b, h) =>       // a: to the side, b: from the top toward the front
  V3(cx + (rx + h) * sin(a), cy + (ry + h) * cos(a) * cos(b), cz + (rz + h) * cos(a) * sin(b));
const facing = (x, y, z, dir) => {
  const m = new THREE.Matrix4().compose(V3(x, y, z), new THREE.Quaternion().setFromUnitVectors(V3(0, 0, 1), dir.normalize()), V3(1, 1, 1));
  return (a, s, r) => V3(r * cos(a), r * sin(a), s).applyMatrix4(m);
};
const hang = (fx = 1, fz = 1, bow = 0) => (a, s, r) => V3(r * cos(a) * fx, -s, r * sin(a) * fz + bow * s * s);
const arc = (from, to, n, f) => Array.from({ length: n + 1 }, (_, i) => f(lerp(from, to, i / n)));

function buildArmour() {
  const { loft, plate, stroke, build } = sculptor();

  /** Slotted brass bolt whose axis is the z of place. */
  const bolt = (bone, place, r, d, slot = 0.7, n = 10) => {
    loft(bone, [[-0.004, r, DRK], [d * 0.45, r, BRS], [d * 0.8, r * 0.88], [d * 0.8, r * 0.70, DRK], [d * 0.66, r * 0.64, BRS], [d, r * 0.54], [d, 0]], n, place, { ink: 0.0045, ref: place(0, -0.05, 0) });
    stroke(bone, (x, y, h) => place(Math.atan2(y, x), d + h, Math.hypot(x, y)),
      [-0.5, 0, 0.5].map(k => [k * r * cos(slot), k * r * sin(slot)]), r * 0.22);
  };
  const rivet = (bone, place, r, d) => loft(bone, [[0.002, r * 1.3, DRK], [0.0025, r, BRS], [d, r * 0.75], [d, 0]], 8, place, { ink: 0, ref: place(0, -0.05, 0) });

  // ---- head
  const helm = (th, a, h) => V3((0.118 + h) * sin(th) * cos(a), (0.115 + h) * sin(th) * sin(a), (0.12 + h) * cos(th));
  const opening = a => ((abs(cos(a)) / 0.95) ** 2.7 + (abs(sin(a)) / 0.68) ** 2.7) ** (-1 / 2.7);
  loft(HEAD, [[0, -0.016, DRK], [0, 0.003, YEL], [0.012, 0.007], [0.052, 0.007], [0.062, 0.0005], [0.2, 0], [0.36, 0], [0.52, 0], [0.68, 0], [0.84, 0], [0.94, 0], [1, 0]],
    26, (a, s, h) => { const o = opening(a); return helm(o + (PI - o) * s, a, h); }, { ref: V3() });
  loft(HEAD, [[0, 0, VIS], [0.3, 0], [0.6, 0], [0.85, 0], [1, 0]],
    22, (a, s) => helm((opening(a) + 0.07) * s, a, -0.0045), { ink: 0, ref: V3() });
  const crown = shell(0, 0, 0, 0.118, 0.115, 0.12);
  plate(HEAD, crown, { b: 0.2, ha: 0.25, hb: 0.72, h: 0.012, kind: ORG, p: 0.55, taper: 0.16, rows: [0, 0.4, 0.7] });
  plate(HEAD, crown, { b: 2.36, ha: 0.22, hb: 0.16, h: 0.015, kind: ORG, p: 0.5, n: 14, taper: -0.18 });
  stroke(HEAD, crown, arc(0.62, 0.12, 4, b => [-0.15, b]), 0.008, GLO, 0.0132);
  stroke(HEAD, crown, [[-0.15, 0.0], [-0.15, -0.08]], 0.007, GLO, 0.0132);
  stroke(HEAD, crown, arc(-0.95, 0.95, 10, a => [a, -0.72]), 0.0028);
  stroke(HEAD, crown, arc(-0.72, -1.5, 5, b => [0, b]), 0.0024);
  for (const s of SIDES) {
    // Drawn cheek split, painted window lights and small scuffs on the enamel.
    stroke(HEAD, crown, arc(0.42, -0.25, 5, b => [s * (0.48 + 0.1 * b), b]), 0.006, GLI);
    stroke(HEAD, crown, [[s * 0.44, -0.33], [s * 0.42, -0.4]], 0.006, GLI);
    stroke(HEAD, crown, [[s * 0.75, -0.3], [s * 0.8, -0.42], [s * 0.78, -0.55]], 0.004, SCF);
    stroke(HEAD, crown, arc(1.9, 2.5, 4, b => [s * 0.78, b]), 0.0026);
    const ear = facing(0, -0.002, -0.004, V3(s, 0, 0.0));
    loft(HEAD, [[0.088, 0.050, DRK], [0.110, 0.048, ORG], [0.121, 0.041], [0.1225, 0.031, DRK], [0.117, 0.029, BRS], [0.129, 0.025], [0.131, 0.021], [0.131, 0]], 14, ear, { ink: 0.005 });
    stroke(HEAD, (x, y, h) => V3(s * (0.131 + h), y - 0.002, x - 0.004), [[-0.011, -0.013], [0, 0], [0.011, 0.013]], 0.0065);
    stroke(HEAD, (x, y, h) => V3(s * (0.1175 + h), y - 0.002, x - 0.004), arc(1.9, 0.9, 4, a => [0.0445 * cos(a), 0.0445 * sin(a)]), 0.0045, GLO, 0.002);
  }

  // ---- neck and thorax
  loft(BODY, [[0.05, 0.075, DRK], [0.085, 0.082], [0.092, 0.072], [0.108, 0.078], [0.115, 0.066], [0.15, 0.062]], 16, facing(0, 0.006, 0, V3(0, 0, 1)), { ink: 0.004, open: 0.6 });
  const chest = shell(0, 0, -0.015, 0.125, 0.12, 0.12);
  loft(BODY, arc(0, PI, 7, t => [t, 0, DRK]), 14, (a, t) => V3(0.118 * sin(t) * cos(a), 0.113 * sin(t) * sin(a), -0.015 + 0.113 * cos(t)), { open: 0.7, ink: 0.0045 });
  plate(BODY, chest, { b: -0.16, ha: 1.27, hb: 1.2, h: 0.006, p: 0.78, kind: YEL, n: 30, rows: [0, 0.25, 0.5, 0.7] });
  plate(BODY, chest, { b: 2.38, ha: 1.2, hb: 0.95, h: 0.006, p: 0.8, kind: ORG, n: 26, rows: [0, 0.3, 0.6], open: 0.85 });
  plate(BODY, chest, { b: -0.12, ha: 0.13, hb: 0.86, h: 0.0105, p: 0.5, kind: ORG, n: 14, taper: 0.25, rows: [0, 0.35, 0.65] });
  stroke(BODY, chest, arc(0.5, -0.1, 4, b => [-0.07, b]), 0.005, GLO, 0.0118);
  stroke(BODY, chest, arc(1.55, 2.9, 7, b => [0, b]), 0.0026, INK, 0.0072);
  for (const s of SIDES) {
    stroke(BODY, chest, arc(0.24, 1.14, 7, a => [s * a, -0.78 + 0.16 * a]), 0.0028, INK, 0.0075);
    stroke(BODY, chest, arc(0.62, 0.08, 5, b => [s * 0.36, b]), 0.0068, GLI, 0.0075);
    stroke(BODY, chest, [[s * 0.36, 0.0], [s * 0.36, -0.08]], 0.006, GLI, 0.0075);
    stroke(BODY, chest, [[s * 0.95, 0.55], [s * 1.02, 0.42], [s * 1.0, 0.3]], 0.004, SCF, 0.0075);
    rivet(BODY, facing(...chest(s * 0.75, 0.72, 0.005).toArray(), V3(s * 0.7, 0.5, 0.5)), 0.0065, 0.005);
  }
  loft(BODY, arc(0, PI, 4, t => [t, 0, TEA]), 10, (a, t) => V3(0.02 * sin(t) * cos(a), -0.121 + 0.011 * cos(t), 0.052 + 0.024 * sin(t) * sin(a)), { ink: 0.004 });

  // ---- lance: sleeve on the chest, then the sliding weapon
  loft(BODY, [[-0.07, 0.03, DRK], [-0.05, 0.05], [0.0, 0.052], [0.012, 0.047], [0.06, 0.046], [0.062, 0.03]], 14,
    facing(...LANCE_AT, V3(0, -sin(LANCE_PITCH), cos(LANCE_PITCH))), { open: 0.6, ink: 0.0045 });
  const along = (a, s, r) => V3(r * cos(a), r * sin(a), s);
  loft(LANCE, [[-0.05, 0, DRK], [-0.05, 0.03], [-0.02, 0.032, YEL], [0.0, 0.041], [0.085, 0.043], [0.087, 0.037, DRK], [0.095, 0.037, BRS], [0.097, 0.047], [0.106, 0.049],
    [0.108, 0.0445, ORG], [0.124, 0.0445], [0.126, 0.051, BRS], [0.136, 0.052], [0.142, 0.046], [0.185, 0.027], [0.204, 0.021],
    [0.207, 0.0245], [0.217, 0.0245], [0.221, 0.0158, NDL], [0.40, 0.0098], [0.56, 0.0042], [0.625, 0]], 12, along, { ink: 0.005 });
  const barrel = (r0, z0, r1, z1) => (a, z, h) => along(PI / 2 + a, z, lerp(r0, r1, (z - z0) / (z1 - z0)) + h);
  const needle = barrel(0.0158, 0.221, 0.0042, 0.56), cone = barrel(0.046, 0.142, 0.027, 0.185);
  stroke(LANCE, needle, arc(0.235, 0.50, 5, z => [0.35, z]), 0.0045, GLI, 0.0006);
  for (const a of [-0.9, 0.9, 2.4, -2.4]) stroke(LANCE, needle, arc(0.23, 0.46, 4, z => [a, z]), 0.0016, INK, 0.0006);
  stroke(LANCE, cone, arc(0.147, 0.182, 2, z => [0.4, z]), 0.008, GLI, 0.0012);
  stroke(LANCE, barrel(0.041, 0, 0.043, 0.085), arc(0.012, 0.075, 3, z => [0.45, z]), 0.007, GLI);

  // ---- abdomen
  loft(TAIL[0], [[-0.075, 0.042, DRK], [-0.058, 0.055], [-0.052, 0.047], [-0.036, 0.060], [-0.030, 0.052], [-0.010, 0.066], [0.004, 0.05]], 14, along, { ink: 0.004, open: 0.7 });
  const oval = (a, s, r) => V3(r * cos(a), 0.95 * r * sin(a), s);
  RINGS.forEach(([L, r0, rm, r1, kind], i) => {
    const bone = TAIL[i];
    loft(bone, [[-0.006, r0 * 0.7, DRK], [0, r0 - 0.004, kind], [0.006, r0], [L * 0.4, rm], [L * 0.76, r1], [L * 0.8, r1 - 0.006, DRK], [L * 1.06, r1 - 0.011], [L * 1.07, r1 * 0.4]], 18, oval);
    const skin = (a, z, h) => oval(a - PI / 2, z, (z < L * 0.4 ? lerp(r0, rm, z / (L * 0.4)) : lerp(rm, r1, (z / L - 0.4) / 0.36)) + h);
    const glint = kind === ORG ? GLO : GLI;
    if (i < 2) {
      // Broad orange saddle with cut black ticks across the back, as in the concept.
      plate(bone, skin, { b: L * 0.4, ha: i ? 0.98 : 0.72, hb: L * 0.29, h: 0.0055, p: 0.4, kind: ORG, n: 20, Ra: rm, Rb: 1, taper: i ? 0 : 0.15, rows: [0, 0.55] });
      for (const s of SIDES) for (const k of [0.34, 0.6]) stroke(bone, skin, arc(0.2, 0.52, 3, q => [s * (k * (i ? 1.2 : 0.85) + q * 0.18), L * q]), 0.0085, INK, 0.0068);
      stroke(bone, skin, arc(-0.16, 0.16, 4, a => [a, L * 0.24]), 0.007, GLO, 0.0068);
    } else {
      stroke(bone, skin, arc(-0.5, 0.35, 5, a => [a, L * 0.24]), 0.0075, glint);
      stroke(bone, skin, [[0.44, L * 0.24], [0.54, L * 0.24]], 0.006, glint);
    }
    for (const s of SIDES) {
      stroke(bone, skin, arc(1.5, 2.1, 4, a => [s * a, L * 0.25]), 0.0065, glint);
      stroke(bone, skin, arc(0.08, 0.72, 3, q => [s * 1.3, L * q]), 0.0024);
      if (i === 2) stroke(bone, skin, [[s * 0.85, L * 0.45], [s * 0.93, L * 0.55], [s * 0.88, L * 0.66]], 0.0055);
    }
  });
  loft(STING, [[-0.012, 0.032, DRK], [-0.002, 0.043, BRS], [0.007, 0.043], [0.024, 0.032], [0.026, 0.026, DRK], [0.031, 0.026, STL], [0.055, 0.018], [0.112, 0]], 12, along, { ink: 0.005 });
  stroke(STING, barrel(0.026, 0.031, 0.018, 0.055), [[2.8, 0.033], [2.8, 0.044], [2.8, 0.054]], 0.005, GLI, 0.0008);

  // ---- limbs
  SIDES.forEach((s, side) => LIMBS.forEach(({ len: [l0, l1] }, row) => {
    const [upper, fore, hand] = LIMB_BONES[row][side];
    const pin = (bone, y, x, r) => rivet(bone, facing(s * x, y, 0, V3(s, 0, 0)), r, 0.006);
    if (row < 2) {
      loft(upper, [[-0.022, 0, DRK], [-0.013, 0.019], [0.006, 0.022], [0.018, 0.015], [l0 - 0.022, 0.0125], [l0 - 0.012, 0.017], [l0 + 0.012, 0.015], [l0 + 0.016, 0]], 8, hang(), { ink: 0.0045 });
      pin(upper, -l0, 0.014, 0.009);
      loft(fore, [[0.004, 0.012, DRK], [0.014, 0.017, YEL], [0.024, 0.025], [0.056, 0.026], [l1 - 0.018, 0.018], [l1 - 0.015, 0.013, DRK], [l1 + 0.004, 0.012]], 9, hang(0.88, 1, 0.4), { ink: 0.005 });
      const arm = (a, y, h) => hang(0.88, 1, 0.4)(PI / 2 + a, y, lerp(0.025, 0.024, y / 0.06) + h);
      stroke(fore, arm, [[-0.25, 0.027], [-0.25, 0.043], [-0.25, 0.058]], 0.005, GLI);
      stroke(fore, arm, [[s * -0.95, 0.03], [s * -1.0, 0.045], [s * -0.95, 0.06]], 0.0024);
      loft(hand, [[-0.006, 0.012, DRK], [0, 0.019, ORG], [0.010, 0.023], [0.028, 0.022], [0.031, 0.015, DRK], [0.042, 0.011]], 8, hang(1, 0.82), { ink: 0.0045 });
      stroke(hand, (a, y, h) => hang(1, 0.82)(PI / 2 + a, y, 0.0225 + h), [[-0.5, 0.012], [0, 0.011], [0.4, 0.012]], 0.004, GLO);
      // Three dexterous claws and an opposed thumb.
      for (const [x, z, L, curl] of [[-0.013, 0.007, 0.048, 0.017], [0.001, 0.010, 0.053, 0.019], [0.014, 0.006, 0.046, 0.016], [-s * 0.015, -0.009, 0.036, -0.012]])
        loft(hand, [[0, 0.0062, DRK], [0.45, 0.0068], [0.62, 0.0052], [1, 0.0008]], 4,
          (a, q, r) => V3(x * (1 + 0.55 * q) + r * cos(a), -0.034 - L * q, z + curl * sin(q * 2.7) + r * sin(a)), { ink: 0.0032 });
    } else {
      // Rear pair: big orange shoulders, dark linkage, long yellow greaves and hooked spikes.
      loft(upper, [[-0.041, 0, ORG], [-0.034, 0.024], [-0.018, 0.038], [0.004, 0.042], [0.021, 0.035], [0.024, 0.027, DRK], [0.034, 0.024], [0.036, 0.017], [0.062, 0.015], [l0 - 0.018, 0.019], [l0 + 0.012, 0.017], [l0 + 0.016, 0]], 10, hang(), { ink: 0.0055 });
      const ball = (a, b, h) => shell(0, 0, 0, 0.0415, 0.0405, 0.0415)(a, b, h);
      stroke(upper, ball, arc(-0.35, 0.45, 3, b => [s * 0.35, b]), 0.008, GLO);
      stroke(upper, ball, arc(0.1, 1.3, 4, a => [s * a, -0.75]), 0.0024);
      pin(upper, -l0, 0.016, 0.0125);
      loft(fore, [[-0.004, 0.012, DRK], [0.008, 0.016], [0.026, 0.0135], [l1 - 0.018, 0.017], [l1 + 0.012, 0.017], [l1 + 0.016, 0]], 8, hang(), { ink: 0.0045 });
      const greave = hang(0.78, 1.05, 0.5);
      loft(hand, [[-0.018, 0.010, YEL], [-0.010, 0.022], [0.018, 0.0265], [0.060, 0.026], [0.104, 0.017], [0.107, 0.012, DRK], [0.118, 0.0145], [0.135, 0.012], [0.196, 0]], 9, greave, { ink: 0.005 });
      loft(hand, [[0.112, 0.007, DRK], [0.135, 0.007], [0.162, 0]], 5, (a, y, r) => V3(r * cos(a), -y, 0.5 * y * y + 0.012 + (y - 0.112) * 0.45 + r * sin(a)), { ink: 0.0032 });
      pin(hand, 0, 0.0185, 0.012);
      pin(hand, -0.062, 0.018, 0.006);
      const shin = (a, y, h) => greave(PI / 2 + a, y, 0.0262 + h);
      stroke(hand, shin, arc(0.004, 0.058, 3, y => [-0.3, y]), 0.0055, GLI);
      stroke(hand, shin, arc(0.02, 0.08, 3, y => [s * -1.05, y]), 0.0024, INK, 0.0008);
    }
  }));

  // ---- wing hinges and spars
  WINGS.forEach((w, k) => SIDES.forEach((s, side) => {
    const [x, y, z] = w.at, out = V3(s * 0.86, 0.36, 0.22);
    bolt(BODY, facing(s * x, y, z, out), w.bolt, 0.027, 0.9);
    const r = k ? 0.75 : 1;
    loft(WING_BONES[k][side][0], [[0, 0.0135, DRK], [0.10, 0.0105], [0.435, 0.0085], [0.44, 0.0125, BRS], [0.47, 0.0145], [0.53, 0.0125], [0.565, 0.007], [0.57, 0.006, DRK], [0.80, 0.0045], [0.96, 0.0012]].map(([q, R, c]) => [q, R * r, c]),
      6, (a, q, R) => V3(s * q * w.L, R * sin(a), leadEdge(w, q) + R * cos(a)), { ink: 0.0035 });
  }));
  return build();
}

function buildMembranes() {
  const position = [], uv = [], look = [], skinIndex = [], skinWeight = [], index = [];
  for (let g = TRAIL - 1; g >= 0; g--) WINGS.forEach((w, k) => SIDES.forEach((s, side) => {
    const nt = g ? 9 : 16, ns = g ? 1 : 3, start = position.length / 3;
    for (let i = 0; i <= nt; i++) for (let j = 0; j <= ns; j++) {
      const t = 0.03 + 0.97 * (1 - (1 - i / nt) ** 1.35), q = j / ns, c = chord(w, t);
      position.push(s * t * w.L, 0.1 * c * sin(PI * q), leadEdge(w, t) - c * q);
      uv.push(t, q); look.push(g, c, k);
      skinIndex.push(WING_BONES[k][side][g], 0, 0, 0); skinWeight.push(1, 0, 0, 0);
      if (i < nt && j < ns) { const a = start + i * (ns + 1) + j, b = a + ns + 1; index.push(a, b, b + 1, a, b + 1, a + 1); }
    }
  }));
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(position, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setAttribute('look', new THREE.Float32BufferAttribute(look, 3));
  g.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(skinIndex, 4));
  g.setAttribute('skinWeight', new THREE.Float32BufferAttribute(skinWeight, 4));
  return g.setIndex(index);
}

// ---------------------------------------------------------------- shading

const armourVertex = /* glsl */`
#include <skinning_pars_vertex>
uniform float swell;
uniform vec3 palette[${PALETTE.length}];
attribute vec3 hull, look;        // look: paint, ink width, openness
varying vec3 vN, vLocal, vBase, vShade, vLight;
varying vec2 vLook;
void main() {
  mat4 joint = bindMatrixInverse * getBoneMatrix(skinIndex.x);
  int k = int(look.x + 0.5) * 3;
  vBase = palette[k]; vShade = palette[k + 1]; vLight = palette[k + 2];
  vLook = vec2(look.x, look.z); vLocal = position;
  vec3 at = (joint * vec4(position, 1.0)).xyz + normalize(mat3(joint) * hull) * look.y * swell;
  vN = mat3(modelViewMatrix) * (mat3(joint) * normal);
  vec4 mv = modelViewMatrix * vec4(at, 1.0);
  mv.z -= 0.004 * swell;          // the hull sits just behind its paint
  gl_Position = projectionMatrix * mv;
}`;

const armourFragment = /* glsl */`
uniform float hit, charge;
uniform vec2 eye;                 // openness, glow
varying vec3 vN, vLocal, vBase, vShade, vLight;
varying vec2 vLook;
const vec3 KEY = vec3(-0.460, 0.740, 0.491);   // travels with the viewer: upper left, as drawn
float band(float e, float x) { float w = 0.010 + fwidth(x) * 0.75; return smoothstep(e - w, e + w, x); }
float blob(vec2 p, vec2 c, vec2 r) { return 1.0 - band(1.0, length((p - c) / r)); }
bool is(float k) { return abs(vLook.x - k) < 0.5; }

vec3 visor(vec3 n) {
  float edge = 1.0 - max(n.z, 0.0);
  vec3 c = mix(vec3(0.012, 0.022, 0.032), vec3(0.003, 0.005, 0.009), smoothstep(-0.55, 0.35, n.y));
  // Slate horizon low in the glass, a thin sky lip, two window lights.
  float low = blob(n.xy, vec2(0.02, -0.62), vec2(0.72, 0.36));
  c = mix(c, vec3(0.040, 0.068, 0.082), low * 0.75);
  float lip = band(-0.022, -abs(length(n.xy - vec2(0.03, -0.03)) - 0.80)) * band(0.1, n.y) * band(0.05, -n.x);
  c = mix(c, vec3(0.16, 0.22, 0.25), lip * 0.8);
  vec2 g = n.xy - vec2(-0.27, 0.45);
  g = vec2(g.x * 0.86 + g.y * 0.5, g.y * 0.86 - g.x * 0.5);
  c = mix(c, vec3(0.80, 0.90, 0.93), blob(g, vec2(0.0), vec2(0.17, 0.095)) * smoothstep(-0.13, 0.05, g.y + 0.05));
  c = mix(c, vec3(0.62, 0.74, 0.78), blob(n.xy, vec2(-0.48, 0.21), vec2(0.045, 0.06)));
  c = mix(c, vec3(0.20, 0.27, 0.30), blob(n.xy, vec2(0.40, 0.44), vec2(0.13, 0.055)) * 0.8);
  // Cyan lamps are painted on the glass.
  vec2 e = vec2(abs(vLocal.x) - 0.041, vLocal.y + 0.008);
  float lid = max(eye.x, 0.08), d = length(e / vec2(0.0115, 0.0185 * lid));
  c += vec3(0.0, 0.16, 0.19) * exp(-d * d * 0.32) * eye.y;
  vec3 lamp = mix(vec3(0.02, 0.60, 0.72), vec3(0.17, 0.93, 0.96), band(-0.80, -length((e - vec2(0.0, 0.002)) / vec2(0.0115, 0.0185 * lid))));
  c = mix(c, lamp * (0.25 + 0.75 * eye.y), 1.0 - band(1.0, d));
  return mix(c, vec3(0.004, 0.004, 0.007), band(0.80, edge));
}

void main() {
  vec3 n = normalize(vN), col;
  float edge = 1.0 - max(n.z, 0.0), open = vLook.y;
  if (is(5.0)) col = visor(n);
  else if (is(7.0) || is(8.0) || is(10.0) || is(11.0)) {
    // Pen and brush strokes: glints dim as their surface leaves the key.
    float lit = band(0.46, dot(n, KEY) * 0.5 + 0.5);
    col = vBase * ((is(8.0) || is(11.0)) ? mix(vec3(0.62, 0.40, 0.24), vec3(1.0), lit) : vec3(1.0));
  } else {
    float metal = (is(2.0) || is(4.0) || is(9.0)) ? 1.0 : 0.0, dark = is(3.0) ? 1.0 : 0.0;
    float d = dot(n, KEY) * 0.5 + 0.5 - (1.0 - open) * 0.26;

    // Four cel tones. The airbrushed breath within each keeps the enamel rich.
    col = vShade * vec3(0.58, 0.48, 0.60);
    col = mix(col, vShade, band(0.29, d));
    col = mix(col, mix(vShade, vBase, 0.56), band(0.445, d));
    col = mix(col, vBase, band(0.575, d));
    col = mix(col, mix(vBase, vLight, 0.82), band(0.835, d) * (1.0 - 0.55 * dark));
    col *= mix(0.86, 1.09, smoothstep(0.20, 0.98, d));
    col = mix(col, col * vec3(1.02, 0.78, 0.62), smoothstep(0.15, -0.75, n.y) * 0.5 * (1.0 - dark));

    // Machined horizon bands on brass and steel.
    float m = n.y * n.z * 2.0 + 0.24 * n.x * n.z;
    col = mix(col, vLight, metal * band(0.42, m) * (1.0 - band(0.74, m)) * 0.62 * open);
    col = mix(col, vShade * 0.62, metal * band(-0.34, m) * (1.0 - band(-0.04, m)) * 0.75);

    // Warm bounce in the turning shade, cool sky on the dark joints.
    float bounce = band(0.48, edge) * (1.0 - band(0.47, d)) * step(-0.75, n.y);
    col += mix(vBase * vec3(0.26, 0.17, 0.12), vec3(0.030, 0.034, 0.052), dark) * bounce;
    col += vec3(0.045, 0.040, 0.044) * dark * band(0.72, d) * open;

    // Painted window streak and bead.
    vec3 h = normalize(KEY + vec3(0.0, 0.0, 1.0));
    vec2 q = (n - h).xy;
    float r = length(q), gloss = mix(1.0, 0.35, dark) * open;
    float streak = band(-0.045, -abs(r - 0.30)) * band(0.70, dot(q, vec2(-0.55, 0.835)) / max(r, 1e-3));
    float bead = blob(q, vec2(0.0), vec2(0.115, 0.062));
    vec3 shine = is(1.0) ? vec3(1.0, 0.70, 0.46) : is(6.0) ? vec3(0.8, 1.0, 0.97) : vec3(1.0, 0.94, 0.70);
    col = mix(col, shine, max(streak * 0.80, bead * 0.92) * gloss);

    // The needle heats toward its point as the charge builds.
    if (is(9.0)) {
      float heat = charge * smoothstep(0.26, 0.60, vLocal.z);
      col = mix(col, mix(vec3(1.0, 0.24, 0.05), vec3(1.0, 0.84, 0.52), heat * heat), heat * 0.9);
    }
    col = mix(col, vShade * vec3(0.17, 0.12, 0.15), band(0.79, edge) * 0.78);   // coloured inner rim ink
  }
  gl_FragColor = vec4(mix(clamp(col, 0.0, 1.0), vec3(1.0, 0.94, 0.80), hit * 0.88), 1.0);
  #include <colorspace_fragment>
}`;

const inkFragment = /* glsl */`
uniform float hit;
varying vec3 vShade;
void main() {
  gl_FragColor = vec4(mix(vShade * 0.075 + vec3(0.010, 0.004, 0.004), vec3(0.75, 0.32, 0.10), hit * 0.7), 1.0);
  #include <colorspace_fragment>
}`;

const wingVertex = /* glsl */`
#include <skinning_pars_vertex>
attribute vec3 look;              // trail sample, chord in metres, fore or hind
varying vec3 vLook; varying vec2 vUv;
void main() {
  vUv = uv; vLook = look;
  gl_Position = projectionMatrix * modelViewMatrix * (bindMatrixInverse * getBoneMatrix(skinIndex.x) * vec4(position, 1.0));
}`;

const wingFragment = /* glsl */`
uniform float hit, buzz;
varying vec3 vLook; varying vec2 vUv;
vec2 seed(vec2 p) { return fract(sin(vec2(dot(p, vec2(127.1, 311.7)), dot(p, vec2(269.5, 183.3)))) * 43758.5453); }
float pen(float d, float w) { float f = fwidth(d) * 0.8 + 1e-5; return 1.0 - smoothstep(w - f, w + f, d); }
void main() {
  float t = vUv.x, s = vUv.y, c = vLook.y;
  // Coral at the root, honey glass in the middle, coral again round the tip.
  vec3 col = mix(vec3(0.89, 0.27, 0.085), vec3(0.96, 0.55, 0.17), smoothstep(0.05, 0.62, t + s * 0.18));
  col = mix(col, vec3(0.94, 0.36, 0.13), smoothstep(0.78, 1.0, t) * 0.75);
  float sheen = smoothstep(0.0, 0.012, 0.055 - abs(s - 0.62 + 0.42 * t));
  col = mix(col, vec3(1.0, 0.80, 0.42), sheen * 0.50);
  float alpha = 0.72 + 0.12 * sheen;
  if (vLook.x < 0.5) {
    // Cells: elongated toward the tip, gathering into three long root veins.
    vec2 q = vec2(t * mix(7.2, 5.2, vLook.z), s * 2.7 + 0.35), cell = floor(q), f = fract(q);
    float a = 9.0, b = 9.0;
    for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) {
      vec2 o = vec2(float(x), float(y));
      float d = length(o + 0.18 + 0.64 * seed(cell + o + vLook.z * 17.0) - f);
      if (d < a) { b = a; a = d; } else b = min(b, d);
    }
    float cells = pen(b - a, 0.042) * smoothstep(0.24, 0.34, t);
    float roots = pen(abs(fract(s * 3.0 + 0.30 * t) - 0.5), 0.050) * (1.0 - smoothstep(0.30, 0.42, t));
    float rim = pen(min(1.0 - s, s) * c, 0.0026);
    col = mix(col, vec3(0.55, 0.135, 0.035), max(cells * 0.82, roots * 0.8));
    col = mix(col, vec3(0.27, 0.055, 0.020), rim);
    alpha = mix(alpha, 0.95, max(max(cells, roots) * 0.8, rim));
  } else alpha *= buzz * 0.30 / vLook.x;
  gl_FragColor = vec4(mix(col, vec3(1.0, 0.92, 0.76), hit * 0.8), alpha);
  #include <colorspace_fragment>
}`;

// ---------------------------------------------------------------- creature

let armour, membranes;

export function createModel() {
  armour ??= buildArmour();
  membranes ??= buildMembranes();

  const root = new THREE.Group();
  root.name = 'needle';
  const bones = [];
  for (const { parent, x, y, z, order } of RIG) {
    const b = new THREE.Bone();
    b.position.set(x, y, z);
    b.rotation.order = order;
    (parent < 0 ? root : bones[parent]).add(b);
    bones.push(b);
  }

  const uniforms = {
    hit: { value: 0 }, charge: { value: 0 }, buzz: { value: 1 },
    eye: { value: new THREE.Vector2(1, 1) }, palette: { value: PALETTE },
  };
  const material = (vertexShader, fragmentShader, swell, options = {}) => new THREE.ShaderMaterial({
    vertexShader, fragmentShader, toneMapped: false, ...options, uniforms: { ...uniforms, swell: { value: swell } },
  });
  const skeleton = new THREE.Skeleton(bones, bones.map(() => new THREE.Matrix4()));
  [
    [armour.fill, material(armourVertex, armourFragment, 0)],
    [armour.ink, material(armourVertex, inkFragment, 1, { side: THREE.BackSide })],
    [membranes, material(wingVertex, wingFragment, 0, { side: THREE.DoubleSide, transparent: true, depthWrite: false, forceSinglePass: true })],
  ].forEach(([geometry, mat], i) => {
    const mesh = new THREE.SkinnedMesh(geometry, mat);
    mesh.name = ['needle-armour', 'needle-ink', 'needle-wings'][i];
    mesh.frustumCulled = false;
    mesh.renderOrder = i + 1;
    mesh.bind(skeleton, new THREE.Matrix4());
    root.add(mesh);
  });

  const body = bones[BODY], head = bones[HEAD], lance = bones[LANCE], sting = bones[STING];
  const tail = TAIL.map(i => bones[i]);
  const limbs = LIMB_BONES.map(pair => pair.map(chain => chain.map(i => bones[i])));
  const wings = WING_BONES.map(pair => pair.map(trail => trail.map(i => bones[i])));
  const update = createNeedleMotion({
    body, head, lance, tail, sting, limbs, wings, uniforms,
    sleevePitch: LANCE_PITCH, limbPoses: LIMBS, wingPoses: WINGS,
  });

  update();
  return { root, update };
}

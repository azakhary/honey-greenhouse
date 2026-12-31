import * as THREE from 'three';
import { bindShear } from './motion/shear.js';

// Shear, the orchid mantis. One rigidly skinned geometry drawn twice: painted fill + ink hull = 2 draws.
// Metres, +Y up, +Z forward, ground y = 0. Body, head and arms are sculpted in the rest pose in model space
// (a bone with zero rotation is the concept pose); leg segments are sculpted along +Y of their own bone.

const { PI, sin, cos, abs, exp, max } = Math;
const TAU = PI * 2;
const V3 = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
const { clamp, lerp } = THREE.MathUtils;
const ease = x => { x = clamp(x, 0, 1); return x * x * (3 - 2 * x); };
const bump = (x, at, width) => exp(-(((x - at) / width) ** 2));
const X = V3(1, 0, 0), Y = V3(0, 1, 0), Z = V3(0, 0, 1);

// ---------------------------------------------------------------- palette: lit colour, drawn shade

const lin = hex => new THREE.Color(hex).toArray();
const tone = (base, shade) => ({ b: lin(base), s: lin(shade) });
const blend = (p, q, t) => ({ b: p.b.map((x, i) => lerp(x, q.b[i], t)), s: p.s.map((x, i) => lerp(x, q.s[i], t)) });
const BLUSH = tone('#f8dcdc', '#d99fb5'), PINK = tone('#e8669f', '#b23c82'), ROSE = tone('#f5839f', '#c84d80');
const ORCHID = tone('#b566b8', '#7b3f92'), PURPLE = tone('#7f5db6', '#4f3786'), LILAC = tone('#c983d2', '#9150ac');
const DARK = tone('#58464f', '#2d222e'), GOLD = tone('#d3a54a', '#7c5024'), STEEL = tone('#e4e8ee', '#969db2');
const GLASS = tone('#0a1016', '#05080c'), LINE = tone('#3a1532', '#2a0f26'), SLOT = tone('#4c2f18', '#33200f');

const ENAMEL = 0, METAL = 1, BLADE = 2, VISOR = 3, WING = 4, RUBBER = 5, CHEST_ART = 6, PELVIS_ART = 7, HELMET_ART = 8;

// ---------------------------------------------------------------- skeleton

const SIDES = [1, -1];
const BODY = 0, CHEST = 1, HEAD = 2, TAIL = 3, FEELER = 4, WINGS = 6, PAD = 8, UPPER = 10, FORE = 12, SCYTHE = 14, LEGS = 16;
const at = (s, p) => V3(s * p[0], p[1], p[2]);
const SHOULDER = [0.152, 0.785, -0.005], ELBOW = [0.207, 0.578, -0.02], HINGE = [0.195, 0.735, 0.225];
const FEELER_ROOT = [0.036, 1.052, 0.098], WING_ROOT = [0.03, 0.55, -0.075];
const ORIGIN = [V3(0, 0.42, 0), V3(0, 0.6, 0), V3(0, 0.875, -0.005), V3(0, 0.47, -0.09)];
[FEELER_ROOT, WING_ROOT, SHOULDER, SHOULDER, ELBOW, HINGE].forEach(p => SIDES.forEach(s => ORIGIN.push(at(s, p))));
for (let i = 0; i < 16; i++) ORIGIN.push(V3());

const COXA = 0.136, FEMUR = 0.185, TIBIA = 0.345;
const LEG_ROWS = [                                   // hip socket, first joint, ankle
  [[0.082, 0.43, 0.05], [0.165, 0.345, 0.12], [0.345, 0.057, 0.3]],
  [[0.086, 0.425, -0.085], [0.17, 0.345, -0.14], [0.335, 0.057, -0.305]],
];

// ---------------------------------------------------------------- sculpting

/** One closed cross section: a ellipse radii along axes A and B; warp(angle, [a, b]) redraws it. */
function ring(c, A, B, a, b, n, turn = 0, warp) {
  return Array.from({ length: n }, (_, i) => {
    const t = TAU * (i + turn) / n;
    let q = [sin(t) * a, cos(t) * b];
    if (warp) q = warp(t, q);
    return c.clone().addScaledVector(A, q[0]).addScaledVector(B, q[1]);
  });
}

/** rows: [y, half width, half depth, z, x] */
const column = (rows, n, turn = 0, warp) => rows.map(([y, a, b, z = 0, x = 0]) =>
  ring(V3(x, y, z), X, Z, a, b, n, turn, warp && ((t, q) => warp(t, q, y))));

/** rows: [t, half width, half height, lift] between two points in space. */
function between(p, q, rows, n, turn = 0) {
  const d = q.clone().sub(p), t = d.clone().normalize();
  const A = X.clone().addScaledVector(t, -t.x).normalize(), B = V3().crossVectors(t, A);
  if (B.y < 0) B.negate();
  return rows.map(([k, a, b, lift = 0]) => ring(p.clone().addScaledVector(d, k).addScaledVector(B, lift), A, B, a, b, n, turn));
}

function tube(curve, from, to, radius, steps, n) {
  return Array.from({ length: steps + 1 }, (_, i) => {
    const k = i / steps, t = lerp(from, to, k), d = curve.getTangent(t);
    const A = X.clone().addScaledVector(d, -d.x).normalize(), r = radius(k);
    return ring(curve.getPoint(t), A, V3().crossVectors(d, A), r, r, n);
  });
}

const ball = (c, rx, ry, rz, n = 10, m = 6) => Array.from({ length: m + 1 }, (_, j) => {
  const v = lerp(0.2, PI - 0.2, j / m);
  return ring(V3(c.x, c.y + ry * cos(v), c.z), X, Z, rx * sin(v), rz * sin(v), n);
});

function sculptor() {
  const data = { position: [], normal: [], paint: [], shade: [], look: [], uv: [], skinIndex: [], skinWeight: [] };
  const fill = [], hull = [];

  function add(bone, rings, opt = {}) {
    const { paint = PINK, kind = ENAMEL, gloss = 0.8, ink = 0.0075, facet = 0, open = 1, loop = false, uv } = opt;
    const start = data.position.length / 3, m = rings.length, n = rings[0].length;
    const points = rings.flat(), tris = [];
    const centre = list => list.reduce((sum, p) => sum.add(p), V3()).divideScalar(list.length);
    for (let j = 0; j < (loop ? m : m - 1); j++) for (let i = 0; i < n; i++) {
      const k = (i + 1) % n, next = ((j + 1) % m) * n;
      tris.push([j * n + i, j * n + k, next + k], [j * n + i, next + k, next + i]);
    }
    if (!loop) {
      points.push(centre(rings[0]), centre(rings[m - 1]));
      for (let i = 0; i < n; i++) {
        const k = (i + 1) % n, last = (m - 1) * n;
        tris.push([m * n, k, i], [m * n + 1, last + i, last + k]);
      }
    }
    // Joined normals keep the ink hull whole; flat planes are recovered in the fragment shader.
    const mid = centre(points), normals = points.map(() => V3());
    let volume = 0;
    for (const [a, b, c] of tris) {
      const face = points[b].clone().sub(points[a]).cross(points[c].clone().sub(points[a]));
      volume += face.dot(points[a].clone().sub(mid));
      normals[a].add(face); normals[b].add(face); normals[c].add(face);
    }
    const out = volume < 0 ? -1 : 1, o = ORIGIN[bone];
    points.forEach((p, index) => {
      const capped = index >= m * n;
      const j = capped ? (index === m * n ? 0 : m - 1) : Math.floor(index / n), i = capped ? 0 : index % n;
      const normal = normals[index].multiplyScalar(out);
      if (normal.lengthSq() < 1e-18) normal.copy(p).sub(mid);
      normal.normalize();
      const colour = typeof paint === 'function' ? paint(j, i, p) : paint;
      data.position.push(p.x - o.x, p.y - o.y, p.z - o.z);
      data.normal.push(normal.x, normal.y, normal.z);
      data.paint.push(...colour.b);
      data.shade.push(...colour.s, typeof open === 'function' ? open(p) : open);
      data.look.push(kind, gloss, ink, facet);
      data.uv.push(...(uv ? uv(j, i) : [0, 0]));
      data.skinIndex.push(bone, 0, 0, 0);
      data.skinWeight.push(1, 0, 0, 0);
    });
    for (const [a, b, c] of tris) {
      const face = out > 0 ? [start + a, start + b, start + c] : [start + a, start + c, start + b];
      fill.push(...face);
      if (ink > 0) hull.push(...face);
    }
  }

  /** Slotted brass pivot: chamfered drum with a screw slot on each exposed end. */
  function pivot(bone, c, axis, r, h, { n = 10, angle = 0.7, ends = [1, -1], paint = GOLD, slot = SLOT, ink = 0.006 } = {}) {
    const A = V3().crossVectors(axis, abs(axis.y) < 0.8 ? Y : Z).normalize(), B = V3().crossVectors(axis, A);
    const face = (k, a) => ring(c.clone().addScaledVector(axis, k * h), A, B, a, a, n);
    add(bone, [face(-1, r * 0.76), face(-0.72, r), face(0.72, r), face(1, r * 0.76)],
      { paint, kind: paint === GOLD ? METAL : ENAMEL, facet: 0.75, ink });
    if (!slot) return;
    const P = A.clone().multiplyScalar(cos(angle)).addScaledVector(B, sin(angle)), Q = V3().crossVectors(axis, P);
    ends.forEach(e => add(bone, [0.8, 1.1].map(k => {
      const q = c.clone().addScaledVector(axis, e * k * h);
      return [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([x, y]) =>
        q.clone().addScaledVector(P, x * r * 0.6).addScaledVector(Q, y * r * 0.15));
    }), { paint: slot, kind: slot === GOLD ? METAL : ENAMEL, gloss: 0, facet: 1, ink: 0 }));
  }

  function build() {
    const size = { uv: 2, shade: 4, look: 4, skinIndex: 4, skinWeight: 4 };
    const body = new THREE.BufferGeometry(), ink = new THREE.BufferGeometry();
    for (const [name, values] of Object.entries(data)) {
      const Type = name === 'skinIndex' ? THREE.Uint16BufferAttribute : THREE.Float32BufferAttribute;
      const attribute = new Type(values, size[name] ?? 3);
      body.setAttribute(name, attribute);
      ink.setAttribute(name, attribute);
    }
    body.setIndex(fill);
    ink.setIndex(hull);
    return { body, ink };
  }
  return { add, pivot, build };
}

function sculptTorso({ add, pivot }) {
  // Cuirass: two bust planes meeting on a centre ridge, drawn in hard to the waist.
  const bust = (t, [a, b], y) => {
    const side = abs(Math.atan2(sin(t), cos(t)));
    const swell = 0.017 * bump(side, 0.62, 0.36) * bump(y, 0.738, 0.036);
    return [a * (1 + 0.06 * bump(side, 0.75, 0.3)), b + swell + 0.004 * bump(side, 0, 0.2)];
  };
  add(CHEST, column([
    [0.622, 0.046, 0.04], [0.632, 0.06, 0.05, 0.002], [0.665, 0.074, 0.06, 0.004], [0.695, 0.091, 0.07, 0.009],
    [0.717, 0.105, 0.079, 0.013], [0.745, 0.113, 0.082, 0.013], [0.775, 0.111, 0.069, 0.007],
    [0.805, 0.092, 0.055, 0], [0.832, 0.05, 0.04, -0.006],
  ], 18, 0, bust), {
    paint: BLUSH, kind: CHEST_ART, facet: 0.6, gloss: 0.6,
    open: p => 1 - 0.55 * bump(p.y, 0.622, 0.018) - 0.45 * ease((p.y - 0.775) / 0.05),
  });
  // Lower ribs overlap the pelvis, so the waist can bend without opening.
  add(CHEST, column([[0.66, 0.045, 0.038], [0.64, 0.053, 0.046], [0.6, 0.062, 0.054], [0.577, 0.071, 0.063], [0.57, 0.055, 0.047]], 14),
    { paint: BLUSH, facet: 0.55, gloss: 0.5, open: p => 1 - 0.7 * ease((p.y - 0.595) / 0.04) });

  // Standing collar: a V in front, tall behind the neck.
  add(CHEST, Array.from({ length: 28 }, (_, i) => {
    const t = TAU * i / 28, f = (1 + cos(t)) / 2, back = (1 - f) ** 1.4;
    const point = (rx, rz, y) => V3(rx * sin(t), y, rz * cos(t) - 0.006);
    const hem = 0.803 - 0.053 * f ** 6;
    return [
      point(0.102, 0.063 + 0.047 * f * f, hem), point(0.106, 0.067 + 0.049 * f * f, hem + 0.009),
      point(0.06, 0.06, 0.838 + 0.062 * back - 0.02 * f ** 6), point(0.05, 0.05, 0.84 + 0.06 * back - 0.022 * f ** 6),
      point(0.04, 0.04, 0.808),
    ];
  }), { paint: (j, i) => (i > 2 ? ORCHID : PINK), loop: true, facet: 0.45 });
  add(CHEST, column([[0.79, 0.032, 0.032], [0.82, 0.03, 0.03, -0.004], [0.86, 0.028, 0.028, -0.006], [0.91, 0.031, 0.031, -0.006]], 10),
    { paint: DARK, kind: RUBBER, gloss: 0.3, open: 0.75, ink: 0.005 });
  // Dorsal keel.
  add(CHEST, [[0.8, 0.012, 0.006, -0.062], [0.78, 0.034, 0.016, -0.063], [0.73, 0.03, 0.018, -0.07], [0.67, 0.016, 0.013, -0.062], [0.635, 0.004, 0.004, -0.053]]
    .map(([y, a, b, z]) => ring(V3(0, y, z), X, Z, a, b, 6)), { facet: 0.9 });
  pivot(CHEST, V3(0, 0.752, -0.085), Z, 0.011, 0.005, { n: 8, ink: 0.004, ends: [-1] });

  // Pelvis: the pale prow of the insect body.
  add(BODY, column([
    [0.614, 0.034, 0.03], [0.6, 0.048, 0.042], [0.565, 0.058, 0.053], [0.525, 0.075, 0.074, -0.004], [0.475, 0.09, 0.098, -0.014],
    [0.425, 0.093, 0.112, -0.026], [0.375, 0.077, 0.102, -0.036], [0.34, 0.048, 0.07, -0.043], [0.325, 0.02, 0.03, -0.045],
  ], 16, 0, (t, [a, b]) => [a, b + 0.012 * bump(Math.atan2(sin(t), cos(t)), 0, 0.35)]), {
    paint: BLUSH, kind: PELVIS_ART, facet: 0.35, gloss: 0.6, open: p => 1 - 0.6 * ease((p.y - 0.545) / 0.04) - 0.35 * ease((0.39 - p.y) / 0.05),
  });
  SIDES.forEach(s => {
    LEG_ROWS.forEach(([hip]) => {
      add(BODY, ball(at(s, hip), 0.043, 0.045, 0.043, 12, 7), { paint: DARK, kind: RUBBER, gloss: 0.5 });
    });
    add(CHEST, ball(V3(s * 0.076, 0.784, 0.062), 0.0085, 0.0085, 0.007, 7, 4), { paint: GOLD, kind: METAL, ink: 0.004 });
  });
}

function sculptTail({ add }) {
  // Six telescoping plates; a narrow dark step between them is the drawn segment line.
  const spine = new THREE.CatmullRomCurve3([V3(0, 0.46, -0.07), V3(0, 0.435, -0.19), V3(0, 0.405, -0.3), V3(0, 0.372, -0.44), V3(0, 0.34, -0.6)]);
  const size = t => sin(PI * clamp(0.13 + 0.87 * t, 0, 1) ** 0.86) ** 0.85;
  const rings = [], paints = [], plates = 7;
  for (let k = 0; k < plates; k++) [[0, 0.94, 0], [0.09, 0.98, 1], [0.94, 1.045, 1]].forEach(([f, grow, clean]) => {
    const t = (k + f) / plates, c = spine.getPoint(t), r = max(size(t), 0.03) * grow;
    rings.push(ring(c, X, Y, 0.122 * r, 0.108 * r, 16));
    paints.push(clean ? blend(BLUSH, PINK, ease((t - 0.45) / 0.5)) : LINE);
  });
  rings.push(ring(spine.getPoint(1), X, Y, 0.003, 0.003, 16));
  paints.push(PINK);
  add(TAIL, rings, {
    paint: (j, i, p) => (paints[j] === LINE ? LINE : blend(paints[j], ORCHID, 0.3 * ease((p.y - 0.42) / 0.07))),
    gloss: 0.45, open: p => 1 - 0.5 * ease((p.y - 0.44) / 0.06) * ease((-p.z - 0.05) / 0.1),
  });

  // Folded petal wings: roofed over the tail, crossing slightly along the back.
  const height = new THREE.CatmullRomCurve3([V3(0, 0.55, 0), V3(0.35, 0.549, 0), V3(0.65, 0.482, 0), V3(1, 0.35, 0)]);
  const across = [-1, -0.55, 0, 0.55, 1, 0.55, 0, -0.55], steps = 15;
  SIDES.forEach((s, n) => add(WINGS + n, Array.from({ length: steps + 1 }, (_, j) => {
    const t = j / steps, width = 0.09 * max(sin(PI * (0.06 + 0.94 * t) ** 0.72), 0) ** 0.72 + 0.0015;
    const centre = 0.036 + 0.058 * t ** 0.8, y = height.getPoint(t).y + (n ? 0 : 0.007);
    return across.map((u, i) => {
      const x = centre + u * width, thick = (1 - u * u) * 0.0045 * (i < 5 ? 1 : -1);
      return V3(s * x, y - 2.5 * x * x + thick + 0.004 * bump(u, 0, 0.3) * sin(PI * t), -0.075 - 0.585 * t - 0.02 * (1 - u * u) * t);
    });
  }), {
    kind: WING, ink: 0.0065, uv: (j, i) => [across[i], j / steps],
    paint: (j, i) => blend(PINK, LILAC, clamp(ease((j / steps - 0.15) / 0.75) * 0.85 + 0.2 * across[i], 0, 1)),
  }));
}

function sculptHead({ add, pivot }) {
  // rows along z: [z, half width, up, down]. The lower half pinches to a pointed chin.
  const mask = (rows, cy, pinch, n) => rows.map(([z, a, up, down]) => {
    const points = ring(V3(0, cy, z), X, Y, 1, 1, n);
    return points.map(p => {
      const c = p.y - cy, low = max(-c, 0);
      return V3(p.x * a * (1 - pinch * low ** 1.5) * (1 + 0.16 * low * (1 - low)), cy + c * (c > 0 ? up : down), z + 0.012 * c - 0.012 * low * low);
    });
  });
  add(HEAD, mask([
    [0.05, 0.084, 0.095, 0.092], [0.056, 0.094, 0.106, 0.1], [0.046, 0.1, 0.114, 0.104], [0.012, 0.106, 0.121, 0.101],
    [-0.032, 0.107, 0.122, 0.09], [-0.072, 0.095, 0.109, 0.076], [-0.104, 0.068, 0.08, 0.056], [-0.121, 0.033, 0.04, 0.028],
  ], 0.985, 0.34, 24), { paint: j => (j === 0 ? ORCHID : BLUSH), kind: HELMET_ART, open: p => 1 - 0.6 * ease((0.925 - p.y) / 0.04) });
  add(HEAD, mask([
    [0.01, 0.088, 0.1, 0.095], [0.05, 0.09, 0.103, 0.112], [0.078, 0.082, 0.094, 0.116], [0.1, 0.065, 0.076, 0.104],
    [0.116, 0.042, 0.05, 0.076], [0.1245, 0.016, 0.02, 0.032],
  ], 0.98, 0.62, 24), { paint: GLASS, kind: VISOR, ink: 0.006 });

  SIDES.forEach((s, n) => {
    const out = V3(s, 0, 0);
    pivot(HEAD, V3(s * 0.106, 0.97, -0.012), out, 0.039, 0.014, { n: 16, paint: PINK, slot: null });
    pivot(HEAD, V3(s * 0.117, 0.97, -0.012), out, 0.027, 0.01, { n: 14, paint: ROSE, slot: GOLD, angle: s * 0.55, ends: [1], ink: 0.004 });

    // Antenna: arrow-tipped brass socket on the brow, pink cane, brass collar and whip.
    const curve = new THREE.CatmullRomCurve3([[0.036, 1.052, 0.098], [0.043, 1.112, 0.09], [0.058, 1.2, 0.068], [0.088, 1.283, 0.014], [0.132, 1.334, -0.075]].map(p => at(s, p)));
    add(FEELER + n, tube(curve, 0, 0.09, k => 0.003 + 0.0125 * sin(PI * k ** 0.8), 5, 7), { paint: GOLD, kind: METAL, ink: 0.005, facet: 0.3 });
    add(FEELER + n, tube(curve, 0.075, 0.23, k => 0.0085 + 0.004 * (k > 0.75 ? 1 : k * 0.5), 4, 7), { paint: GOLD, kind: METAL, ink: 0.005, facet: 0.3 });
    add(FEELER + n, tube(curve, 0.22, 0.7, k => 0.0075 - 0.002 * k, 9, 6), { paint: j => blend(PINK, ROSE, j / 9), ink: 0.005 });
    add(FEELER + n, tube(curve, 0.44, 0.465, () => 0.0095, 1, 7), { paint: GOLD, kind: METAL, ink: 0.004 });
    add(FEELER + n, tube(curve, 0.68, 1, k => 0.0068 * (1 - k) + 0.0008, 7, 6), { paint: GOLD, kind: METAL, ink: 0.0045 });
  });
}

function sculptArms({ add, pivot }) {
  // Scythe outline in the (z, y) plane, measured from the hinge: outer spine and inner cutting edge.
  const line = list => new THREE.CatmullRomCurve3(list.map(([z, y]) => V3(0, y, z)));
  const outer = line([[-0.012, 0.03], [0.045, 0.047], [0.108, 0.01], [0.155, -0.085], [0.174, -0.2], [0.164, -0.315], [0.122, -0.44]]);
  const inner = line([[-0.004, -0.03], [0.038, -0.036], [0.07, -0.078], [0.091, -0.158], [0.108, -0.245], [0.117, -0.34], [0.122, -0.44]]);

  SIDES.forEach((s, n) => {
    const S = at(s, SHOULDER), E = at(s, ELBOW), H = at(s, HINGE), out = V3(s, 0, 0);

    // Shoulder: petal pauldron with a rolled lip over a dark ball.
    const petal = (t, [a, b]) => [a * (1 + 0.1 * max(s * sin(t), 0)), b];
    add(PAD + n, column([
      [0.873, 0.018, 0.02, 0, 0.128], [0.864, 0.042, 0.045, 0, 0.134], [0.842, 0.062, 0.066, 0, 0.145], [0.808, 0.073, 0.077, 0, 0.157],
      [0.776, 0.077, 0.081, 0, 0.166], [0.772, 0.076, 0.08, 0, 0.167], [0.766, 0.083, 0.087, 0, 0.169], [0.748, 0.082, 0.086, 0, 0.173], [0.752, 0.06, 0.064, 0, 0.168],
    ].map(r => [...r.slice(0, 4), s * r[4]]), 16, 0, petal),
      { paint: j => (j === 5 ? LINE : j === 8 ? DARK : j > 5 ? ROSE : PINK), gloss: 1 });
    add(PAD + n, ball(V3(s * 0.152, 0.79, 0.083), 0.009, 0.009, 0.007, 7, 4), { paint: GOLD, kind: METAL, ink: 0.004 });
    add(UPPER + n, ball(S, 0.041, 0.043, 0.041, 10, 6), { paint: DARK, kind: RUBBER, gloss: 0.3, open: 0.6 });
    add(UPPER + n, between(S, E, [
      [0.16, 0.024, 0.024], [0.23, 0.035, 0.036], [0.48, 0.037, 0.038], [0.535, 0.032, 0.033], [0.55, 0.029, 0.03], [0.565, 0.033, 0.034], [0.84, 0.029, 0.031], [0.95, 0.02, 0.022],
    ], 8, 0.5), { paint: j => (j === 4 ? LINE : PURPLE), facet: 0.9, gloss: 0.6, open: p => 1 - 0.6 * ease((p.y - 0.7) / 0.05) });
    pivot(UPPER + n, E, out, 0.028, 0.037, { angle: s * 0.9 });

    // Raptorial forearm: heavy at the elbow, lean at the hinge, with a row of thorns beneath.
    const reach = H.clone().sub(E);
    add(FORE + n, between(E, H, [
      [-0.06, 0.016, 0.018, 0.004], [0.0, 0.029, 0.037, 0], [0.13, 0.036, 0.055, -0.005], [0.3, 0.038, 0.06, -0.008], [0.48, 0.034, 0.05, -0.002],
      [0.66, 0.027, 0.037, 0.005], [0.84, 0.024, 0.032, 0.005], [0.97, 0.023, 0.034, 0], [1.03, 0.014, 0.02, 0],
    ], 8, 0), { paint: j => blend(PINK, ROSE, j / 8), facet: 0.6, gloss: 0.9 });
    const u = reach.clone().normalize(), down = V3().crossVectors(u, X).normalize();
    if (down.y > 0) down.negate();
    [[0.16, 0.05, 1], [0.29, 0.056, -1], [0.41, 0.05, 1], [0.53, 0.042, -1], [0.64, 0.034, 1]].forEach(([k, drop, flip]) => {
      const root = E.clone().addScaledVector(reach, k).addScaledVector(down, drop * 0.72).addScaledVector(X, flip * 0.009);
      const tip = E.clone().addScaledVector(reach, k + 0.1).addScaledVector(down, drop + 0.036).addScaledVector(X, flip * 0.014);
      add(FORE + n, [ring(root, X, u, 0.012, 0.018, 5), ring(tip, X, u, 0.0015, 0.0015, 5)], { paint: j => (j ? ORCHID : PINK), facet: 0.8, ink: 0.0055 });
    });
    // Brass almond let into the outer plate.
    const inlay = E.clone().addScaledVector(reach, 0.3).addScaledVector(X, s * 0.034);
    add(FORE + n, [[-0.9, 0.7], [0.5, 1], [1, 0.6]].map(([lift, k]) => Array.from({ length: 10 }, (_, i) => {
      const a = TAU * i / 10;
      return inlay.clone().addScaledVector(X, s * 0.007 * lift).addScaledVector(u, 0.042 * k * cos(a)).addScaledVector(down, 0.0165 * k * sin(a) * abs(sin(a)) ** 0.4);
    })), { paint: GOLD, kind: METAL, ink: 0.004, facet: 0.4 });
    pivot(FORE + n, H, out, 0.034, 0.031, { n: 12, angle: s * 0.6 });

    // Scythe: enamel spine, then a thinner steel edge with three broken notches.
    const station = (t, w, x) => {
      const p = outer.getPoint(t).lerp(inner.getPoint(t), w).add(H);
      p.x += x;
      return p;
    };
    const rings = Array.from({ length: 17 }, (_, j) => {
      const t = j / 16, thick = 0.018 * (1 - t ** 2.2) + 0.0012;
      return [station(t, 0, 0), station(t, 0.2, thick * 0.8), station(t, 0.46, thick), station(t, 0.69, thick * 0.55),
        station(t, 0.69, -thick * 0.55), station(t, 0.46, -thick), station(t, 0.2, -thick * 0.8)];
    });
    add(SCYTHE + n, rings, { paint: (j, i) => blend(i === 0 ? ORCHID : i === 3 || i === 4 ? ROSE : PINK, ORCHID, 0.25 * ease(j / 16)), facet: 0.7, gloss: 0.9 });
    const cuts = 30;
    add(SCYTHE + n, Array.from({ length: cuts + 1 }, (_, j) => {
      const t = 0.17 + 0.8 * j / cuts, thick = 0.0085 * (1 - t ** 2) + 0.0008;
      const nick = [[0.33, 0.055], [0.5, 0.05], [0.67, 0.045]].reduce((sum, [c, w]) => { const d = (t - c) / w; return d > 0 && d < 1 ? sum + (1 - d) : sum; }, 0);
      const edge = 1.09 * ease(j / 3) + 0.6 * (1 - ease(j / 3)) - 0.26 * nick;
      return [station(t, 0.5, thick), station(t, 0.78, thick * 0.9), station(t, edge, 0), station(t, 0.78, -thick * 0.9), station(t, 0.5, -thick)];
    }), { paint: STEEL, kind: BLADE, facet: 0.7, ink: 0.0055, uv: (j, i) => [i === 2 ? 1 : 0, j / cuts] });
    add(SCYTHE + n, ball(station(0.31, 0.38, s * 0.017), 0.004, 0.0075, 0.0075, 7, 4), { paint: GOLD, kind: METAL, ink: 0.0035 });
  });
}

function sculptLegs({ add, pivot }) {
  // In every leg bone +Y runs toward the foot and +Z faces outward (coxa, tibia) or up (femur, foot).
  for (let leg = 0; leg < 4; leg++) {
    const b = LEGS + leg * 4;
    add(b, column([[0.022, 0.024, 0.024], [0.04, 0.034, 0.033], [0.085, 0.032, 0.031], [0.118, 0.024, 0.025], [COXA, 0.015, 0.016]], 7),
      { paint: PURPLE, facet: 0.9, gloss: 0.6 });
    pivot(b, V3(0, COXA, 0), X, 0.024, 0.029, { angle: 0.4 });
    add(b + 1, column([[0.004, 0.017, 0.018], [0.03, 0.026, 0.028], [0.09, 0.028, 0.03], [0.1, 0.0245, 0.026], [0.106, 0.027, 0.029], [0.155, 0.021, 0.023], [FEMUR, 0.015, 0.016]], 7),
      { paint: j => (j === 3 ? LINE : PURPLE), facet: 0.9, gloss: 0.6 });

    // Shin: pink greave cooling to orchid, flared cuff, violet ankle.
    add(b + 2, column([
      [-0.034, 0.012, 0.01, 0.01], [-0.012, 0.025, 0.021, 0.008], [0.035, 0.032, 0.029, 0.004], [0.095, 0.035, 0.032, 0.002], [0.16, 0.028, 0.026],
      [0.235, 0.0205, 0.02], [0.268, 0.02, 0.0195], [0.272, 0.018, 0.0175], [0.277, 0.027, 0.026], [0.305, 0.024, 0.023], [0.325, 0.014, 0.014], [TIBIA, 0.012, 0.012],
    ], 6), { paint: j => (j === 7 ? LINE : j > 7 ? PURPLE : blend(PINK, ORCHID, ease((j - 2) / 4))), facet: 0.9, gloss: 0.9 });
    add(b + 2, column([[-0.062, 0.003, 0.003, 0.014], [-0.03, 0.019, 0.013, 0.021], [0.03, 0.025, 0.015, 0.027], [0.062, 0.018, 0.012, 0.027], [0.092, 0.003, 0.004, 0.028]], 6),
      { paint: ROSE, facet: 0.9, gloss: 1, ink: 0.006 });
    pivot(b + 2, V3(0, 0, -0.004), X, 0.022, 0.033, { angle: 1.1 });
    pivot(b + 2, V3(0, TIBIA, 0), X, 0.013, 0.018, { n: 8, slot: null, ink: 0.005 });

    // Two-part claw that stands on its tip.
    add(b + 3, column([[0.002, 0.012, 0.011], [0.016, 0.02, 0.018, 0.002], [0.04, 0.018, 0.015, 0.002], [0.044, 0.014, 0.012, 0.001], [0.048, 0.02, 0.0165, 0.003], [0.075, 0.013, 0.011, 0.002], [0.108, 0.001, 0.001, -0.002]], 6),
      { paint: j => (j === 3 ? LINE : j > 4 ? blend(PURPLE, ORCHID, 0.35) : PURPLE), facet: 0.9, gloss: 0.7, ink: 0.006 });
  }
}

let shared;
function assets() {
  if (shared) return shared;
  const tools = sculptor();
  sculptTorso(tools);
  sculptTail(tools);
  sculptHead(tools);
  sculptArms(tools);
  sculptLegs(tools);
  return shared = tools.build();
}

// ---------------------------------------------------------------- shading

const vertexShader = /* glsl */`
#include <skinning_pars_vertex>
uniform float swell;
attribute vec3 paint;
attribute vec4 shade;             // shade colour, openness to light
attribute vec4 look;              // kind, gloss, ink width, facet
varying vec3 vN, vView, vPaint, vLocal;
varying vec4 vShade, vLook;
varying vec2 vUv;
void main() {
  // Every vertex belongs to one rigid bone and is stored in that bone's space.
  mat4 joint = bindMatrixInverse * getBoneMatrix(skinIndex.x);
  vec3 n = normalize(mat3(joint) * normal);
  vec3 p = (joint * vec4(position, 1.0)).xyz + n * look.z * swell;
  vec4 mv = modelViewMatrix * vec4(p, 1.0);
  mv.z -= 0.003 * swell;          // hulls of sunk parts stay behind their neighbour's paint
  vN = mat3(modelViewMatrix) * n;
  vView = mv.xyz; vPaint = paint; vShade = shade; vLook = look; vLocal = position; vUv = uv;
  gl_Position = projectionMatrix * mv;
}`;

const fillShader = /* glsl */`
uniform float hit, eye;
varying vec3 vN, vView, vPaint, vLocal;
varying vec4 vShade, vLook;
varying vec2 vUv;
const vec3 KEY = vec3(-0.4205, 0.5507, 0.7210);  // travels with the viewer, over the left shoulder
const vec3 INK = vec3(0.030, 0.006, 0.022);

float band(float e, float x) { float w = min(fwidth(x), 0.06) * 0.8 + 0.006; return smoothstep(e - w, e + w, x); }
float stroke(float d, float w) { return 1.0 - smoothstep(w, w + max(fwidth(d), 1e-5), d); }
float blot(vec2 q, vec2 c, vec2 r, float a) {
  q -= c; q = vec2(q.x * cos(a) + q.y * sin(a), q.y * cos(a) - q.x * sin(a));
  return 1.0 - band(1.0, length(q / r));
}

void main() {
  vec3 ns = normalize(vN);
  vec3 plane = cross(dFdx(vView), dFdy(vView));
  vec3 n = normalize(mix(ns, plane / max(length(plane), 1e-12), vLook.w));
  vec3 v = isOrthographic ? vec3(0.0, 0.0, 1.0) : normalize(-vView);
  float kind = floor(vLook.x + 0.5), gloss = vLook.y, open = vShade.w;
  float edge = 1.0 - max(dot(ns, v), 0.0);

  // Four painted tones with a slightly unsteady brush edge.
  float wobble = 0.007 * sin(vLocal.y * 95.0 + vLocal.x * 61.0) * sin(vLocal.z * 83.0 + 1.7);
  float k = dot(n, KEY) * 0.5 + 0.5 + wobble - (1.0 - open) * 0.36;
  float lit = band(0.56, k), deep = 1.0 - band(0.33, k), top = band(0.875, k);
  vec3 col = mix(vShade.rgb, vPaint, lit);
  col = mix(col, vShade.rgb * vec3(0.60, 0.46, 0.70), deep);
  col = mix(col, min(vPaint * 1.10 + vec3(0.085, 0.075, 0.085), vec3(0.98)), top * step(0.01, gloss));
  col *= mix(0.88, 1.05, smoothstep(0.25, 0.95, k));

  // Lilac bounce lifts the far, shaded rim.
  float far = band(0.55, dot(ns, normalize(vec3(0.86, -0.28, 0.25)))) * band(0.42, edge);
  col += (vPaint * 0.20 + vec3(0.035, 0.018, 0.070)) * far * (1.0 - lit) * open;

  // Painted window light: a slanted dash with a bead under it.
  vec2 q = (ns - normalize(KEY + v)).xy;
  float dash = blot(q, vec2(-0.02, 0.05), vec2(0.075, 0.21), 0.55);
  float bead = blot(q, vec2(-0.16, -0.21), vec2(0.055, 0.065), 0.0);
  float glint = max(dash, bead * 0.9) * gloss * lit * open;
  col = mix(col, vec3(1.0, 0.93, 0.95), glint * 0.82);

  float line = 0.0;
  if (kind == 1.0) {
    // Brass: stacked horizon bands.
    vec3 r = reflect(-v, n);
    float m = r.y + 0.28 * r.x;
    col = mix(col, vPaint * 1.35 + vec3(0.10, 0.07, 0.02), band(0.32, m) * (1.0 - band(0.80, m)) * 0.75);
    col = mix(col, vShade.rgb * 0.62, band(-0.50, m) * (1.0 - band(-0.20, m)) * 0.7);
  } else if (kind == 2.0) {
    // Steel: a ground bevel, with bright diagonal reflections.
    float slash = fract(vUv.y * 3.1 + vUv.x * 0.35 + 0.15);
    col = mix(vShade.rgb, vPaint, max(lit, band(0.42, vUv.x)));
    col = mix(col, vec3(1.0), band(0.52, slash) * (1.0 - band(0.70, slash)) * 0.9);
    line = stroke(abs(vUv.x - 0.36), 0.02) * 0.4;
  } else if (kind == 3.0) {
    // Obsidian visor with two cyan lamps.
    col = mix(vec3(0.004, 0.007, 0.012), vec3(0.050, 0.030, 0.034), 1.0 - smoothstep(-0.01, 0.07, vLocal.y));
    float pool = length((ns.xy - vec2(0.18, 0.30)) * vec2(1.0, 1.5));
    col += vec3(0.020, 0.036, 0.050) * (1.0 - smoothstep(0.05, 0.62, pool));
    float arc = band(0.80, length(ns.xy - vec2(-0.05, 0.0))) * (1.0 - band(0.90, length(ns.xy - vec2(-0.05, 0.0))));
    col = mix(col, vec3(0.11, 0.17, 0.22), arc * band(0.25, ns.x) * 0.8);
    col = mix(col, vec3(0.90, 0.95, 0.98), blot(ns.xy, vec2(-0.36, 0.34), vec2(0.10, 0.17), 0.5));
    col = mix(col, vec3(0.55, 0.64, 0.70), blot(ns.xy, vec2(-0.50, 0.10), vec2(0.045, 0.065), 0.4));
    vec2 e = vec2(abs(vLocal.x) - 0.0405, vLocal.y - 0.087);
    e.x += e.y * 0.16;
    float d = length(e / vec2(0.0145, 0.0205 * max(eye, 0.05))), live = min(eye * 4.0, 1.0) * step(0.02, vLocal.z);
    col += vec3(0.0, 0.105, 0.125) * (1.0 - smoothstep(0.8, 2.3, d)) * live;
    col = mix(col, mix(vec3(0.33, 1.0, 0.98), vec3(0.025, 0.72, 0.80), smoothstep(0.35, 0.95, d)), (1.0 - band(1.0, d)) * live);
  } else if (kind == 4.0) {
    // Petal wing: lit inner panel, midrib and raked veins.
    float u = vUv.x, t = vUv.y;
    float panel = band(-0.62 + 0.30 * t, u) * (1.0 - band(-0.02 - 0.12 * t, u)) * (1.0 - band(0.80, t));
    col = mix(col, vPaint * 0.78 + vec3(0.25, 0.19, 0.24), panel * 0.62 * max(lit, 0.35));
    float gleam = abs(u - 0.42 + 0.30 * t);
    col = mix(col, vec3(1.0, 0.86, 0.95), (1.0 - band(0.045, gleam)) * band(0.16, t) * (1.0 - band(0.52, t)) * 0.75);
    line = stroke(abs(u - 0.06), 0.018) * 0.75;
    float rake = abs(fract(t * 4.6 - abs(u - 0.06) * 0.75) - 0.5);
    line = max(line, stroke(rake, 0.016) * smoothstep(0.10, 0.22, t) * 0.38);
    line = max(line, stroke(abs(abs(u) - 0.86), 0.014) * 0.35);
  } else if (kind == 5.0) {
    float rib = abs(fract(vLocal.y * 62.0) - 0.5);
    line = stroke(rib, 0.10) * 0.65;
  } else if (kind == 6.0) {
    // Cuirass seams: breastbone, under-bust sweep, rib plates.
    float x = abs(vLocal.x), y = vLocal.y, front = step(0.012, vLocal.z);
    line = stroke(x, 0.0012) * step(0.045, y) * front * 0.8;
    line = max(line, stroke(abs(y - (0.100 + 5.5 * (x - 0.046) * (x - 0.046))), 0.0014) * step(0.004, x) * step(x, 0.094) * front * 0.85);
    line = max(line, stroke(abs(y - (0.050 + 0.42 * x)), 0.0010) * front * 0.55);
    line = max(line, stroke(abs(y - 0.082), 0.0011) * (1.0 - front) * 0.6);
  } else if (kind == 7.0) {
    // Pelvis: nested shield plates.
    float x = abs(vLocal.x), y = vLocal.y, front = step(0.0, vLocal.z);
    line = stroke(abs(y - (0.070 + 0.95 * x)), 0.0014) * step(x, 0.075) * front * 0.85;
    line = max(line, stroke(abs(y - (-0.012 + 0.75 * x)), 0.0014) * step(x, 0.072) * front * 0.85);
    line = max(line, stroke(x, 0.0010) * step(y, -0.012) * front * 0.55);
  } else if (kind == 8.0) {
    // Helmet: crown seam, back panel, one pen tick.
    float x = abs(vLocal.x), y = vLocal.y, z = vLocal.z;
    line = stroke(abs(x - 0.030 - 0.10 * max(z, -0.05)), 0.0011) * step(0.11, y) * step(z, 0.044) * 0.45;
    line = max(line, stroke(abs(z + 0.052 + 0.15 * (y - 0.11)), 0.0013) * 0.65);
    line = max(line, stroke(abs(y - 0.055 - 0.35 * z), 0.0011) * step(z, -0.056) * 0.5);
  }
  col = mix(col, INK + vPaint * 0.05, line);

  // Keep a tinted pen line where rounded forms overlap inside the silhouette.
  if (kind != 3.0) col = mix(col, INK + vShade.rgb * 0.06, 0.72 * band(0.85, edge) * step(vLook.w, 0.5));
  col = mix(clamp(col, 0.0, 1.0), vec3(1.0, 0.90, 0.95), hit * 0.88);
  gl_FragColor = vec4(col, 1.0);
  #include <colorspace_fragment>
}`;

const inkShader = /* glsl */`
uniform float hit;
varying vec3 vPaint;
void main() {
  vec3 ink = vPaint * 0.055 + vec3(0.016, 0.004, 0.014);
  gl_FragColor = vec4(mix(ink, vec3(0.80, 0.22, 0.48), hit * 0.7), 1.0);
  #include <colorspace_fragment>
}`;

export function createModel() {
  const { body: bodyGeometry, ink: inkGeometry } = assets();
  const root = new THREE.Group();
  root.name = 'shear';

  const bones = [];
  const bone = (parent, parentIndex = -1) => {
    const b = new THREE.Bone(), i = bones.length;
    b.position.copy(ORIGIN[i]);
    if (parentIndex >= 0) b.position.sub(ORIGIN[parentIndex]);
    b.rotation.order = 'YXZ';
    parent.add(b);
    bones.push(b);
    return b;
  };
  // Creation order matches the bone index constants.
  const body = bone(root);
  const chest = bone(body, BODY);
  const head = bone(chest, CHEST);
  const tail = bone(body, BODY);
  const feelers = SIDES.map(() => bone(head, HEAD));
  const wings = SIDES.map(() => bone(tail, TAIL));
  const pads = SIDES.map(() => bone(chest, CHEST));
  const uppers = SIDES.map(() => bone(chest, CHEST));
  const fores = uppers.map((b, i) => bone(b, UPPER + i));
  const scythes = fores.map((b, i) => bone(b, FORE + i));
  const legs = LEG_ROWS.flatMap(([hip, joint, ankle], row) => SIDES.map((s, i) => ({
    s, row, pair: (row + i) % 2,
    hip: at(s, hip).sub(ORIGIN[BODY]), joint: at(s, joint).sub(ORIGIN[BODY]), ankle: at(s, ankle),
    parts: [bone(root), bone(root), bone(root), bone(root)],
  })));

  const hitUniform = { value: 0 }, eyeUniform = { value: 1 };
  const material = (fragmentShader, swell, side) => new THREE.ShaderMaterial({
    vertexShader, fragmentShader, side, toneMapped: false,
    uniforms: { hit: hitUniform, eye: eyeUniform, swell: { value: swell } },
  });
  const skeleton = new THREE.Skeleton(bones, bones.map(() => new THREE.Matrix4()));
  [[bodyGeometry, material(fillShader, 0, THREE.FrontSide)], [inkGeometry, material(inkShader, 1, THREE.BackSide)]].forEach(([geometry, mat], i) => {
    const mesh = new THREE.SkinnedMesh(geometry, mat);
    mesh.name = i ? 'shear-ink' : 'shear-paint';
    mesh.frustumCulled = false;
    mesh.boundingSphere = new THREE.Sphere(V3(0, 0.65, 0), 1.2);
    mesh.renderOrder = i + 1;
    mesh.bind(skeleton, new THREE.Matrix4());
    root.add(mesh);
  });

  const update = bindShear({
    body, chest, head, tail, feelers, wings, pads, uppers, fores, scythes, legs,
    hitUniform, eyeUniform, coxa: COXA, femur: FEMUR, tibia: TIBIA,
  });
  update();
  return { root, update };
}

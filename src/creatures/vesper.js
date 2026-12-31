import * as THREE from 'three';
import { createVesperMotion } from './motion/vesper.js';

// Vesper, imperial moth queen. Fill + ink + stained glass = 3 draws, one rigid skeleton.
// Metres, +Z forward, ground y = 0. Parts are authored in model space (measured from the concept
// at 250 px per metre) and stored relative to their bone. Wings are authored flat in bone space:
// x runs along the span, y toward the leading edge; the vertex shader curls them.

const { PI, sin, cos, abs, exp, min, max, sqrt, floor, hypot } = Math;
const TAU = PI * 2;
const V3 = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
const clamp = THREE.MathUtils.clamp, lerp = THREE.MathUtils.lerp;
const smooth = x => { x = clamp(x, 0, 1); return x * x * (3 - 2 * x); };
const along = v => (1 - cos(PI * v)) / 2;
const rgb = hex => new THREE.Color(hex).toArray();
const mix3 = (a, b, k) => a.map((x, i) => lerp(x, b[i], k));
const SIDES = [1, -1];

const VIOLET = rgb('#5d4389'), PLUM = rgb('#4a3466'), GOLD = rgb('#cda257'), BRONZE = rgb('#a97c40');
const JOINT = rgb('#37303d'), OBSIDIAN = rgb('#08070c'), TEAL = rgb('#22bfb0'), AMBER = rgb('#f5a21a');
const ENAMEL = 0, METAL = 1, ENGRAVED = 2, MECH = 3, VISOR = 4, GEM = 5, HONEY = 6, PANE = 7, SASH = 8;

// ---------------------------------------------------------------- skeleton

const DEFS = [], B = {};
function def(name, parent, x, y, z) { B[name] = DEFS.length; DEFS.push({ parent: B[parent] ?? -1, at: V3(x, y, z) }); }
function pair(name, parent, x, y, z) {
  SIDES.forEach((s, i) => def(name + i, B[parent + i] === undefined ? parent : parent + i, s * x, y, z));
}
def('body', '', 0, 2.2, 0);
def('hips', 'body', 0, 2.12, 0);
def('chest', 'body', 0, 2.2, 0);
def('head', 'chest', 0, 2.78, 0);
def('abdomen', 'hips', 0, 1.96, -0.05);
def('petalF', 'abdomen', 0, 1.97, 0.09);
def('petalB', 'abdomen', 0, 1.97, -0.2);
pair('petalS', 'abdomen', 0.17, 1.95, -0.06);
pair('antenna', 'head', 0.07, 3.3, 0.13);
pair('pauldron', 'chest', 0.27, 2.64, 0);
pair('arm', 'chest', 0.44, 2.63, 0);
pair('fore', 'arm', 0.72, 2.32, 0.02);
pair('hand', 'fore', 0.86, 1.96, 0.14);
pair('armB', 'chest', 0.2, 2.37, 0.02);
pair('foreB', 'armB', 0.46, 2.16, 0.12);
pair('handB', 'foreB', 0.54, 1.83, 0.25);
pair('thigh', 'hips', 0.19, 1.97, 0.08);
pair('shin', 'thigh', 0.4, 1.56, 0.31);
pair('foot', 'shin', 0.46, 1.03, 0.19);
pair('wing', 'chest', 0.15, 2.58, -0.2);
pair('hind', 'chest', 0.13, 2.4, -0.23);
pair('sash', 'hips', 0.16, 2.1, -0.2);

// ---------------------------------------------------------------- sculpting

const SIZE = { position: 3, normal: 3, uv: 2, paint: 3, look: 4, aux: 3, skinIndex: 4, skinWeight: 4 };

function sculptor() {
  const data = Object.fromEntries(Object.keys(SIZE).map(k => [k, []]));
  const index = [], E = 0.002;

  function vertex(bone, p, n, uv, paint, look, aux) {
    const o = aux[0] === 1 || aux[0] === 2 ? V3() : DEFS[bone].at;
    data.position.push(p.x - o.x, p.y - o.y, p.z - o.z);
    data.normal.push(n.x, n.y, n.z);
    data.uv.push(...uv); data.paint.push(...paint); data.look.push(...look); data.aux.push(...aux);
    data.skinIndex.push(bone, 0, 0, 0); data.skinWeight.push(1, 0, 0, 0);
    return data.position.length / 3 - 1;
  }

  /** Parametric surface shape(u, v). Closed parts are turned to face outward by their volume. */
  function add(name, nu, nv, shape, opt = {}) {
    const { kind = ENAMEL, color = VIOLET, gloss = 1, ink = 0.013, line, trim, flex = 0,
      uv = (u, v) => [u, v], open = false } = opt;
    if (!open) {                                       // gameplay density; wide parts keep a vertex on their centre crease
      nu = nu >= 16 ? 4 * Math.round(nu * 0.2) : max(5, Math.round(nu * 0.8));
      nv = max(5, Math.round(nv * 0.8));
    }
    const bone = B[name], P = [], N = [], tris = [];
    for (let j = 0; j <= nv; j++) for (let i = 0; i <= nu; i++) {
      const u = i / nu, v = j / nv, w = clamp(v, 0.004, 0.996);
      const du = shape(u + E, w).sub(shape(u - E, w)), dv = shape(u, w + E).sub(shape(u, w - E));
      P.push(shape(u, v)); N.push(du.cross(dv).normalize());
      if (i < nu && j < nv) {
        const a = j * (nu + 1) + i, c = a + nu + 1;
        tris.push([a, a + 1, c + 1], [a, c + 1, c]);
      }
    }
    const x = V3();
    const volume = open ? 1 : tris.reduce((s, [a, b, c]) => s + P[a].dot(x.crossVectors(P[b], P[c])), 0);
    const face = volume < 0 ? -1 : 1, start = data.position.length / 3;
    for (let j = 0, k = 0; j <= nv; j++) for (let i = 0; i <= nu; i++, k++) {
      const u = i / nu, v = j / nv;
      vertex(bone, P[k], N[k].multiplyScalar(face), uv(u, v), typeof color === 'function' ? color(u, v) : color,
        [kind, gloss, ink, line ? line(u, v) : 1], [flex, ...(trim ? trim(u, v) : [1, 1])]);
    }
    tris.forEach(([a, b, c]) => index.push(start + a, start + (face > 0 ? b : c), start + (face > 0 ? c : b)));
  }
  /** The same part on both sides, authored for +X. */
  const twin = (name, nu, nv, shape, opt) => SIDES.forEach((s, i) => add(B[name] === undefined ? name + i : name, nu, nv, (u, v) => {
    const p = shape(u, v); p.x *= s; return p;
  }, opt));

  function build() {
    const g = new THREE.BufferGeometry();
    for (const [name, values] of Object.entries(data)) {
      const T = name === 'skinIndex' ? THREE.Uint16BufferAttribute : THREE.Float32BufferAttribute;
      g.setAttribute(name, new T(values, SIZE[name]));
    }
    return g.setIndex(index);
  }
  return { add, twin, vertex, index, build };
}

/** Smooth interpolation through evenly spaced rows of numbers. */
const track = rows => {
  const n = rows.length - 1;
  return k => {
    const x = clamp(k, 0, 1) * n, i = min(floor(x), n - 1), f = x - i;
    return rows[i].map((_, c) => {
      const p = j => rows[clamp(j, 0, n)][c], a = p(i - 1), b = p(i), d = p(i + 1), e = p(i + 2);
      return b + 0.5 * f * (d - a + f * (2 * a - 5 * b + 4 * d - e + f * (3 * (b - d) + e - a)));
    });
  };
};
const scalar = list => { const t = track(list.map(x => [x])); return k => t(k)[0]; };
const cap = v => 1 - (1 - max(sin(PI * v), 0)) ** 4;

const egg = (cx, cy, cz, rx, ry, rz) => (u, v) => V3(
  cx + rx * sin(PI * v) * sin(TAU * u), cy + ry * cos(PI * v), cz + rz * sin(PI * v) * cos(TAU * u));

/** Upright form through rows of [y, centre z, half width, half depth]. */
function loft(rows, cx = 0) {
  const at = track(rows);
  return (u, v) => {
    const [y, z, rx, rz] = at(along(v)), c = cap(v);
    return V3(cx + rx * c * sin(TAU * u), y, z + rz * c * cos(TAU * u));
  };
}

/** Tapered limb through points; flat squeezes it across the reference direction. */
function limb(points, radii, flat = 1, ref) {
  const curve = new THREE.CatmullRomCurve3(points.map(p => V3(...p))), r = scalar(radii);
  const m = curve.getTangent(0.5);
  ref ??= abs(m.y) < 0.8 ? V3(0, 1, 0) : V3(0, 0, 1);
  return (u, v) => {
    const k = along(v), t = curve.getTangent(k), a = V3().crossVectors(t, ref).normalize(), b = V3().crossVectors(t, a);
    const q = max(r(k), 0.001) * cap(v);
    return curve.getPoint(k).addScaledVector(a, q * cos(TAU * u)).addScaledVector(b, q * flat * sin(TAU * u));
  };
}

/** Closed wire in a plane facing Z. */
const loop = (curve, r) => (u, v) => {
  const t = curve.getTangent(v), out = V3(t.y, -t.x, 0).normalize();
  return curve.getPoint(v).addScaledVector(out, r * cos(TAU * u)).add(V3(0, 0, r * sin(TAU * u)));
};

/** Armour plate: surface(a -1..1, v) given a lens shaped thickness. */
const plate = (surface, thick) => (u, v) => {
  const a = -cos(TAU * u), e = 0.01, aa = clamp(a, -0.98, 0.98), vv = clamp(v, 0.02, 0.98);
  const n = surface(aa + e, vv).sub(surface(aa - e, vv)).cross(surface(aa, vv + e).sub(surface(aa, vv - e))).normalize();
  return surface(a, v).addScaledVector(n, thick * sin(TAU * u) * sqrt(max(sin(PI * v), 0)));
};
const rim = (half, length) => (u, v) =>
  [(1 - abs(cos(TAU * u))) * (typeof half === 'function' ? half(v) : half), min(v, 1 - v) * length];

/** Chevron band wrapped round the front of the body. */
const chevron = ({ y, h, drop, rx, rz, cz = 0, arc, flare = 0 }) => (a, v) => {
  const f = arc * a, k = 1 + flare * v, point = 1 - abs(a);
  return V3(rx * k * sin(f), y - drop * point - h * v * (0.55 + 0.45 * point), cz + rz * k * cos(f));
};

// ---------------------------------------------------------------- body

const bellyR = scalar([0.15, 0.24, 0.325, 0.37, 0.375, 0.335, 0.25, 0.15, 0.07]);
const belly = y => bellyR((2.0 - y) / 1.12);
const BELLY_Z = -0.06;

/** Meridian plate lying on the honey abdomen and ending in a point. */
const petal = (centre, arc, top, tip, lift) => (a, v) => {
  const y = lerp(top, tip, v) + 0.05 * abs(a) * (1 - v), r = belly(y) + lift;
  const f = centre + arc * a * sqrt(max(1 - v ** 2.4, 0));
  return V3(r * sin(f), y, BELLY_Z + r * 0.96 * cos(f));
};
const petalRim = (arc, length) => rim(v => 0.32 * arc * sqrt(max(1 - v ** 2.4, 0)), length);

function buildBody() {
  const { add, twin, build } = sculptor();
  const gold = { kind: METAL, color: GOLD, ink: 0.01 }, mech = { kind: MECH, color: JOINT, gloss: 0.6, ink: 0.01 };
  const gem = { kind: GEM, color: TEAL, ink: 0.009 };

  // Torso: narrow ribbed waist, wasp chest, layered breastplate and tall engraved gorget.
  add('body', 16, 22, (u, v) => {
    const r = 0.112 + 0.02 * abs(sin(6 * PI * v)) + 0.03 * (2 * v - 1) ** 2;
    return V3(r * 1.08 * cap(v) * sin(TAU * u), 2.02 + 0.27 * v, r * 0.9 * cap(v) * cos(TAU * u));
  }, mech);
  add('chest', 24, 14, loft([[2.2, 0, 0.14, 0.12], [2.31, 0, 0.215, 0.165], [2.44, 0, 0.285, 0.205], [2.56, 0, 0.31, 0.2],
    [2.67, -0.01, 0.25, 0.165], [2.76, -0.02, 0.13, 0.12]]), { color: PLUM });
  add('chest', 24, 8, plate(chevron({ y: 2.6, h: 0.2, drop: 0.13, rx: 0.315, rz: 0.225, arc: 1.45, flare: -0.16 }), 0.02),
    { trim: rim(0.42, 0.24) });
  add('chest', 20, 6, plate(chevron({ y: 2.4, h: 0.1, drop: 0.14, rx: 0.235, rz: 0.2, arc: 1.2, flare: -0.18 }), 0.018),
    { trim: rim(0.27, 0.13), color: PLUM });
  add('chest', 32, 8, plate((a, v) => {
    const f = a * 2.7, r = 0.15 + 0.13 * v ** 1.2, front = max(cos(f), 0) ** 3;
    return V3(r * 1.14 * sin(f), 2.85 - 0.17 * v - 0.2 * v * front - 0.05 * front, r * 0.9 * cos(f) - 0.01);
  }, 0.016), { ...gold, kind: ENGRAVED, uv: (u, v) => [-cos(TAU * u) * 2.7, v] });
  add('chest', 14, 10, limb([[0, 2.66, 0.215], [0, 2.54, 0.25], [0, 2.39, 0.232]], [0.03, 0.098, 0.014], 0.35), gold);
  add('chest', 14, 10, egg(0, 2.545, 0.274, 0.052, 0.07, 0.034), gem);
  add('chest', 14, 12, loft([[2.7, -0.02, 0.1, 0.095], [2.78, -0.02, 0.088, 0.085], [2.9, 0, 0.09, 0.09]]),
    { ...mech, line: (u, v) => abs(sin(5 * PI * v)) * 0.03 });
  // Dorsal ridge with the wing mounts.
  add('chest', 10, 14, limb([[0, 2.74, -0.15], [0, 2.56, -0.23], [0, 2.38, -0.22], [0, 2.2, -0.13]], [0.05, 0.085, 0.07, 0.03], 0.8), gold);

  // Pelvis and stacked chevron belt.
  add('hips', 20, 10, loft([[1.84, -0.03, 0.17, 0.15], [1.94, -0.01, 0.215, 0.18], [2.03, 0, 0.19, 0.16], [2.1, 0, 0.13, 0.12]]), { color: PLUM });
  add('hips', 20, 4, plate(chevron({ y: 2.15, h: 0.06, drop: 0.09, rx: 0.175, rz: 0.165, arc: 2.0, flare: 0.08 }), 0.017), gold);
  add('hips', 20, 6, plate(chevron({ y: 2.09, h: 0.1, drop: 0.1, rx: 0.2, rz: 0.19, arc: 1.5, flare: 0.1 }), 0.016), { trim: rim(0.27, 0.12) });

  // Honey abdomen with its gold ferrule and drop, half sheathed by hinged petals.
  add('abdomen', 32, 24, (u, v) => {
    const y = 1.9 - 1.02 * along(v), r = belly(y) * cap(v);
    return V3(r * sin(TAU * u), y, BELLY_Z + 0.96 * r * cos(TAU * u));
  }, { kind: HONEY, color: AMBER, ink: 0.012, uv: (u, v) => [u * 9, along(v) * 5.4] });
  add('abdomen', 14, 12, loft([[0.95, BELLY_Z, 0.125, 0.12], [0.89, BELLY_Z, 0.082, 0.08], [0.85, BELLY_Z, 0.045, 0.045],
    [0.82, BELLY_Z, 0.066, 0.066], [0.78, BELLY_Z, 0.036, 0.036]]), gold);
  for (let i = 0; i < 4; i++) {                       // ferrule claws holding the glass
    const f = (i + 0.5) * PI / 2, p = (r, y) => [r * sin(f), y, BELLY_Z + r * cos(f)];
    add('abdomen', 6, 6, limb([p(0.09, 0.9), p(0.17, 0.99), p(0.232, 1.11)], [0.03, 0.024, 0.004], 0.6), gold);
  }
  add('abdomen', 6, 8, loft([[0.8, BELLY_Z, 0.03, 0.03], [0.71, BELLY_Z, 0.066, 0.066], [0.58, BELLY_Z, 0.034, 0.034], [0.45, BELLY_Z, 0.003, 0.003]]),
    { kind: HONEY, color: AMBER, ink: 0.01, uv: (u, v) => [0.5, 0.86 + 0.1 * v] });
  add('petalF', 20, 12, plate(petal(0, 0.72, 1.99, 1.44, 0.045), 0.018), { trim: petalRim(0.72, 0.55) });
  add('petalF', 16, 8, plate(petal(0, 0.4, 1.96, 1.63, 0.068), 0.014), { trim: petalRim(0.4, 0.33), color: PLUM });
  add('petalB', 20, 14, plate(petal(PI, 1.0, 1.99, 1.04, 0.03), 0.018), { trim: petalRim(1.0, 0.95), color: PLUM });
  add('petalB', 20, 10, plate(petal(PI, 0.85, 1.99, 1.38, 0.06), 0.018), { trim: petalRim(0.85, 0.6) });
  add('petalB', 16, 8, plate(petal(PI, 0.55, 2.0, 1.66, 0.088), 0.016), { trim: petalRim(0.55, 0.34) });
  twin('petalS', 16, 12, plate(petal(1.45, 0.66, 1.98, 1.27, 0.035), 0.017), { trim: petalRim(0.66, 0.7), color: PLUM });

  // Obsidian face inside a violet hood, gold brow ring, diadem and ear fins.
  add('head', 26, 16, egg(0, 3.09, -0.02, 0.222, 0.28, 0.25));
  add('head', 26, 18, (u, v) => {
    const y = cos(PI * v), jaw = 1 - 0.3 * smooth(-y) ** 1.2, r = sin(PI * v);
    return V3(0.178 * r * jaw * sin(TAU * u), 3.045 + 0.262 * y, 0.075 + 0.2 * r * cos(TAU * u) * (1 - 0.12 * smooth(-y)));
  }, { kind: VISOR, color: OBSIDIAN, ink: 0.008 });
  const brow = new THREE.CatmullRomCurve3(Array.from({ length: 14 }, (_, i) => {
    const f = TAU * i / 14, c = cos(f);
    return V3(0.17 * (1 - 0.18 * max(-c, 0)) * sin(f), 3.05 + 0.252 * c, 0.15 - 0.045 * c * c);
  }), true);
  add('head', 6, 40, loop(brow, 0.021), gold);
  add('head', 6, 14, limb([[0, 3.31, 0.12], [0, 3.385, -0.02], [0, 3.27, -0.21], [0, 3.02, -0.28]], [0.02, 0.026, 0.024, 0.01], 0.7, V3(1, 0, 0)), gold);
  add('head', 8, 8, limb([[0, 3.2, 0.265], [0, 3.32, 0.19], [0, 3.5, 0.13]], [0.012, 0.05, 0.003], 0.4), gold);
  add('head', 10, 8, egg(0, 3.315, 0.212, 0.022, 0.034, 0.018), gem);
  twin('head', 8, 8, limb([[0.05, 3.27, 0.19], [0.1, 3.33, 0.15], [0.135, 3.44, 0.1]], [0.012, 0.034, 0.003], 0.45), gold);
  twin('head', 8, 8, limb([[0.12, 3.21, 0.16], [0.17, 3.25, 0.11], [0.215, 3.34, 0.06]], [0.01, 0.028, 0.003], 0.45), gold);
  twin('head', 14, 8, egg(0.212, 3.05, 0.0, 0.042, 0.088, 0.082), gold);
  twin('head', 12, 6, egg(0.244, 3.05, 0.004, 0.022, 0.048, 0.046), { ...gold, color: BRONZE });
  twin('head', 8, 8, limb([[0.225, 3.02, -0.05], [0.265, 3.14, -0.08], [0.29, 3.31, -0.13]], [0.03, 0.048, 0.003], 0.4, V3(1, 0, 0)), gold);

  // Lacy antennae: stem, combed barbs and the thin arc that ties their tips together.
  const stem = [[0.07, 3.29, 0.13], [0.1, 3.44, 0.21], [0.19, 3.61, 0.25], [0.34, 3.76, 0.22]];
  const spine = new THREE.CatmullRomCurve3(stem.map(p => V3(...p)));
  const wire = { ...gold, ink: 0.007 }, tips = [];
  twin('antenna', 6, 14, limb(stem, [0.016, 0.013, 0.011, 0.004]), wire);
  for (let i = 0; i < 6; i++) {
    const k = 0.4 + i * 0.1, p = spine.getPoint(k), len = 0.125 * sin(PI * (0.2 + i * 0.13));
    const q = [p.x + len * 0.95, p.y - len * 0.1, p.z];
    tips.push(q);
    twin('antenna', 5, 5, limb([p.toArray(), [p.x + len * 0.45, p.y - len * 0.3, p.z + 0.01], q], [0.009, 0.009, 0.005]), wire);
    if (i % 2) twin('antenna', 5, 5, limb([p.toArray(), [p.x - 0.04, p.y + 0.02, p.z], [p.x - 0.055, p.y + 0.075, p.z]], [0.009, 0.008, 0.002]), wire);
  }
  twin('antenna', 5, 12, limb([...tips, stem[3]], [0.004, 0.009, 0.008, 0.004]), wire);

  // Winged pauldrons over a gold underplate.
  const guard = (grow, dy) => (a, v) => {
    const f = a * 1.75, w = grow * (1 - 0.42 * v * v);
    return V3(0.23 + 0.5 * v - 0.13 * v * a * a, 2.61 + dy + 0.2 * v ** 1.8 + 0.15 * w * cos(f), 0.19 * w * sin(f));
  };
  twin('pauldron', 20, 10, plate(guard(1.06, 0), 0.02), { trim: rim(0.27, 0.5) });
  twin('pauldron', 16, 8, plate((a, v) => guard(0.95, -0.065)(a, 0.12 + v * 0.7), 0.018), gold);
  twin('pauldron', 10, 8, egg(0.36, 2.735, 0.115, 0.05, 0.05, 0.03), gold);
  twin('pauldron', 10, 8, egg(0.362, 2.74, 0.135, 0.033, 0.034, 0.024), gem);

  // Great arms.
  twin('arm', 12, 8, egg(0.44, 2.63, 0, 0.095, 0.095, 0.095), mech);
  twin('arm', 12, 10, limb([[0.47, 2.6, 0], [0.6, 2.47, 0.005], [0.7, 2.345, 0.02]], [0.07, 0.088, 0.055]), { trim: (u, v) => [1, min(v * 0.3 + 0.03, (1 - v) * 0.24)] });
  twin('fore', 12, 8, egg(0.72, 2.32, 0.02, 0.066, 0.066, 0.066), mech);
  twin('fore', 12, 12, limb([[0.725, 2.3, 0.03], [0.785, 2.17, 0.065], [0.855, 1.98, 0.135]], [0.055, 0.092, 0.05]), { trim: (u, v) => [1, (1 - v) * 0.26] });
  twin('fore', 8, 8, limb([[0.74, 2.42, -0.03], [0.81, 2.28, 0.03], [0.85, 2.11, 0.09]], [0.004, 0.052, 0.006], 0.55), gold);
  twin('hand', 10, 6, egg(0.86, 1.955, 0.142, 0.043, 0.04, 0.043), mech);
  twin('hand', 10, 7, limb([[0.865, 1.94, 0.15], [0.885, 1.88, 0.165], [0.892, 1.82, 0.18]], [0.036, 0.052, 0.034], 0.8), { color: PLUM, ink: 0.01 });
  const claw = { kind: MECH, color: rgb('#4a3d52'), ink: 0.007 };
  for (let i = 0; i < 4; i++) {
    const o = (i - 1.5) * 0.031, l = 0.018 * (1.5 - abs(i - 1.5));
    twin('hand', 6, 9, limb([[0.888 + o * 0.7, 1.845, 0.178 + o], [0.915 + o * 1.3, 1.765, 0.205 + o * 1.3], [0.9 + o * 1.7, 1.665 - l, 0.235 + o * 1.4]],
      [0.02, 0.019, 0.021, 0.014, 0.003]), claw);
  }
  twin('hand', 6, 8, limb([[0.86, 1.895, 0.19], [0.83, 1.83, 0.235], [0.825, 1.755, 0.265]], [0.02, 0.019, 0.003]), claw);

  // Slim second arms.
  twin('armB', 10, 7, egg(0.21, 2.37, 0.03, 0.055, 0.055, 0.055), mech);
  twin('armB', 10, 8, limb([[0.23, 2.36, 0.03], [0.34, 2.28, 0.07], [0.45, 2.17, 0.115]], [0.034, 0.049, 0.03]), { color: PLUM, ink: 0.01 });
  twin('foreB', 10, 6, egg(0.46, 2.16, 0.12, 0.041, 0.041, 0.041), gold);
  twin('foreB', 10, 10, limb([[0.465, 2.15, 0.125], [0.505, 2.02, 0.17], [0.54, 1.84, 0.245]], [0.03, 0.049, 0.026]), { ink: 0.01, trim: (u, v) => [1, (1 - v) * 0.22] });
  twin('handB', 8, 6, egg(0.543, 1.81, 0.256, 0.03, 0.044, 0.028), claw);
  for (let i = 0; i < 3; i++) {
    const o = (i - 1) * 0.026;
    twin('handB', 5, 7, limb([[0.546 + o, 1.785, 0.265], [0.558 + o * 1.7, 1.72, 0.287], [0.55 + o * 1.9, 1.635, 0.305]], [0.014, 0.014, 0.003]), claw);
  }

  // Legs trail in front of the glass and end in talons.
  twin('thigh', 12, 8, egg(0.19, 1.97, 0.08, 0.09, 0.09, 0.09), mech);
  twin('thigh', 14, 12, limb([[0.21, 1.96, 0.1], [0.315, 1.8, 0.21], [0.395, 1.58, 0.305]], [0.075, 0.112, 0.055]), { trim: (u, v) => [1, min(v * 0.4 + 0.02, (1 - v) * 0.34)] });
  twin('thigh', 10, 7, egg(0.345, 1.835, 0.292, 0.035, 0.068, 0.03), gold);
  twin('thigh', 10, 7, egg(0.35, 1.835, 0.307, 0.022, 0.05, 0.026), gem);
  twin('shin', 10, 7, egg(0.4, 1.56, 0.305, 0.058, 0.058, 0.058), mech);
  twin('shin', 8, 8, limb([[0.395, 1.7, 0.36], [0.41, 1.57, 0.375], [0.425, 1.42, 0.335]], [0.004, 0.053, 0.006], 0.6), gold);
  twin('shin', 12, 12, limb([[0.405, 1.54, 0.305], [0.44, 1.38, 0.285], [0.455, 1.18, 0.22], [0.46, 1.04, 0.19]], [0.045, 0.069, 0.04, 0.027]), { color: PLUM, trim: (u, v) => [1, (1 - v) * 0.3] });
  twin('foot', 8, 6, egg(0.46, 1.03, 0.19, 0.036, 0.036, 0.036), gold);
  twin('foot', 8, 8, limb([[0.46, 1.02, 0.19], [0.47, 0.95, 0.205], [0.48, 0.89, 0.23]], [0.026, 0.035, 0.03]), { color: PLUM, ink: 0.01 });
  for (let i = 0; i < 3; i++) {
    const o = (i - 1) * 0.034;
    twin('foot', 5, 7, limb([[0.48 + o * 0.7, 0.905, 0.235], [0.488 + o * 1.5, 0.84, 0.285], [0.488 + o * 1.7, 0.755, 0.29]], [0.02, 0.018, 0.003]), claw);
  }

  // Wing frames and violet leading arms. They share the membrane's curl.
  [['wing', FORE, 1, 0.029], ['hind', HIND, 2, 0.022]].forEach(([name, w, flex, r]) =>
    twin(name, 6, w === FORE ? 72 : 52, loop(w.curve, r), { ...gold, flex, ink: 0.011 }));
  const Z = V3(0, 0, 1);
  twin('wing', 12, 18, limb([[-0.08, -0.06, 0.02], [0.28, 0.17, 0.03], [0.72, 0.39, 0.03], [1.12, 0.49, 0.02], [1.52, 0.485, 0]],
    [0.09, 0.135, 0.115, 0.075, 0.004], 0.6, Z), { flex: 1, uv: (u, v) => [u, v] });
  twin('wing', 6, 16, limb([[0.0, -0.13, 0.05], [0.32, 0.055, 0.06], [0.76, 0.275, 0.055], [1.1, 0.415, 0.04], [1.62, 0.47, 0.01]],
    [0.03, 0.03, 0.024, 0.018, 0.004], 1, Z), { ...gold, flex: 1 });
  twin('wing', 8, 8, limb([[0.02, -0.02, 0.09], [0.2, 0.13, 0.115], [0.5, 0.33, 0.095]], [0.03, 0.055, 0.004], 0.5, Z), { ...gold, flex: 1 });
  twin('wing', 6, 10, limb([[0.82, 0.42, 0.095], [0.98, 0.45, 0.085], [1.03, 0.52, 0.07], [0.96, 0.54, 0.07]], [0.004, 0.016, 0.014, 0.006], 1, Z), { ...gold, flex: 1, ink: 0.007 });
  twin('hind', 10, 10, limb([[-0.06, 0, 0.02], [0.24, 0.13, 0.03], [0.62, 0.31, 0.01]], [0.07, 0.07, 0.004], 0.6, Z), { flex: 2 });
  twin('hind', 6, 9, limb([[0, -0.06, 0.03], [0.3, 0.06, 0.035], [0.72, 0.3, 0.01]], [0.024, 0.02, 0.004], 1, Z), { ...gold, flex: 2 });
  return build();
}

// ---------------------------------------------------------------- stained glass

/** Wing outline traced from the concept (pixels along and across the span). */
function outline(scale, points, samples) {
  const curve = new THREE.CatmullRomCurve3(points.map(([x, y]) => V3(x * scale, y * scale, 0)), true, 'centripetal');
  return { curve, poly: Array.from({ length: samples }, (_, i) => { const p = curve.getPoint(i / samples); return [p.x, p.y]; }) };
}
const FORE = outline(0.00503, [[-6, -6], [83, 54], [231, 98], [309, 95], [430, 76], [503, 42], [527, 4], [486, -42], [388, -86],
  [300, -124], [234, -158], [160, -165], [85, -116], [15, -44]], 90);
const HIND = outline(0.0062, [[-3, 3], [54, 38], [143, 60], [224, 42], [277, 0], [268, -56], [227, -120], [169, -137], [104, -102], [40, -42]], 70);
const EYE = [1.61, 0.04];

const inside = (p, poly) => {
  let hit = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [ax, ay] = poly[i], [bx, by] = poly[j];
    if (ay > p[1] !== by > p[1] && p[0] < (bx - ax) * (p[1] - ay) / (by - ay) + ax) hit = !hit;
  }
  return hit;
};

/** Leaded cells: a margin of large panes along the edge, honeycomb within. */
function cells(poly, gap, eye) {
  const seeds = [], rimDistance = p => min(...poly.map(q => hypot(q[0] - p[0], q[1] - p[1])));
  const clearOfEye = p => !eye || hypot((p[0] - eye[0]) / 1.35, p[1] - eye[1]) > 0.235;
  let run = gap;
  poly.forEach((p, i) => {
    const q = poly[(i + 1) % poly.length], l = hypot(q[0] - p[0], q[1] - p[1]);
    run += l;
    if (run < gap) return;
    run = 0;
    for (const s of [1, -1]) {
      const c = [p[0] - s * (q[1] - p[1]) / l * gap * 0.42, p[1] + s * (q[0] - p[0]) / l * gap * 0.42];
      if (inside(c, poly) && rimDistance(c) > gap * 0.33 && clearOfEye(c)) { seeds.push(c); break; }
    }
  });
  for (let j = -8; j < 9; j++) for (let i = -2; i < 16; i++) {
    const p = [(i + (j & 1) * 0.5) * gap * 1.08, j * gap * 0.92];
    p[0] += 0.09 * gap * sin(i * 7.1 + j * 3.7); p[1] += 0.09 * gap * cos(i * 4.3 + j * 5.9);
    if (inside(p, poly) && rimDistance(p) > gap * 0.82 && clearOfEye(p)) seeds.push(p);
  }
  if (eye) seeds.push(eye);
  return seeds.map(s => {
    let shape = poly;
    for (const o of seeds) {
      if (o === s) continue;
      const nx = o[0] - s[0], ny = o[1] - s[1], c = (nx * (o[0] + s[0]) + ny * (o[1] + s[1])) / 2;
      const next = [];
      shape.forEach((a, i) => {
        const b = shape[(i + 1) % shape.length], da = nx * a[0] + ny * a[1] - c, db = nx * b[0] + ny * b[1] - c;
        if (da <= 0) next.push(a);
        if (da * db < 0) { const k = da / (da - db); next.push([lerp(a[0], b[0], k), lerp(a[1], b[1], k)]); }
      });
      shape = next;
    }
    return shape;
  }).filter(shape => shape.length > 2);
}

const RAMP = ['#ffb52e', '#ffd257', '#f3eda0', '#93e6cf', '#8fcdf0', '#b98cf0', '#c274e6'].map(rgb), glassRamp = track(RAMP);
const PINK = rgb('#f7a5bd');

function buildGlass() {
  const { add, vertex, index, build } = sculptor(), Z = V3(0, 0, 1);
  // Hind wings first: the fore wings overlap them.
  [['hind', HIND, 2, 0.265, 1.72, null], ['wing', FORE, 1, 0.29, 2.65, EYE]].forEach(([name, w, flex, gap, length, eye]) => {
    const panes = cells(w.poly, gap, eye);
    const tint = ([x, y], seed) => {
      const k = clamp(x / length * 0.98 + max(-y, 0) * 0.2 + (seed - 0.5) * 0.1, 0, 1);
      const c = glassRamp(k).map(q => clamp(q, 0, 1));
      return mix3(c, PINK, flex === 2 ? 0.55 * exp(-(((k - 0.12) / 0.2) ** 2)) : 0.35 * exp(-(((k - 0.02) / 0.1) ** 2)));
    };
    SIDES.forEach((side, i) => panes.forEach((shape, n) => {
      const seed = (n * 0.618034) % 1;
      let sx = 0, sy = 0, sum = 0;
      shape.forEach((a, j) => {
        const b = shape[(j + 1) % shape.length], l = hypot(b[0] - a[0], b[1] - a[1]);
        sx += (a[0] + b[0]) / 2 * l; sy += (a[1] + b[1]) / 2 * l; sum += l;
      });
      const c = [sx / sum, sy / sum];
      shape.forEach((a, j) => {
        const b = shape[(j + 1) % shape.length], ex = b[0] - a[0], ey = b[1] - a[1], l = hypot(ex, ey);
        if (l < 1e-5) return;
        // Distance to the lead is linear inside each fan triangle, so it stays exact at any zoom.
        const d = abs(ex * (c[1] - a[1]) - ey * (c[0] - a[0])) / l;
        [[a, 0], [b, 0], [c, d]].forEach(([p, lead]) => index.push(
          vertex(B[name + i], V3(side * p[0], p[1], 0), Z, p, tint(p, seed), [PANE, seed, 0, lead], [flex, 1, 1])));
      });
    }));
  });

  // Two silk tails, broad in the middle, swallow-cut at the end.
  const path = new THREE.CatmullRomCurve3([[0.17, 2.1, -0.22], [0.42, 1.84, -0.36], [0.82, 1.54, -0.4], [1.12, 1.12, -0.3],
    [1.08, 0.74, -0.18], [0.84, 0.46, -0.14], [0.64, 0.31, -0.2]].map(p => V3(...p)));
  const half = scalar([0.05, 0.1, 0.125, 0.13, 0.135, 0.15, 0.13]);
  SIDES.forEach((s, i) => add('sash' + i, 6, 34, (u, v) => {
    const a = u * 2 - 1, k = clamp(v, 0, 1), t = path.getTangent(k), w = V3(t.y, -t.x, 0).normalize();
    const twist = 0.75 * sin(k * 5 - 0.6);
    const p = path.getPoint(k).addScaledVector(w, a * half(k) * cos(twist));
    p.z += a * half(k) * sin(twist) + 0.025 * (1 - a * a);
    p.addScaledVector(t, 0.17 * smooth((k - 0.8) * 5) * (abs(a) - 0.25 + 0.3 * a));
    p.x *= s;
    return p;
  }, { kind: SASH, color: (u, v) => mix3(rgb('#4d3672'), rgb('#a985a8'), smooth(v * 1.25 - 0.25)), flex: 3, open: true,
    uv: (u, v) => [u * 2 - 1, v], trim: (u, v) => [(1 - abs(u * 2 - 1)) * half(v), (1 - v) * 1.5] }));
  return build();
}

// ---------------------------------------------------------------- shading

const vertexShader = /* glsl */`
#include <skinning_pars_vertex>
uniform float swell, uTime, uTrail;
uniform vec2 uCurl;
attribute vec3 paint, aux;        // aux: flex group, distances to the plate's side and end
attribute vec4 look;              // kind, gloss, ink width, distance to a drawn line
varying vec3 vNormalW, vWorld, vPaint, vAux;
varying vec4 vLook;
varying vec2 vUv;
void main() {
  vec3 p = position, n = normal;
  if (aux.x > 0.5 && aux.x < 2.5) {
    // Roll the wing about its chord like a sheet of film, tip leading.
    float k = aux.x < 1.5 ? uCurl.x : uCurl.y;
    k = abs(k) < 1e-3 ? 1e-3 : k;
    float side = p.x < 0.0 ? -1.0 : 1.0, th = k * abs(p.x), s = sin(th), c = cos(th);
    float nx = n.x * side;
    p = vec3(side * (s / k - p.z * s), p.y, (1.0 - c) / k + p.z * c);
    n = vec3(side * (nx * c - n.z * s), n.y, nx * s + n.z * c);
  } else if (aux.x > 2.5) {
    float t = uv.y, side = p.x < 0.0 ? -1.0 : 1.0;
    p.x += side * t * (0.11 * sin(uTime * 1.9 - t * 5.0) + 0.03 * sin(uTime * 3.1 - t * 9.0 + side));
    p.y += t * t * uTrail * 0.45;
    p.z += t * (0.13 * cos(uTime * 1.5 - t * 6.0 + side * 0.7) - uTrail * 0.75);
  }
  mat4 joint = bindMatrixInverse * getBoneMatrix(skinIndex.x);
  n = mat3(joint) * n;
  p = (joint * vec4(p, 1.0)).xyz + normalize(n) * look.z * swell;
  vec4 world = modelMatrix * vec4(p, 1.0);
  vNormalW = mat3(modelMatrix) * n;
  vWorld = world.xyz; vPaint = paint; vLook = look; vUv = uv; vAux = aux;
  gl_Position = projectionMatrix * viewMatrix * world;
}`;

const common = /* glsl */`
uniform float hit, uGlow, uTime;
varying vec3 vNormalW, vWorld, vPaint, vAux;
varying vec4 vLook;
varying vec2 vUv;
const vec3 INK = vec3(0.012, 0.006, 0.020);
const vec3 GILT = vec3(0.610, 0.361, 0.095);
float band(float e, float x) { float w = 0.010 + fwidth(x) * 0.7; return smoothstep(e - w, e + w, x); }
float under(float e, float x) { float w = fwidth(x) * 0.75 + 1e-5; return 1.0 - smoothstep(e - w, e + w, x); }
// Distance to the wall of a unit honeycomb, 0 at the wall and 0.5 at the centre. Repeats every 1 in x.
float comb(vec2 p) {
  vec2 s = vec2(1.0, 1.7320508), a = mod(p, s) - s * 0.5, b = mod(p - s * 0.5, s) - s * 0.5;
  vec2 g = abs(dot(a, a) < dot(b, b) ? a : b);
  return 0.5 - max(dot(g, s * 0.5), g.x);
}`;

const fillShader = common + /* glsl */`
void main() {
  vec3 right = vec3(viewMatrix[0][0], viewMatrix[1][0], viewMatrix[2][0]);
  vec3 up = vec3(viewMatrix[0][1], viewMatrix[1][1], viewMatrix[2][1]);
  vec3 view = vec3(viewMatrix[0][2], viewMatrix[1][2], viewMatrix[2][2]);
  vec3 key = normalize(-0.52 * right + 0.74 * up + 0.52 * view);      // over the viewer's left shoulder
  vec3 n = normalize(vNormalW);
  float kind = floor(vLook.x + 0.5), gloss = vLook.y;
  float d = dot(n, key) * 0.5 + 0.5, facing = max(dot(n, view), 0.0), edge = 1.0 - facing;
  float back = dot(n, normalize(0.8 * right - 0.35 * up + 0.12 * view));
  vec2 m = vec2(dot(n, right), dot(n, up));                            // painted reflections live here
  vec3 h = normalize(view + key);
  vec2 q = vec2(dot(n - h, right), dot(n - h, up));
  float r = length(q);
  float arc = band(-0.045, -abs(r - 0.36)) * band(0.74, dot(q, vec2(-0.6, 0.8)) / max(r, 1e-3));
  float bead = under(1.0, length(q / vec2(0.17, 0.085)));
  float comber = comb(vUv), combWidth = fwidth(comber);

  // Violet enamel: midnight, plum, violet, lilac; it cools and lightens toward the top of each plate.
  vec3 base = vPaint * mix(1.18, 0.80, clamp(vUv.y, 0.0, 1.0));
  vec3 enamel = base * vec3(0.24, 0.20, 0.33);
  enamel = mix(enamel, base * vec3(0.55, 0.50, 0.64), band(0.40, d));
  enamel = mix(enamel, base * vec3(1.02, 1.0, 1.06), band(0.665, d));
  enamel = mix(enamel, base * vec3(1.55, 1.62, 1.50) + vec3(0.012, 0.010, 0.022), band(0.885, d));
  enamel += vec3(0.060, 0.035, 0.135) * band(0.60, back) * band(0.40, edge);    // cool bounce on the far side
  enamel = mix(enamel, vec3(0.80, 0.72, 0.98), clamp(max(arc * 0.75, bead), 0.0, 1.0) * gloss * 0.88);

  // Antique gold with a stacked horizon reflection.
  vec3 gp = kind > 0.5 && kind < 2.5 ? vPaint : GILT;
  float horizon = m.y + 0.25 * m.x;
  vec3 metal = gp * vec3(0.23, 0.17, 0.16);
  metal = mix(metal, gp * vec3(0.55, 0.47, 0.40), band(0.40, d));
  metal = mix(metal, gp * vec3(1.02, 1.03, 1.0), band(0.63, d));
  metal = mix(metal, gp * vec3(1.42, 1.62, 1.95) + 0.02, band(0.86, d));
  metal = mix(metal, gp * vec3(0.42, 0.33, 0.28), band(-0.30, horizon) * (1.0 - band(-0.12, horizon)) * 0.6);
  metal += gp * vec3(0.34, 0.24, 0.22) * band(0.62, back);
  metal = mix(metal, vec3(1.0, 0.93, 0.70), bead * 0.9);

  vec3 col = enamel;
  if (kind < 0.5) {
    float trim = min(vAux.y, vAux.z);
    col = mix(col, INK, under(0.036, trim) * 0.92);
    col = mix(col, metal, under(0.027, trim));
  } else if (kind < 2.5) {
    col = metal;
    if (kind > 1.5) {                                                  // scrollwork chased into the gorget
      vec2 e = vec2(abs(vUv.x) * 5.2, vUv.y * 5.0);
      float scroll = abs(sin(e.x + 1.3 * sin(e.y * 1.4)) * 0.62 + cos(e.y * 1.7 - 0.9 * sin(e.x * 2.0)) * 0.55);
      float field = step(0.14, vUv.y) * step(vUv.y, 0.86);
      col = mix(col, gp * vec3(0.20, 0.13, 0.12), under(0.10, scroll) * field * 0.85);
      col = mix(col, gp * 0.22, under(0.025, abs(abs(vUv.y - 0.5) - 0.37)) * 0.8);
    }
  } else if (kind < 3.5) {
    // Blackened joints and talons: a cool strip on each side.
    col = vPaint * mix(vec3(0.30, 0.28, 0.36), vec3(0.95), band(0.52, d));
    col = mix(col, vPaint * 1.9 + vec3(0.01, 0.01, 0.018), band(0.84, d));
    col += vec3(0.045, 0.030, 0.085) * band(0.62, back);
    col = mix(col, vec3(0.62, 0.58, 0.72), bead * 0.65);
  } else if (kind < 4.5) {
    // Obsidian mask: black lacquer, plum depth at the chin, studio window and long side light.
    col = mix(vec3(0.0035, 0.003, 0.007), vec3(0.050, 0.022, 0.095), smoothstep(0.1, -0.85, m.y));
    col += vec3(0.030, 0.026, 0.050) * (1.0 - smoothstep(0.0, 0.62, length((m - vec2(0.25, 0.35)) * vec2(1.0, 1.4))));
    vec2 g = m - vec2(-0.36, 0.42); g.x += g.y * 0.45;
    float pane = max(abs(g.x) - (0.115 + g.y * 0.35), abs(g.y) - 0.17);
    col = mix(col, vec3(0.86, 0.84, 0.97), under(0.0, pane) * smoothstep(-0.20, 0.10, g.y));
    vec2 g2 = m - vec2(-0.58, 0.16); g2.x += g2.y * 0.3;
    col = mix(col, vec3(0.34, 0.31, 0.46), under(0.0, max(abs(g2.x) - 0.022, abs(g2.y) - 0.13)) * 0.8);
    float side = abs(length(m - vec2(-0.05, 0.03)) - 0.80);
    col = mix(col, vec3(0.26, 0.18, 0.44), under(0.026, side) * smoothstep(0.25, 0.55, m.x) * (1.0 - smoothstep(0.35, 0.6, abs(m.y + 0.1))));
  } else if (kind < 5.5) {
    // Lit turquoise cabochon.
    float glint = under(1.0, length((m - vec2(-0.24, 0.42)) / vec2(0.24, 0.19)));
    col = mix(vPaint * 0.42, vPaint, band(0.45, d));
    col = mix(col, vec3(0.30, 0.95, 0.82), under(0.62, length(m - vec2(0.14, -0.26))) * (0.62 + 0.3 * uGlow));
    col = mix(col, vec3(0.003, 0.055, 0.075), band(0.70, edge));
    col = mix(col, vec3(0.90, 1.0, 0.97), glint);
  } else {
    // Honey lantern. Light pools low and toward the viewer, comb walls hang inside the glass.
    float heat = clamp(uGlow, 0.0, 2.2);
    float pool = length((m - vec2(0.06, -0.30)) * vec2(1.0, 0.85));
    col = mix(vec3(0.42, 0.105, 0.006), vec3(0.88, 0.32, 0.012), smoothstep(1.0, 0.55, pool));
    col = mix(col, vec3(1.0, 0.56, 0.030), band(-0.66, -pool));
    col = mix(col, vec3(1.0, 0.79, 0.13), band(-0.42 - 0.14 * heat, -pool) * 0.92);
    col = mix(col, vec3(1.0, 0.93, 0.44), smoothstep(0.34 + 0.16 * heat, 0.0, pool) * min(0.30 + 0.45 * heat, 1.0));
    float wall = 1.0 - smoothstep(0.030, 0.030 + combWidth * 1.4, comber);
    float inner = 1.0 - smoothstep(0.020, 0.020 + combWidth * 1.4, abs(comber - 0.085));
    col = mix(col, vec3(0.56, 0.17, 0.006), inner * 0.38);
    col = mix(col, vec3(1.0, 0.80, 0.22), wall * 0.85);
    vec2 cell = vUv * vec2(1.0, 1.4), id = floor(cell);                // rising bubbles
    vec2 seed = fract(sin(vec2(dot(id, vec2(127.1, 311.7)), dot(id, vec2(269.5, 183.3)))) * 43758.5453);
    float bubble = length(fract(cell) - 0.25 - seed * 0.5) - 0.035 - 0.07 * seed.x;
    col = mix(col, vec3(1.0, 0.90, 0.46), under(0.0, bubble) * step(0.52, seed.y) * 0.9);
    col = mix(col, vec3(0.36, 0.085, 0.004), band(0.74, edge) * 0.8);
    vec2 g = m - vec2(-0.44, 0.40); g.x += g.y * 0.5;
    col = mix(col, vec3(1.0, 0.97, 0.80), under(0.0, max(abs(g.x) - 0.085, abs(g.y) - 0.21)) * 0.92);
    col = mix(col, vec3(1.0, 0.74, 0.22), under(0.03, abs(length(m) - 0.86)) * band(0.35, m.x - 0.3 * m.y) * 0.8);
    col *= 0.93 + 0.09 * heat;
  }

  float line = under(0.004, vLook.w);
  float contour = kind > 3.5 && kind < 4.5 ? 0.88 : 0.80;
  col = mix(col, INK + vPaint * 0.03, max(line * 0.85, 0.78 * band(contour, edge)));
  gl_FragColor = vec4(mix(clamp(col, 0.0, 1.0), vec3(1.0, 0.93, 0.98), hit * 0.85), 1.0);
  #include <colorspace_fragment>
}`;

const inkShader = common + /* glsl */`
void main() {
  vec3 ink = vPaint * 0.045 + vec3(0.007, 0.003, 0.010);
  gl_FragColor = vec4(mix(ink, vec3(0.55, 0.28, 0.62), hit * 0.7), 1.0);
  #include <colorspace_fragment>
}`;

const glassShader = common + /* glsl */`
void main() {
  vec3 right = vec3(viewMatrix[0][0], viewMatrix[1][0], viewMatrix[2][0]);
  vec3 up = vec3(viewMatrix[0][1], viewMatrix[1][1], viewMatrix[2][1]);
  vec3 view = vec3(viewMatrix[0][2], viewMatrix[1][2], viewMatrix[2][2]);
  vec3 key = normalize(-0.52 * right + 0.74 * up + 0.52 * view);
  vec3 n = normalize(vNormalW);
  if (dot(n, view) < 0.0) n = -n;
  float d = dot(n, key) * 0.5 + 0.5;
  vec3 col; float alpha;

  if (vLook.x < 7.5) {
    float lead = vLook.w, seed = vLook.y;
    float fine = comb(vUv * 8.6 + vec2(0.31, 0.12)), fw = fwidth(fine), lw = fwidth(lead) * 0.75 + 1e-5;
    // Each pane is darker by the lead and clear in the middle, like poured glass.
    col = vPaint * mix(0.78, 1.10, smoothstep(0.015, 0.13, lead)) * (0.93 + 0.14 * seed);
    col = mix(col, vec3(1.0, 0.98, 0.94), 0.16 * smoothstep(0.05, 0.16, lead));
    float visible = 1.0 - smoothstep(0.16, 0.42, fw);
    float web = (1.0 - smoothstep(0.035, 0.035 + fw * 1.4, fine)) * visible;
    col = mix(col, mix(vec3(1.0, 0.97, 0.86), vPaint * 0.62, 0.22), web * 0.55);
    col = mix(col, col * 1.12 + 0.03, step(0.72, fract(seed * 7.0 + floor(fine * 2.0) * 0.3)) * 0.6);
    // Broad window streaks slide as the wing turns.
    float slide = vUv.x * 0.9 + vUv.y * 0.75 + dot(n, right) * 0.9 + dot(n, up) * 0.5;
    float streak = abs(fract(slide * 0.8) - 0.5);
    col = mix(col, vec3(1.0), (under(0.045, streak) * 0.42 + under(0.012, abs(streak - 0.085)) * 0.34) * smoothstep(0.012, 0.03, lead));
    col *= mix(0.74, 1.04, band(0.47, d));
    alpha = 0.84;

    float cameInk = 1.0 - smoothstep(0.0225 - lw, 0.0225 + lw, lead), came = 1.0 - smoothstep(0.0150 - lw, 0.0150 + lw, lead);
    vec3 gilt = GILT * mix(0.85, 1.35, band(0.62, d));
    gilt = mix(gilt, vec3(0.98, 0.79, 0.42), (1.0 - smoothstep(0.003, 0.003 + lw * 1.5, lead)) * 0.65);
    col = mix(col, vec3(0.105, 0.045, 0.040), cameInk * 0.82);
    col = mix(col, gilt, came);
    alpha = mix(alpha, 1.0, cameInk);

    if (vAux.x < 1.5) {
      // Eye spot: gold almond, coral lids, turquoise iris. Drawn last so no lead crosses it.
      vec2 e = vUv - vec2(${EYE[0].toFixed(3)}, ${EYE[1].toFixed(3)});
      e = mat2(0.990, 0.139, -0.139, 0.990) * e;
      float x = clamp(abs(e.x) / 0.345, 0.0, 1.0);
      float lid = abs(e.y) - 0.205 * (1.0 - x * x) + max(abs(e.x) - 0.345, 0.0);
      float iris = length(e), inEye = under(0.0, lid);
      vec3 eye = mix(vec3(0.98, 0.37, 0.26), vec3(1.0, 0.73, 0.35), smoothstep(-0.02, -0.12, lid));
      eye = mix(eye, vec3(1.0, 0.86, 0.60), under(0.010, abs(lid + 0.052)) * 0.8);
      eye = mix(eye, vec3(0.012, 0.030, 0.050), under(0.148, iris));
      vec3 ring = mix(vec3(0.010, 0.31, 0.33), vec3(0.05, 0.74, 0.66), smoothstep(-0.12, 0.10, e.y));
      ring = mix(ring, vec3(0.42, 1.0, 0.86), under(0.012, abs(iris - 0.106)) * (0.55 + 0.4 * min(uGlow, 1.0)));
      float spokes = abs(fract(atan(e.y, e.x) * 3.8197) - 0.5);
      ring = mix(ring, ring * 0.62, under(0.10, spokes) * step(0.088, iris));
      eye = mix(eye, ring, under(0.131, iris));
      eye = mix(eye, vec3(0.004, 0.010, 0.022), under(0.066, iris));
      eye = mix(eye, vec3(0.93, 1.0, 0.98), max(under(0.026, length((e - vec2(-0.052, 0.062)) * vec2(1.0, 1.3))), under(0.012, length(e - vec2(0.055, -0.058)))));
      eye = mix(eye, vec3(0.105, 0.045, 0.040), under(0.034, abs(lid)) * 0.9);
      eye = mix(eye, mix(GILT, vec3(0.98, 0.79, 0.42), under(0.007, abs(lid - 0.004))), under(0.022, abs(lid)));
      float whole = max(inEye, under(0.034, abs(lid)));
      col = mix(col, eye, whole);
      alpha = mix(alpha, 1.0, whole);
    }
    col *= 1.0 + 0.10 * max(uGlow - 0.8, 0.0);
  } else {
    // Silk tails: opaque violet at the hip, sheer mauve at the ends, veined in gold.
    float t = vUv.y, side = min(vAux.y, vAux.z);
    float vein = comb(vec2(vUv.x * 1.25 + 0.5, t * 13.0)), fw = fwidth(vein);
    col = vPaint * mix(vec3(0.52, 0.48, 0.62), vec3(1.0), band(0.56, d));
    col = mix(col, vPaint * 1.45 + 0.02, band(0.80, d) * 0.8);
    col = mix(col, vec3(0.72, 0.55, 0.80), under(0.09, abs(vUv.x + 0.32 - 0.2 * sin(t * 9.0))) * 0.28);
    float patches = smoothstep(0.05, 0.3, sin(t * 15.0 - 1.0 + vUv.x) + 0.35);
    col = mix(col, GILT * 1.25, (1.0 - smoothstep(0.035, 0.035 + fw * 1.4, vein)) * patches * 0.85);
    col = mix(col, INK, under(0.030, side) * 0.8);
    col = mix(col, GILT * mix(0.8, 1.35, band(0.56, d)), under(0.021, side));
    col = mix(col, INK * 2.0, under(0.006, side));
    alpha = mix(0.98, 0.74, smoothstep(0.35, 1.0, t));
    alpha = mix(alpha, 1.0, under(0.030, side));
  }
  gl_FragColor = vec4(mix(clamp(col, 0.0, 1.0), vec3(1.0, 0.95, 0.99), hit * 0.8), alpha);
  #include <colorspace_fragment>
}`;

// ---------------------------------------------------------------- vesper

let bodyGeometry, glassGeometry;

export function createModel() {
  bodyGeometry ??= buildBody();
  glassGeometry ??= buildGlass();

  const root = new THREE.Group();
  root.name = 'vesper';
  const bones = [];
  DEFS.forEach(({ parent, at }) => {
    const b = new THREE.Bone();
    b.rotation.order = 'YXZ';
    b.position.copy(at);
    if (parent >= 0) b.position.sub(DEFS[parent].at);
    (parent >= 0 ? bones[parent] : root).add(b);
    bones.push(b);
  });
  const bone = name => bones[B[name]], two = name => [bone(name + 0), bone(name + 1)];

  const shared = {
    hit: { value: 0 }, uTime: { value: 0 }, uTrail: { value: 0 }, uGlow: { value: 0.5 }, uCurl: { value: new THREE.Vector2() },
  };
  const material = (fragmentShader, swell, options = {}) => new THREE.ShaderMaterial({
    vertexShader, fragmentShader, toneMapped: false, ...options, uniforms: { ...shared, swell: { value: swell } },
  });
  const skeleton = new THREE.Skeleton(bones, bones.map(() => new THREE.Matrix4()));
  [
    [bodyGeometry, material(fillShader, 0), 1],
    [bodyGeometry, material(inkShader, 1, { side: THREE.BackSide }), 2],
    [glassGeometry, material(glassShader, 0, { side: THREE.DoubleSide, transparent: true, forceSinglePass: true }), 3],
  ].forEach(([geometry, mat, order]) => {
    const mesh = new THREE.SkinnedMesh(geometry, mat);
    mesh.frustumCulled = false;
    mesh.renderOrder = order;
    mesh.bind(skeleton, new THREE.Matrix4());
    root.add(mesh);
  });

  const update = createVesperMotion(bone, two, shared);
  const contacts = [
    { node: bone('abdomen'), y: .45 - 1.96, z: BELLY_Z + .05, width: 1.41 },
    ...two('foot').map(node => ({ node, y: -.275, z: .1, width: .91 })),
  ];
  return { root, update, contacts };
}

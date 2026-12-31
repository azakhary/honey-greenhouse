import * as THREE from 'three';
import { createCamelliaMotion } from './motion/camellia.js';

// Camellia: ivory crane boss with a scarlet fan tail and scimitar wings.
// One rigidly skinned geometry, drawn twice (paint + ink) = 2 draws.
// Metres, +Y up, +Z forward. Parts are authored in the rest pose, in model space,
// except bones marked `local` (fan petals, legs), whose parts live in bone space.

const { PI, sin, cos, abs, min, max, sqrt, hypot, floor } = Math;
const TAU = PI * 2;
const V3 = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
const clamp = THREE.MathUtils.clamp, lerp = THREE.MathUtils.lerp;
const along = v => (1 - cos(PI * v)) / 2;
const rgb = hex => new THREE.Color(hex).toArray();
const mix = (a, b, t) => a.map((x, i) => lerp(x, b[i], clamp(t, 0, 1)));

const IVORY = rgb('#f4ecdb'), BONE = rgb('#dccdb6'), SCARLET = rgb('#cf2434'), CRIMSON = rgb('#8f1226');
const CORAL = rgb('#e8505a'), PINK = rgb('#f7bdb8'), ROSE = rgb('#dc5662');
const GOLD = rgb('#cf9f4c'), BRONZE = rgb('#9a6b35'), GRAPHITE = rgb('#4b4541'), PITCH = rgb('#2a2726');
const SILVER = rgb('#d3dae0'), AMBER = rgb('#ffa51c'), TEAL = rgb('#28c4b4');

// Paint kinds understood by the shader.
const ENAMEL = 0, CRACKLE = 1, IRON = 2, METAL = 3, PETAL = 4, BLOSSOM = 5, GEM = 6, EYE = 7, BLADE = 8, FEATHER = 9;
const SIDES = [1, -1];                                  // +X is the crane's own left

// ---------------------------------------------------------------- skeleton

const RIG = [], J = {};
function joint(name, parent, x, y, z, local = false) {
  J[name] = RIG.length;
  RIG.push({ parent, p: V3(x, y, z), local });
}
const HIP = [0.27, 1.93, -0.02], UPPER = 0.93, LOWER = 0.90, FOOT_Y = 0.16;
const NECK = [V3(0, 2.50, 0.36), V3(0, 2.76, 0.31), V3(0, 3.03, 0.17), V3(0, 3.29, 0.06), V3(0, 3.51, 0.05), V3(0, 3.67, 0.16)];
const FAN = V3(0, 2.60, -0.66), OUTER = 11, INNER = 9, OUTER_STEP = 0.40, INNER_STEP = 0.44;

joint('body', null, 0, 1.95, 0);
for (let i = 0; i < 5; i++) joint('neck' + i, i ? 'neck' + (i - 1) : 'body', ...NECK[i].toArray());
joint('head', 'neck4', ...NECK[5].toArray());
joint('jaw', 'head', 0, 3.67, 0.36);
joint('crest', 'head', 0, 3.78, 0.08);
SIDES.forEach((s, i) => {
  joint('arm' + i, 'body', s * 0.46, 2.36, 0.12);
  joint('blade' + i, 'arm' + i, s * 0.98, 2.48, 0.22);
  joint('cover' + i, 'body', s * 0.38, 2.17, -0.14);
  joint('skirt' + i, 'body', s * 0.38, 2.15, -0.16);
  joint('upper' + i, null, 0, 0, 0, true);
  joint('lower' + i, null, 0, 0, 0, true);
  joint('foot' + i, null, 0, 0, 0, true);
  joint('toes' + i, 'foot' + i, 0, -0.03, 0.05, true);
});
joint('fan', 'body', ...FAN.toArray());
for (let i = 0; i < OUTER; i++) joint('outer' + i, 'fan', FAN.x, FAN.y, FAN.z - 0.028 * abs(i - 5), true);
for (let i = 0; i < INNER; i++) joint('inner' + i, 'fan', FAN.x, FAN.y, FAN.z + 0.075 - 0.012 * abs(i - 4), true);

// ---------------------------------------------------------------- sculpting

const knots = table => v => {
  if (v <= table[0][0]) return table[0][1];
  for (let i = 1; i < table.length; i++) {
    const [a, x] = table[i - 1], [b, y] = table[i];
    if (v <= b) return lerp(x, y, (v - a) / (b - a));
  }
  return table[table.length - 1][1];
};
const steps = n => Array.from({ length: n + 1 }, (_, i) => i / n);

function sculptor() {
  const data = { position: [], normal: [], uv: [], paint: [], look: [], skinIndex: [], skinWeight: [] };
  const index = [], E = 0.002;

  /** Closed parametric surface shape(u, v); u wraps around. */
  function add(boneName, nu, rows, shape, opt = {}) {
    const { color = IVORY, kind = ENAMEL, rim = 0, gloss = 1, ink = 0.012, e = () => 1, uv = (u, v) => [u, v], tips = false } = opt;
    const vs = Array.isArray(rows) ? rows : steps(rows), nv = vs.length - 1, bone = J[boneName];
    const start = data.position.length / 3, points = [], normals = [], tris = [], centre = V3();
    const lead = tips && shape(0.25, 0.97).add(shape(0.75, 0.97)).multiplyScalar(-0.5).add(shape(0.25, 1)).normalize();
    const tail = tips && shape(0.25, 0.03).add(shape(0.75, 0.03)).multiplyScalar(-0.5).add(shape(0.25, 0)).normalize();
    vs.forEach((v, j) => {
      for (let i = 0; i <= nu; i++) {
        const u = i / nu, w = clamp(v, 0.004, 0.996), p = shape(u, v);
        const n = shape(u + E, w).sub(shape(u - E, w)).cross(shape(u, w + E).sub(shape(u, w - E))).normalize();
        points.push(p); normals.push(n); centre.add(p);
        data.uv.push(...uv(u, v));
        data.paint.push(...(typeof color === 'function' ? color(u, v) : color));
        data.look.push(kind + 0.01 + rim * 10, gloss, ink, e(u, v));
        data.skinIndex.push(bone, 0, 0, 0);
        data.skinWeight.push(1, 0, 0, 0);
        if (i < nu && j < nv) {
          const a = j * (nu + 1) + i, b = a + 1, c = a + nu + 1, d = c + 1;
          tris.push([a, b, d], [a, d, c]);
        }
      }
    });
    centre.divideScalar(points.length);
    const A = V3(), B = V3(), C = V3();
    const volume = tris.reduce((sum, [a, b, c]) => sum + A.subVectors(points[a], centre)
      .dot(C.crossVectors(B.subVectors(points[b], centre), points[c].clone().sub(centre))), 0);
    const face = volume < 0 ? -1 : 1;
    normals.forEach((n, k) => {
      n.multiplyScalar(face);
      const row = floor(k / (nu + 1));
      if (tips && row === nv) n.copy(lead);              // points of thin plates carry their ink outward
      if (tips && row === 0) n.lerp(tail, 0.6).normalize();
      data.normal.push(n.x, n.y, n.z);
      data.position.push(...points[k].toArray());
    });
    tris.forEach(([a, b, c]) => index.push(start + a, start + (face > 0 ? b : c), start + (face > 0 ? c : b)));
  }

  /** Thin lens-section plate. Half widths come from [v, metres] tables; place(x, y, z) lays it in space. */
  function plate(bone, { L, w, left = w, place, t = 0.012, n = 5, sub = 1, metric = false, color, ...opt }) {
    const R = knots(w), Q = knots(left);
    const rows = [...new Set([...w, ...left].map(k => k[0]).concat(steps(sub)))].sort((a, b) => a - b)
      .filter((v, i, all) => !i || v === 1 || v - all[i - 1] > 0.012);
    const line = (f, sign) => rows.map(v => [sign * f(v), v * L]);
    const outline = [...line(Q, -1), ...line(R, 1).reverse()];
    // measured from the middle of the section, so an edge may cross the spine without folding the sheet
    const at = (u, v) => { const c = cos(TAU * u), r = R(v), q = Q(v); return [(r - q) / 2 + c * (r + q) / 2, v * L, c]; };
    add(bone, n * 2, rows, (u, v) => {
      const [x, y] = at(u, v), wide = max(0, R(v) + Q(v)) / 0.08;
      return place(x, y, t * sin(TAU * u) * (0.2 + 0.8 * min(1, wide)));
    }, {
      tips: true, gloss: 0.3, color,
      uv: (u, v) => { const [x, y, c] = at(u, v); return metric ? [x, y] : [c, v]; },
      e: (u, v) => {
        const [x, y] = at(u, v);
        let best = 1;
        for (let i = 1; i < outline.length; i++) {
          const [ax, ay] = outline[i - 1], bx = outline[i][0] - ax, by = outline[i][1] - ay;
          const k = clamp(((x - ax) * bx + (y - ay) * by) / (bx * bx + by * by + 1e-9), 0, 1);
          best = min(best, hypot(x - ax - bx * k, y - ay - by * k));
        }
        return best;
      },
      ...opt,
    });
  }

  function build() {
    const geometry = new THREE.BufferGeometry(), size = { uv: 2, look: 4, skinIndex: 4, skinWeight: 4 };
    for (const [name, values] of Object.entries(data)) {
      const Type = name === 'skinIndex' ? THREE.Uint16BufferAttribute : THREE.Float32BufferAttribute;
      geometry.setAttribute(name, new Type(values, size[name] ?? 3));
    }
    return geometry.setIndex(index);
  }
  return { add, plate, build };
}

const egg = (cx, cy, cz, rx, ry, rz) => (u, v) => V3(
  cx + rx * sin(PI * v) * sin(TAU * u), cy + ry * sin(PI * v) * cos(TAU * u), cz + rz * cos(PI * v));

function tube(points, radius, flat = 1) {
  const curve = new THREE.CatmullRomCurve3(points);
  const ref = abs(curve.getTangent(0.5).y) < 0.9 ? V3(0, 1, 0) : V3(0, 0, 1);
  return (u, v) => {
    const k = along(v), t = curve.getTangent(k), a = V3().crossVectors(t, ref).normalize(), b = V3().crossVectors(t, a);
    const r = radius(k) * (1 - (1 - sin(PI * v)) ** 4);
    return curve.getPoint(k).addScaledVector(a, flat * r * cos(TAU * u)).addScaledVector(b, r * sin(TAU * u));
  };
}

/** Turned part: profile is a list of [radius, height along axis], closed at both ends. */
function lathe(o, axis, profile, sx = 1, sy = 1) {
  const z = axis.clone().normalize(), x = V3().crossVectors(abs(z.y) < 0.9 ? V3(0, 1, 0) : V3(0, 0, 1), z).normalize();
  const y = V3().crossVectors(z, x), n = profile.length - 1;
  const r = knots(profile.map((p, i) => [i / n, p[0]])), h = knots(profile.map((p, i) => [i / n, p[1]]));
  return (u, v) => o.clone().addScaledVector(x, r(v) * sx * sin(TAU * u)).addScaledVector(y, r(v) * sy * cos(TAU * u)).addScaledVector(z, h(v));
}
const coin = (r, h) => [[0, -h], [r * 0.88, -h], [r, -h * 0.6], [r, h * 0.6], [r * 0.86, h], [r * 0.7, h * 0.86], [0, h * 0.86]];
const dome = (r, h) => [[0, -h * 0.3], [r, -h * 0.3], [r, 0], [r * 0.86, h * 0.5], [r * 0.5, h * 0.87], [0, h]];
const domeUV = (u, v) => { const r = [0, 1, 1, 0.86, 0.5, 0], k = v * 5, i = min(4, floor(k)), q = lerp(r[i], r[i + 1], k - i); return [q * sin(TAU * u), q * cos(TAU * u)]; };

/** Local frame for plates: y runs along dir, z faces `face`; bow(x, y) lifts the sheet. */
function frame(o, dir, facing, bow = () => 0) {
  const y = dir.clone().normalize(), x = V3().crossVectors(y, facing).normalize(), z = V3().crossVectors(x, y);
  return (a, b, c) => o.clone().addScaledVector(x, a).addScaledVector(y, b).addScaledVector(z, c + bow(a, b));
}

const LEAF = (w, tip = 0.62) => [[0, w * 0.35], [0.14, w * 0.68], [0.32, w * 0.93], [0.48, w], [tip, w * 0.92], [0.78, w * 0.62], [0.9, w * 0.28], [1, 0]];
const PLUME = w => [[0, w * 0.3], [0.2, w * 0.7], [0.45, w], [0.68, w * 0.97], [0.82, w * 0.72], [0.92, w * 0.38], [1, 0]];

function buildCrane() {
  const { add, plate, build } = sculptor();
  const gem = (bone, o, axis, r, h, sx = 1, sy = 1, extra = {}) => add(bone, 16, 5, lathe(o, axis, dome(r, h), sx, sy),
    { kind: GEM, color: AMBER, uv: domeUV, gloss: 1, ink: 0.004, ...extra });
  const turned = (bone, o, axis, profile, color, opt = {}) => add(bone, opt.nu ?? 14, profile.length - 1,
    lathe(o, axis, profile, opt.sx, opt.sy), { color, kind: color === PITCH || color === GRAPHITE ? IRON : METAL, ink: 0.008, ...opt });

  // ---- torso: one ivory porcelain egg, tail lifted toward the fan
  const BY = 2.19, RX = 0.43, RY = 0.52, RZ = 0.575, CZ = -0.055;
  add('body', 32, 20, (u, v) => {
    const a = TAU * (u - 0.5), k = along(v), s = sin(PI * v);
    return V3(RX * s * sin(a), BY + 0.24 * k * k + RY * s * cos(a) * (1 - 0.18 * k), CZ + RZ - 2 * RZ * k);
  }, { kind: CRACKLE, uv: (u, v) => [u * 10, v * 6], color: (u, v) => mix(IVORY, BONE, 0.75 * max(0, abs(u - 0.5) * 2.4 - 0.55)), ink: 0.015 });

  // ---- breast jewel and the drawn scarlet blossom around it
  const chestZ = (x, y) => CZ + RZ * sqrt(max(0.03, 1 - (x / RX) ** 2 - ((y - BY) / RY) ** 2));
  const chest = (ox, oy, angle, lift) => (x, y, z) => {
    const X = ox + x * cos(angle) + y * sin(angle), Y = oy - x * sin(angle) + y * cos(angle);
    return V3(X, Y, chestZ(X, Y) + z + lift);
  };
  const scarlet = (u, v) => mix(CRIMSON, SCARLET, 0.25 + v * 1.2);
  plate('body', { L: 0.23, w: LEAF(0.075), place: chest(0, 2.385, 0, 0.022), color: scarlet, rim: 0.011, t: 0.016 });
  plate('body', { L: 0.21, w: LEAF(0.062), place: chest(0, 2.17, PI, 0.014), color: GOLD, kind: METAL, t: 0.016 });
  SIDES.forEach(s => {
    plate('body', { L: 0.33, w: LEAF(0.072), place: chest(s * 0.07, 2.36, s * 0.62, 0.016), color: scarlet, rim: 0.011, t: 0.014 });
    plate('body', { L: 0.25, w: LEAF(0.055), place: chest(s * 0.09, 2.27, s * 1.12, 0.012), color: scarlet, rim: 0.010, t: 0.014 });
  });
  const J0 = V3(0, 2.29, 0.515), JA = V3(0, 0.1, 1);
  turned('body', J0, JA, coin(0.145, 0.045), GOLD, { sy: 1.28, nu: 24 });
  turned('body', J0.clone().add(V3(0, 0.002, 0.02)), JA, coin(0.118, 0.03), PITCH, { sy: 1.28, nu: 20 });
  gem('body', J0.clone().add(V3(0, 0.004, 0.035)), JA, 0.106, 0.075, 1, 1.28);

  // ---- neck: graphite vertebrae under overlapping ivory nape shells
  const neck = new THREE.CatmullRomCurve3(NECK), NR = k => 0.142 - 0.064 * k;
  turned('body', V3(0, 2.52, 0.34), V3(0, 1, -0.22), [[0, -0.12], [0.24, -0.1], [0.235, -0.04], [0.19, 0.02], [0.165, 0.05], [0, 0.05]], SCARLET, { kind: ENAMEL, nu: 22 });
  for (let i = 0; i < 6; i++) {
    const a = lerp(0.85, TAU - 0.85, i / 5), x = sin(a), z = cos(a), back = i === 2 || i === 3 ? 0.07 : 0;
    plate('body', {
      L: 0.25 + back, w: LEAF(0.095), t: 0.013, rim: 0.012, color: scarlet,
      place: frame(V3(x * 0.17, 2.49, 0.34 + z * 0.17), V3(x * 0.42, 0.9, z * 0.42 - 0.12), V3(x, 0, z), (p, q) => -1.8 * p * p + 0.5 * q * q),
    });
  }
  for (let i = 0; i < 5; i++) {
    const bone = 'neck' + i, at = f => clamp((i + f) / 5, 0, 1);
    add(bone, 10, 5, tube([neck.getPoint(at(-0.25)), neck.getPoint(at(0.5)), neck.getPoint(at(1.2))], k => NR(at(k)) * 0.86), { kind: IRON, color: PITCH, ink: 0.006 });
    for (let j = 0; j < 3; j++) {
      const k = at((j + 0.5) / 3), r = NR(k);
      turned(bone, neck.getPoint(k), neck.getTangent(k), [[0, -0.042], [r * 0.9, -0.042], [r * 1.05, -0.028], [r, 0.02], [r * 0.9, 0.034], [0, 0.034]], GRAPHITE, { nu: 14 });
    }
    const L = 0.36, W = NR(at(0.5)) * 1.25;
    plate(bone, {
      L, w: [[0, W * 0.42], [0.08, W * 0.8], [0.2, W], [0.55, W * 0.92], [0.8, W * 0.62], [0.93, W * 0.3], [1, 0]], t: 0.014, gloss: 0.9,
      color: (u, v) => mix(BONE, IVORY, v * 2.2 + 0.2),
      place: (x, y, z) => {
        const k = at(-0.1 + 1.35 * y / L), c = neck.getPoint(k), t = neck.getTangent(k), a = x / NR(k);
        return c.addScaledVector(V3(sin(a), cos(a) * t.z, -cos(a) * t.y), NR(k) * 1.08 + z + 0.034 - 0.022 * y / L);
      },
    });
    if (i % 2 === 1) SIDES.forEach(s => {
      const k = at(0.55);
      turned(bone, neck.getPoint(k).add(V3(s * NR(k), 0, 0)), V3(s, 0, 0.1), coin(0.034, 0.026), GOLD, { nu: 10 });
    });
  }
  SIDES.forEach(s => turned('body', V3(s * 0.15, 2.64, 0.40), V3(s, 0.1, 0.5), coin(0.036, 0.026), GOLD, { nu: 10 }));

  // ---- head
  const HX = 0.118, HY = 0.125, HZ = 0.225, HC = V3(0, 3.71, 0.215);
  add('head', 20, 14, (u, v) => {
    const p = egg(0, 0, 0, HX, HY, HZ)(u, v), f = clamp(p.z / HZ, -1, 1);
    p.x *= 1 - 0.18 * max(f, 0) ** 2;
    if (p.y < 0) p.y *= 0.82;
    return p.add(HC);
  }, { color: (u, v) => mix(IVORY, BONE, v > 0.8 ? 0.6 : 0), ink: 0.012, gloss: 0.8 });
  const crown = (x, z) => HC.y + HY * sqrt(max(0.05, 1 - (x / HX) ** 2 - ((z - HC.z) / HZ) ** 2));
  plate('head', {                                         // scarlet crown
    L: 0.40, w: [[0, 0.012], [0.08, 0.045], [0.2, 0.075], [0.42, 0.094], [0.6, 0.086], [0.78, 0.055], [0.9, 0.028], [1, 0]], sub: 8,
    place: (x, y, z) => V3(x, crown(x, 0.435 - y) + z + 0.014, 0.435 - y), t: 0.012, rim: 0.010, color: (u, v) => mix(SCARLET, CRIMSON, v), gloss: 0.6, ink: 0.007,
  });
  const brow = V3(0, 3.832, 0.315), browAxis = V3(0, 0.88, 0.48);
  turned('head', brow, browAxis, coin(0.056, 0.02), GOLD, { sy: 1.25, nu: 16, ink: 0.005 });
  gem('head', brow.clone().addScaledVector(browAxis, 0.012), browAxis, 0.043, 0.034, 1, 1.25);
  SIDES.forEach(s => {
    const eye = V3(s * 0.088, 3.712, 0.338), look = V3(s * 0.86, 0.1, 0.5);
    turned('head', eye, look, coin(0.046, 0.016), PITCH, { sx: 1.45, sy: 0.92, nu: 16, ink: 0.004 });
    add('head', 14, 5, lathe(eye.clone().addScaledVector(look, 0.012), look, dome(0.034, 0.018), 1.45, 0.9), { kind: EYE, color: TEAL, uv: domeUV, ink: 0.003 });
    // stern ivory lid that runs into the nape, and the cheek shell
    add('head', 8, 9, tube([V3(s * 0.045, 3.745, 0.43), V3(s * 0.107, 3.768, 0.33), V3(s * 0.118, 3.79, 0.16), V3(s * 0.085, 3.83, -0.04)],
      k => 0.013 + 0.017 * sin(PI * k)), { ink: 0.007, gloss: 0.4 });
    add('head', 8, 8, tube([V3(s * 0.05, 3.665, 0.42), V3(s * 0.1, 3.645, 0.28), V3(s * 0.108, 3.62, 0.13), V3(s * 0.08, 3.55, 0.0)],
      k => 0.010 + 0.024 * sin(PI * k)), { color: BONE, ink: 0.007, gloss: 0.4 });
    const ear = V3(s * 0.112, 3.708, 0.13), out = V3(s, 0.08, 0.1);
    turned('head', ear, out, coin(0.066, 0.026), BRONZE, { nu: 18 });
    turned('head', ear.clone().addScaledVector(out, 0.014), out, coin(0.044, 0.022), GOLD, { nu: 14, ink: 0.004 });
    add('crest', 8, 10, tube([V3(s * 0.04, 3.765, 0.08), V3(s * 0.072, 3.79, -0.10), V3(s * 0.095, 3.84, -0.27), V3(s * 0.12, 3.97, -0.42)],
      k => 0.042 * (1 - k) ** 0.75 + 0.002, 0.42), { color: (u, v) => mix(CRIMSON, CORAL, v * 0.9), ink: 0.009, gloss: 0.6 });
    add('crest', 8, 9, tube([V3(s * 0.045, 3.81, 0.08), V3(s * 0.06, 3.86, -0.06), V3(s * 0.065, 3.93, -0.18), V3(s * 0.06, 4.0, -0.25)],
      k => 0.034 * (1 - k) ** 0.75 + 0.002, 0.45), { ink: 0.008 });
  });
  add('crest', 10, 12, tube([V3(0, 3.80, 0.12), V3(0, 3.88, -0.06), V3(0, 3.98, -0.20), V3(0, 4.12, -0.29)],
    k => 0.062 * (1 - k) ** 0.8 + 0.002, 0.45), { ink: 0.010, color: (u, v) => mix(BONE, IVORY, v * 3) });
  add('head', 12, 14, tube([V3(0, 3.715, 0.36), V3(0, 3.68, 0.56), V3(0, 3.53, 0.79), V3(0, 3.27, 1.0)], k => 0.068 * (1 - k) ** 0.85 + 0.005, 0.8),
    { kind: METAL, color: (u, v) => mix(BRONZE, GOLD, v * 3), ink: 0.009, e: (u, v) => hypot(((u + 0.5) % 1 - 0.5) * 0.3, max(0, abs(v - 0.3) - 0.05) * 0.4) + 0.002 });
  add('jaw', 10, 12, tube([V3(0, 3.655, 0.35), V3(0, 3.62, 0.54), V3(0, 3.475, 0.76), V3(0, 3.285, 0.94)], k => 0.044 * (1 - k) ** 0.8 + 0.004, 0.9),
    { kind: METAL, color: BRONZE, ink: 0.008 });

  // ---- scimitar wings, authored on the left and mirrored
  const WING = new THREE.CatmullRomCurve3([V3(0.46, 2.36, 0.12), V3(0.80, 2.42, 0.20), V3(1.15, 2.56, 0.24), V3(1.47, 2.82, 0.25), V3(1.71, 3.20, 0.23), V3(1.825, 3.66, 0.18)]);
  SIDES.forEach((s, i) => {
    const wing = (k0, k1, L, lift = 0) => (x, y, z) => {
      const k = clamp(lerp(k0, k1, y / L), 0, 1), p = WING.getPoint(k), t = WING.getTangent(k), m = hypot(t.x, t.y);
      return V3(s * (p.x + x * t.y / m), p.y - x * t.x / m, p.z + z + lift);
    };
    const arm = 'arm' + i, blade = 'blade' + i;
    const shoulder = V3(s * 0.415, 2.365, 0.125), out = V3(s * 0.66, 0.02, 0.75);
    turned('body', shoulder, out, coin(0.185, 0.055), PITCH, { nu: 22 });
    turned(arm, shoulder.clone().addScaledVector(out, 0.045), out, coin(0.142, 0.04), GRAPHITE, { nu: 20 });
    turned(arm, shoulder.clone().addScaledVector(out, 0.085), out, coin(0.105, 0.034), GOLD, { nu: 20 });
    gem(arm, shoulder.clone().addScaledVector(out, 0.112), out, 0.067, 0.04);
    add(arm, 10, 6, tube([V3(s * 0.42, 2.36, 0.10), V3(s * 0.72, 2.40, 0.18), V3(s * 1.0, 2.49, 0.22)], () => 0.07), { kind: IRON, color: GRAPHITE });
    plate(arm, {                                          // porcelain pauldron
      L: 0.86, t: 0.075, rim: 0.019, n: 8, sub: 8, gloss: 0.6, place: wing(0.03, 0.45, 0.86, -0.005),
      w: [[0, 0.02], [0.08, 0.045], [0.3, 0.075], [0.6, 0.075], [0.82, 0.045], [1, 0]],
      left: [[0, 0.03], [0.06, 0.09], [0.16, 0.15], [0.32, 0.18], [0.46, 0.165], [0.58, 0.115], [0.7, 0.10], [0.85, 0.055], [1, 0]],
      color: (u, v) => mix(IVORY, BONE, v * 0.6),
    });
    plate(blade, {                                        // steel, cutting edge on the outer curve
      L: 1.62, t: 0.017, n: 8, sub: 18, kind: BLADE, color: SILVER, gloss: 1, ink: 0.011, place: wing(0.23, 1, 1.62),
      w: [[0, 0.02], [0.05, 0.10], [0.085, 0.205], [0.11, 0.165], [0.15, 0.148], [0.3, 0.158], [0.5, 0.15], [0.7, 0.112], [0.85, 0.064], [0.95, 0.024], [1, 0]],
      left: [[0, 0.02], [0.1, 0.05], [0.4, 0.062], [0.6, 0.052], [0.8, 0.034], [0.94, 0.012], [1, 0]],
    });
    plate(blade, {                                        // scarlet lacquer guard
      L: 1.05, t: 0.046, n: 8, sub: 11, rim: 0.011, gloss: 0.7, place: wing(0.21, 0.70, 1.05),
      w: [[0, 0.02], [0.06, 0.075], [0.2, 0.08], [0.36, 0.045], [0.6, 0.012], [0.85, -0.012], [1, -0.045]],
      left: [[0, 0.03], [0.08, 0.085], [0.25, 0.115], [0.55, 0.115], [0.8, 0.095], [0.93, 0.075], [1, 0.047]],
      color: (u, v) => mix(CRIMSON, SCARLET, v * 1.8 + 0.15),
    });
    [[0.345, 0.034], [0.47, 0.026]].forEach(([k, r]) => {
      const p = WING.getPoint(k), t = WING.getTangent(k);
      turned(blade, V3(s * (p.x - 0.02 * t.y), p.y + 0.02 * t.x, p.z), V3(0, 0, 1), [[0, -0.058], [r, -0.054], [r, 0.054], [r * 0.6, 0.062], [0, 0.062]], GOLD, { nu: 12, ink: 0.006 });
    });
  });

  // ---- hip plumage: long tipped feathers, gilt porcelain coverts, scarlet buds
  SIDES.forEach((s, i) => {
    const facing = V3(s * 0.82, 0.18, 0.55), f = facing.clone().normalize();
    const lay = (deg, spread, off, y = 0) => frame(V3(s * 0.37, 2.14 + y, -0.16).addScaledVector(f, off),
      V3(s * spread, -cos(deg * PI / 180), -sin(deg * PI / 180) * 0.85), facing, (x, q) => -1.6 * x * x - 0.13 * q * q);
    [[8, 1.02], [20, 1.22], [33, 1.20], [46, 1.06], [59, 0.92], [72, 0.76]].forEach(([deg, L], j) => plate('skirt' + i, {
      L, w: PLUME(0.112 - 0.004 * j), place: lay(deg, 0.26 + 0.055 * j, 0.016 * (5 - j)), kind: FEATHER, t: 0.011, sub: 7,
      color: (u, v) => mix(BONE, IVORY, v * 2.5 - 0.3), ink: 0.012,
    }));
    [[8, 0.50], [27, 0.60], [46, 0.56], [66, 0.47]].forEach(([deg, L], j) => plate('cover' + i, {
      L, w: LEAF(0.122), place: lay(deg, 0.3 + 0.07 * j, 0.135 - 0.014 * j, 0.05), rim: 0.013, t: 0.016, gloss: 0.5, color: (u, v) => mix(BONE, IVORY, v * 2),
    }));
    [[14, 0.26], [38, 0.30], [62, 0.25]].forEach(([deg, L], j) => plate('cover' + i, {
      L, w: LEAF(0.075), place: lay(deg, 0.34 + 0.06 * j, 0.178 + (j === 1 ? 0.014 : 0), 0.07), rim: 0.010, t: 0.014, color: scarlet,
    }));

    // ---- hip socket and leg
    turned('body', V3(s * 0.335, 1.965, 0.03), V3(s, -0.12, 0.12), coin(0.165, 0.06), PITCH, { nu: 20 });
    turned('body', V3(s * 0.39, 1.96, 0.035), V3(s, -0.12, 0.12), coin(0.105, 0.03), BRONZE, { nu: 18 });
    const down = V3(0, -1, 0), O = V3(), X = V3(1, 0, 0), up = 'upper' + i, low = 'lower' + i;
    turned(up, O, down, [[0, -0.13], [0.09, -0.115], [0.145, -0.04], [0.162, 0.07], [0.155, 0.18], [0.125, 0.30], [0.088, 0.40], [0.068, 0.455], [0, 0.46]], IVORY, { kind: ENAMEL, nu: 16, ink: 0.013, sx: 0.9 });
    turned(up, O, down, [[0, 0.43], [0.074, 0.435], [0.078, 0.465], [0.06, 0.485], [0, 0.485]], GOLD);
    turned(up, O, down, [[0, 0.46], [0.052, 0.47], [0.056, 0.58], [0.042, 0.62], [0.040, 0.76], [0.052, 0.80], [0.052, 0.88], [0, 0.90]], GRAPHITE, { nu: 12 });
    turned(up, V3(0, 0, -0.045), down, [[0, 0.5], [0.016, 0.5], [0.016, 0.84], [0, 0.84]], GOLD, { nu: 8, ink: 0.005 });
    turned(up, V3(0, -UPPER, 0), X, coin(0.082, 0.062), PITCH, { nu: 18 });
    turned(low, O, X, coin(0.062, 0.078), GOLD, { nu: 16 });
    turned(low, O, X, coin(0.028, 0.092), BRONZE, { nu: 10, ink: 0.004 });
    turned(low, O, down, [[0, 0.03], [0.05, 0.05], [0.064, 0.11], [0.056, 0.19], [0.041, 0.33], [0.036, 0.55], [0.042, 0.72], [0.055, 0.82], [0, 0.84]], IVORY, { kind: ENAMEL, nu: 12, ink: 0.011 });
    turned(low, O, down, [[0, 0.79], [0.058, 0.79], [0.06, 0.825], [0.04, 0.845], [0, 0.845]], GOLD, { nu: 12 });
    turned('foot' + i, O, X, coin(0.052, 0.058), GRAPHITE, { nu: 14 });
    turned('foot' + i, O, X, coin(0.030, 0.068), GOLD, { nu: 10, ink: 0.005 });
    const toe = (bone, a, len, back) => {
      const d = V3(sin(a), 0, cos(a)), at = (q, y) => d.clone().multiplyScalar(q * len).add(V3(0, y + (back ? 0 : 0.03), back ? 0 : -0.05));
      add(bone, 8, 9, tube([at(0.02, -0.03), at(0.30, -0.075), at(0.52, -0.112), at(0.74, -0.130)], k => 0.032 - 0.006 * k + 0.006 * abs(sin(TAU * k))),
        { kind: IRON, color: GRAPHITE, ink: 0.008 });
      add(bone, 8, 8, tube([at(0.66, -0.120), at(0.82, -0.112), at(1, -0.150)], k => 0.031 * (1 - k) ** 0.7 + 0.002), { kind: METAL, color: GOLD, ink: 0.008 });
    };
    toe('toes' + i, 0, 0.42); toe('toes' + i, 0.62, 0.36); toe('toes' + i, -0.62, 0.36); toe('foot' + i, PI, 0.25, true);
    plate('foot' + i, { L: 0.17, w: LEAF(0.05), place: frame(V3(0, 0.03, 0.045), V3(0, -0.62, 0.7), V3(0, 0.7, 0.62)), t: 0.014, color: GOLD, kind: METAL, ink: 0.007 });
  });

  // ---- the camellia fan
  const OUT = [[0, 0.045], [0.18, 0.098], [0.4, 0.168], [0.6, 0.228], [0.74, 0.268], [0.785, 0.276], [0.812, 0.268], [0.83, 0.243], [0.855, 0.238], [0.885, 0.212], [0.915, 0.165], [0.945, 0.108], [0.972, 0.052], [1, 0]];
  for (let i = 0; i < OUTER; i++) plate('outer' + i, {
    L: 1.14, w: OUT, place: frame(V3(0, 0.30, 0), V3(0, 1, 0), V3(0, 0, 1), (x, y) => -0.42 * x * x + 0.07 * y * y), kind: PETAL, rim: 0.021, n: 8, t: 0.010, metric: true,
    color: (u, v) => mix(CRIMSON, mix(SCARLET, CORAL, v * 1.1 - 0.45), v * 2.0 - 0.1), ink: 0.013,
  });
  const IN = [[0, 0.05], [0.25, 0.092], [0.45, 0.132], [0.58, 0.148], [0.65, 0.140], [0.68, 0.122], [0.76, 0.116], [0.83, 0.086], [0.86, 0.070], [0.93, 0.042], [1, 0]];
  for (let i = 0; i < INNER; i++) plate('inner' + i, {
    L: 0.62, w: IN, place: frame(V3(0, 0.22, 0), V3(0, 1, 0), V3(0, 0, 1), (x, y) => -0.9 * x * x + 0.10 * y * y), kind: BLOSSOM, rim: 0.012, t: 0.009, metric: true,
    color: (u, v) => mix(ROSE, PINK, v * 1.9 - 0.15), ink: 0.009,
  });
  const petalAt = (deg, r, z, tilt = 0) => {
    const a = deg * PI / 180, d = V3(sin(a), cos(a), tilt);
    return frame(FAN.clone().add(V3(sin(a) * r, cos(a) * r, z)), d, V3(0, 0, 1), x => -1.5 * x * x);
  };
  for (let i = 0; i < 9; i++) plate('fan', {
    L: 0.33, w: [[0, 0.03], [0.4, 0.058], [0.68, 0.075], [0.82, 0.068], [0.93, 0.036], [1, 0]], place: petalAt((i - 4) * 25, 0.12, 0.135 - 0.008 * abs(i - 4), 0.05), kind: METAL,
    color: (u, v) => mix(BRONZE, GOLD, v * 1.6), rim: 0.007, t: 0.013, n: 5, ink: 0.008,
  });
  for (let i = 0; i < 9; i++) turned('fan', FAN.clone().add(V3(sin((i - 4) * 0.436) * 0.37, cos((i - 4) * 0.436) * 0.37, 0.165)), V3(0, 0, 1), dome(0.014, 0.016), GOLD, { nu: 8, ink: 0.004 });
  [[-58, 0.27], [58, 0.27], [-28, 0.31], [28, 0.31], [0, 0.35]].forEach(([deg, L], j) => plate('fan', {
    L, w: LEAF(0.105), place: petalAt(deg, 0.02, 0.165 + 0.014 * j, 0.12), rim: 0.012, t: 0.016, color: scarlet,
  }));
  // reverse: a gilt boss inside a small camellia rosette, so the back view is finished too
  for (let i = 0; i < 8; i++) {
    const a = i / 8 * TAU, d = V3(sin(a), cos(a), 0);
    plate('fan', { L: 0.30, w: LEAF(0.10), place: frame(FAN.clone().addScaledVector(d, 0.06).add(V3(0, 0, -0.19 - 0.008 * (i % 2))), d.clone().setZ(-0.12), V3(0, 0, -1), x => -1.6 * x * x), rim: 0.010, t: 0.013, color: i % 2 ? scarlet : (u, v) => mix(ROSE, PINK, v) });
  }
  turned('fan', FAN.clone().add(V3(0, 0, -0.20)), V3(0, 0, -1), coin(0.125, 0.05), GOLD, { nu: 20 });
  gem('fan', FAN.clone().add(V3(0, 0, -0.235)), V3(0, 0, -1), 0.078, 0.045);
  return build();
}

// ---------------------------------------------------------------- shading

const vertexShader = /* glsl */`
#include <skinning_pars_vertex>
uniform float swell;
attribute vec3 paint;
attribute vec4 look;              // kind + rim width, gloss, ink width, distance to the edge or a drawn line
varying vec3 vN, vPaint, vObj;
varying vec4 vLook;
varying vec2 vUv;
void main() {
  mat4 bone = bindMatrixInverse * getBoneMatrix(skinIndex.x);
  vec3 n = normalize(mat3(bone) * normal);
  vec3 p = (bone * vec4(position, 1.0)).xyz + n * look.z * swell;
  vN = mat3(viewMatrix) * mat3(modelMatrix) * n;
  vPaint = paint; vLook = look; vUv = uv; vObj = position;
  gl_Position = projectionMatrix * viewMatrix * modelMatrix * vec4(p, 1.0);
}`;

const fillShader = /* glsl */`
uniform float hit, time;
varying vec3 vN, vPaint, vObj;
varying vec4 vLook;
varying vec2 vUv;
const vec3 KEY = vec3(-0.470, 0.640, 0.608);     // travels with the viewer: upper left, in front
const vec3 GILT = vec3(0.624, 0.347, 0.072);
const vec3 RED = vec3(0.624, 0.018, 0.034);

float band(float e, float x) { float w = 0.010 + fwidth(x) * 0.7; return smoothstep(e - w, e + w, x); }
float under(float d, float w) { return clamp(0.5 - (d - w) / (fwidth(d) + 1e-5), 0.0, 1.0); }
vec2 hash(vec2 p) { p = vec2(dot(p, vec2(127.1, 311.7)), dot(p, vec2(269.5, 183.3))); return fract(sin(p) * 43758.5453); }
float noise(vec2 p) {
  vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i).x, hash(i + vec2(1, 0)).x, f.x), mix(hash(i + vec2(0, 1)).x, hash(i + vec2(1, 1)).x, f.x), f.y);
}
// distance to the seams between porcelain shards; wraps ten cells round the body
float shards(vec2 p) {
  vec2 c = floor(p), f = fract(p), near = vec2(0.0); float best = 9.0, seam = 9.0;
  for (int j = -1; j <= 1; j++) for (int i = -1; i <= 1; i++) {
    vec2 g = vec2(i, j), q = c + g; q.x = mod(q.x, 10.0);
    vec2 r = g + 0.12 + 0.76 * hash(q) - f; float d = dot(r, r);
    if (d < best) { best = d; near = r; }
  }
  for (int j = -1; j <= 1; j++) for (int i = -1; i <= 1; i++) {
    vec2 g = vec2(i, j), q = c + g; q.x = mod(q.x, 10.0);
    vec2 r = g + 0.12 + 0.76 * hash(q) - f, d = r - near;
    if (dot(d, d) > 1e-4) seam = min(seam, dot(0.5 * (near + r), normalize(d)));
  }
  return seam;
}
// one brush leaf growing from o; negative inside
float leaf(vec2 p, vec2 o, float a, float len, float wide) {
  p -= o; float s = sin(a), c = cos(a); p = vec2(c * p.x - s * p.y, s * p.x + c * p.y);
  float t = clamp(p.y / len, 0.0, 1.0);
  return max(abs(p.x) - wide * sin(3.1416 * pow(t, 0.75)), max(-p.y, p.y - len));
}
float filigree(vec2 p, float e) {
  p.x = abs(p.x);
  float g = max(abs(e - 0.050) - 0.0042, 0.80 - p.y);                              // echo of the pointed rim
  g = min(g, max(abs(length(p - vec2(0.118, 0.845)) - 0.092) - 0.0055, p.y - 0.845));  // hanging scallops
  g = min(g, max(abs(length(p - vec2(0.178, 0.735)) - 0.048) - 0.0045, 0.735 - p.y + (p.x - 0.178)));  // curls
  g = min(g, length(p - vec2(0.135, 0.722)) - 0.010);
  g = min(g, leaf(p, vec2(0.0, 0.825), 0.0, 0.175, 0.023));
  g = min(g, leaf(p, vec2(0.004, 0.825), 0.52, 0.140, 0.018));
  g = min(g, leaf(p, vec2(0.008, 0.820), 1.10, 0.095, 0.013));
  g = min(g, leaf(p, vec2(0.0, 0.825), 3.1416, 0.110, 0.009));
  return g;
}

void main() {
  vec3 n = normalize(vN);
  float kind = floor(vLook.x), rim = (fract(vLook.x) - 0.01) * 0.1, gloss = vLook.y, e = vLook.w;
  if (rim < 0.002) rim = 0.0;
  bool isPetal = kind == 4.0, isBlossom = kind == 5.0, isBlade = kind == 8.0, isFeather = kind == 9.0;
  bool thin = rim > 0.0 || isPetal || isBlossom || isBlade || isFeather;
  vec3 base = vPaint;
  float metal = kind == 3.0 ? 1.0 : kind == 2.0 ? 0.6 : 0.0;
  float gilt = 0.0, line = 0.0, soft = 0.0, veil = 0.0, lift = 0.0;

  if (kind == 1.0) {
    vec2 q = vUv + 0.16 * vec2(noise(vUv * 2.3), noise(vUv * 2.3 + 7.0));
    float seam = shards(q);
    line = under(seam, 0.020) * 0.82;
    lift = (1.0 - smoothstep(0.03, 0.16, seam)) * 0.035;
    base *= 0.95 + 0.07 * hash(floor(vUv)).x;
  } else if (isPetal) {
    float ray = vUv.x / (0.055 + 0.21 * vUv.y);                     // brush strokes fan out with the petal
    float brush = noise(vec2(ray * 7.0 + 3.0, vUv.y * 2.2)) * 0.65 + noise(vec2(ray * 19.0, vUv.y * 3.5)) * 0.35;
    base *= mix(0.80, 1.0, band(0.40, brush));
    base = mix(base, base * 1.18 + vec3(0.10, 0.018, 0.016), band(0.60, brush + 0.12 * smoothstep(0.4, 0.8, vUv.y)) * 0.65);
    base = mix(base, vec3(0.95, 0.33, 0.30), under(abs(ray + 0.42 - 0.18 * vUv.y), 0.028) * step(0.50, vUv.y) * step(vUv.y, 0.74) * 0.75);
    soft = under(abs(ray), 0.012) * step(vUv.y, 0.70) * 0.55;       // folded centre rib
    float g = filigree(vUv, e);
    gilt = under(g, 0.0); soft = max(soft, under(g, 0.006) * 0.75);
    veil = 1.0 - band(0.535 - 0.35 * abs(vUv.x), vUv.y);            // drawn shadow of the blossom layer
  } else if (isBlossom) {
    float ray = vUv.x / (0.07 + 0.13 * vUv.y);
    float brush = noise(vec2(ray * 8.0, vUv.y * 5.0));
    base = mix(base, vec3(0.99, 0.80, 0.76), band(0.56, brush) * smoothstep(0.1, 0.42, vUv.y) * 0.75);
    base = mix(base, vec3(0.72, 0.075, 0.10), band(0.63, noise(vUv * 21.0 + 4.0) - e * 4.0 + 0.10) * smoothstep(0.28, 0.4, vUv.y) * 0.75);
    soft = under(abs(fract(ray * 2.5 + 0.5) - 0.5), 0.035) * (1.0 - smoothstep(0.30, 0.52, vUv.y + abs(ray) * 0.10)) * 0.5;
    veil = 1.0 - band(0.225 - 0.3 * abs(vUv.x), vUv.y);
  } else if (isFeather) {
    float s = vUv.x, v = vUv.y, tip = v - 0.70 - 0.10 * s - 0.018 * sin(s * 17.0);
    base = mix(base, mix(RED * 0.62, vec3(0.78, 0.055, 0.075), smoothstep(0.70, 1.0, v)), band(0.0, tip));
    line = under(abs(tip), 0.006) * 0.75;
    soft = under(abs(s + 0.05), 0.035) * 0.55;                      // quill, then open barbs
    float barb = abs(fract(v * 11.0 - abs(s) * 1.7) - 0.5);
    soft = max(soft, under(barb, 0.035) * step(0.35, abs(s)) * step(0.52, noise(vec2(floor(v * 11.0 - abs(s) * 1.7), sign(s) * 3.0))) * 0.42);
    veil = band(0.40, s) * 0.55 + (1.0 - band(0.30, v)) * 0.45;
  }
  if (rim > 0.0) {
    gilt = max(gilt, under(e, rim));
    line = max(line * (1.0 - gilt), under(abs(e - rim - 0.003), 0.0032) * 0.85);
  } else if (!isBlade && !isFeather) line = max(line, under(e, 0.0055) * 0.85);
  base = mix(base, GILT, gilt);
  metal = max(metal, gilt);

  // Three painted tones. White falls to warm grey-violet, red to wine, gold to umber.
  float hiC = max(base.r, max(base.g, base.b)), loC = min(base.r, min(base.g, base.b));
  float sat = smoothstep(0.25, 0.9, (hiC - loC) / max(hiC, 0.001));
  vec3 tint = mix(vec3(0.56, 0.49, 0.50), vec3(0.50, 0.26, 0.34), sat);
  tint = mix(tint, vec3(0.42, 0.33, 0.28), metal);
  float wobble = noise(vObj.xy * 9.0 + vObj.z * 6.0) - 0.5;         // the band edge is brushed, not computed
  float d = dot(n, KEY) * 0.5 + 0.5 + wobble * 0.030 + lift - veil * 0.16;
  vec3 col = base * tint * mix(vec3(0.60, 0.52, 0.60), vec3(0.62), sat);
  col = mix(col, base * tint, band(0.34, d));
  col = mix(col, base * mix(tint, vec3(1.0), 0.55), band(0.52, d));
  col = mix(col, base, band(0.64, d));
  col = mix(col, base * 1.10 + vec3(0.030, 0.026, 0.020), band(0.90, d) * gloss);
  col *= mix(0.92, 1.05, smoothstep(0.3, 0.95, d));
  col *= mix(vec3(1.0), vec3(0.66, 0.50, 0.56), veil * (1.0 - gilt));

  // cool bounce on the far, shaded side
  float edge = 1.0 - clamp(n.z, 0.0, 1.0);
  float bounce = band(0.62, dot(n, normalize(vec3(0.80, -0.35, 0.35))) * (0.6 + 0.5 * edge)) * (1.0 - band(0.52, d));
  col += (base * 0.22 + vec3(0.012, 0.012, 0.020)) * bounce * (thin ? 0.4 : 1.0);

  // stacked horizon bands on bronze and iron
  float m = 2.0 * n.z * n.y + 0.30 * n.x + wobble * 0.05;
  vec3 sheen = kind == 2.0 ? base * 1.8 + vec3(0.030, 0.034, 0.042) : base * 1.55 + vec3(0.17, 0.12, 0.035);
  col = mix(col, sheen, metal * band(0.30, m) * (1.0 - band(0.70, m)) * 0.70);
  col = mix(col, base * vec3(0.20, 0.14, 0.12), metal * band(-0.72, m) * (1.0 - band(-0.38, m)) * 0.70);

  // hand-painted window: curved streak plus bead
  vec2 q = n.xy - normalize(KEY + vec3(0.0, 0.0, 1.0)).xy;
  float r = length(q);
  if (!thin) {
    float arc = band(-0.045, -abs(r - 0.30)) * band(0.74, dot(q, vec2(-0.6, 0.8)) / max(r, 1e-3));
    float bead = 1.0 - band(1.0, length(q / vec2(0.13, 0.065)));
    col = mix(col, metal > 0.5 ? sheen * 1.25 + 0.06 : vec3(1.0, 0.985, 0.94), max(arc, bead) * gloss * (kind == 2.0 ? 0.35 : 0.85));
  } else if (!isBlade && !isFeather && !isPetal && !isBlossom && gilt < 0.5) {
    // lacquer plates take a short stroke that follows their long side
    float gleam = under(abs(vUv.x + 0.40 - 0.10 * vUv.y), 0.060) * step(0.22, vUv.y) * step(vUv.y, 0.66);
    gleam = max(gleam, under(abs(vUv.x + 0.37), 0.050) * step(0.70, vUv.y) * step(vUv.y, 0.745));
    col = mix(col, mix(vec3(1.0, 0.98, 0.93), vec3(1.0, 0.50, 0.44), sat), gleam * 0.62 * band(0.45, d));
  }

  if (isBlade) {
    // ground steel: dark flat, bright bevel, honed edge
    float s = vUv.x, v = vUv.y, side = n.y * 0.25 - n.x * 0.12;
    float grind = 0.22 + 0.03 * sin(v * 9.0), bevel = band(grind, s);
    vec3 flatC = mix(vec3(0.36, 0.40, 0.45), vec3(0.60, 0.64, 0.68), smoothstep(-0.5, 0.25, s) + side);
    vec3 edgeC = mix(vec3(0.66, 0.71, 0.76), vec3(0.93, 0.95, 0.97), smoothstep(0.2, 0.8, s) + side);
    float sweep = v * 5.0 + s * 0.55;
    flatC = mix(flatC, vec3(0.25, 0.28, 0.33), band(0.60, noise(vec2(sweep * 1.3, 2.0))) * 0.55);
    edgeC = mix(edgeC, vec3(0.52, 0.57, 0.64), band(0.62, noise(vec2(sweep * 1.7, 9.0))) * 0.60);
    edgeC = mix(edgeC, vec3(1.0), under(abs(fract(sweep * 0.42 + 0.2) - 0.5), 0.045) * 0.95);
    edgeC = mix(edgeC, vec3(1.0), under(abs(fract(sweep * 0.42 + 0.33) - 0.5), 0.014) * 0.95);
    col = mix(flatC, edgeC, bevel) * mix(0.72, 1.0, band(0.30, d));
    line = under(abs(s - grind), 0.018) * 0.60;
    col = mix(col, vec3(1.0), band(0.90, s) * 0.8);
  } else if (kind == 6.0) {
    // lit amber: burnt rim, molten heart low on the far side, trapped bubbles
    vec2 p = vUv; float a = length(p), pulse = 0.94 + 0.06 * sin(time * 2.3);
    col = mix(vec3(1.0, 0.44, 0.022), vec3(0.50, 0.115, 0.004), band(0.80, a));
    col = mix(col, vec3(1.0, 0.63, 0.075), 1.0 - band(0.62, length(p - vec2(0.10, -0.14))));
    col = mix(col, vec3(1.0, 0.86, 0.34) * pulse, 1.0 - band(0.34, length(p - vec2(0.14, -0.20)) + 0.10 * noise(p * 6.0)));
    float bub = min(length(p - vec2(-0.30, -0.28)) - 0.07, min(length(p - vec2(0.42, 0.22)) - 0.055, length(p - vec2(-0.12, -0.52)) - 0.045));
    col = mix(col, vec3(1.0, 0.82, 0.36), under(bub, 0.0) * 0.8);
    float crescent = under(abs(length(p - vec2(0.05, -0.05)) - 0.68), 0.055) * band(0.62, dot(p, vec2(-0.62, 0.78)) / max(a, 1e-3));
    col = mix(col, vec3(1.0, 0.97, 0.84), max(crescent, 1.0 - band(1.0, length((p - vec2(-0.22, 0.30)) / vec2(0.15, 0.09)))));
  } else if (kind == 7.0) {
    vec2 p = vUv; float a = length(p);
    col = mix(vec3(0.05, 0.72, 0.62), vec3(0.004, 0.12, 0.13), band(0.78, a));
    col = mix(col, vec3(0.36, 1.0, 0.88), 1.0 - band(0.46, a));
    col = mix(col, vec3(0.95, 1.0, 0.98), 1.0 - band(0.20, length(p - vec2(-0.08, 0.12))));
  }

  vec3 ink = base * vec3(0.10, 0.055, 0.060) + vec3(0.012, 0.006, 0.007);
  col = mix(col, mix(col * vec3(0.42, 0.30, 0.32), ink, 0.35), soft * (1.0 - gilt));
  col = mix(col, ink, line);
  if (!thin && kind < 6.0) col = mix(col, ink, band(0.80, edge) * 0.72);
  col = mix(col, vec3(1.0, 0.955, 0.88), hit * 0.86);
  gl_FragColor = vec4(clamp(col, 0.0, 1.0), 1.0);
  #include <colorspace_fragment>
}`;

const inkShader = /* glsl */`
uniform float hit;
varying vec3 vPaint;
void main() {
  vec3 ink = vPaint * vec3(0.060, 0.030, 0.034) + vec3(0.010, 0.005, 0.006);
  gl_FragColor = vec4(mix(ink, vec3(0.80, 0.30, 0.24), hit * 0.6), 1.0);
  #include <colorspace_fragment>
}`;

// ---------------------------------------------------------------- crane

let craneGeometry;

export function createModel() {
  craneGeometry ??= buildCrane();
  const root = new THREE.Group();
  root.name = 'camellia';

  const bones = RIG.map(() => new THREE.Bone());
  const home = RIG.map(({ parent, p }) => parent ? p.clone().sub(RIG[J[parent]].p) : p.clone());
  // toes hang from a local foot, so their stored point is already an offset
  RIG.forEach(({ parent }, i) => {
    bones[i].rotation.order = 'YXZ';
    bones[i].position.copy(home[i]);
    (parent ? bones[J[parent]] : root).add(bones[i]);
  });
  const inverses = RIG.map(({ p, local }) => local ? new THREE.Matrix4() : new THREE.Matrix4().makeTranslation(-p.x, -p.y, -p.z));
  const skeleton = new THREE.Skeleton(bones, inverses);
  const uniforms = { hit: { value: 0 }, time: { value: 0 } };
  [[fillShader, 0, THREE.FrontSide], [inkShader, 1, THREE.BackSide]].forEach(([fragmentShader, swell, side]) => {
    const mesh = new THREE.SkinnedMesh(craneGeometry, new THREE.ShaderMaterial({
      vertexShader, fragmentShader, side, toneMapped: false, uniforms: { ...uniforms, swell: { value: swell } },
    }));
    mesh.frustumCulled = false;
    mesh.renderOrder = swell ? 2 : 1;
    mesh.bind(skeleton, new THREE.Matrix4());
    root.add(mesh);
  });

  const B = name => bones[J[name]];
  const body = B('body'), head = B('head'), jaw = B('jaw'), crest = B('crest'), fan = B('fan');
  const necks = steps(4).map((_, i) => B('neck' + i));
  const outer = Array.from({ length: OUTER }, (_, i) => B('outer' + i));
  const inner = Array.from({ length: INNER }, (_, i) => B('inner' + i));
  const sides = SIDES.map((s, i) => ({
    s, arm: B('arm' + i), blade: B('blade' + i), cover: B('cover' + i), skirt: B('skirt' + i),
    upper: B('upper' + i), lower: B('lower' + i), foot: B('foot' + i), toes: B('toes' + i),
    socket: V3(s * HIP[0], HIP[1], HIP[2]).sub(RIG[J.body].p),
  }));

  const update = createCamelliaMotion({
    body, necks, head, jaw, crest, fan, outer, inner, sides, uniforms,
    upper: UPPER, lower: LOWER, footY: FOOT_Y, outerStep: OUTER_STEP, innerStep: INNER_STEP,
  });
  const contacts = sides.map(({ foot }) => ({ node: foot, y: -FOOT_Y, z: .112, width: 1.07 }));
  return { root, update, contacts };
}

import * as THREE from 'three';
import { createCarillonMotion } from './motion/carillon.js';

// Carillon: navy beetle ogre, tuning-fork horn, bronze bell fists.
// One rigidly skinned geometry, two draws (paint + ink hull). Metres, +Y up, +Z forward, ground 0.
// Body, head, shell and pauldrons are authored in model space; limbs hang down -Y from their own joint.

const { PI, sin, cos, abs, min, max, sqrt, acos, round } = Math;
const TAU = PI * 2, SIDES = [1, -1];
const V3 = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
const AX = V3(1, 0, 0), AY = V3(0, 1, 0);
// ---------------------------------------------------------------- paints: colour, shader kind, gloss
const mat = (hex, k, g = 1) => ({ c: new THREE.Color(hex).toArray(), k, g });
const NAVY = mat('#3158ac', 0), NAVYD = mat('#29478c', 0, 0.55);
const BRASS = mat('#b98a48', 1), BRASSD = mat('#765029', 1, 0.3), BELL = mat('#b88746', 7);
const STEEL = mat('#4a4b53', 2, 0.7), PIT = mat('#29282e', 2, 0.15), WING = mat('#6a5444', 2, 0.35);
const ROPE = mat('#c5302f', 3, 0.3), FRINGE = mat('#bd2c2d', 8, 0.2);
const AMBER = mat('#ff9d18', 4), TEAL = mat('#22d3c0', 5);
const CLAW = mat('#54525a', 6), TUSK = mat('#d2b98c', 6);

// ---------------------------------------------------------------- skeleton
const BODY = 0, HEAD = 1, SHELL = 2, PAUL = 4, UARM = 6, FARM = 8, FIST = 10, CLAP = 12, THIGH = 14, SHIN = 16, FOOT = 18, TASSEL = 20;
const UA = 0.56, FA = 0.62, TH = 0.5, SH = 0.5;
const SHOULDER = s => V3(s * 1.0, 1.98, 0.25), HIP = s => V3(s * 0.4, 1.02, -0.22);
const PIVOT = Array.from({ length: TASSEL + 8 }, () => V3());
PIVOT[BODY].set(0, 1.1, -0.2);
PIVOT[HEAD].set(0, 1.76, 0.7);
SIDES.forEach((s, i) => { PIVOT[SHELL + i].set(s * 0.08, 2.6, -0.3); PIVOT[PAUL + i].copy(SHOULDER(s)); });
const TASSELS = [ // parent bone, hanging point, scale
  [HEAD, V3(-0.33, 2.79, 1.6), 1.25], [HEAD, V3(-0.17, 1.93, 1.6), 1.3],
  [BODY, V3(0.6, 1.52, 0.8), 1.15], [BODY, V3(-0.6, 1.52, 0.8), 1.15],
  [FARM, V3(0.06, -0.35, 0.37), 0.95], [FARM, V3(0.27, -0.37, 0.28), 0.95],
  [FARM + 1, V3(-0.06, -0.35, 0.37), 0.95], [FARM + 1, V3(-0.27, -0.37, 0.28), 0.95],
];

// ---------------------------------------------------------------- sculpting
function buildGeometry() {
  const data = { position: [], normal: [], hull: [], paint: [], look: [], art: [], skinIndex: [], skinWeight: [] };
  const index = [], inkIndex = [];

  /** Rows of points become a closed skin. A change of paint between rows also makes a crisp edge. */
  function sheet(bone, source, { ink = 0.017, ao = 1, xf, flat = false } = {}) {
    const rows = [];
    source.forEach((r, j) => {
      if (j && r.m !== source[j - 1].m) rows.push({ ...source[j - 1], m: r.m, ao: r.ao });
      rows.push(r);
    });
    const n = rows[0].p.length, pts = [], tris = [], mid = V3();
    rows.forEach(r => r.p.forEach(p => {
      const q = p.clone(); if (xf) q.applyMatrix4(xf);
      pts.push(q.sub(PIVOT[bone])); mid.add(q);
    }));
    mid.divideScalar(pts.length);
    const keys = pts.map(p => `${round(p.x * 2e4)},${round(p.y * 2e4)},${round(p.z * 2e4)}`);
    const tri = (a, b, c) => { if (keys[a] !== keys[b] && keys[b] !== keys[c] && keys[a] !== keys[c]) tris.push([a, b, c]); };
    for (let j = 0; j < rows.length - 1; j++) for (let i = 0; i < n - 1; i++) {
      const a = j * n + i; tri(a, a + 1, a + n + 1); tri(a, a + n + 1, a + n);
    }
    const e1 = V3(), e2 = V3(); let volume = 0;
    const faces = tris.map(([a, b, c]) => {
      const f = V3().crossVectors(e1.subVectors(pts[b], pts[a]), e2.subVectors(pts[c], pts[a]));
      volume += f.dot(e1.subVectors(pts[a], mid)); return f;
    });
    const soft = new Map(), whole = new Map();
    const grow = (map, key, f) => { const v = map.get(key); if (v) v.add(f); else map.set(key, f.clone()); };
    tris.forEach((t, k) => {
      if (volume < 0) { faces[k].negate(); [t[1], t[2]] = [t[2], t[1]]; }
      t.forEach(a => { grow(soft, `${Math.floor(a / n)}|${keys[a]}`, faces[k]); grow(whole, keys[a], faces[k]); });
    });
    soft.forEach(v => v.normalize()); whole.forEach(v => v.normalize());
    const start = data.position.length / 3;
    const emit = (a, nor) => {
      const r = rows[Math.floor(a / n)], h = whole.get(keys[a]) ?? AY;
      data.position.push(...pts[a]); data.normal.push(...nor); data.hull.push(...h);
      data.paint.push(...r.m.c); data.look.push(r.m.k, r.m.g, ink, r.ao ?? ao);
      data.art.push(...(r.a ? r.a(a % n) : [0.5, 0.5]));
      data.skinIndex.push(bone, 0, 0, 0); data.skinWeight.push(1, 0, 0, 0);
    };
    // cull 1: no ink hull on this band; cull 2: band is buried, draw nothing.
    const put = (k, cull) => { if (cull < 2) index.push(k); if (ink > 0 && !cull) inkIndex.push(k); };
    if (flat) tris.forEach((t, k) => { faces[k].normalize(); t.forEach((a, c) => { emit(a, faces[k]); put(start + k * 3 + c, 0); }); });
    else {
      pts.forEach((p, a) => emit(a, soft.get(`${Math.floor(a / n)}|${keys[a]}`) ?? AY));
      tris.forEach(t => { const cull = rows[Math.floor(max(...t) / n)].cull ?? 0; t.forEach(a => put(start + a, cull)); });
    }
  }
  const trimCount = n => (n > 10 ? round(n * 0.84) : n);   // gameplay resolution

  /** Turned form. Profile rows: [radius, y, paint]. */
  function lathe(bone, profile, nu, opt = {}) {
    const { sx = 1, sz = 1, wave, art } = opt;
    nu = trimCount(nu);
    sheet(bone, profile.map(([r, y, m], j) => ({
      m, a: art && (i => art(i / nu, j / (profile.length - 1), y)),
      p: Array.from({ length: nu + 1 }, (_, i) => {
        const a = TAU * (i % nu) / nu + PI;
        return V3(r * sx * sin(a), y + (wave ? wave(a, j) : 0), r * sz * cos(a));
      }),
    })), opt);
  }
  function egg(bone, c, r, m, nu = 14, nv = 9, opt = {}) {
    nu = trimCount(nu); nv = trimCount(nv);
    sheet(bone, Array.from({ length: nv + 1 }, (_, j) => ({
      m, a: opt.ribs && (() => [j / nv * opt.ribs, 0]),
      p: Array.from({ length: nu + 1 }, (_, i) => {
        const a = TAU * (i % nu) / nu, t = PI * j / nv;
        return V3(c.x + r[0] * sin(t) * sin(a), max(c.y + r[1] * cos(t), opt.floor ?? -9), c.z + r[2] * sin(t) * cos(a));
      }),
    })), opt);
  }
  const stud = (bone, p, r = 0.026) => egg(bone, p, [r, r, r], BRASS, 6, 4, { ink: 0 });

  /** Tapered, capped tube along a spline, transported without twist. */
  function tube(bone, points, radius, m, nu, nv, opt = {}) {
    const curve = new THREE.CatmullRomCurve3(points), length = curve.getLength(), rows = [];
    const [fa, fb] = opt.sq ?? [1, 1], a = V3();
    for (let j = 0; j <= nv; j++) {
      const v = j / nv, c = curve.getPointAt(v), t = curve.getTangentAt(v);
      if (!j) a.copy(abs(t.x) < 0.8 ? AX : AY);
      a.addScaledVector(t, -a.dot(t)).normalize();
      const b = V3().crossVectors(t, a), r = typeof radius === 'function' ? radius(v) : radius;
      const ring = k => ({
        m, a: opt.rope ? i => [i / nu, v * length / radius] : undefined,
        p: Array.from({ length: nu + 1 }, (_, i) => {
          const w = TAU * (i % nu) / nu;
          return c.clone().addScaledVector(a, k * r * fa * cos(w)).addScaledVector(b, k * r * fb * sin(w));
        }),
      });
      if (!j) rows.push(ring(0));
      rows.push(ring(1));
      if (j === nv) rows.push(ring(0));
    }
    sheet(bone, rows, opt);
  }
  // Cords carry their own painted contour, so they need no second hull.
  const rope = (bone, points, r, nv, opt = {}) => tube(bone, points, r, ROPE, 6, trimCount(nv), { rope: true, ...opt, ink: 0 });
  function coil(bone, c, axis, R, r, turns, pitch) {
    const q = new THREE.Quaternion().setFromUnitVectors(AY, axis.clone().normalize()), n = round(turns * 10);
    rope(bone, Array.from({ length: n + 1 }, (_, i) => {
      const t = i / 10;
      return V3(R * cos(TAU * t), (t - turns / 2) * pitch, R * sin(TAU * t)).applyQuaternion(q).add(c);
    }), r, round(turns * 12));
  }

  // Armour lives on ellipsoids. map(direction, height) -> point; outlines are drawn in radians around a centre.
  const dome = (c, rx, ry, rz, rot = 0) => (d, h = 0) => V3(d.x * (rx + h), d.y * (ry + h), d.z * (rz + h)).applyAxisAngle(AX, rot).add(c);
  const at = (C, x, y) => {
    const T = V3().crossVectors(AY, C).normalize(), B = V3().crossVectors(C, T), r = max(1e-5, sqrt(x * x + y * y));
    return C.clone().multiplyScalar(cos(r)).addScaledVector(T, x / r * sin(r)).addScaledVector(B, y / r * sin(r));
  };
  function outline(C, half, n, s = 1, mirror = true) {
    const all = mirror ? [...half, ...half.slice(1, -1).reverse().map(([x, y]) => [-x, y])] : half;
    n = 2 * round(n * 0.43);                               // even, so mirrored plates sample symmetrically
    const curve = new THREE.CatmullRomCurve3(all.map(([x, y]) => V3(x * s, y, 0)), true, 'centripetal');
    return Array.from({ length: n + 1 }, (_, i) => { const p = curve.getPoint((i % n) / n); return at(C, p.x, p.y); });
  }
  /** Thick enamel plate with a rounded raised brass border. */
  function plate(bone, map, C, edge, { t = 0.04, w = 0.05, bev = 0.022, R = 0.5, m = NAVY, trim = BRASS, rings = [0, 0.36, 0.7], back = false, ...opt } = {}) {
    const ring = (f, h, paint, ao) => ({
      m: paint, ao, cull: paint === PIT ? (back ? 1 : 2) : 0, p: edge.map(B => {
        const ang = acos(min(1, max(-1, C.dot(B)))), k = f(min(0.45, w / (ang * R))), sn = sin(ang);
        const d = C.clone().multiplyScalar(sin((1 - k) * ang) / sn).addScaledVector(B, sin(k * ang) / sn);
        return map(d, h);
      }),
    });
    sheet(bone, [
      ...rings.map(r => ring(q => r * (1 - q), t, m)),
      ring(q => 1 - q, t, m, 0.72),
      ring(q => 1 - 0.78 * q, t + bev, trim), ring(q => 1 - 0.22 * q, t + bev, trim), ring(() => 1, t * 0.6, trim),
      ring(() => 1, 0, trim), ring(() => 0.55, 0, PIT, 0.4), ring(() => 0, 0, PIT, 0.4),
    ], opt);
  }
  const onto = (map, C, list, h, s = 1) => list.map(([x, y]) => map(at(C, x * s, y), h));
  const inlay = (bone, points, nv = 8) => tube(bone, points, 0.0095, BRASS, 4, nv, { ink: 0 });

  /** Square forged bar in the XY plane: [x, y, half width, half depth]. */
  function bar(bone, path, xf) {
    const rows = path.map(([x, y, a, b], i) => {
      const p = path[max(0, i - 1)], q = path[min(path.length - 1, i + 1)], l = Math.hypot(q[0] - p[0], q[1] - p[1]);
      const nx = (q[1] - p[1]) / l, ny = -(q[0] - p[0]) / l, c = 0.02;
      const ring = [[a, b - c], [a - c, b], [c - a, b], [-a, b - c], [-a, c - b], [c - a, -b], [a - c, -b], [a, c - b], [a, b - c]];
      return { m: BRASS, p: ring.map(([u, v]) => V3(x + nx * u, y + ny * u, v)) };
    });
    const cap = r => { const c = V3(); r.p.slice(0, 8).forEach(p => c.addScaledVector(p, 1 / 8)); return { m: BRASS, p: r.p.map(() => c) }; };
    sheet(bone, [cap(rows[0]), ...rows, cap(rows.at(-1))], { flat: true, xf });
  }
  const place = (p, rx = 0, ry = 0) => new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(rx, ry, 0, 'YXZ')).setPosition(p);

  // ------------------------------------------------ torso
  egg(BODY, V3(0, 1.84, 0.1), [0.78, 0.76, 0.78], PIT, 20, 12, { ao: 0.55, ribs: 10, ink: 0 });
  egg(BODY, V3(0, 1.28, 0.12), [0.62, 0.42, 0.6], STEEL, 22, 10, { ao: 0.6, ribs: 9 });
  egg(BODY, V3(0, 1.0, -0.14), [0.47, 0.3, 0.42], NAVYD, 18, 9, { ao: 0.75 });
  const pelvis = dome(V3(0, 1.0, -0.14), 0.48, 0.32, 0.44), pelC = V3(0, -0.1, 1).normalize();
  plate(BODY, pelvis, pelC, outline(pelC, [[0, 0.38], [0.45, 0.45], [0.72, 0.2], [0.4, -0.2], [0, -0.62]], 24), { R: 0.4, w: 0.04 });
  egg(BODY, V3(0, 1.66, 0.2), [0.82, 0.5, 0.6], NAVYD, 24, 12, { ao: 0.8 });
  const chest = dome(V3(0, 1.66, 0.2), 0.83, 0.51, 0.61), chC = V3(0, -0.3, 1).normalize();
  plate(BODY, chest, chC, outline(chC, [[0, 0.34], [0.5, 0.4], [0.95, 0.24], [1.02, -0.16], [0.68, -0.42], [0.34, -0.3], [0, -0.24]], 34), { R: 0.65, w: 0.045 });
  const belly = dome(V3(0, 1.26, 0.14), 0.64, 0.44, 0.62), beC = V3(0, -0.12, 1).normalize();
  plate(BODY, belly, beC, outline(beC, [[0, 0.4], [0.42, 0.42], [0.82, 0.3], [0.78, 0.02], [0.42, -0.36], [0, -0.5]], 26), { m: BRASS, R: 0.6, w: 0.04, bev: 0.015 });
  // Honey-amber heart lens in a stepped bronze bezel.
  const lens = place(V3(0, 1.21, 0.79), PI / 2 - 0.02);
  lathe(BODY, [[0, -0.06, BRASS], [0.25, -0.06, BRASS], [0.265, 0, BRASS], [0.25, 0.04, BRASS], [0.215, 0.045, BRASS], [0.2, 0.01, BRASSD]], 24, { xf: lens });
  const glass = [0, 0.3, 0.55, 0.78, 0.93, 1];
  lathe(BODY, glass.map(r => [r * 0.205, 0.02 + 0.075 * sqrt(1 - r * r), AMBER]), 22, { xf: lens, ink: 0, art: (u, v) => [glass[round(v * 5)], u] });

  // ------------------------------------------------ pronotum and its shark-fin horn
  const pro = dome(V3(0, 1.9, 0.15), 0.87, 0.83, 0.86), prC = V3(0, 0.8, 0.6);
  const proHalf = [[0, 0.9], [0.36, 0.96], [0.74, 0.84], [1.04, 0.46], [1.1, 0.02], [1.0, -0.42], [0.78, -0.76], [0.56, -0.82], [0.4, -0.6], [0.2, -0.46], [0, -0.47]];
  plate(BODY, pro, prC, outline(prC, proHalf, 58), { t: 0.06, w: 0.055, bev: 0.028, R: 0.85, rings: [0, 0.22, 0.46, 0.72], ink: 0.022, back: true });
  tube(BODY, [V3(0, 2.38, 0.44), V3(0, 2.62, 0.56), V3(0, 2.82, 0.68), V3(0, 2.95, 0.86), V3(0, 2.985, 1.1)],
    v => 0.008 + 0.36 * (1 - v) ** 2.1 + 0.075 * (1 - v) ** 0.7, NAVY, 14, 13, { sq: [0.82, 1.08], ink: 0.02 });
  SIDES.forEach(s => {
    const c = pro(at(prC, s * 0.52, -0.2), 0.055), q = at(prC, s * 0.52, -0.2);
    const xf = new THREE.Matrix4().compose(c, new THREE.Quaternion().setFromUnitVectors(AY, q), V3(1, 1, 1));
    lathe(BODY, [[0, -0.02, BRASS], [0.082, 0, BRASS], [0, 0.055, BRASS]], 4, { flat: true, ink: 0.008, xf });
    onto(pro, prC, [[0.88, -0.35], [0.66, -0.66], [0.94, 0.34], [0.36, -0.42]], 0.065, s).forEach(p => stud(BODY, p));
    inlay(BODY, onto(pro, prC, [[0.24, 0.72], [0.56, 0.66], [0.82, 0.38], [0.86, 0.05]], 0.062, s), 10);

    // Shimenawa emerging below the shield and tucking beneath the arm.
    rope(BODY, [V3(s * 0.52, 2.04, 0.84), V3(s * 0.66, 1.86, 0.76), V3(s * 0.61, 1.56, 0.77), V3(s * 0.68, 1.34, 0.66), V3(s * 0.84, 1.3, 0.26)], 0.053, 18);
    rope(BODY, [V3(s * 0.62, 2.0, 0.8), V3(s * 0.77, 1.78, 0.66), V3(s * 0.74, 1.5, 0.64), V3(s * 0.86, 1.4, 0.34)], 0.045, 14);
  });

  // ------------------------------------------------ wing cases over folded wings
  const SC = V3(0, 1.74, -0.35), ROT = -0.878, shell = dome(SC, 1.0, 0.82, 1.2, ROT);
  egg(BODY, V3(), [0.9, 0.74, 1.08], WING, 24, 14, { ao: 0.6, ribs: 15, xf: new THREE.Matrix4().makeRotationX(ROT).setPosition(SC) });
  for (let k = 0; k < 7; k++) {
    const a = -0.55 + k * 0.31;
    egg(BODY, shell(V3(0, cos(a), -sin(a)), -0.045), [0.085, 0.07, 0.1], STEEL, 8, 5, { ao: 0.75, ink: 0.01 });
  }
  const span = (a, b, n, f) => Array.from({ length: n }, (_, i) => f((a + (b - a) * i / (n - 1)) * PI / 180).normalize());
  SIDES.forEach((s, i) => {
    const C = V3(s * 0.68, 0.72, -0.12).normalize();
    const edge = [
      ...span(-36, 84, 18, a => V3(s * 0.075, cos(a), -sin(a))),
      ...span(77, -32, 18, a => V3(s * cos(a), -0.13, -sin(a))),
      ...span(86, 9, 13, a => V3(s * sin(a) * 0.8, cos(a) * 0.8, 0.6)),
    ];
    edge.push(edge[0]);
    plate(SHELL + i, shell, C, edge, { t: 0.05, w: 0.05, bev: 0.022, R: 1, rings: [0, 0.26, 0.52, 0.78], ink: 0.022, back: true });
    const u = (x, y, z) => shell(V3(s * x, y, z).normalize(), 0.052);
    inlay(SHELL + i, [u(0.22, 0.9, 0.34), u(0.42, 0.85, 0.3), u(0.5, 0.8, 0.12), u(0.68, 0.66, 0.05), u(0.85, 0.45, 0.12)], 14);
    inlay(SHELL + i, [u(0.2, 0.7, -0.72), u(0.34, 0.68, -0.6), u(0.56, 0.62, -0.5), u(0.8, 0.36, -0.44)], 12);
    [[0.3, 0.86, 0.42], [0.86, 0.26, 0.4], [0.94, 0.12, -0.2], [0.26, 0.5, -0.82]].forEach(p => stud(SHELL + i, u(...p), 0.028));
    rope(SHELL + i, [28, 46, 64, 82, 99].map(a => shell(V3(s * sin(a * PI / 180) * 0.88, cos(a * PI / 180) * 0.88, 0.47 - a * 0.0016).normalize(), 0.1)), 0.05, 20);
  });

  // ------------------------------------------------ head, eyes and nose horn
  egg(HEAD, V3(0, 1.78, 0.7), [0.42, 0.34, 0.36], PIT, 16, 9, { ao: 0.5, ribs: 8 });
  egg(HEAD, V3(0, 1.58, 0.93), [0.3, 0.19, 0.3], STEEL, 16, 8, { ao: 0.7, ribs: 6 });
  const face = dome(V3(0, 1.71, 0.94), 0.36, 0.29, 0.36), faC = V3(0, 0.62, 0.78).normalize();
  plate(HEAD, face, faC, outline(faC, [[0, 1.0], [0.6, 0.95], [1.12, 0.55], [1.18, 0.12], [0.84, -0.12], [0.8, -0.45], [0.92, -0.86], [0.5, -1.06], [0, -1.0]], 38), { R: 0.35, w: 0.032, bev: 0.014, t: 0.03 });
  tube(HEAD, [V3(0, 1.66, 1.02), V3(0, 1.7, 1.24), V3(0, 1.88, 1.42), V3(0, 2.14, 1.5), V3(0, 2.46, 1.54)],
    v => 0.118 + 0.17 * (1 - v) ** 1.9, NAVY, 14, 14, { ink: 0.02 });
  SIDES.forEach(s => {
    const xf = place(V3(s * 0.292, 1.735, 1.085), 0.98, s * 0.78);
    lathe(HEAD, [[0, -0.09, STEEL], [0.115, -0.06, STEEL], [0.125, 0, STEEL], [0.104, 0.03, STEEL], [0.084, 0.01, PIT]], 14, { xf, ink: 0.012 });
    lathe(HEAD, glass.map(r => [r * 0.084, 0.012 + 0.045 * sqrt(1 - r * r), TEAL]), 14, { xf, ink: 0, art: (u, v) => [glass[round(v * 5)], u] });
    // Cheek guard, bolted mandible and ivory tusk.
    const jaw = dome(V3(s * 0.1, 1.58, 0.98), 0.24, 0.18, 0.28), jC = V3(s * 0.72, -0.05, 0.69).normalize();
    plate(HEAD, jaw, jC, outline(jC, [[-0.7, 0.22], [0.2, 0.42], [0.85, 0.3], [0.7, -0.35], [0, -0.7], [-0.62, -0.4]], 20, s, false), { R: 0.24, w: 0.026, bev: 0.012, t: 0.025, rings: [0, 0.6], ink: 0.011 });
    stud(HEAD, jaw(at(jC, 0, 0), 0.03), 0.028);
    tube(HEAD, [V3(s * 0.17, 1.5, 1.2), V3(s * 0.225, 1.4, 1.27), V3(s * 0.22, 1.32, 1.35), V3(s * 0.15, 1.3, 1.44)], v => 0.05 * (1 - v) ** 0.75 + 0.004, TUSK, 7, 7, { ink: 0.01 });
  });

  // Bronze tuning fork: wedge handle, mitred yoke, square tines.
  const fork = place(V3(0, 2.41, 1.535), 0.09);
  bar(HEAD, [[0, -0.06, 0.085, 0.085], [0, 0.12, 0.1, 0.085], [0, 0.27, 0.15, 0.08], [0, 0.35, 0.12, 0.07]], fork);
  SIDES.forEach(s => bar(HEAD, [[s * 0.06, 0.2, 0.07, 0.076], [s * 0.2, 0.43, 0.072, 0.072], [s * 0.222, 0.55, 0.066, 0.068], [s * 0.262, 1.195, 0.055, 0.062]], fork));
  const up = V3(0, 1, 0.1);
  coil(HEAD, V3(0, 2.41, 1.54), up, 0.142, 0.043, 3.2, 0.078);
  coil(HEAD, V3(0, 1.98, 1.455), V3(0, 1, 0.36), 0.185, 0.047, 3.1, 0.086);
  SIDES.forEach(s => coil(HEAD, V3(s * 0.19, 2.83, 1.575), V3(s * 0.4, 1, 0.1), 0.112, 0.036, 1.7, 0.07));
  rope(HEAD, [V3(0.1, 2.76, 1.64), V3(0.03, 2.64, 1.66), V3(-0.07, 2.65, 1.66), V3(-0.15, 2.76, 1.65)], 0.034, 8);
  rope(HEAD, [V3(-0.22, 2.9, 1.62), V3(-0.32, 2.88, 1.61), V3(-0.33, 2.77, 1.6)], 0.032, 7);

  // ------------------------------------------------ arms and bells
  SIDES.forEach((s, i) => {
    const c = SHOULDER(s), big = dome(c, 0.48, 0.47, 0.47), paC = V3(s * 0.7, 0.58, 0.36).normalize();
    egg(PAUL + i, c, [0.36, 0.36, 0.36], PIT, 14, 8, { ao: 0.5, ribs: 7, ink: 0 });
    const lame = dome(c.clone().add(V3(s * 0.03, -0.16, 0.01)), 0.435, 0.42, 0.43), loC = V3(s * 0.86, 0.02, 0.42).normalize();
    plate(PAUL + i, lame, loC, outline(loC, [[0, 0.6], [0.8, 0.5], [1.15, 0], [0.9, -0.42], [0, -0.52]], 26), { R: 0.43, w: 0.045, back: true });
    plate(PAUL + i, big, paC, outline(paC, [[-1.12, 0.62], [-0.4, 1.12], [0.5, 1.12], [1.15, 0.6], [1.22, -0.2], [0.85, -0.72], [0, -0.86], [-0.85, -0.78], [-1.2, -0.2]], 38, s, false), { R: 0.5, t: 0.05, w: 0.075, bev: 0.028, ink: 0.02, back: true });
    rope(PAUL + i, onto(big, paC, [[-0.98, -0.5], [-0.62, -0.14], [-0.2, -0.02], [0.3, 0.0], [0.78, 0.2], [1.12, 0.5]], 0.085, s), 0.041, 20);
    // Tied bow and its brass staples.
    const bow = [[[0.0, -0.02], [-0.14, -0.2], [-0.2, -0.36]], [[0.02, -0.02], [0.14, -0.2], [0.13, -0.4]], [[0, 0], [-0.2, 0.14], [-0.28, 0.02], [0, -0.03]], [[0, 0], [0.18, 0.18], [0.3, 0.07], [0, -0.03]]];
    bow.forEach(p => rope(PAUL + i, onto(big, paC, p, 0.1, s), 0.024, 5, { ink: 0.009 }));
    [-0.48, 0.55].forEach(x => tube(PAUL + i, onto(big, paC, [[x, -0.24], [x, -0.12], [x, 0.14], [x, 0.24]], 0.12, s), 0.016, BRASS, 4, 5, { ink: 0.007 }));
    const knob = big(at(paC, -s * 1.0, -0.52), 0.07);
    egg(PAUL + i, knob, [0.075, 0.075, 0.075], BRASS, 9, 6, { ink: 0.01 });
    onto(big, paC, [[0.95, -0.42], [0.3, 0.88]], 0.055, s).forEach(p => stud(PAUL + i, p));

    // Piston arm: ball, sleeve, collar, elbow axle.
    const S = STEEL;
    lathe(UARM + i, [[0, 0.02, S], [0.17, 0, S], [0.21, -0.12, S], [0.215, -0.24, S], [0.19, -0.26, PIT], [0.19, -0.31, PIT], [0.22, -0.33, S], [0.215, -0.43, S], [0.15, -0.47, S], [0.13, -0.55, PIT], [0, -0.57, PIT]], 14, { ao: 0.8 });
    SIDES.forEach(k => tube(UARM + i, [V3(k * 0.17, -0.2, 0.12), V3(k * 0.17, -0.38, 0.13), V3(k * 0.15, -0.55, 0.08)], 0.04, S, 6, 4, { ink: 0.009 }));
    tube(FARM + i, [V3(-0.23, 0, 0), V3(0.23, 0, 0)], 0.125, S, 12, 2, { ink: 0.012 });
    SIDES.forEach(k => egg(FARM + i, V3(k * 0.235, 0, 0), [0.03, 0.075, 0.075], BRASS, 8, 5, { ink: 0.007 }));
    const peak = (a, j) => (j < 6 ? 0.075 * cos(a - s * 0.5) : j > 7 && j < 13 ? 0.03 * cos(a * 2) : 0);
    const N = NAVY, B = BRASS;
    lathe(FARM + i, [[0, -0.1, PIT], [0.17, -0.09, PIT], [0.235, -0.055, B], [0.268, -0.06, B], [0.278, -0.095, B], [0.255, -0.115, B], [0.275, -0.24, N], [0.283, -0.36, N], [0.262, -0.46, N],
      [0.288, -0.465, B], [0.29, -0.505, B], [0.262, -0.52, B], [0.235, -0.52, PIT], [0.24, -0.54, S], [0.24, -0.61, S], [0.19, -0.63, S], [0.18, -0.68, PIT], [0, -0.68, PIT]], 20, { wave: peak });
    const guard = dome(V3(0, -0.28, 0), 0.292, 0.42, 0.292), guC = V3(s * 0.5, 0, 0.866);
    plate(FARM + i, guard, guC, outline(guC, [[-0.62, 0.42], [-0.2, 0.62], [0.12, 0.5], [0.62, 0.56], [0.86, 0.3], [0.8, -0.3], [0.5, -0.5], [-0.3, -0.52], [-0.72, -0.24]], 28, s, false), { R: 0.33, t: 0.03, w: 0.034, bev: 0.016, rings: [0, 0.55] });
    rope(FARM + i, onto(guard, guC, [[-0.55, 0.3], [-0.42, 0.02], [-0.1, -0.16], [0.3, -0.2], [0.72, -0.08], [1.1, 0.12]], 0.06, s), 0.032, 14);
    egg(FARM + i, guard(at(guC, -s * 0.56, 0.32), 0.055), [0.05, 0.05, 0.05], BRASS, 8, 5, { ink: 0.008 });
    onto(guard, guC, [[0.6, 0.36], [0.6, -0.34], [-0.45, -0.34]], 0.035, s).forEach(p => stud(FARM + i, p, 0.019));

    // Heavy cast bell: turned crown, waist, sound bow, thick lip and dark hollow.
    const K = BELL, D = BRASSD;
    lathe(FIST + i, [[0, -0.01, B], [0.2, -0.01, B], [0.275, -0.035, K], [0.32, -0.085, K], [0.348, -0.105, K], [0.352, -0.135, K], [0.332, -0.15, K], [0.34, -0.27, K], [0.362, -0.285, K], [0.36, -0.31, K],
      [0.342, -0.325, K], [0.362, -0.47, K], [0.396, -0.61, K], [0.425, -0.63, K], [0.43, -0.655, K], [0.44, -0.7, K], [0.49, -0.77, K], [0.562, -0.82, K], [0.6, -0.85, K], [0.602, -0.885, K], [0.575, -0.905, K],
      [0.52, -0.895, B], [0.44, -0.78, D], [0.36, -0.6, D], [0.31, -0.35, D], [0, -0.26, D]], 34, { ink: 0.022 });
    for (let k = 0; k < 4; k++) {
      const a = k * PI / 2, p = V3(0.385 * sin(a), -0.56, 0.385 * cos(a));
      lathe(FIST + i, [[0, -0.02, B], [0.062, -0.01, B], [0.058, 0.02, B], [0.036, 0.022, B], [0.03, 0.045, B], [0, 0.052, B]], 10, { xf: place(p, PI / 2 - 0.2, a), ink: 0.008 });
    }
    lathe(CLAP + i, [[0, 0, D], [0.025, 0, D], [0.025, -0.44, D], [0.075, -0.47, B], [0.115, -0.54, B], [0.1, -0.61, B], [0.05, -0.65, B], [0, -0.66, B]], 10, { ao: 0.7, ink: 0.01 });

    // ------------------------------------------------ squat armoured legs
    lathe(THIGH + i, [[0, 0.12, N], [0.17, 0.09, N], [0.245, -0.04, N], [0.262, -0.18, N], [0.232, -0.31, N], [0.25, -0.315, B], [0.248, -0.35, B], [0.2, -0.36, B], [0.14, -0.37, PIT], [0.13, -0.5, PIT], [0, -0.52, PIT]], 16, { sz: 1.08, wave: (a, j) => (j > 3 && j < 8 ? 0.035 * cos(a) : 0), ao: 0.9 });
    tube(SHIN + i, [V3(-0.17, 0, 0), V3(0.17, 0, 0)], 0.115, S, 10, 2, { ink: 0.01, ao: 0.8 });
    lathe(SHIN + i, [[0, -0.08, PIT], [0.15, -0.08, PIT], [0.19, -0.1, B], [0.195, -0.125, B], [0.2, -0.13, N], [0.222, -0.25, N], [0.195, -0.36, N], [0.232, -0.43, N], [0.25, -0.435, B], [0.248, -0.465, B], [0.18, -0.475, B], [0.12, -0.5, PIT], [0, -0.52, PIT]], 16, { sz: 1.1, wave: (a, j) => (j > 1 && j < 5 ? 0.03 * cos(a) : 0) });
    const knee = dome(V3(0, -0.03, 0.02), 0.2, 0.24, 0.22), knC = V3(0, 0.12, 1).normalize();
    plate(SHIN + i, knee, knC, outline(knC, [[0, 0.95], [0.5, 0.7], [0.92, 0.1], [0.55, -0.55], [0, -0.82]], 20), { R: 0.22, w: 0.03, bev: 0.014, rings: [0, 0.6], ink: 0.014 });
    egg(FOOT + i, V3(0, -0.055, 0.07), [0.21, 0.17, 0.29], NAVY, 16, 9, { floor: -0.19 });
    const toeCap = dome(V3(0, -0.055, 0.07), 0.212, 0.172, 0.292), toC = V3(0, 0.55, 0.83).normalize();
    plate(FOOT + i, toeCap, toC, outline(toC, [[0, 0.5], [0.6, 0.42], [0.9, -0.1], [0.55, -0.4], [0, -0.28]], 20), { R: 0.24, w: 0.026, bev: 0.012, t: 0.018, rings: [0, 0.6], ink: 0.01 });
    [[-0.13, -0.24], [0.02, 0.02], [0.16, 0.3]].forEach(([x, w]) => tube(FOOT + i, [V3(x, -0.09, 0.24), V3(x + w * 0.35, -0.06, 0.38), V3(x + w * 0.6, -0.11, 0.49), V3(x + w * 0.75, -0.185, 0.57)], v => 0.078 * (1 - v) ** 0.7 + 0.004, CLAW, 7, 6, { ink: 0.012 }));
    tube(FOOT + i, [V3(0, -0.1, -0.16), V3(0, -0.09, -0.27), V3(0, -0.18, -0.36)], v => 0.065 * (1 - v) ** 0.7 + 0.004, CLAW, 7, 5, { ink: 0.012 });
  });

  // ------------------------------------------------ tassels
  TASSELS.forEach(([, , k], i) => {
    const F = FRINGE, B = BRASS;
    lathe(TASSEL + i, [[0, 0.02, ROPE], [0.032, 0, ROPE], [0.03, -0.05, ROPE], [0.052, -0.06, B], [0.056, -0.085, B], [0.034, -0.105, B], [0.056, -0.12, F], [0.06, -0.15, F], [0.045, -0.17, F], [0.076, -0.24, F], [0.098, -0.37, F], [0.05, -0.355, F], [0, -0.34, F]]
      .map(([r, y, m]) => [r * k, y * k, m]), 10, { ink: 0.011, art: (u, v, y) => [u, -y * 12] });
  });

  const size = { look: 4, art: 2, skinIndex: 4, skinWeight: 4 };
  const fill = new THREE.BufferGeometry(), ink = new THREE.BufferGeometry();
  for (const [name, values] of Object.entries(data)) {
    const Type = name === 'skinIndex' ? THREE.Uint16BufferAttribute : THREE.Float32BufferAttribute;
    const attribute = new Type(values, size[name] ?? 3);
    fill.setAttribute(name, attribute); ink.setAttribute(name, attribute);
  }
  fill.setIndex(index); ink.setIndex(inkIndex);
  return { fill, ink };
}

// ---------------------------------------------------------------- shading
const vertexShader = /* glsl */`
#include <skinning_pars_vertex>
uniform float swell;
attribute vec3 hull, paint;
attribute vec4 look;               // kind, gloss, ink width, openness
attribute vec2 art;
varying vec3 vN, vObj, vPaint;
varying vec4 vLook;
varying vec2 vArt;
void main() {
  mat4 joint = bindMatrixInverse * getBoneMatrix(skinIndex.x);
  vec3 p = (joint * vec4(position, 1.0)).xyz + normalize(mat3(joint) * hull) * look.z * swell;
  vN = mat3(modelViewMatrix) * mat3(joint) * normal;
  vObj = position; vPaint = paint; vLook = look; vArt = art;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0);
}`;

const fillShader = /* glsl */`
uniform float hit, glow, dim;
varying vec3 vN, vObj, vPaint;
varying vec4 vLook;
varying vec2 vArt;
const vec3 KEY = vec3(-0.490, 0.706, 0.511);     // travels with the viewer: always the upper left
float band(float e, float x) { float w = 0.009 + fwidth(x) * 0.7; return smoothstep(e - w, e + w, x); }
float hash(vec3 p) { p = fract(p * vec3(0.1031, 0.1130, 0.0973)); p += dot(p, p.yzx + 33.33); return fract((p.x + p.y) * p.z); }
float noise(vec3 p) {
  vec3 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); vec2 o = vec2(0.0, 1.0);
  return mix(mix(mix(hash(i), hash(i + o.yxx), f.x), mix(hash(i + o.xyx), hash(i + o.yyx), f.x), f.y),
             mix(mix(hash(i + o.xxy), hash(i + o.yxy), f.x), mix(hash(i + o.xyy), hash(i + o.yyy), f.x), f.y), f.z);
}
float stroke(float d, float w, float px) { float k = max(w, px * 0.6); return (1.0 - smoothstep(k, k + px, abs(d))) * min(1.0, w / k + 0.25); }

void main() {
  vec3 n = normalize(vN), base = vPaint, col;
  float kind = floor(vLook.x + 0.5), gloss = vLook.y, open = vLook.w;
  float px = length(fwidth(vObj)) * 0.7;
  float edge = 1.0 - max(n.z, 0.0);
  float d = dot(n, KEY) * 0.5 + 0.5 - (1.0 - open) * 0.36;
  vec3 h = normalize(KEY + vec3(0.0, 0.0, 1.0));
  vec2 q = n.xy - h.xy;
  float r = length(q);
  vec3 ink = base * 0.06 + vec3(0.003, 0.004, 0.011);
  float line = 0.0;

  if (kind < 0.5) {
    // Lacquered navy: five painted tones, brushed boundaries, sky pool, lens-shaped glints.
    float brush = noise(vObj * vec3(5.0, 8.0, 5.0)) - 0.5, hair = noise(vObj * vec3(38.0, 9.0, 30.0)) - 0.5;
    float e = d + brush * 0.085 + hair * 0.03;
    col = base * vec3(0.23, 0.19, 0.29);
    col = mix(col, base * vec3(0.50, 0.46, 0.57), band(0.40, e));
    col = mix(col, base, band(0.60, e));
    col = mix(col, base * vec3(1.55, 1.50, 1.34) + vec3(0.006, 0.016, 0.025), band(0.79, e));
    col = mix(col, vec3(0.19, 0.37, 0.73), band(0.91, e + hair * 0.05) * gloss * 0.85);
    col *= mix(0.80, 1.13, smoothstep(-0.5, 0.95, n.y));
    col += vec3(0.022, 0.060, 0.125) * band(0.60, edge) * (1.0 - band(0.60, e)) * open;    // cool bounce
    float glint = 1.0 - band(1.0, length((q + vec2(0.02, -0.01)) / vec2(0.15, 0.065)) + hair * 0.5);
    float arc = (1.0 - band(0.022, abs(r - 0.29))) * band(0.80, dot(q, vec2(-0.55, 0.83)) / max(r, 1e-3));
    col = mix(col, vec3(0.80, 0.91, 1.0), clamp(max(glint, arc * 0.75), 0.0, 1.0) * gloss * 0.9);
    // Worn lacquer: pale nicks and a few chips down to bronze.
    float wear = noise(vObj * vec3(17.0, 46.0, 21.0)) * smoothstep(0.52, 0.68, noise(vObj * 3.1 + 7.0));
    col = mix(col, col * 1.35 + vec3(0.02, 0.035, 0.05), band(0.70, wear) * 0.55);
    col = mix(col, vec3(0.31, 0.19, 0.075), band(0.84, wear) * 0.85);
  } else if (kind < 1.5 || kind > 6.5 && kind < 7.5) {
    // Cast bronze: warm umber through pale straw with a drawn horizon.
    float grain = noise(vObj * vec3(30.0, 7.0, 30.0)) - 0.5;
    float e = d + grain * 0.07;
    col = base * vec3(0.20, 0.15, 0.13);
    col = mix(col, base * vec3(0.50, 0.42, 0.37), band(0.38, e));
    col = mix(col, base * 0.98, band(0.58, e));
    col = mix(col, base * vec3(1.55, 1.55, 1.48) + 0.012, band(0.80, e));
    vec3 ref = reflect(vec3(0.0, 0.0, -1.0), n);
    float m = ref.y + 0.25 * ref.x + grain * 0.08;
    col = mix(col, base * 1.75 + vec3(0.04, 0.03, 0.015), band(0.40, m) * (1.0 - band(0.60, m)) * 0.55 * gloss * open);
    col = mix(col, base * vec3(0.24, 0.17, 0.14), band(-0.52, m) * (1.0 - band(-0.30, m)) * 0.5);
    if (kind > 6.5) {
      // Vertical reflections down the bell's waist, then cast ornament in its own metres.
      col = mix(col, base * vec3(2.0, 1.9, 1.65) + 0.03, (1.0 - band(0.055, abs(n.x + 0.44 + grain * 0.05))) * 0.70);
      col = mix(col, base * vec3(0.32, 0.24, 0.20), (1.0 - band(0.10, abs(n.x - 0.64 + grain * 0.06))) * 0.55);
      float y = -vObj.y, a = atan(vObj.x, vObj.z), rad = length(vObj.xz), high = 0.0;
      float cell = a / 6.2831853 * 24.0;
      vec2 b = vec2((fract(cell) - 0.5) / 24.0 * 6.2831853 * rad, y - 0.20);
      float bd = length(b);
      line = max(line, stroke(bd - 0.021, 0.004, px));
      col = mix(col, base * mix(0.75, 1.9, step(0.0, dot(b, vec2(-0.5, -0.8)) + 0.004)), 1.0 - smoothstep(0.017, 0.017 + px, bd));
      line = max(line, max(stroke(y - 0.157, 0.004, px), stroke(y - 0.243, 0.004, px)));
      high = max(high, stroke(y - 0.253, 0.005, px));
      float panel = abs(fract(a / 6.2831853 * 8.0) - 0.5) / 8.0 * 6.2831853 * rad;
      float waist = step(0.335, y) * step(y, 0.60);
      line = max(line, waist * max(stroke(panel - 0.014, 0.0035, px), stroke(panel - 0.034, 0.0035, px)));
      high = max(high, waist * stroke(panel, 0.007, px));
      float key = max(abs(fract(a / 6.2831853 * 8.0 + 0.5) - 0.5) / 8.0 * 6.2831853 * rad - 0.062, abs(y - 0.43) - 0.06);
      line = max(line, waist * stroke(key, 0.0035, px) * 0.75);
      float vine = y - 0.715 - 0.016 * sin(a * 22.0);
      line = max(line, max(stroke(vine, 0.004, px), max(stroke(y - 0.675, 0.004, px), stroke(y - 0.758, 0.004, px))));
      high = max(high, stroke(vine - 0.010, 0.004, px) * 0.8);
      col = mix(col, base * 1.75 + 0.02, high * 0.65);
    }
    float glint = 1.0 - band(1.0, length(q / vec2(0.17, 0.10)));
    col = mix(col, vec3(1.0, 0.89, 0.62), glint * gloss * 0.88);
    ink = vec3(0.030, 0.014, 0.007);
  } else if (kind < 2.5) {
    // Blued gunmetal, folded wings and rubber bellows.
    col = base * vec3(0.26, 0.24, 0.30);
    col = mix(col, base * vec3(0.62, 0.60, 0.66), band(0.45, d));
    col = mix(col, base * 1.12, band(0.67, d));
    col = mix(col, base * 1.9 + 0.012, band(0.88, d) * gloss);
    col = mix(col, vec3(0.42, 0.46, 0.53), (1.0 - band(0.13, r)) * gloss * 0.8);
    float rib = abs(fract(vArt.x) - 0.5);
    line = band(0.41, rib) * step(0.001, abs(vArt.x - 0.5)) * 0.85;
  } else if (kind < 3.5) {
    // Three-strand twisted cord with silk fibres.
    float s = vArt.x * 3.0 + vArt.y * 0.27, f = fract(s) - 0.5, w = fwidth(s);
    float e = d - f * 0.30 + 0.03;
    col = base * vec3(0.33, 0.16, 0.24);
    col = mix(col, base * vec3(0.66, 0.52, 0.58), band(0.44, e));
    col = mix(col, base * 1.08, band(0.60, e));
    col = mix(col, vec3(0.90, 0.24, 0.17), band(0.86, e) * 0.85);
    line = smoothstep(0.38 - w * 0.5, 0.42 + w * 0.5, abs(f)) * (1.0 - smoothstep(0.55, 1.1, w)) * 0.88;
    ink = vec3(0.055, 0.004, 0.009);
  } else if (kind < 4.5) {
    // Molten honey glass: hot heart, faceted caustics, little trapped bubbles.
    float R = vArt.x, a = vArt.y * 6.2831853;
    vec2 g = R * vec2(cos(a), sin(a));
    float flow = noise(vec3(g * 3.6, 2.0)) - 0.5;
    col = vec3(0.40, 0.095, 0.008);
    col = mix(col, vec3(0.92, 0.30, 0.018), 1.0 - band(0.90, R + flow * 0.05));
    col = mix(col, vec3(1.0, 0.52, 0.055), 1.0 - band(0.68, R + flow * 0.45));
    col = mix(col, vec3(1.0, 0.80, 0.26), 1.0 - band(0.35, R + flow * 0.5));
    col = mix(col, vec3(1.0, 0.73, 0.20), stroke(length(g - vec2(0.42, -0.24)) - 0.08, 0.02, fwidth(R)));
    col += vec3(0.28, 0.17, 0.045) * glow * (1.0 - R * 0.55);
    col = mix(col, vec3(1.0, 0.97, 0.80), 1.0 - band(1.0, length((q + vec2(0.05, 0.0)) / vec2(0.17, 0.09))));
    col *= mix(1.0, 0.22, dim);
    line = band(0.955, R) * 0.8; ink = vec3(0.05, 0.016, 0.004);
  } else if (kind < 5.5) {
    // Turquoise eye: white-hot pupil, mint iris ring, deep limbus.
    float R = vArt.x;
    col = mix(vec3(0.005, 0.15, 0.17), vec3(0.015, 0.58, 0.52), 1.0 - band(0.84, R));
    col = mix(col, vec3(0.12, 0.93, 0.79), 1.0 - band(0.62, R));
    col = mix(col, vec3(0.80, 1.0, 0.95), 1.0 - band(0.28 + glow * 0.16, R));
    col *= mix(1.0, 0.10, dim); edge = 0.0;
  } else if (kind < 6.5) {
    col = base * vec3(0.32, 0.27, 0.32);
    col = mix(col, base * vec3(0.72, 0.66, 0.66), band(0.45, d));
    col = mix(col, base * 1.12, band(0.63, d));
    col = mix(col, base * 1.65 + 0.03, band(0.87, d));
    col = mix(col, vec3(0.88, 0.89, 0.90), (1.0 - band(1.0, length(q / vec2(0.20, 0.09)))) * 0.75);
  } else {
    // Silk fringe: broad locks first, a finer dark thread between them.
    float s = vArt.x * 10.0 + sin(vArt.y * 1.8) * 0.12, f = abs(fract(s) - 0.5), w = fwidth(s);
    float e = d + (f - 0.25) * -0.35;
    col = mix(base * vec3(0.38, 0.17, 0.24), base * vec3(0.72, 0.56, 0.60), band(0.42, e));
    col = mix(col, base * 1.12, band(0.60, e));
    col = mix(col, vec3(0.92, 0.27, 0.20), band(0.84, e) * 0.8);
    line = smoothstep(0.38 - w * 0.5, 0.45 + w * 0.5, f) * (1.0 - smoothstep(0.6, 1.2, w)) * step(1.7, vArt.y) * 0.75;
    ink = vec3(0.055, 0.004, 0.009);
  }
  col *= mix(vec3(0.62, 0.58, 0.70), vec3(1.0), smoothstep(0.35, 0.95, open));
  col = mix(col, ink, clamp(max(line * 0.9, band(0.86, edge) * 0.78), 0.0, 1.0));
  gl_FragColor = vec4(mix(clamp(col, 0.0, 1.0), vec3(0.96, 0.98, 1.0), hit * 0.82), 1.0);
  #include <colorspace_fragment>
}`;

const inkShader = /* glsl */`
uniform float hit;
varying vec3 vPaint;
void main() {
  vec3 c = vPaint * 0.055 + vec3(0.003, 0.0035, 0.009);
  gl_FragColor = vec4(mix(c, vec3(0.20, 0.31, 0.55), hit * 0.6), 1.0);
  #include <colorspace_fragment>
}`;

let shared; // immutable, built once for every copy

// ---------------------------------------------------------------- creature
export function createModel() {
  shared ??= buildGeometry();
  const root = new THREE.Group();
  root.name = 'carillon';

  const bones = PIVOT.map(() => new THREE.Bone());
  bones.forEach((b, k) => {
    b.rotation.order = 'YXZ';
    let parent = root, at = PIVOT[k];
    if (k >= HEAD && k < UARM) { parent = bones[BODY]; at = PIVOT[k].clone().sub(PIVOT[BODY]); }
    if (k >= CLAP && k < THIGH) { parent = bones[FIST + k - CLAP]; at = V3(0, -0.25, 0); }
    if (k >= TASSEL) { const [p, hang] = TASSELS[k - TASSEL]; parent = bones[p]; at = hang.clone().sub(PIVOT[p]); }
    b.position.copy(at);
    parent.add(b);
  });
  const skeleton = new THREE.Skeleton(bones, bones.map(() => new THREE.Matrix4()));
  const uniforms = { hit: { value: 0 }, glow: { value: 0 }, dim: { value: 0 } };
  [[shared.fill, fillShader, 0, THREE.FrontSide], [shared.ink, inkShader, 1, THREE.BackSide]].forEach(([geometry, fragmentShader, swell, side], k) => {
    const mesh = new THREE.SkinnedMesh(geometry, new THREE.ShaderMaterial({
      name: k ? 'carillon-ink' : 'carillon-paint', vertexShader, fragmentShader, side, toneMapped: false,
      uniforms: { ...uniforms, swell: { value: swell } },
    }));
    mesh.frustumCulled = false;
    mesh.boundingSphere = new THREE.Sphere(V3(0, 1.8, 0.2), 3.6);
    mesh.renderOrder = k + 1;
    mesh.bind(skeleton, new THREE.Matrix4());
    root.add(mesh);
  });

  const home = PIVOT[BODY];
  const update = createCarillonMotion({
    body: bones[BODY], head: bones[HEAD], home, uniforms,
    upper: UA, fore: FA, thigh: TH, shin: SH,
    limbs: SIDES.map((s, i) => ({
      s, shoulder: SHOULDER(s).sub(home), hip: HIP(s).sub(home),
      shell: bones[SHELL + i], paul: bones[PAUL + i],
      arm: bones[UARM + i], gauntlet: bones[FARM + i], fist: bones[FIST + i], clapper: bones[CLAP + i],
      leg: bones[THIGH + i], boot: bones[SHIN + i], foot: bones[FOOT + i],
    })),
    cords: TASSELS.map(([, , scale], i) => ({ bone: bones[TASSEL + i], scale })),
  });
  update();
  const contacts = SIDES.flatMap((side, i) => [
    { node: bones[FOOT + i], y: -.185, z: .117, width: 1.25 },
    { node: bones[FIST + i], y: -.896, z: 0, width: 1.67, rim: .595 },
  ]);
  return { root, update, contacts };
}

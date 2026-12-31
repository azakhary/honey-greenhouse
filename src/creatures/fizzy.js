import * as THREE from 'three';
import { animateFizzy } from './motion/fizzy.js';

// Fizzy, the lab snail. Metres, +Z forward, ground y = 0, 0.92 m to the lip of the mortar.
// Three draws: painted fill, ink hull (both rigidly skinned), and one analytic glass globe
// whose shader traces the liquid, its surface and the bubbles inside a perfect sphere.

const { PI, sin, cos, abs, exp, min, max, sign } = Math;
const TAU = PI * 2;
const V3 = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
const clamp = THREE.MathUtils.clamp;
const smooth = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
const fract = x => x - Math.floor(x);
const sp = (x, e) => sign(x) * abs(x) ** e;
const rgb = hex => new THREE.Color(hex).toArray();
const glc = hex => `vec3(${rgb(hex).map(x => x.toFixed(4)).join(',')})`;

const IVORY = rgb('#f4ead6'), BRASS = rgb('#dfa838'), DARK = rgb('#6d574b'), TREAD = rgb('#5b473d');
const STALK = rgb('#a39382'), BORE = rgb('#2b1b14'), BLACK = rgb('#0a0d12');
// Surface kinds understood by the fill shader.
const K = { ivory: 0, brass: 1, dark: 2, visor: 3, lens: 4, body: 5, cowl: 6, ribs: 7, head: 8, band: 9, tread: 10 };

const SIDES = [1, -1];
const R = 0.275, GLOBE = V3(0, 0.5, -0.05);
const NECK = V3(0, 0.28, 0.24), HEAD_C = V3(0, 0.015, 0.125);      // head centre in head-bone space
const CAP_TILT = 0.42, GUN_SEAT = 0.733, GUN_TILT = -0.59;
const BODY = 0, HEAD = 1, SHELL = 2, CAP = 3, GUN = 4, STALKS = 5, FEET = 7, THIGHS = 13, THIGH = 0.1;
const LEGS = [                                                     // socket, foot x/z, size, toe-out
  { s: [0.155, 0.175, 0.19], x: 0.252, z: 0.245, k: 1.06, yaw: 0.2 },
  { s: [0.18, 0.16, -0.03], x: 0.282, z: -0.015, k: 0.86, yaw: 0.06 },
  { s: [0.15, 0.155, -0.22], x: 0.238, z: -0.25, k: 0.82, yaw: -0.14 },
];

// ---------------------------------------------------------------- sculpting

function sculptor() {
  const D = { position: [], normal: [], hull: [], uv: [], paint: [], look: [], skinIndex: [], skinWeight: [] };
  const fill = [], ink = [], E = 0.002;
  const at = (list, i) => V3().fromArray(list, i * 3);

  function put(bone, p, n, h, uv, color, look) {
    D.position.push(p.x, p.y, p.z); D.normal.push(n.x, n.y, n.z); D.hull.push(h.x, h.y, h.z);
    D.uv.push(...uv); D.paint.push(...color); D.look.push(...look);
    D.skinIndex.push(bone, 0, 0, 0); D.skinWeight.push(1, 0, 0, 0);
  }
  function tri(a, b, c, inked) {
    const A = at(D.position, a), x = at(D.position, b).sub(A).cross(at(D.position, c).sub(A));
    if (x.lengthSq() < 1e-20) return;
    const n = at(D.normal, a).add(at(D.normal, b)).add(at(D.normal, c));
    const t = x.dot(n) < 0 ? [a, c, b] : [a, b, c];
    fill.push(...t);
    if (inked) ink.push(...t);
  }
  function grid(start, nu, nv, inked) {
    for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) {
      const a = start + j * (nu + 1) + i, c = a + nu + 1;
      tri(a, a + 1, c + 1, inked); tri(a, c + 1, c, inked);
    }
  }

  /** Smooth parametric surface shape(u, v). */
  function add(bone, nu, nv, shape, o = {}) {
    const { color = IVORY, kind = K.ivory, gloss = 1, ink: w = 0.007, open = () => 1, uv = () => [9, 9] } = o;
    const start = D.position.length / 3, pts = [], nrm = [], mid = V3();
    for (let j = 0; j <= nv; j++) for (let i = 0; i <= nu; i++) {
      const u = i / nu, v = j / nv, q = clamp(v, 0.004, 0.996), p = shape(u, v);
      nrm.push(shape(u + E, q).sub(shape(u - E, q)).cross(shape(u, q + E).sub(shape(u, q - E))).normalize());
      pts.push(p); mid.add(p);
    }
    mid.divideScalar(pts.length);
    const face = pts.reduce((s, p, i) => s + nrm[i].dot(V3().subVectors(p, mid)), 0) < 0 ? -1 : 1;
    pts.forEach((p, i) => {
      const u = (i % (nu + 1)) / nu, v = Math.floor(i / (nu + 1)) / nv, n = nrm[i].multiplyScalar(face);
      put(bone, p, n, n, uv(u, v, p), color, [kind, gloss, w, open(p, u, v)]);
    });
    grid(start, nu, nv, w > 0);
  }

  /** Machined part: crisp facets for paint, averaged normals for the hull. profile = [r, y, color?, kind?] up the outside. */
  function lathe(bone, profile, seg, o = {}) {
    const { color = BRASS, kind = K.brass, ink: w = 0.006, m = null, slot = 0, knurl = null } = o;
    const facet = profile.slice(1).map(([r, y], i) => {
      const a = y - profile[i][1], b = profile[i][0] - r, l = Math.hypot(a, b) || 1;
      return [a / l, b / l];
    });
    facet.forEach(([nr, ny], i) => {
      const start = D.position.length / 3;
      for (let j = i; j < i + 2; j++) {
        const f = facet[max(j - 1, 0)], g = facet[min(j, facet.length - 1)];
        for (let k = 0; k <= seg; k++) {
          const a = TAU * k / seg, s = sin(a), c = cos(a), kn = knurl ? knurl(a, j) : 1;
          const r = profile[j][0] * kn, p = V3(r * s, profile[j][1], r * c), n = V3(nr * s, ny, nr * c);
          const h = V3((f[0] + g[0]) * s, f[1] + g[1], (f[0] + g[0]) * c).normalize();
          const uv = slot && i === facet.length - 1 ? [p.x / slot, p.z / slot] : [9, 9];
          if (m) { p.applyMatrix4(m); n.transformDirection(m); h.transformDirection(m); }
          put(bone, p, n, h, uv, profile[i][2] ?? color, [profile[i][3] ?? kind, 1, w, kn < 1 ? 0.35 : 1]);
        }
      }
      grid(start, seg, 1, w > 0);
    });
  }

  function build() {
    const size = { uv: 2, look: 4, skinIndex: 4, skinWeight: 4 };
    const a = new THREE.BufferGeometry(), b = new THREE.BufferGeometry();
    for (const [name, list] of Object.entries(D)) {
      const Type = name === 'skinIndex' ? THREE.Uint16BufferAttribute : THREE.Float32BufferAttribute;
      const attribute = new Type(list, size[name] ?? 3);
      a.setAttribute(name, attribute); b.setAttribute(name, attribute);
    }
    a.setIndex(fill); b.setIndex(ink);
    return { fill: a, ink: b };
  }
  return { add, lathe, build };
}

const egg = (c, rx, ry, rz) => (u, v) => V3(
  c.x + rx * sin(PI * v) * sin(TAU * u), c.y + ry * cos(PI * v), c.z + rz * sin(PI * v) * cos(TAU * u));

const frame = (p, n) => new THREE.Matrix4().compose(p, new THREE.Quaternion().setFromUnitVectors(V3(0, 1, 0), n), V3(1, 1, 1));

// Slug body: z, half width, top, bottom.
const RIBS = [
  [0.31, 0.04, 0.20, 0.15], [0.26, 0.135, 0.255, 0.105], [0.16, 0.19, 0.285, 0.078], [0.03, 0.218, 0.288, 0.07],
  [-0.11, 0.222, 0.282, 0.07], [-0.23, 0.195, 0.262, 0.075], [-0.33, 0.135, 0.235, 0.09],
  [-0.41, 0.078, 0.212, 0.115], [-0.475, 0.008, 0.186, 0.168],
];
const spine = [new THREE.CatmullRomCurve3(RIBS.map(r => V3(r[1], r[2], r[3]))), new THREE.CatmullRomCurve3(RIBS.map(r => V3(r[0], 0, 0)))];
const slug = (u, v) => {
  const s = spine[0].getPoint(clamp(v, 0, 1)), z = spine[1].getPoint(clamp(v, 0, 1)).x, a = TAU * u;
  const mid = s.z + (s.y - s.z) * 0.42, up = cos(a);
  return V3(s.x * sp(sin(a), 0.82), mid + (up > 0 ? s.y - mid : mid - s.z) * sp(up, 0.85), z);
};

// Brass saddle: hugs the globe low at the flanks and sweeps up into a collar behind the head. a = 0 is forward.
function saddle(a, x = 0, y = 0) {
  const f = smooth(0.08, 0.96, cos(a)), rear = smooth(0.5, 1, -cos(a));
  const phi = (-50 + 45 * f + 5 * rear) * PI / 180, k = 0.35 + 0.5 * f;
  let wh = 1 + k * sin(phi), wy = -k * cos(phi);
  const l = Math.hypot(wh, wy); wh /= l; wy /= l;
  const h = (R + 0.001) * cos(phi) + wh * (0.028 + x) - wy * (y + 0.004);
  return { p: V3(h * sin(a), GLOBE.y + (R + 0.001) * sin(phi) + wy * (0.028 + x) + wh * (y + 0.004), GLOBE.z + h * cos(a)),
    n: V3(-wy * sin(a), wh, -wy * cos(a)) };
}

function buildBody() {
  const { add, lathe, build } = sculptor();
  const stud = (bone, p, n, r = 0.011) => lathe(bone, [[r, -0.002], [r * 0.86, r * 0.45], [0, r * 0.55]], 8,
    { m: frame(p, n), slot: r * 0.86, ink: 0 });

  // Ivory hull, segmented neck, brass jaw.
  add(BODY, 24, 18, slug, { kind: K.body, open: p => smooth(0.05, 0.15, p.y) * (1 - 0.55 * smooth(0.235, 0.275, p.y)) });
  add(BODY, 20, 12, egg(V3(0, 0.295, 0.205), 0.137, 0.148, 0.1), { color: DARK, kind: K.ribs, gloss: 0.6, ink: 0 });
  add(BODY, 20, 8, (u, v) => {
    const p = egg(V3(0, 0.155, 0.245), 0.158, 0.076, 0.2)(u, v);
    p.y = max(p.y, 0.082);
    return p;
  }, { color: BRASS, kind: K.brass, open: p => smooth(0.07, 0.12, p.y) });
  add(BODY, 42, 8, (u, v) => saddle(TAU * u, 0.031 * sp(cos(TAU * v), 0.4), 0.0095 * sp(sin(TAU * v), 0.55)).p,
    { color: BRASS, kind: K.band });
  [0.42, 0.86, 1.3, 1.72, 2.2, 2.72].forEach(a => SIDES.forEach(s => {
    const q = saddle(s * a, 0.003, 0.0085);
    stud(BODY, q.p, q.n);
  }));

  // Head: helmet, visor lip, obsidian dome.
  add(HEAD, 22, 12, egg(HEAD_C, 0.137, 0.133, 0.135), { kind: K.head });
  add(HEAD, 24, 5, (u, v) => {
    const r = 0.0985 + 0.0095 * cos(TAU * v);
    return V3(r * sin(TAU * u), HEAD_C.y + r * cos(TAU * u), HEAD_C.z + 0.09 + 0.0095 * sin(TAU * v));
  }, { ink: 0 });
  add(HEAD, 22, 6, (u, v) => {
    const r = sin(PI * v / 2);
    return V3(0.0935 * r * sin(TAU * u), HEAD_C.y + 0.0935 * r * cos(TAU * u), HEAD_C.z + 0.086 + 0.071 * cos(PI * v / 2));
  }, { color: BLACK, kind: K.visor, ink: 0, uv: (u, v) => [sin(PI * v / 2) * sin(TAU * u), sin(PI * v / 2) * cos(TAU * u)] });

  SIDES.forEach((s, i) => {
    // Bolted ear discs.
    lathe(HEAD, [[0.053, -0.02], [0.053, 0.009], [0.045, 0.017], [0.037, 0.017], [0.034, 0.012, DARK, K.dark], [0.033, 0.021], [0.029, 0.025], [0, 0.026]], 16,
      { m: frame(V3(s * 0.126, HEAD_C.y - 0.004, HEAD_C.z - 0.008), V3(s, 0, 0)), slot: 0.03 });
    stud(HEAD, V3(s * 0.089, HEAD_C.y - 0.083, HEAD_C.z + 0.057), V3(s * 0.67, -0.62, 0.41).normalize(), 0.008);

    // Eye stalks: brass cup, bent neck, ivory ball, brass bezel and lens.
    const b = STALKS + i, eye = V3(s * 0.03, 0.09, 0.008);
    lathe(b, [[0.026, -0.016], [0.026, 0.0], [0.017, 0.012], [0, 0.013]], 10);
    const bend = new THREE.QuadraticBezierCurve3(V3(), V3(s * 0.002, 0.045, -0.004), eye);
    add(b, 8, 6, (u, v) => {
      const p = bend.getPoint(clamp(v, 0, 1)), r = 0.0135 - 0.003 * v + 0.0012 * cos(TAU * v * 3);
      return V3(p.x + r * cos(TAU * u), p.y, p.z + r * sin(TAU * u));
    }, { color: STALK, kind: K.ribs, gloss: 0.5, ink: 0.005 });
    add(b, 12, 8, egg(eye, 0.036, 0.036, 0.035), { ink: 0.006 });
    lathe(b, [[0.029, 0.008], [0.0305, 0.028], [0.027, 0.034], [0.021, 0.034], [0.02, 0.026, BORE, K.dark]], 12,
      { m: frame(eye, V3(0, 0, 1)), ink: 0.004 });
    add(b, 12, 4, (u, v) => {
      const r = sin(PI * v / 2);
      return V3(eye.x + 0.0215 * r * sin(TAU * u), eye.y + 0.0215 * r * cos(TAU * u), eye.z + 0.026 + 0.012 * cos(PI * v / 2));
    }, { color: BLACK, kind: K.lens, ink: 0, uv: (u, v) => [sin(PI * v / 2) * sin(TAU * u), sin(PI * v / 2) * cos(TAU * u)] });

    // Jaw bolts and hull bolts.
    stud(BODY, V3(s * 0.082, 0.158, 0.408), V3(s * 0.35, 0.05, 0.93).normalize(), 0.009);
    [[0.215, 0.29], [0.215, 0.69]].forEach(([u, v]) => {
      const p = slug(s > 0 ? u : 1 - u, v);
      stud(BODY, p, V3(s, 0.35, 0).normalize(), 0.0085);
    });

    // Six legs: hull fender, ribbed thigh, armoured cowl, cleated track, slotted hubs.
    LEGS.forEach((leg, row) => {
      const foot = FEET + row * 2 + i, k = leg.k, [x, y, z] = leg.s;
      add(BODY, 10, 6, egg(V3(s * x, y + 0.03, z), 0.077 * k, 0.07 * k, 0.093 * k), { open: p => smooth(0.12, 0.19, p.y) });
      add(THIGHS + row * 2 + i, 8, 5, (u, v) => {
        const r = 0.04 * k * max(sin(PI * v), 0) ** 0.3;
        return V3(r * sin(TAU * u), THIGH * (1.3 * v - 0.15), r * cos(TAU * u));
      }, { color: DARK, kind: K.ribs, gloss: 0.6, ink: 0 });

      add(foot, 24, 4, (u, v) => {
        const q = fract(u) * 4, edge = max(sin(PI * v), 0) ** 0.22 * (1 + 0.04 * cos(TAU * 12 * u)), r = 0.032;
        // Stadium loop: front turn, underside, rear turn, top.
        let yy, zz;
        if (q < 1) { yy = r * cos(PI * q); zz = 0.045 + r * sin(PI * q); }
        else if (q < 2) { yy = -r; zz = 0.045 - 0.09 * (q - 1); }
        else if (q < 3) { yy = -r * cos(PI * (q - 2)); zz = -0.045 - r * sin(PI * (q - 2)); }
        else { yy = r; zz = -0.045 + 0.09 * (q - 3); }
        return V3(-0.047 * sp(cos(PI * v), 0.4), 0.0335 + yy * edge, 0.006 + zz * edge).multiplyScalar(k);
      }, { color: TREAD, kind: K.tread, gloss: 0.5, uv: u => [u * 12, 0] });

      const cowl = (u, v) => {
        const sb = max(sin(PI * v), 0) ** 0.5;
        const xx = 0.058 * sb * sp(sin(TAU * u), 0.7), zz = 0.07 * sb * sp(cos(TAU * u), 0.7);
        const arch = 0.045 + 0.026 * exp(-((zz / 0.03) ** 2)) * smooth(0.02, 0.05, abs(xx));
        const yy = max(0.086 + 0.058 * sp(cos(PI * v), 0.72), arch);
        return V3(xx, yy, zz + (0.1 - yy) * 0.42).multiplyScalar(k);
      };
      add(foot, 12, 8, cowl, { kind: K.cowl, uv: (u, v, p) => [p.x / k, p.z / k], open: p => smooth(0.03, 0.07, p.y / k) });

      const out = V3(s, 0, 0), spot = (yy, zz, d) => frame(V3(s * d, yy, zz).multiplyScalar(k), out);
      [[0.033, 0.05], [0.033, -0.04]].forEach(([yy, zz]) =>
        lathe(foot, [[0.02 * k, 0], [0.018 * k, 0.007 * k], [0, 0.008 * k]], 9, { m: spot(yy, zz, 0.044), slot: 0.018 * k, ink: 0 }));
      lathe(foot, [[0.027 * k, 0], [0.027 * k, 0.012 * k], [0.022 * k, 0.017 * k], [0, 0.018 * k]], 12,
        { m: spot(0.094, -0.035, 0.05), slot: 0.022 * k, ink: 0 });
    });
  });

  // Filler cap: flange, dark gasket, knurled lid with a coin slot.
  lathe(CAP, [[0.066, -0.03], [0.082, -0.013], [0.082, -0.004], [0.058, 0.004], [0.055, 0.006, DARK, K.dark], [0.055, 0.018], [0.065, 0.019], [0.067, 0.048], [0.06, 0.057], [0.052, 0.057], [0.05, 0.054], [0, 0.055]], 28,
    { slot: 0.05, knurl: (a, j) => (j === 6 || j === 7 ? 1 + 0.035 * cos(14 * a) : 1) });

  // Mortar: bolted collar whose skirt shows through the glass, tapered barrel, heavy muzzle ring, dark bore.
  lathe(GUN, [[0.05, -0.058, DARK, K.dark], [0.069, -0.052], [0.074, 0.0], [0.074, 0.04], [0.067, 0.048], [0.05, 0.05], [0.053, 0.162], [0.061, 0.166], [0.063, 0.202], [0.057, 0.212], [0.046, 0.212], [0.043, 0.1, BORE, K.dark], [0, 0.1, BORE, K.dark]]
    .map((q, i) => (i === 10 || i === 11 ? [q[0], q[1], BORE, K.dark] : q)), 24);
  for (let j = 0; j < 6; j++) {
    const a = TAU * (j + 0.5) / 6, n = V3(sin(a), 0, cos(a));
    stud(GUN, V3(0.0735 * n.x, 0.024, 0.0735 * n.z), n, 0.0095);
  }
  return build();
}

// ---------------------------------------------------------------- shading

const vertexShader = /* glsl */`
#include <skinning_pars_vertex>
uniform float swell;
attribute vec3 paint, hull;
attribute vec4 look;                    // kind, gloss, ink width, openness
varying vec3 vN, vPaint, vP;
varying vec4 vLook;
varying vec2 vUv;
void main() {
  mat4 joint = bindMatrixInverse * getBoneMatrix(skinIndex.x);
  vec3 p = (joint * vec4(position, 1.0)).xyz + normalize(mat3(joint) * hull) * look.z * swell;
  vN = mat3(modelViewMatrix) * (mat3(joint) * normal);
  vPaint = paint; vLook = look; vUv = uv; vP = position;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0);
}`;

const COMMON = /* glsl */`
float aa(float e, float x) { float w = fwidth(x) * 0.7 + 0.004; return smoothstep(e - w, e + w, x); }
float pen(float d, float w) { return 1.0 - smoothstep(w, w + fwidth(d) * 1.2 + 1e-4, d); }
float hash(vec3 p) { return fract(sin(dot(p, vec3(127.1, 311.7, 74.7))) * 43758.5453); }
`;

const fillShader = /* glsl */`
uniform float hit, eyeOpen, glow;
varying vec3 vN, vPaint, vP;
varying vec4 vLook;
varying vec2 vUv;
${COMMON}
const vec3 KEY = vec3(-0.483, 0.696, 0.531);       // rides with the viewer, upper left
#define IS(code) (abs(vLook.x - code) < 0.5)

float noise(vec3 p) {
  vec3 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(mix(hash(i), hash(i + vec3(1,0,0)), f.x), mix(hash(i + vec3(0,1,0)), hash(i + vec3(1,1,0)), f.x), f.y),
    mix(mix(hash(i + vec3(0,0,1)), hash(i + vec3(1,0,1)), f.x), mix(hash(i + vec3(0,1,1)), hash(i + vec3(1,1,1)), f.x), f.y), f.z);
}

void main() {
  vec3 n = normalize(vN), h = normalize(KEY + vec3(0.0, 0.0, 1.0)), base = vPaint, col;
  float d = dot(n, KEY) * 0.5 + 0.5, edge = 1.0 - max(n.z, 0.0), s = dot(n, h);
  float lightIn = d - (1.0 - vLook.w) * 0.34, line = 0.0;
  bool brass = IS(1.0) || IS(9.0), dark = IS(2.0) || IS(7.0) || IS(10.0);

  if (IS(3.0)) {
    // Obsidian visor, warm floor bounce, drawn windows, cyan eyes painted on the glass.
    col = mix(${glc('#0b1118')}, ${glc('#24323f')}, smoothstep(0.0, 0.95, n.y) * 0.8);
    col = mix(col, ${glc('#5a4034')}, smoothstep(-0.25, -0.95, n.y) * 0.75);
    col = mix(col, ${glc('#3e5566')}, aa(0.80, edge) * 0.6);
    vec2 g = n.xy - vec2(-0.40, 0.50);
    g = vec2(g.x * 0.80 + g.y * 0.60, g.y * 0.80 - g.x * 0.60);
    col = mix(col, ${glc('#eef6fa')}, (1.0 - aa(1.0, length(g / vec2(0.21, 0.105)))) * 0.92);
    col = mix(col, ${glc('#a9bcc8')}, (1.0 - aa(1.0, length((n.xy - vec2(-0.62, 0.20)) / vec2(0.05, 0.085)))) * 0.8);
    float arc = pen(abs(length(n.xy) - 0.80), 0.022) * aa(0.55, dot(normalize(n.xy + 1e-4), vec2(0.80, -0.60)));
    col = mix(col, ${glc('#8a7a70')}, arc * 0.55);
    vec2 q = vec2(abs(vUv.x) - 0.40, vUv.y + 0.06);
    float e = length(q / vec2(0.105, 0.185 * max(eyeOpen, 0.08)));
    col += ${glc('#1fb8c9')} * (1.0 - smoothstep(0.7, 2.3, e)) * 0.45 * glow;
    vec3 cyan = mix(${glc('#2ec5d6')}, ${glc('#7ff6fa')}, 1.0 - aa(0.72, e));
    col = mix(col, mix(${glc('#1d3a42')}, cyan, min(glow, 1.0)) * max(glow, 1.0), 1.0 - aa(1.0, e));
  } else if (IS(4.0)) {
    float r = length(vUv);
    col = mix(${glc('#1f7f96')}, ${glc('#0a1a26')}, 1.0 - aa(0.60, r));
    col = mix(col, ${glc('#56c6d2')}, pen(abs(r - 0.70), 0.05) * aa(-0.1, -vUv.y));
    col = mix(col, ${glc('#071018')}, aa(0.88, r));
    col = mix(col, vec3(0.95, 1.0, 1.0), 1.0 - aa(0.27, length(vUv - vec2(-0.24, 0.30))));
  } else if (brass) {
    // Polished brass: three tones, then machined horizon streaks and a lemon glint.
    if (IS(9.0)) {
      float a = abs(atan(vP.x, vP.z + 0.05));
      line = max(pen(abs(a - 1.08), 0.008), pen(abs(a - 2.46), 0.010));
    }
    col = mix(base * vec3(0.24, 0.16, 0.22), base * vec3(0.58, 0.47, 0.42), aa(0.36, lightIn));
    col = mix(col, base * vec3(0.98, 0.97, 0.95), aa(0.59, lightIn));
    col *= mix(0.88, 1.08, smoothstep(0.3, 1.0, d));
    float side = 1.0 - aa(0.80, abs(n.y));
    col = mix(col, ${glc('#ffe08a')}, (1.0 - aa(0.095, abs(n.x + 0.36))) * side * 0.75 * vLook.w);
    col = mix(col, ${glc('#c98f33')}, (1.0 - aa(0.05, abs(n.x - 0.70))) * side * 0.65);
    col = mix(col, ${glc('#fff0b8')}, aa(0.972, s) * 0.85 * vLook.w);
    col = mix(col, base * vec3(0.24, 0.15, 0.2), aa(0.86, edge) * 0.55);
  } else if (dark) {
    if (IS(7.0)) {
      float c = vP.z * 26.0 + vP.y * 9.0;
      line = pen(abs(fract(c) - 0.5), 0.06) * 0.8;
      lightIn += (fract(c) - 0.5) * 0.10;
    }
    if (IS(10.0)) line = pen(abs(fract(vUv.x) - 0.5), 0.09) * (1.0 - aa(0.92, abs(n.x) * step(0.92, abs(n.x))));
    col = mix(base * vec3(0.24, 0.20, 0.20), base * vec3(0.55, 0.50, 0.50), aa(0.38, lightIn));
    col = mix(col, base, aa(0.62, lightIn));
    col = mix(col, ${glc('#b89d86')}, aa(0.955, s) * 0.65 * vLook.y);
    col += base * vec3(0.32, 0.24, 0.18) * aa(0.62, edge) * (1.0 - aa(0.55, d));
  } else {
    // Ivory enamel: warm white, taupe shade, umber core, soft peach bounce.
    if (IS(5.0)) {
      base = mix(base, base * vec3(0.62, 0.50, 0.38), pen(vP.y - 0.118, 0.0));
      line = max(pen(abs(vP.y - 0.118), 0.0016), pen(abs(vP.z + 0.335 - (vP.y - 0.2) * 0.35), 0.0018));
      line = max(line, pen(abs(vP.z + 0.115 + (vP.y - 0.2) * 0.3), 0.0014) * 0.8);
    }
    if (IS(8.0)) {
      line = pen(abs(vP.z - 0.082), 0.0015);
      line = max(line, pen(abs(vP.x), 0.0013) * step(vP.z, 0.082) * step(0.0, vP.y));
      line = max(line, pen(abs(abs(vP.x) - 0.045), 0.0013) * step(vP.y, -0.045) * step(0.082, vP.z));
    }
    if (IS(6.0)) {
      // Tan knee inset and two pressed toe slits.
      vec2 q = abs(vUv - vec2(0.0, 0.020)) - vec2(0.021, 0.013);
      float box = max(q.x, q.y), top = aa(0.25, n.y);
      base = mix(base, ${glc('#c9a56c')}, pen(box, 0.0) * top);
      line = pen(abs(box), 0.0011) * top;
      line = max(line, pen(abs(abs(vUv.x) - 0.019), 0.0022) * step(0.062, vUv.y) * (1.0 - step(0.081, vUv.y)));
    }
    col = mix(base * vec3(0.33, 0.255, 0.215), base * vec3(0.64, 0.55, 0.465), aa(0.33, lightIn));
    col = mix(col, base * vec3(0.86, 0.80, 0.72), aa(0.53, lightIn));
    col = mix(col, base, aa(0.655, lightIn));
    col += base * vec3(0.16, 0.105, 0.07) * aa(0.66, edge) * (1.0 - aa(0.5, d));
    col = mix(col, vec3(1.0, 0.985, 0.93), aa(0.978, s) * vLook.y * 0.9);
    // Lab wear: sparse chipped strokes that fade before they can shimmer.
    vec3 g = vP * vec3(95.0, 210.0, 95.0);
    float chip = aa(0.80, noise(g) * 0.55 + noise(vP * 31.0 + 7.0) * 0.55) * (1.0 - smoothstep(0.3, 1.0, length(fwidth(g))));
    col = mix(col, base * vec3(0.42, 0.30, 0.21), chip * 0.6);
    col = mix(col, base * vec3(0.30, 0.20, 0.15), aa(0.90, edge) * 0.55);
  }

  // Screwdriver slot in every bolt, hub, ear and the filler cap.
  vec2 t = vec2(vUv.x * 0.80 + vUv.y * 0.60, vUv.y * 0.80 - vUv.x * 0.60);
  if (brass && abs(vUv.x) < 1.5) {
    line = max(line, 1.0 - aa(0.0, max(abs(t.x) - 0.72, abs(t.y) - 0.13)));
    col = mix(col, ${glc('#ffe9a4')}, (1.0 - aa(0.0, max(abs(t.x) - 0.70, abs(t.y + 0.21) - 0.045))) * 0.7);
  }
  col = mix(col, vPaint * 0.05 + ${glc('#2a160c')}, clamp(line, 0.0, 1.0) * 0.88);
  gl_FragColor = vec4(mix(col, vec3(1.0, 0.95, 0.84), hit * 0.86), 1.0);
  #include <colorspace_fragment>
}`;

const inkShader = /* glsl */`
uniform float hit;
varying vec3 vPaint;
void main() {
  gl_FragColor = vec4(mix(vPaint * 0.028 + vec3(0.013, 0.006, 0.0035), vec3(0.75, 0.42, 0.14), hit * 0.7), 1.0);
  #include <colorspace_fragment>
}`;

// The proxy mesh is slightly larger than the globe; all shapes are solved in unit-sphere space.
const glassVertex = /* glsl */`
varying vec3 vO, vD, vRight, vUp;
void main() {
  mat4 inv = inverse(modelViewMatrix);
  vO = position / ${R};
  vD = isOrthographic ? (inv * vec4(0.0, 0.0, -1.0, 0.0)).xyz : position - (inv * vec4(0.0, 0.0, 0.0, 1.0)).xyz;
  vRight = (inv * vec4(1.0, 0.0, 0.0, 0.0)).xyz;
  vUp = (inv * vec4(0.0, 1.0, 0.0, 0.0)).xyz;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}`;

const glassShader = /* glsl */`
uniform float hit, time, fizz, boil;
uniform vec4 slosh;                     // slope x, slope z, wave height, level
varying vec3 vO, vD, vRight, vUp;
${COMMON}
float surf(vec2 p) {
  return slosh.w + dot(slosh.xy, p) + slosh.z * (sin(p.x * 5.2 + time * 3.1) + sin(p.y * 6.1 - time * 2.6 + p.x * 2.3));
}
// Moulded snail coil on each cheek of the globe. x: engraved line, y: lit lip, z: inside the medallion.
vec3 coil(vec3 p) {
  vec2 q = vec2(p.z + 0.10, p.y + 0.10);
  float r = length(q), th = atan(q.y, q.x) / 6.28318, on = aa(0.25, abs(p.x));
  float a = abs(fract(r / 0.165 - th + 0.5) - 0.5) * 0.165, b = abs(fract((r - 0.030) / 0.165 - th + 0.5) - 0.5) * 0.165;
  float m = aa(0.035, r) * (1.0 - aa(0.455, r));
  float dark = max(pen(abs(r - 0.59), 0.011), pen(a, 0.010) * m);
  float lit = max(pen(abs(r - 0.560), 0.014), pen(b, 0.009) * m);
  return vec3(dark, lit * (1.0 - dark), 1.0 - aa(0.59, r)) * on;
}
void main() {
  vec3 d = normalize(vD), R = normalize(vRight), U = normalize(vUp);
  float b = dot(vO, d), rr = sqrt(max(dot(vO, vO) - b * b, 0.0)), fw = fwidth(rr);
  float cover = 1.0 - smoothstep(1.0 - fw, 1.0 + 0.2 * fw, rr), s = sqrt(max(1.0 - rr * rr, 0.0));
  vec3 p0 = vO + d * (-b - s), p1 = vO + d * (-b + s);
  vec2 m = vec2(dot(p0, R), dot(p0, U));
  float f0 = p0.y - surf(p0.xz), f1 = p1.y - surf(p1.xz);
  float front = 1.0 - aa(0.0, f0), below = 1.0 - aa(0.0, f1);

  // Air: pale lab glass, bluer and denser toward the turning edge.
  vec3 col = mix(${glc('#d9f1fa')}, ${glc('#8fcbe4')}, smoothstep(0.45, 1.0, rr));
  float a = mix(0.36, 0.80, smoothstep(0.55, 1.0, rr));
  vec3 c1 = coil(p1);
  col = mix(col, ${glc('#7fb9d0')}, c1.x * 0.6); a = max(a, c1.x * 0.6);

  // Looking down on the open surface.
  float k = clamp(f0 / max(f0 - f1, 1e-3), 0.0, 1.0);
  vec3 p = mix(p0, p1, k);
  float fp = p.y - surf(p.xz);
  p += d * clamp(fp / max(-d.y, 0.25), -0.25, 0.25);
  float ripple = sin(p.x * 9.0 + sin(p.z * 7.0 + time * 1.7) * 1.6 + time) * 0.5 + 0.5;
  vec3 top = mix(${glc('#58cfd8')}, ${glc('#9becec')}, aa(0.62, ripple));
  top = mix(top, ${glc('#dcfffa')}, pen(abs(ripple - 0.93), 0.03) * 0.8);
  top = mix(top, ${glc('#2fa9bf')}, aa(0.80, length(p.xz)) * 0.55);
  col = mix(col, top, below); a = mix(a, 0.93, below);
  float back = pen(abs(f1), 0.020) * (1.0 - front);
  col = mix(col, ${glc('#d5fbf7')}, back); a = max(a, back);

  // Looking through the front: cobalt shoulder, teal heart, minty light pooled below.
  float wob = 0.05 * sin(p0.x * 6.0 + time * 1.3) + 0.04 * sin(p0.z * 7.0 - time);
  vec3 liq = mix(${glc('#1fa3bd')}, ${glc('#2cc0c4')}, aa(-0.02, -p0.y + wob - 0.10));
  liq = mix(liq, ${glc('#4fdcc2')}, aa(0.42, -p0.y + wob * 1.6 - 0.35 * abs(m.x)));
  liq = mix(liq, ${glc('#1886ad')}, aa(0.83, rr + wob * 0.5) * 0.75);
  liq *= mix(0.90, 1.08, smoothstep(0.5, -0.6, m.x));
  liq = mix(liq, ${glc('#157f9f')}, (1.0 - aa(0.060, -f0)) * 0.45);
  col = mix(col, liq, front); a = mix(a, 0.965, front);
  float lip = pen(abs(f0), 0.016);
  col = mix(col, ${glc('#d9fffa')}, lip); a = max(a, lip);

  // Bubbles rise, swell and pop; the last three ride the surface.
  for (int i = 0; i < 14; i++) {
    float fi = float(i), h1 = fract(sin(fi * 12.989 + 1.3) * 4375.85), h2 = fract(sin(fi * 78.233 + 2.1) * 1375.31), h3 = fract(sin(fi * 37.719 + 0.7) * 2375.77);
    float cyc = fract(fizz * (0.10 + 0.13 * h1) + h2), rad = 0.024 + 0.045 * h3 * h3 + 0.012 * boil;
    float y = mix(-0.84, slosh.w + (i < 3 ? 0.50 : 0.0), cyc), an = h3 * 17.0 + 0.4 * sin(fizz + fi);
    vec3 c = vec3(cos(an), 0.0, sin(an)) * sqrt(max(1.0 - y * y, 0.0)) * (0.25 + 0.55 * h1);
    c.y = y;
    rad *= smoothstep(0.0, 0.2, cyc) * (1.0 - smoothstep(0.95, 1.0, cyc)) + 1e-3;
    if (i > 10) {
      float t = fi - 11.0;
      c = vec3(0.30 * cos(t * 2.3 + 0.5), 0.0, 0.42 * sin(t * 2.3 + 0.9)); c.xz += 0.04 * sin(time * 0.7 + vec2(fi, fi * 2.0));
      c.y = surf(c.xz); rad = 0.105 - 0.026 * t;
    }
    vec3 q = c - p0;
    float along = dot(q, d); vec3 e = q - d * along;
    vec2 z = -vec2(dot(e, R), dot(e, U)) / rad;
    float r = length(z), in1 = 1.0 - aa(1.0, r), vis = step(0.0, along) * (1.0 - 0.45 * smoothstep(0.2, 1.7, along));
    col = mix(col, ${glc('#a8f1ee')}, in1 * 0.38 * vis);
    float ring = in1 * aa(0.80, r);
    col = mix(col, mix(${glc('#e6fffc')}, ${glc('#1787a4')}, aa(0.35, dot(z, vec2(0.64, -0.77)))), ring * 0.9 * vis);
    float dot1 = 1.0 - aa(0.27, length(z - vec2(-0.34, 0.36)));
    col = mix(col, vec3(1.0), dot1 * in1 * vis);
    a = max(a, max(ring, dot1 * in1) * 0.85 * vis);
  }

  // The moulded coil, then painted window light on the outside of the glass.
  vec3 c0 = coil(p0);
  col = mix(col, ${glc('#a5eef0')}, c0.z * 0.13);
  col = mix(col, ${glc('#c9f8f8')}, c0.y * 0.75); a = max(a, c0.y * 0.75);
  col = mix(col, ${glc('#136f8f')}, c0.x * 0.88); a = max(a, c0.x * 0.88);
  float ang = atan(m.y, m.x);
  float pane = (1.0 - aa(0.0, abs(rr - 0.755) - 0.060 * (1.0 - 1.6 * abs(ang - 2.50)))) * (1.0 - aa(0.40, abs(ang - 2.50)));
  pane = max(pane, (1.0 - aa(0.0, abs(rr - 0.765) - 0.030)) * (1.0 - aa(0.055, abs(ang - 3.02))));
  float arc = pen(abs(rr - 0.885), 0.014) * (1.0 - aa(0.62, abs(ang + 0.62)));
  arc = max(arc, pen(abs(rr - 0.90), 0.010) * (1.0 - aa(0.45, abs(ang - 1.0))));
  col = mix(col, vec3(0.97, 1.0, 1.0), pane * 0.88); a = max(a, pane * 0.92);
  col = mix(col, ${glc('#d4fbff')}, arc * 0.70); a = max(a, arc * 0.75);
  float rim = aa(1.0 - max(0.026, 1.5 * fw), rr);
  col = mix(col, ${glc('#15607f')}, rim); a = max(a, rim);

  a *= cover;
  if (a < 0.004) discard;
  gl_FragColor = vec4(mix(col, vec3(0.94, 1.0, 1.0), hit * 0.82), mix(a, cover, hit * 0.7));
  #include <colorspace_fragment>
}`;

// ---------------------------------------------------------------- model

let shared;

export function createModel() {
  shared ??= { ...buildBody(), globe: new THREE.IcosahedronGeometry(R * 1.03, 3) };

  const root = new THREE.Group();
  root.name = 'fizzy';
  const bones = [];
  const bone = (parent, p = V3()) => {
    const b = new THREE.Bone();
    b.position.copy(p); b.rotation.order = 'YXZ';
    parent.add(b); bones.push(b);
    return b;
  };
  // Creation order matches the bone constants above.
  const body = bone(root), head = bone(body, NECK), shell = bone(body, GLOBE);
  const cap = bone(shell, V3(0, cos(CAP_TILT), sin(CAP_TILT)).multiplyScalar(R));
  const gun = bone(shell, V3(0, cos(GUN_SEAT), -sin(GUN_SEAT)).multiplyScalar(R));
  const muzzle = new THREE.Object3D();
  muzzle.name = 'fizzy-muzzle';
  muzzle.position.y = 0.212;
  gun.add(muzzle);
  const stalks = SIDES.map(s => bone(head, V3(s * 0.068, 0.108, 0.045).add(HEAD_C)));
  const legs = LEGS.flatMap((leg, row) => SIDES.map((side, i) => ({
    ...leg, side, row, offset: i * 0.5 - row * 0.25, socket: V3(side * leg.s[0], leg.s[1], leg.s[2]), foot: bone(root),
  })));
  legs.forEach(leg => { leg.thigh = bone(root); });

  const hitU = { value: 0 }, eyeOpen = { value: 1 }, glow = { value: 1 };
  const glassU = { hit: hitU, time: { value: 0 }, fizz: { value: 0 }, boil: { value: 0 }, slosh: { value: new THREE.Vector4(0, 0, 0.02, 0.14) } };
  const skeleton = new THREE.Skeleton(bones, bones.map(() => new THREE.Matrix4()));
  [[shared.fill, fillShader, 0, THREE.FrontSide], [shared.ink, inkShader, 1, THREE.BackSide]].forEach(([geometry, fragmentShader, swell, side]) => {
    const mesh = new THREE.SkinnedMesh(geometry, new THREE.ShaderMaterial({
      vertexShader, fragmentShader, side, toneMapped: false, uniforms: { hit: hitU, eyeOpen, glow, swell: { value: swell } },
    }));
    mesh.frustumCulled = false;
    mesh.renderOrder = 1 + swell;
    mesh.bind(skeleton, new THREE.Matrix4());
    root.add(mesh);
  });
  const glass = new THREE.Mesh(shared.globe, new THREE.ShaderMaterial({
    vertexShader: glassVertex, fragmentShader: glassShader, uniforms: glassU, transparent: true, toneMapped: false,
  }));
  glass.renderOrder = 3;
  shell.add(glass);

  const update = animateFizzy({
    body, head, shell, cap, gun, stalks, legs, glass, glassU, hitU, eyeOpen, glow,
    CAP_TILT, GUN_TILT, THIGH,
  });
  update();
  return { root, update, muzzle };
}

import * as THREE from 'three';

// Golden beetle. Every opaque part lives in one rigidly skinned geometry: fill + ink + wings = 3 draws.
// Units are metres, +Z is forward, ground is y = 0. Parts are authored in the space of their own bone.

const { PI, sin, cos, abs, exp, min, max, sqrt } = Math;
const TAU = PI * 2;
const V3 = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
const clamp = THREE.MathUtils.clamp;
const fract = x => x - Math.floor(x);
const bump = (x, at, width) => exp(-(((x - at) / width) ** 2));
const along = v => (1 - cos(PI * v)) / 2;            // rows gather at both ends, so caps stay round
const bands = n => v => abs(fract(v * n + 0.5) - 0.5) / n; // 0 on each segment boundary
const rgb = hex => new THREE.Color(hex).toArray();   // linear

const GOLD = rgb('#f9b01e'), LEG = rgb('#eea01c'), AMBER = rgb('#b06a14');
const BROWN = rgb('#6b3a10'), TEAL = rgb('#23a5a0'); // Honey's inner ear cup

const SIDES = [1, -1];
const BODY_Y = 0.18;                                 // height of the body bone
// Sample a short exposure across the wingbeat, combined into one draw.
const EXPOSURES = 25, BEAT_RATE = 58 * 4;
const BODY = 0, HEAD = 1, ELYTRA = 2, WINGS = 4, FEELERS = WINGS + EXPOSURES * 2, LEGS = FEELERS + 2;
const HINGE = [0.05, 0.06, 0.045];
const FEMUR = 0.125, TIBIA = 0.125, TARSUS = 0.075;
const LEG_ROWS = [                                   // hip x, hip z, ankle x, ankle z
  [0.095, 0.12, 0.2, 0.235],
  [0.11, 0.03, 0.25, 0.02],
  [0.1, -0.07, 0.215, -0.2],
];
const HIP_Y = -0.045, ANKLE_Y = 0.04;

// ---------------------------------------------------------------- sculpting

/** Collects parametric surfaces shape(u, v) -> Vector3 into one geometry. */
function sculptor() {
  const data = { position: [], normal: [], uv: [], paint: [], look: [], skinIndex: [], skinWeight: [] };
  const index = [];
  const E = 0.002;

  function add(bone, nu, nv, shape, opt = {}) {
    // The shell is under 100 pixels across in the gameplay view. Keep its
    // smooth analytic normals and sample the curves at gameplay resolution.
    nu = max(5, Math.round(nu * .62));
    nv = max(6, Math.round(nv * .62));
    const { color = GOLD, tex = 0, gloss = 1, ink = 0.009, line = () => 1, uv = (u, v) => [u * 2, v] } = opt;
    const start = data.position.length / 3, points = [], normals = [], tris = [];
    for (let j = 0; j <= nv; j++) for (let i = 0; i <= nu; i++) {
      const u = i / nu, v = j / nv, w = clamp(v, 0.003, 0.997);
      const du = shape(u + E, w).sub(shape(u - E, w));
      const dv = shape(u, w + E).sub(shape(u, w - E));
      points.push(shape(u, v));
      normals.push(du.cross(dv).normalize());
      data.uv.push(...uv(u, v));
      data.paint.push(...(typeof color === 'function' ? color(u, v) : color));
      data.look.push(tex, gloss, ink, line(u, v));
      data.skinIndex.push(bone, 0, 0, 0);
      data.skinWeight.push(1, 0, 0, 0);
      if (i < nu && j < nv) {
        const a = j * (nu + 1) + i, b = a + 1, c = a + nu + 1, d = c + 1;
        tris.push([a, b, d], [a, d, c]);
      }
    }
    // Closed parts always face outward, whichever way (or side) they were parametrised.
    const cross = V3();
    const volume = tris.reduce((sum, [a, b, c]) => sum + points[a].dot(cross.crossVectors(points[b], points[c])), 0);
    const face = volume < 0 ? -1 : 1;
    points.forEach(p => data.position.push(p.x, p.y, p.z));
    normals.forEach(n => data.normal.push(n.x * face, n.y * face, n.z * face));
    tris.forEach(([a, b, c]) => index.push(start + a, start + (face > 0 ? b : c), start + (face > 0 ? c : b)));
  }

  function build() {
    const geometry = new THREE.BufferGeometry();
    const size = { uv: 2, look: 4, skinIndex: 4, skinWeight: 4 };
    for (const [name, values] of Object.entries(data)) {
      const Type = name === 'skinIndex' ? THREE.Uint16BufferAttribute : THREE.Float32BufferAttribute;
      geometry.setAttribute(name, new Type(values, size[name] ?? 3));
    }
    return geometry.setIndex(index);
  }
  return { add, build };
}

const egg = (cx, cy, cz, rx, ry, rz) => (u, v) => V3(
  cx + rx * sin(PI * v) * sin(TAU * u), cy + ry * sin(PI * v) * cos(TAU * u), cz + rz * cos(PI * v));

/** Round-capped tube through points; radius(v) shapes its segments. */
function tube(points, radius) {
  const curve = new THREE.CatmullRomCurve3(points);
  const ref = abs(curve.getTangent(0.5).y) < 0.9 ? V3(0, 1, 0) : V3(0, 0, 1);
  return (u, v) => {
    const k = along(v), t = curve.getTangent(k);
    const a = V3().crossVectors(t, ref).normalize(), b = V3().crossVectors(t, a);
    const r = radius(v) * (1 - (1 - sin(PI * v)) ** 4);
    return curve.getPoint(k).addScaledVector(a, r * cos(TAU * u)).addScaledVector(b, r * sin(TAU * u));
  };
}

function buildBody() {
  const { add, build } = sculptor();
  const plates = bands(7), ends = bands(1), twoRings = bands(2), threeBeads = bands(3);

  // Abdomen: seven overlapping plates, dark on top where the wings rest.
  add(BODY, 28, 28, (u, v) => {
    const a = TAU * u, s = sin(PI * v), plate = 1 + 0.04 * abs(sin(7 * PI * v)), up = cos(a);
    return V3(0.145 * s ** 0.7 * sin(a) * plate, up * (up > 0 ? 0.055 : 0.08) * s ** 0.6 * plate, 0.06 - 0.33 * along(v));
  }, { color: u => (cos(TAU * u) > 0.1 ? BROWN : AMBER), gloss: 0.35, line: (u, v) => plates(v) * 0.4 });

  // Pronotum: broad shield with two shoulder ridges and a blunt lip over the wing cases.
  add(BODY, 40, 24, (u, v) => {
    const a = TAU * (u - 0.5), s = sin(PI * v) ** (v < 0.5 ? 0.65 : 0.4), up = cos(a);
    const ridge = 1 + 0.045 * bump(abs(a), 0.85, 0.2) * s;
    return V3(0.15 * (0.84 + 0.16 * v) * s * sin(a) * ridge,
      0.005 + (up > 0 ? 0.128 : 0.07) * s * up * ridge, 0.205 - 0.17 * along(v));
  }, { tex: 1 });

  // Head and muzzle.
  add(HEAD, 28, 18, egg(0, -0.005, 0.065, 0.09, 0.075, 0.07), { tex: 1, gloss: 0.8 });
  add(HEAD, 20, 12, egg(0, -0.04, 0.108, 0.058, 0.032, 0.042), { tex: 0.6, gloss: 0.6 });

  SIDES.forEach((side, i) => {
    // Socketed bead eye and a small soft mouthpart.
    add(HEAD, 14, 10, egg(side * 0.069, 0.012, 0.081, 0.028, 0.028, 0.028), { gloss: 0, ink: 0.005 });
    add(HEAD, 14, 10, egg(side * 0.08, 0.027, 0.092, 0.030, 0.032, 0.030), { color: TEAL, ink: 0.008 });
    add(HEAD, 8, 8, tube([V3(side * 0.034, -0.05, 0.13), V3(side * 0.03, -0.06, 0.155), V3(side * 0.012, -0.064, 0.166)],
      () => 0.009), { color: AMBER, gloss: 0, ink: 0.004 });

    // Wing case: a closed, thin shell. u runs seam -> rim outside, then rim -> seam inside.
    const span = 1.9, turn = u => span * (1 - cos(TAU * u)) / 2;
    add(ELYTRA + i, 40, 30, (u, v) => {
      const t = turn(u), s = max(sin(PI * v), 0), front = v < 0.5;
      const inset = 1 - 0.07 * (0.5 - 0.5 * clamp(sin(TAU * u) * 6, -1, 1));
      const ridge = inset * (1 + 0.02 * bump(t, 1.05, 0.14) * s);
      const x = 0.178 * s ** (front ? 0.6 : 0.8) * sin(t) * ridge;
      const y = 0.155 * s ** (front ? 0.5 : 0.72) * cos(t) * ridge + 0.005 - 0.012 * bump(x, 0, 0.014) * s;
      return V3(side * (x + 0.001 - HINGE[0]), y - HINGE[1], 0.075 - 0.385 * along(v) - HINGE[2]);
    }, {
      tex: 1, color: u => (u > 0.5 ? AMBER : GOLD), line: u => turn(u) * 0.17,
      uv: (u, v) => [0.5 + side * 0.5 * turn(u) / span, along(v)],
    });

    // Feelers: a hair-thin stalk ending in a little club.
    add(FEELERS + i, 7, 18, tube([V3(), V3(side * 0.04, 0.035, 0.04), V3(side * 0.1, 0.04, 0.075), V3(side * 0.14, 0.02, 0.1)],
      v => 0.0042 + 0.006 * bump(v, 0.85, 0.1)), { color: AMBER, gloss: 0, ink: 0.0035 });

    // Legs: hip socket, femur, two-ring tibia, three-bead foot.
    LEG_ROWS.forEach(([hipX, hipZ], row) => {
      const bone = LEGS + (row * 2 + i) * 3;
      add(BODY, 12, 8, egg(side * hipX, HIP_Y, hipZ, 0.032, 0.028, 0.034), { color: AMBER, gloss: 0.3 });
      add(bone, 12, 12, tube([V3(), V3(0, FEMUR, 0)], v => 0.015 + 0.013 * sin(PI * v ** 0.8)),
        { color: LEG, tex: 0.5, gloss: 0.7, line: (u, v) => ends(v) * 0.06 });
      add(bone + 1, 12, 12, tube([V3(), V3(0, TIBIA, 0)], v => 0.013 + 0.0055 * abs(sin(TAU * v)) + 0.003 * v),
        { color: LEG, tex: 0.5, gloss: 0.6, line: (u, v) => twoRings(v) * 0.09 });
      add(bone + 2, 10, 18, tube([V3(), V3(0, TARSUS, 0)],
        v => (0.0075 + 0.0075 * abs(sin(3 * PI * v))) * (1 - 0.45 * v)),
        { color: (u, v) => (v > 0.8 ? BROWN : LEG), gloss: 0, ink: 0.006, line: (u, v) => threeBeads(v) * 0.07 });
    });
  });
  return build();
}

function buildWings() {
  const { add, build } = sculptor();
  for (let n = 0; n < EXPOSURES; n++) SIDES.forEach((side, i) => add(WINGS + n * 2 + i, 6, 12, (u, v) => {
    const width = 0.185 * max(sin(PI * clamp(v, 0, 1) ** 0.75), 0) ** 0.6 + 0.004;
    return V3(side * width * (u - 0.25), 0.012 * sin(PI * u) * sin(PI * v), -0.4 * v);
  }, { uv: (u, v) => [u, v] }));
  return build();
}

// ---------------------------------------------------------------- shading

const vertexShader = /* glsl */`
#include <skinning_pars_vertex>
uniform float swell;
attribute vec3 paint;
attribute vec4 look;              // texture weight, gloss, ink width, distance to a drawn line
varying vec3 vNormalW, vWorld, vPaint;
varying vec4 vLook;
varying vec2 vUv;
void main() {
  // Each vertex belongs to exactly one rigid bone. The bind pose is identity.
  mat4 joint = bindMatrixInverse * getBoneMatrix(skinIndex.x);
  vec3 objectNormal = mat3(joint) * normal;
  vec3 transformed = (joint * vec4(position,1.)).xyz;
  transformed += normalize(objectNormal) * look.z * swell;
  vec4 world = modelMatrix * vec4(transformed, 1.0);
  vNormalW = mat3(modelMatrix) * objectNormal;
  vWorld = world.xyz; vPaint = paint; vLook = look; vUv = uv;
  gl_Position = projectionMatrix * viewMatrix * world;
}`;

const fillShader = /* glsl */`
uniform vec3 shellTint;
uniform sampler2D shellMap, normalMap, roughnessMap;
uniform float hit;
varying vec3 vNormalW, vWorld, vPaint;
varying vec4 vLook;
varying vec2 vUv;
const vec3 KEY = vec3(-0.501, 0.857, -0.120);   // over the viewer's left shoulder
const vec3 INK = vec3(0.022, 0.008, 0.003);

float band(float edge, float x) { float w = 0.012 + fwidth(x) * 0.7; return smoothstep(edge - w, edge + w, x); }

vec3 grain(vec3 n) {                             // tangent frame from screen derivatives
  vec3 px = dFdx(vWorld), py = dFdy(vWorld);
  vec2 ux = dFdx(vUv), uy = dFdy(vUv);
  vec3 a = cross(py, n), b = cross(n, px);
  vec3 t = a * ux.x + b * uy.x, s = a * ux.y + b * uy.y;
  vec2 m = texture2D(normalMap, vUv).xy * 2.0 - 1.0;
  return normalize(n + (t * m.x + s * m.y) * inversesqrt(max(max(dot(t, t), dot(s, s)), 1e-20)) * 0.3 * vLook.x);
}

void main() {
  vec3 right = vec3(viewMatrix[0][0], viewMatrix[1][0], viewMatrix[2][0]);
  vec3 up = vec3(viewMatrix[0][1], viewMatrix[1][1], viewMatrix[2][1]);
  vec3 view = vec3(viewMatrix[0][2], viewMatrix[1][2], viewMatrix[2][2]);
  vec3 n = grain(normalize(vNormalW));
  float rough = mix(0.4, texture2D(roughnessMap, vUv).g, vLook.x);
  vec3 base = mix(vPaint, texture2D(shellMap, vUv).rgb, 0.35 * vLook.x);

  if(vLook.x>.15 && dot(shellTint,shellTint)>0.)base=mix(base,shellTint*max(.42,base.r),.93);
  // Four flat tones: umber, orange, gold, lemon.
  float d = dot(n, KEY) * 0.5 + 0.5;
  vec3 col = base * vec3(0.34, 0.20, 0.16);
  col = mix(col, base * vec3(0.57, 0.425, 0.51), band(0.41, d));
  col = mix(col, base * vec3(0.87, 0.86, 1.55), band(0.726, d));
  col = mix(col, base * vec3(1.05, 1.28, 1.7) + vec3(0.02, 0.02, 0.0), band(0.91, d) * vLook.y);

  // Warm bounce along the shaded edge keeps the form round.
  float edge = 1.0 - max(dot(n, view), 0.0);
  col += base * vec3(0.30, 0.17, 0.06) * band(0.66, edge) * (1.0 - band(0.62, d));

  // Window reflection, drawn in camera space: a curved streak and a small bead beneath it.
  vec3 h = normalize(view + KEY);
  vec2 q = vec2(dot(n - h, right), dot(n - h, up));
  float r = length(q), size = mix(1.25, 0.65, rough);
  float arc = band(-0.05 * size, -abs(r - 0.33)) * band(0.72, dot(q, vec2(-0.6, 0.8)) / max(r, 1e-3));
  float bead = band(-1.0, -length(q / (vec2(0.15, 0.075) * size)));
  float shine = max(arc, bead * 0.85) * vLook.y;
  col = mix(col, vec3(1.0, 0.91, 0.60), clamp(shine, 0.0, 1.0) * mix(0.95, 0.7, rough));

  if (vPaint.b > vPaint.r) {
    // Teal enamel with a dark socket and a single mint-white catchlight.
    float glint = 1.0 - band(1.0, length((q - vec2(-0.06, 0.08)) / vec2(0.25, 0.22)));
    col = mix(vPaint * 0.51, vPaint * 1.43, band(0.54, d));
    col = mix(col, vec3(0.85, 1., 0.97), glint);
    col = mix(col, vec3(0.002, 0.019, 0.025), band(0.56, edge));
  }
  float line = clamp(0.5 - (vLook.w - 0.0035) / max(fwidth(vLook.w), 1e-5), 0.0, 1.0);
  // Keep fine articulation lines even where two rounded parts overlap.
  col = mix(col, INK, max(line * 0.92, 0.80 * band(0.76, edge)));
  gl_FragColor = vec4(mix(col, vec3(1.0, 0.93, 0.76), hit * 0.88), 1.0);
  #include <colorspace_fragment>
}`;

const inkShader = /* glsl */`
uniform float hit;
varying vec3 vPaint;
void main() {
  vec3 ink = vPaint * 0.035 + vec3(0.014, 0.005, 0.002);
  gl_FragColor = vec4(mix(ink, vec3(0.75, 0.38, 0.10), hit * 0.7), 1.0);
  #include <colorspace_fragment>
}`;

const wingShader = /* glsl */`
uniform float hit;
varying vec2 vUv;
float stroke(float d, float w) { return 1.0 - smoothstep(w, w + fwidth(d) + 1e-4, d); }
void main() {
  float u = vUv.x, v = vUv.y;
  float vein = stroke(abs(fract(u * 4.0 + 0.7 * v * v) - 0.5), 0.045);
  vein = max(vein, stroke(abs(fract(v * 6.0 + u * 0.9) - 0.5), 0.03) * smoothstep(0.2, 0.4, v) * 0.6);
  vein = max(vein, stroke(min(min(u, 1.0 - u), (1.0 - v) * 2.0), 0.03));
  float sheen = 1.0 - smoothstep(0.10, 0.12, abs(u - 0.72 + 0.25 * v));
  vec3 col = mix(vec3(1.0, 0.80, 0.44), vec3(1.0, 0.95, 0.82), sheen);
  col = mix(col, vec3(0.35, 0.165, 0.035), vein);
  float opacity = mix(0.76 + 0.18 * sheen, 0.962, vein);
  opacity *= 1.0-smoothstep(.83,1.02,v)*.78;
  float exposure = 1.0 - pow(1.0 - opacity, 1.0 / ${EXPOSURES}.0);
  gl_FragColor = vec4(mix(col, vec3(1.0, 0.95, 0.82), hit * 0.8), exposure);
  #include <colorspace_fragment>
}`;

// ---------------------------------------------------------------- shared assets

let maps, bodyGeometry, wingGeometry;

function loadMaps() {
  const loader = new THREE.TextureLoader();
  return maps ??= Promise.all(['shell', 'normal', 'roughness'].map(async name => {
    const map = await loader.loadAsync(`${import.meta.env.BASE_URL}beetle/${name}.png`);
    map.wrapS = map.wrapT = THREE.RepeatWrapping;
    map.colorSpace = name === 'shell' ? THREE.SRGBColorSpace : THREE.NoColorSpace;
    map.anisotropy = 4;
    return map;
  }));
}

// ---------------------------------------------------------------- beetle

export async function createBeetle() {
  const [shellMap, normalMap, roughnessMap] = await loadMaps();
  bodyGeometry ??= buildBody();
  wingGeometry ??= buildWings();

  const root = new THREE.Group();
  root.name = 'beetle';
  const bones = [];
  const bone = (parent, x = 0, y = 0, z = 0) => {
    const b = new THREE.Bone();
    b.position.set(x, y, z);
    b.rotation.order = 'YXZ';
    parent.add(b);
    bones.push(b);
    return b;
  };

  // Creation order must match the bone index constants above.
  const body = bone(root, 0, BODY_Y, 0);
  const head = bone(body, 0, 0.005, 0.165);
  const cases = SIDES.map(s => bone(body, s * HINGE[0], HINGE[1], HINGE[2]));
  const wings = Array.from({ length: EXPOSURES }, () => SIDES.map(s => bone(body, s * 0.035, 0.085, 0.03)));
  const feelers = SIDES.map(s => bone(head, s * 0.045, 0.035, 0.105));
  // Each ground anchor is the tip of a tarsus, not the ankle. Turning can
  // swivel a planted ankle without skating the tip against the terrain.
  const tipY = .005;
  const footRun = sqrt(TARSUS ** 2 - (ANKLE_Y - tipY) ** 2);
  const legs = LEG_ROWS.flatMap(([hipX, hipZ, ankleX, ankleZ], row) => SIDES.map((side, i) => {
    const reach = footRun / Math.hypot(ankleX - hipX, ankleZ - hipZ);
    const home = V3(side * (ankleX + reach * (ankleX - hipX)), tipY, ankleZ + reach * (ankleZ - hipZ));
    return {
      side, row, tripod: (row + i) % 2,
      hip: V3(side * hipX, HIP_Y, hipZ), home, anchor: home.clone(), lift: 0, stroke: 0, leadX: 0, leadZ: 0, glide: 0,
      parts: [bone(root), bone(root), bone(root)],
    };
  }));

  const hitUniform = { value: 0 }, shellTint={value:new THREE.Color(0)};
  const material = (fragmentShader, swell, options = {}, uniforms = {}) => new THREE.ShaderMaterial({
    vertexShader, fragmentShader, toneMapped: false, ...options,
    uniforms: { hit: hitUniform, swell: { value: swell }, ...uniforms },
  });
  const textures = { shellTint, shellMap: { value: shellMap }, normalMap: { value: normalMap }, roughnessMap: { value: roughnessMap } };
  let membrane;
  const skeleton = new THREE.Skeleton(bones, bones.map(() => new THREE.Matrix4()));
  [
    [bodyGeometry, material(fillShader, 0, {}, textures)],
    [bodyGeometry, material(inkShader, 1, { side: THREE.BackSide })],
    // Warm once behind the loading screen, then only draw during flight.
    [wingGeometry, material(wingShader, 0, { side: THREE.DoubleSide, transparent: true, depthWrite: false, forceSinglePass: true })],
  ].forEach(([geometry, mat]) => {
    const mesh = new THREE.SkinnedMesh(geometry, mat);
    mesh.frustumCulled = false;
    if (geometry === wingGeometry) membrane = mesh;
    else mesh.renderOrder = mat.side === THREE.BackSide ? 2 : 1;
    mesh.bind(skeleton, new THREE.Matrix4());
    root.add(mesh);
  });

  const UP = V3(0, 1, 0), DOWN = V3(0, -1, 0);
  const invert = new THREE.Quaternion().setFromAxisAngle(V3(1, 0, 0), PI);
  const hip = V3(), knee = V3(), ankle = V3(), toe = V3(), dir = V3(), pole = V3();
  const aim = (b, from, to, descending = false) => {
    b.position.copy(from);
    // The tibia sweeps directly through down. Rotate from its own rest
    // direction to avoid a half-turn twist at the antipode of +Y.
    b.quaternion.setFromUnitVectors(descending ? DOWN : UP, dir.subVectors(to, from).normalize());
    if (descending) b.quaternion.multiply(invert);
  };

  const ease = THREE.MathUtils.smoothstep;
  const pulse = (v, start, peak, end) => ease(v, start, peak) * (1 - ease(v, peak, end));
  const softRange = .031;
  const fullStride = FEMUR + TIBIA - .002 - softRange;

  function poseLeg(leg) {
    hip.copy(leg.hip).applyMatrix4(body.matrix);
    // Swivel the foot outward from the socket. Keep its length even on
    // maximum extension. The next step takes up any residual overreach.
    dir.subVectors(toe, hip);
    dir.y = 0;
    dir.normalize();
    ankle.copy(toe).addScaledVector(dir, -footRun);
    ankle.y += ANKLE_Y - tipY;
    dir.subVectors(ankle, hip);
    // Ease into full extension rather than straightening the knee in a frame.
    const length = max(dir.length(), .009);
    const reach = length <= fullStride ? length : fullStride + softRange * Math.tanh((length - fullStride) / softRange);
    dir.normalize();
    ankle.copy(hip).addScaledVector(dir, reach);
    // A slight fore/aft bias keeps knees stable during a folded pose.
    pole.set(leg.side * .43, 1, .22 * (1 - leg.row));
    pole.addScaledVector(dir, -pole.dot(dir)).normalize();
    const a = (FEMUR ** 2 - TIBIA ** 2 + reach ** 2) / (2 * reach);
    knee.copy(hip).addScaledVector(dir, a).addScaledVector(pole, sqrt(max(FEMUR ** 2 - a * a, 0)));
    aim(leg.parts[0], hip, knee);
    aim(leg.parts[1], knee, ankle, true);
    aim(leg.parts[2], ankle, toe);
  }

  let caseOpen = 0, cycle = 0, frequency = 2, walk = 0, antennaPhase = 0, last = -1;

  function update({
    time = 0, dt = 0, phase = 0, speed = 0, reset = false, forward = speed, side = 0, turn = 0,
    stepX = side * dt, stepZ = forward * dt, stepYaw = turn * dt, open = 0, hit = 0, sight = 0, stagger = 0, dead = 0,
    windup = 0, brace = 0, attack = 0, accent = 0, follow = 0, stun = 0, entrance = 0, combo = 0,
    impactAge = 10, release = .16,
  } = {}) {
    reset ||= !dt || last < 0 || time < last || time - last > .25;
    last = time;
    if (reset) {
      cycle = fract(phase / TAU);
      frequency = 2;
      walk = antennaPhase = 0;
      stepX = stepZ = stepYaw = dt = 0;
      for (const leg of legs) {
        leg.anchor.copy(leg.home);
        leg.stroke = leg.leadX = leg.leadZ = leg.glide = 0;
      }
    }
    open = clamp(open, 0, 1);
    caseOpen += (open - caseOpen) * (reset ? 1 : 1 - exp(-dt * 35));
    open = caseOpen;
    dead = clamp(dead, 0, 1);
    hitUniform.value = clamp(hit, 0, 1);
    const alive = 1 - dead, t = time + phase * 3;
    const sign = sin(phase + .5) < 0 ? -1 : 1;
    const load = windup, ram = attack, strike = accent;
    // An interrupted action freezes its timestamp as its weight fades.
    // Using time for the trailing edge avoids a second hop on cancellation.
    const reach = min(1, 4 * ram * (1 - ease(impactAge, -release, 0)));
    const lead = combo === 0 ? 0 : combo === 1 ? 1 : -1;
    const hook = lead * (ram - .65 * follow - .58 * load);
    const drive = max(speed, Math.hypot(side, forward)) + .225 * abs(turn);
    const free = (1 - max(stun, load, ram, hit, entrance)) * (1 - ease(dead, 0, .20));
    const travel = min(1, drive / .43) * free;
    const idle = (1 - max(open, brace, follow)) * free;
    const flinch = hit * (1 - ease(dead, 0, .37));
    const stunSway = stun * sin(t * 8.2);
    const drop = ease(dead, .15, .54);
    const arch = pulse(dead, 0, .15, .39);
    const rebound = pulse(dead, .47, .60, .78);
    const landing = pulse(entrance, .02, .33, .68);

    // Scale the stance to the translation and angular velocity of the bug.
    // In a sharp turn the outside legs swing longer, the inside ones pivot.
    const c = cos(stepYaw), sn = sin(stepYaw);
    const motion = dt > 0 ? (Math.hypot(stepX, stepZ) + .24 * abs(stepYaw)) / dt : drive;
    const pace = max(drive, motion * free);
    const settle = 1 - exp(-dt * 20);
    frequency += (clamp(pace / .260, 1.8, 6.0) - frequency) * settle;
    walk += (travel - walk) * (1 - exp(-dt * (travel > walk ? 19 : 13)));
    const oldCycle = cycle;
    cycle = fract(cycle + dt * frequency * ease(walk, 0, .24));
    const sway = cos(TAU * cycle);
    const slip = max(reach, flinch, ease(dead, 0, .13));

    for (const leg of legs) {
      const {anchor, home, row} = leg;
      // Exact inverse movement also captures the greater sweep of the
      // outboard toes. Keep momentum through sudden stops and reversals.
      const dx = (1 - c) * home.x + sn * home.z + stepX;
      const dz = (1 - c) * home.z - sn * home.x + stepZ;
      const distance = Math.hypot(dx, dz);
      const speedAtToe = distance / max(dt, 1e-5);
      const scale = free / max(.00001, dt * frequency, distance / .346);
      leg.leadX += (dx * scale - leg.leadX) * settle;
      leg.leadZ += (dz * scale - leg.leadZ) * settle;
      leg.glide += (ease(speedAtToe, 2.23, 3.5) - leg.glide) * settle;

      // Smooth cubic return with the same derivative as the grounded stroke
      // at both ends. Tripods briefly overlap in the air during a sprint.
      const duty = .5 - .125 * ease(frequency, 2, 5) - .11 * leg.glide;
      const p = fract(cycle + leg.tripod * .5 - .019 * row);
      const u = clamp((p - .5 * duty) / (1 - duty), 0, 1);
      const stroke = u * u * (3 - 2 * u);
      const offset = stroke - p;
      // Integrate just the returning part of the step. Wrapping the
      // clock during stance should never move the anchor.
      let advance = stroke - leg.stroke;
      if (advance < -.5) advance += 1;
      leg.stroke = stroke;
      const arc = sin(PI * u) ** 2;
      const recover = max(slip, 1 - ease(walk, .01, .36), leg.glide, ease(arc, .04, .78) * .87);
      const x = anchor.x - home.x, z = anchor.z - home.z;
      const px = clamp(c * x - sn * z - dx + advance * leg.leadX, -.080, .080);
      const pz = clamp(sn * x + c * z - dz + advance * leg.leadZ, -.080, .080);
      anchor.x = home.x + px * (1 - recover) + leg.leadX * offset * recover;
      anchor.z = home.z + pz * (1 - recover) + leg.leadZ * offset * recover;
      // Unweight the toes before driving them forward. The short stagger
      // between the front claw and the heel avoids a six-leg snap.
      const lift = sin(PI * clamp((p - .5 * duty + .055) / (1.11 - duty), 0, 1)) ** 2;
      leg.lift = lift * (1.7 - .7 * lift) * (.056 + .004 * leg.glide) * walk * (1 - .085 * row);
    }
    // The hind pair loads under the shell. The brow reaches its farthest
    // point on the contact beat, then the chest takes the weight back.
    const inspect = pulse(fract(.27 * time + phase / TAU), .35, .55, .81) * idle * (1 - walk);
    const lean = clamp(turn / 6, -1, 1) * walk;
    const shift = sway * walk;
    const breathe = .005 * sin(2.7 * t) * idle;
    const x = .013 * shift + .017 * lean + .029 * hook + .022 * stunSway - .019 * sign * flinch;
    const y = BODY_Y + breathe + .007 * walk * (1 - sway * sway) + .017 * open - .011 * inspect
      + .015 * brace - .035 * load + .039 * reach + .026 * ram - .032 * follow
      + .017 * flinch - .022 * stun + .056 * entrance - .027 * landing;
    const z = .012 * inspect + .012 * brace - .052 * load + .060 * ram - .029 * follow - .035 * flinch;
    const roll = -.05 * shift - .14 * lean - .16 * hook + .16 * stunSway + .19 * sign * flinch;
    const pitch = .018 * sin(t * 1.4) * idle + .056 * inspect + .054 * walk - .066 * open
      - .095 * brace + .103 * load - .13 * reach - .088 * ram - .059 * strike + .206 * follow
      - .18 * flinch + .102 * stun + .10 * landing;
    const yaw = .034 * shift + .10 * lean + .21 * hook - .10 * sign * flinch;
    // On defeat the front rears, one shoulder drops and the case rocks once.
    body.position.set(x * (1 - drop) + sign * .028 * drop,
      y * (1 - drop) + .124 * drop + .032 * arch + .012 * rebound,
      z * (1 - drop) - .032 * arch);
    body.rotation.set(pitch * (1 - drop) - .34 * arch - .043 * drop + .026 * rebound,
      yaw * (1 - drop) + .15 * sign * drop,
      roll * (1 - drop) + sign * (.12 * arch - .39 * drop + .112 * rebound));
    body.updateMatrix();
    head.rotation.set(.18 + .038 * sin(1.7 * t) * idle + .12 * inspect + .078 * load - .22 * ram
      + .083 * follow + .073 * stun - .098 * flinch - .079 * drop,
      .216 * sight + .21 * stagger + .15 * sin(t * .8) * idle * (1 - .6 * walk) + .12 * lean - .22 * hook - .15 * stunSway,
      -.205 * stagger - .53 * roll * (1 - drop) + .15 * sign * drop);

    const spread = open * open * (3 - 2 * open);
    const unfold = clamp(open * 1.6 - 0.6, 0, 1);    // cases part first, then the wings slide out
    // A mostly full-cycle shutter prevents strobing even when the frame
    // rate drops under two samples per wingbeat. Never skip hinge motion.
    membrane.visible = unfold > 0;
    const sweep = BEAT_RATE * time + phase;
    const shutter = TAU * (0.87 + 0.13 * clamp((dt - 1/75) * 50, 0, 1));
    const fan = 0.94 + 0.09 * sin(time * 29 + phase);
    antennaPhase += dt * walk * 5;
    const quick = t * 1.9 + antennaPhase;
    SIDES.forEach((s, i) => {
      const flare = (.097 * brace + .087 * strike + .14 * arch + .10 * flinch) * (1 - spread);
      cases[i].rotation.set(.62 * spread + flare, -s * (.95 * spread + .68 * flare), s * .4 * spread);
      for (let n = 0; membrane.visible && n < EXPOSURES; n++) {
        const wing = wings[n][i];
        // Sweep the length of the membrane in a tilted ellipse. Roll alone
        // only twists its narrow edge and leaves the tip almost stationary.
        const sample = sweep - shutter * (n + 0.5) / EXPOSURES;
        const flap = sin(sample) * fan * alive, feather = cos(sample) * alive;
        wing.rotation.set((0.54 + 0.64 * flap) * unfold,
          -s * (0.57 + 0.34 * feather - 0.14 * flap) * unfold,
          s * (0.19 + 0.52 * flap) * unfold);
        wing.scale.set(0.5 + 0.6 * unfold, 1, 0.6 + 0.88 * unfold);
      }
      const lag = sin(quick + i * 1.9);
      feelers[i].rotation.set(.14 * lag * alive + .17 * inspect - .56 * load
        + .48 * strike - .60 * follow + .28 * flinch + .26 * stun + .23 * drop,
        s * (.13 * sin(quick * .7 + i * 2.6) * alive + .46 * load + .54 * reach
          - .24 * strike + .22 * follow + .28 * stunSway + .86 * drop), .22 * hook);
    });

    for (const leg of legs) {
      const {anchor, row, side: s} = leg;
      const front = row === 0, rear = row === 2;
      const fold = ease(dead, .16 + row * .078 + (s === sign ? 0 : .07), .62 + row * .06);
      toe.copy(anchor);
      toe.y += leg.lift * (1 - fold) + .034 * entrance + .029 * flinch;
      toe.z += (front ? .068 : rear ? -.07 : -.028) * reach;
      toe.y += (front ? .060 : rear ? .024 : .041) * reach;
      toe.y += rear ? .032 * strike : 0;
      toe.y += front ? .035 * brace + .034 * inspect * (s === sign ? 1 : 0) : 0;
      toe.y += .035 * stun * max(0, sin(t * 8.2 + PI * leg.tripod - row * .5));
      toe.x += s * (.025 * arch - .076 * fold);
      toe.z -= (1 - row) * .081 * fold;
      toe.y += .034 * pulse(dead, .09 + row * .044, .20 + row * .085, .51 + row * .088) + .093 * fold * (1 - fold);
      poseLeg(leg);
    }
    // Front tripod lands just before the next wrap of the stance clock.
    const landed = fract(cycle + .20) < fract(oldCycle + .20);
    return landed ? walk * idle * (1 - caseOpen) : 0;
  }

  update();
  return { root, update, membrane, tint(hex){shellTint.value.setHex(hex)} };
}

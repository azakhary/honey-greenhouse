// Moves the pieces of the bell and of the ground, for iron.material and light.material. The meshes bring:
//   core   where a piece turns about, and what it is: 0 skin, 1 inside, 2 cut face, 3 stone, 4 slab
//   fling  its velocity, and when it goes: 0 crown to 1 rim, or seconds after the landing
//   dice   how it turns, and how far this point is from the edge of its piece

// The crown breaks first, the rim last. The game heats the iron up to here, see BREAK in src/vfx/skills/bell/beats.ts.
const float BREAK_FROM = .92, BREAK_TO = 1.26;
attribute vec4 core, fling;
attribute vec3 dice;
varying vec2 sheetAt;
varying vec3 rest, eye, face, spot;
varying float ledge;
// What it is, seconds since it broke off, distance to its edge, its own dice.
varying vec4 fate;
mat3 turned(vec3 k, float a) {
  float c = cos(a), s = sin(a), t = 1. - c;
  return mat3(t*k.x*k.x+c, t*k.x*k.y+s*k.z, t*k.x*k.z-s*k.y, t*k.x*k.y-s*k.z, t*k.y*k.y+c, t*k.y*k.z+s*k.x, t*k.x*k.z+s*k.y, t*k.y*k.z-s*k.x, t*k.z*k.z+c);
}
void main() {
  sheetAt = uv;
  rest = position;
  // Narrow ledges of the bands see no rim: at a distance it would fall apart into dots.
  ledge = smoothstep(.45, .8, abs(normal.y)) * step(position.y, 1.80);
  vec3 p = position - core.xyz, at = core.xyz, n = normal;
  vec3 axis = normalize(vec3(sin(dice.x * 40.), cos(dice.x * 71.), sin(dice.x * 113.) + .2));
  float gone;
  if (core.w < 2.5) {
    gone = age - mix(BREAK_FROM, BREAK_TO, fling.w);
    float t = max(gone, 0.);
    // A jolt, then it drifts up like ash and is eaten.
    float way = (1. - exp(-5.5 * t)) / 5.5 + t * .22;
    mat3 r = turned(axis, dice.y * (1. - exp(-3. * t)) * .9);
    p = r * p * (1. - smoothstep(.26, .52 + dice.x * .16, t));
    n = r * n;
    at += fling.xyz * way * shardSpeed / size;
    at.y += t * t * shardRise / size;
  } else if (core.w < 3.5) {
    gone = age - fling.w;
    float t = max(gone, 0.), g = 9.8 / size, air = 2. * fling.y / g, hop = air * .42;
    float roll = min(t, air + hop);
    at.xz += fling.xz * (min(t, air) + .5 * max(roll - air, 0.));
    at.y += t < air ? fling.y * t - .5 * g * t * t : max(0., .5 * g * (t - air) * (air + hop - t));
    at.y += dot(slope, at.xz);
    mat3 r = turned(axis, dice.y * roll);
    p = r * p * step(0., gone) * (1. - smoothstep(1.05, 1.4 + dice.x * .15, t));
    n = r * n;
  } else {
    gone = age - fling.w;
    float t = max(gone, 0.);
    float up = (1. - exp(-t * 60.)) * (1. - smoothstep(.16 + .10 * dice.x, .44 + .1 * dice.x, t));
    mat3 r = turned(normalize(vec3(fling.z, 0., -fling.x)), -dice.x * up) * turned(vec3(0., 1., 0.), dice.y * .25 * up);
    p = r * p * step(0., gone);
    n = r * n;
    at.y += up * fling.y + dot(slope, at.xz) - .16 * smoothstep(.36, .56, t) - step(.6, t) * 9.;
    at.xz += fling.xz * up * .10;
  }
  fate = vec4(core.w, gone, dice.z, dice.x);
  spot = (modelMatrix * vec4(at + p, 1.)).xyz;
  vec4 view = viewMatrix * vec4(spot, 1.);
  face = normalize(mat3(viewMatrix) * mat3(modelMatrix) * n);
  eye = -view.xyz;
  // The layer of light stands a finger before the iron, or the two would fight for the depth.
  view.xyz *= 1. - nudge / max(-view.z, .1);
  gl_Position = projectionMatrix * view;
}

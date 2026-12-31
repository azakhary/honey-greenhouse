// What iron.material and light.material know about the surface.
#include "skills/shared/noise.glsl"
varying vec2 sheetAt;
varying vec3 rest, eye, face, spot;
varying vec4 fate;
varying float ledge;
// The relief stands in the upper half of the sheet, the heat in the lower one.
float relief(vec2 p) { return texture2D(sheet, vec2(p.x, .5 + .5 * clamp(p.y, .004, .996))).r; }
vec3 carved(vec3 n, float h, float deep) {
  vec2 dx = dFdx(sheetAt), dy = dFdy(sheetAt);
  vec2 step = vec2(relief(sheetAt + dx) - h, relief(sheetAt + dy) - h) * deep;
  vec3 sx = dFdx(-eye), sy = dFdy(-eye), a = cross(sy, n), b = cross(n, sx);
  float det = dot(sx, a);
  return normalize(abs(det) * n - sign(det) * (step.x * a + step.y * b));
}
// How far this point stands from the fire that climbs from the rim. Below 0 the iron is gone.
float ash() {
  float a = atan(rest.z, rest.x);
  float front = mix(-.35, 1.30, smoothstep(meltFrom, meltTo, age));
  vec2 p = vec2(a * 2.2, rest.y * 4.);
  return rest.y - front + (noise(p + 40.) - .5) * .42 + (noise(p * 3.1) - .5) * .16;
}
// Flying shards are eaten from their edges.
float eaten() { return fate.z + .16 * noise(rest.xy * 9. + rest.z * 7.) - .30 * smoothstep(.10, .5, fate.y); }

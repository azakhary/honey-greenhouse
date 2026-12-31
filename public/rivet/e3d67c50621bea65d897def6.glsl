// What wood, pieces and light of Throw have in common: the clock, the ground under the tree and the burning edge.
#include "skills/shared/noise.glsl"
// When what happens, in seconds after the acorn has hit. The same numbers as in clock.ts of the game.
const float VEINS = 0.100;
const float ROOTS = 0.130;
const float TRUNK = 0.170;
const float CROWN = 0.500;
const float BLOW = 0.840;
const float BURNT = 1.120;
const float SINK = 0.900;
const float SUNK = 1.200;
const float PULL = 0.980;
const float GONE = 1.420;
const float STILL = 1.680;
// The ground over the foot of the tree, from a small grid that is measured at the hit.
float lift(vec2 p) {
  vec2 g = clamp(p / 9.0 + .5, 0., .9999) * 10.0;
  ivec2 i = ivec2(g);
  int k = i.y * 11 + i.x;
  vec2 f = fract(g);
  return mix(mix(heights[k], heights[k + 1], f.x), mix(heights[k + 11], heights[k + 12], f.x), f.y);
}
// Fast out of the ground, then settling.
float surge(float start, float time) { float t = clamp((since - start) / time, 0., 1.); return 1. - pow(1. - t, 1.8); }
// The burning edge that eats the trunk from the top. Below 0 the wood is gone.
float ember(vec3 p, vec2 bark) {
  float front = mix(3.9, -.35, smoothstep(BLOW - .02, SUNK, since));
  return front - p.y + (noise(vec2(bark.x * .7, bark.y * 3.)) - .5) * .6 + (noise(bark * vec2(2.1, 11.)) - .5) * .25;
}

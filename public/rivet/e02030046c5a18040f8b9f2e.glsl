// Roots, trunk, boughs and grass run along their middle line. For the vertex stage.
//   position  a point on the middle line       arm   from there to the surface
//   grow      place along the line 0 to 1, start and time of its growth, delay of its return
//   bark      round the tube, metres along it, dice of its seam (-1 for grass)
attribute vec3 arm, bark;
attribute vec4 grow;
// Where a point of a shoot is now. `fresh` is 1 at the running tip and 0 where the wood is old.
vec3 grown(vec3 line, out float swell, out float fresh) {
  float taper = bark.z < 0. ? .5 : .2, run = surge(grow.y, grow.z) * (1. + taper);
  // It goes back the way it came.
  float back = bark.z < 0. ? smoothstep(PULL + grow.w * .8, GONE - .1 + grow.w * .4, since) : smoothstep(SINK + grow.w * .8, SUNK - .1 + grow.w * .7, since);
  float ahead = run * (bark.z < 0. ? 1. : 1. - back) - grow.x;
  swell = sqrt(smoothstep(0., bark.z < 0. ? .1 : taper, ahead)) * (1. + .22 * exp(-pow((ahead - taper * 1.1) * 9., 2.)) * step(ahead, 9.) * (1. - step(1., run / (1. + taper))));
  if (ahead <= 0.) swell = 0.;
  fresh = exp(-max(ahead, 0.) * 5.5) * (1. - smoothstep(grow.y + grow.z, grow.y + grow.z + .22, since)) + .25 * back;
  vec3 p = line;
  // The tip lashes about before the wood sets.
  float loose = exp(-max(ahead, 0.) * 7.) * (1. - smoothstep(.7, 1., run / (1. + taper))) * step(0., bark.z);
  float s = grow.x * 13. + bark.z * 40.;
  p += vec3(sin(s + since * 26.), .5 * cos(s * 1.3 + since * 19.), cos(s + since * 23.)) * loose * .13;
  // Round whoever is large, but not above their head.
  // They close over the back like a fist, and the trunk rises narrow from there.
  float over = clamp(p.y / brow * 1.8 - .8, 0., 1.);
  p.xz *= max(1., broad * sqrt(1. - over * over) * step(0., bark.z) / max(length(p.xz), .05));
  // Back into the ground, all of it.
  p.y += lift(p.xz) * (1. - smoothstep(.3, 1.7, p.y)) - back * (bark.z < 0. ? .75 : .3);
  if (bark.z < 0.) {
    float gust = smoothstep(BLOW, BLOW + .08, since) * exp(-max(since - BLOW, 0.) * 5.);
    p.xz += normalize(line.xz) * grow.x * grow.x * gust * .2;
  }
  return p + arm * swell;
}

import { Vector2, Vector4 } from "three";
const wind = {x: 1.95, z: 1.0};

// One wind for every grass tier, from the blades at your feet to the skyline.
// Broad fronts and the cat's paws inside them are the same noise, carried
// downwind. Fronts lie across the prevailing wind and are wider than deep.
export const front = [25, 62];
const paw = [9.5, 17], blots = 64;
const speed = 8.2, hurry = 1.31;
const length = Math.hypot(3.1, 1.6);
const axis = [3.1 / length, 1.6 / length];

export const galeUniforms = {
  galeClock: { value: 0 },
  galeWind: { value: new Vector2() },
  // How far the fronts and the paws have travelled, along and across the axis.
  galeDrift: { value: new Vector4() },
};

const wrap = (v: number, period: number) => v - Math.floor(v / period) * period;

/** Once per frame. The travelled distance is summed, so a turning wind never makes a wave jump. */
export function blow(dt: number) {
  const { galeClock, galeWind, galeDrift } = galeUniforms;
  galeClock.value += dt;
  galeWind.value.set(wind.x, wind.z);
  const force = Math.hypot(wind.x, wind.z), pace = speed * Math.min(1.6, force / length) / Math.max(force, .001) * dt;
  const along = (wind.x * axis[0] + wind.z * axis[1]) * pace, across = (wind.z * axis[0] - wind.x * axis[1]) * pace;
  const d = galeDrift.value;
  d.set(wrap(d.x + along, front[0] * blots), wrap(d.y + across, front[1] * blots),
    wrap(d.z + along * hurry, paw[0] * blots), wrap(d.w + across * hurry, paw[1] * blots));
}

const v2 = ([a, b]: number[]) => `vec2(${a.toFixed(4)}, ${b.toFixed(4)})`;

// Include after `turf`, which declares groundNoise. Two reads, any stage.
export const gale = `
  uniform float galeClock;
  uniform vec2 galeWind;
  uniform vec4 galeDrift;
  const vec2 GALE_AXIS = ${v2(axis)};
  vec2 galeFrame(vec2 p) { return vec2(dot(p, GALE_AXIS), dot(p, vec2(-GALE_AXIS.y, GALE_AXIS.x))); }
  vec4 galeFront(vec2 q) { return textureLod(groundNoise, (q - galeDrift.xy) / (${v2(front)} * ${blots}.), 0.) - .5; }
  // Brightness of a front. The mean stays the same when the paws are left out.
  float galeBand(float broad, float paws) { return smoothstep(-.21, .27, broad + .34 * paws); }
  // xy lean, about 0..1 long; z front brightness 0..1; w ripple phase in radians.
  vec4 gale(vec2 p) {
    vec2 q = galeFrame(p);
    vec4 a = galeFront(q);
    vec4 b = textureLod(groundNoise, (q - galeDrift.zw + a.gb * 14.) / (${v2(paw)} * ${blots}.), 0.) - .5;
    float force = length(galeWind), band = galeBand(a.r, b.r);
    vec2 to = galeWind / max(force, .001);
    float lean = min(1.6, force * ${(1 / length).toFixed(4)}) * (.17 + .50 * band + .34 * b.r);
    return vec4(to * lean + vec2(-to.y, to.x) * (.30 * b.g + .16 * a.g) * (.4 + band), band, q.x * 1.9 + q.y * .5 - galeClock * 4.3 + b.a * 5.);
  }
`;

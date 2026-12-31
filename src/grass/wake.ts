// World-aligned wake texture from Romans vs Marines.
import { DataTexture, LinearFilter, MathUtils, Vector2 } from "three";

// One impulse per touched texel, independent of the number of nearby stems.
// The active list and the wrapping lookup share the same reusable records.
interface Press {
  i: number;
  j: number;
  time: number;
  depth: number;
  /** 1 where the stems lie on the ground and leave the view on it free. */
  low: number;
  x: number;
  z: number;
  targetX: number;
  targetZ: number;
  turning: boolean;
}

// Everyone else in the grass this frame: other players, townsfolk, trams.
const others = new Float32Array(3 * 64);
let crowd = 0;
/** Part the grass at a place for this frame. The radius is in metres, about .7 for a walker and 1.3 for a horse. */
export function tread(x: number, z: number, radius: number) {
  if (crowd === others.length) return;
  others[crowd++] = x;
  others[crowd++] = z;
  others[crowd++] = radius;
}

// Circles that lie flat for this frame. A blow that breaks the ground must not hide under a meadow.
const plates = new Float32Array(3 * 16);
let flat = 0;
/** Lays the grass flat in a circle for this frame, ten metres round the player at most. It rises again within a second. */
export function flatten(x: number, z: number, radius: number) {
  if (flat === plates.length) return;
  plates[flat++] = x;
  plates[flat++] = z;
  plates[flat++] = radius;
}

// Bilinear lookup into the offline crown bake. No procedural noise per tick.
function pressureAt(data: Uint8Array, x: number, z: number) {
  const u = (x + 1) * 63.5, v = (z + 1) * 63.5;
  const i = Math.floor(u), j = Math.floor(v), k = j * 128 + i;
  const a = MathUtils.lerp(data[k], data[k + 1], u - i);
  const b = MathUtils.lerp(data[k + 128], data[k + 129], u - i);
  return MathUtils.lerp(a, b, v - j) / 255;
}

export function createWake(brush: Uint8Array) {
  const size = 160, step = 0.16, recovery = 1.55;
  const bytes = new Uint8Array(size * size * 4);
  // Compare all four channels together. Leave untouched ground alone, even
  // when the origin moves and this frame's track falls on different pixels.
  const pixels = new Uint32Array(bytes.buffer);
  const marked = new Uint16Array(size * size), fresh = new Uint8Array(size * size);
  let count = 0;
  bytes[0] = bytes[1] = 128;
  const upright = pixels[0];
  pixels.fill(upright);
  const map = new DataTexture(bytes, size, size);
  map.minFilter = map.magFilter = LinearFilter;
  map.needsUpdate = true;
  const origin = new Vector2();
  const slots: Press[] = [], active: Press[] = [];
  // A few samples along a moving weapon or an arc of wind. They share the
  // regular wake and recovery. No separate force field or texture upload.
  const impulses = new Float32Array(6 * 52);
  let used = 0;
  function gust(x: number, z: number, size: number, strength: number, dirX = 0, dirZ = 0) {
    if (used === impulses.length || strength < .01 || size < .05) return;
    impulses[used++] = x; impulses[used++] = z;
    impulses[used++] = size; impulses[used++] = strength;
    impulses[used++] = dirX; impulses[used++] = dirZ;
  }
  const slot = (i: number) => ((i % size) + size) % size;
  let headX = 0, headZ = 0, last = -Infinity, moving = -Infinity;
  let connected = false, leftGround = -Infinity, settled = false;

  /** Keep the order of overlapping footsteps. A distant walker must not keep the map awake. */
  function nearby(points: Float32Array, length: number, x: number, z: number) {
    let end = 0;
    const reach = size * step / 2 - 2;
    for (let n = 0; n < length; n += 3) {
      if (Math.abs(points[n] - x) >= reach || Math.abs(points[n + 1] - z) >= reach) continue;
      if (end !== n) {
        points[end] = points[n];
        points[end + 1] = points[n + 1];
        points[end + 2] = points[n + 2];
      }
      end += 3;
    }
    return end;
  }

  function press(x: number, z: number, t: number) {
    // Sweep the whole step, including frames where we crossed several texels.
    const landing = !connected && Number.isFinite(leftGround) && t - leftGround > .08;
    stamp(x, z, t, connected ? x - headX : 0, connected ? z - headZ : 0, landing ? .97 : 0);
  }

  function stamp(x: number, z: number, t: number, dx: number, dz: number, wide: number, plate = false, strength = 0, dirX = 0, dirZ = 0) {
    const distance = Math.hypot(dx, dz);
    const speed = distance / Math.max(t - last, .001);
    const run = MathUtils.smoothstep(speed, 0, 6);
    const radius = wide || .68 + run * .24;
    const ux = distance ? dx / distance : 0, uz = distance ? dz / distance : 0;
    const minI = Math.floor((Math.min(x, x - dx) - radius) / step);
    const maxI = Math.floor((Math.max(x, x - dx) + radius) / step);
    const minJ = Math.floor((Math.min(z, z - dz) - radius) / step);
    const maxJ = Math.floor((Math.max(z, z - dz) + radius) / step);
    for (let j = minJ; j <= maxJ; j++)
      for (let i = minI; i <= maxI; i++) {
        const px = (i + .5) * step - x, pz = (j + .5) * step - z;
        const back = MathUtils.clamp(-px * ux - pz * uz, 0, distance);
        const rx = px + ux * back, rz = pz + uz * back;
        const d2 = rx * rx + rz * rz;
        if (d2 >= radius * radius) continue;
        const depth = strength > 0 ? pressureAt(brush, rx / radius, rz / radius) * strength
          : 1 - MathUtils.smoothstep(Math.sqrt(d2), plate ? radius * .8 : .06, radius);
        if (depth < .003) continue;
        const time = back ? t - back / speed : t;
        const key = slot(j) * size + slot(i);
        const cell = slots[key] ??= { i, j, x: 0, z: 0, time, depth: 0, low: 0,
          targetX: 0, targetZ: 0, turning: false };
        if (!cell.depth) active.push(cell);
        else if (cell.i === i && cell.j === j &&
          depth < cell.depth * (1 - MathUtils.smoothstep(time - cell.time, .16, .79))) continue;
        // At the center, comb stalks forward underfoot. Toward the shoulders
        // the outward motion takes over. A standing player only parts radially.
        const drag = (.45 + .42 * run) * Math.max(0, 1 - d2 * 5);
        const scale = depth / Math.sqrt(d2 + .017);
        const bx = dirX || dirZ ? dirX * depth : rx * scale + ux * drag * depth;
        const bz = dirX || dirZ ? dirZ * depth : rz * scale + uz * drag * depth;
        const limit = .96 / Math.max(.96, Math.sqrt(bx * bx + bz * bz));
        cell.targetX = bx * limit;
        cell.targetZ = bz * limit;
        cell.turning = !distance || cell.x * bx + cell.z * bz < 0;
        // A new impact on recovered stems takes effect immediately.
        if (!cell.depth || time - cell.time >= .16) {
          cell.x = cell.targetX;
          cell.z = cell.targetZ;
        }
        cell.i = i;
        cell.j = j;
        cell.depth = depth;
        cell.low = plate ? depth : 0;
        cell.time = time;
      }
  }

  function update(x: number, z: number, t: number, inGrass: boolean, airborne = !inGrass, burst?: {x:number, y:number, z:number}) {
    const reset = t < last || (x - headX) ** 2 + (z - headZ) ** 2 > 9;
    if (reset) {
      for (const cell of active) cell.depth = 0;
      active.length = 0;
      connected = false;
      leftGround = -Infinity;
    }
    if (!inGrass) {
      // Crossing a bare road breaks the sweep but must not trigger a landing.
      if (!airborne) leftGround = -Infinity;
      else if (!Number.isFinite(leftGround)) leftGround = t;
      connected = false;
    }
    const blast = burst && burst.z > 0 && burst.z < 73 &&
      Math.abs(x-burst.x) < 8 && Math.abs(z-burst.y) < 8 ? burst : null;
    const gusts = used;
    used = 0;
    const still = connected && x === headX && z === headZ;
    const feet = nearby(others, crowd, x, z), blows = nearby(plates, flat, x, z);
    // Requests are for this frame only, including when the wake skips a tick.
    crowd = flat = 0;
    if (!reset && !feet && !blows && !blast && !gusts && ((still && settled) || (!inGrass && !active.length))) {
      last = t;
      return;
    }
    if (!reset && t - last < 1 / 60 - .0001) return;
    // We skipped uploads while stationary. Start releasing that footprint now.
    if (settled) for (const cell of active) cell.time = last;
    // Whoever stands still must watch what others and a blow have pressed rise again, too.
    if (!still || feet || blows || blast || gusts) moving = t;
    if (inGrass) {
      press(x, z, t);
      leftGround = -Infinity;
    }
    for (let n = 0; n < feet; n += 3) stamp(others[n], others[n + 1], t, 0, 0, others[n + 2]);
    for (let n = 0; n < gusts; n += 6) {
      if (Math.abs(impulses[n] - x) >= 10 || Math.abs(impulses[n+1] - z) >= 10) continue;
      stamp(impulses[n], impulses[n+1], t, 0, 0, impulses[n+2], false, impulses[n+3], impulses[n+4], impulses[n+5]);
    }
    // After everybody's feet, or a walker would raise the stems again.
    for (let n = 0; n < blows; n += 3) stamp(plates[n], plates[n + 1], t, 0, 0, plates[n + 2], true);
    if (blast) {
      const radius = 4.76 * MathUtils.smoothstep(blast.z, 0, 15);
      const strength = 1 - MathUtils.smoothstep(blast.z, 29, 73);
      if (radius > .03 && strength > .003) stamp(blast.x, blast.y, t, 0, 0, radius, true, strength);
    }
    headX = x;
    headZ = z;
    const dt = Math.max(0, t - last);
    const turn = 1 - Math.exp(-17 * dt), follow = 1 - Math.exp(-38 * dt);
    last = t;
    connected = inGrass;
    settled = still && t - moving >= recovery;
    const left = Math.round(x / step) - size / 2, top = Math.round(z / step) - size / 2;
    origin.set(left * step, top * step);
    let dirty = false;
    for (let n = active.length - 1; n >= 0; n--) {
      const cell = active[n];
      const age = t - cell.time;
      const i = cell.i - left, j = cell.j - top;
      // Keep a neutral border for clamp-to-edge outside the texture.
      if (age >= recovery || i < 1 || i >= size - 1 || j < 1 || j >= size - 1) {
        cell.depth = 0;
        active[n] = active[active.length - 1];
        active.pop();
        continue;
      }
      // Finish the impulse even when the foot has already moved past this root.
      const blend = cell.turning ? turn : follow;
      cell.x += (cell.targetX - cell.x) * blend;
      cell.z += (cell.targetZ - cell.z) * blend;
      // Soft outer stems lead the recovery. One small overshoot, then settle.
      const phase = age * (1.32 - .32 * cell.depth);
      const lift = MathUtils.smoothstep(phase, .16, .79);
      const sway = 1 - lift - .17 * MathUtils.smoothstep(phase, .52, .92)
        * (1 - MathUtils.smoothstep(phase, .92, recovery));
      const index = j * size + i, k = index * 4, before = pixels[index];
      bytes[k] = 128 + Math.round(127 * cell.x * sway);
      bytes[k + 1] = 128 + Math.round(127 * cell.z * sway);
      bytes[k + 2] = Math.round(255 * cell.depth * (1 - lift));
      bytes[k + 3] = Math.round(255 * cell.low * (1 - lift));
      dirty ||= pixels[index] !== before;
      if (pixels[index] !== upright) {
        if (before === upright) marked[count++] = index;
        fresh[index] = 1;
      }
    }
    // Clear only what vanished, including tracks left behind by a teleport.
    let kept = 0;
    for (let n = 0; n < count; n++) {
      const index = marked[n];
      if (fresh[index]) {
        marked[kept++] = index;
        fresh[index] = 0;
      } else {
        dirty ||= pixels[index] !== upright;
        pixels[index] = upright;
      }
    }
    count = kept;
    if (dirty) map.needsUpdate = true;
  }
  return { update, gust, map, origin, span: size * step };
}

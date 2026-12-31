import { Euler, MathUtils, Quaternion, Vector3 } from 'three';

const { clamp, lerp, smoothstep: ramp } = MathUtils;
const { abs, cos, exp, hypot, max, min, sin, sqrt } = Math;
const pulse = (v, a, top, b) => ramp(v, a, top) * (1 - ramp(v, top, b));

// These weights bend the five vertebrae in order from breast to crown.
// The lower neck snakes back under the head before the beak darts forward.
const gather = [-0.19, -0.10, 0.07, 0.17, 0.15];
const dart = [0.29, 0.21, 0.06, -0.15, -0.16];
const bow = [0.50, 0.48, 0.42, 0.28, 0.12];
const lift = [0.10, 0.14, 0.04, -0.22, -0.25];

function footwork(sides, body, upper, lower, footY) {
  const down = new Vector3(0, -1, 0), line = new Vector3(), pole = new Vector3(), knee = new Vector3();
  const feet = sides.map(({ s }) => ({
    s, hip: new Vector3(), ankle: new Vector3(), x: 0, z: 0, yaw: 0,
    y: 0, pitch: 0, curl: 0, perch: 0, error: 0, homeX: 0, homeZ: 0,
  }));
  let step = -1, next = 1, progress = 0, cooldown = 0, quiet = 0;
  let duration = 0, high = 0, aimX = 0, aimZ = 0, aimYaw = 0;
  let startY = 0, startPitch = 0, startCurl = 0, startPerch = 0, folding = false;
  const gait = { landing: 0, perch: 0, weight: 0, rise: 0, reach: 0, plant, solve };

  function plant(dt, snap, time, speed, vx, vz, turn, dx, dz, yaw, guard, dead) {
    gait.landing = 0;
    const speedNow = snap ? speed : hypot(dx, dz) / dt;
    const spin = snap ? abs(turn) : max(abs(turn), abs(yaw) / dt);
    const pace = max(speed, speedNow, hypot(vx, vz)) + 0.27 * spin;
    const moving = pace > 0.085;
    const rest = !moving && guard < 0.035 && dead === 0;
    quiet = rest ? (snap ? 1 : quiet + dt) : 0;
    const poised = quiet > 0.43, strafe = min(1, abs(vx) * 1.75);
    const width = poised ? 0.15 : 0.215 + 0.16 * strafe + 0.09 * guard;
    const interval = clamp(min(1.28 / (1.30 + pace + 0.64 * abs(vx)), 1.08 / max(0.1, spin)), 0.175, 0.49);
    const c = cos(yaw), s = sin(yaw);
    if (snap) {
      cooldown = progress = 0;
      step = -1;
      next = 1;
      gait.weight = gait.rise = gait.reach = 0;
    }
    for (let i = 0; i < 2; i++) {
      const f = feet[i];
      f.homeX = f.s * width;
      f.homeZ = 0.035 + f.s * (0.10 * strafe + 0.15 * guard);
      if (snap) {
        f.x = f.homeX;
        f.z = f.homeZ;
        f.yaw = f.s * 0.16;
        f.y = f.pitch = f.curl = f.perch = 0;
        if (poised && i === 1) f.perch = 1;
      } else {
        // Carry the actual contact point and toe heading through the inverse
        // root motion, including the rotation of the ankle around the bird.
        const x = f.x;
        f.x = c * x - s * f.z - dx;
        f.z = s * x + c * f.z - dz;
        f.yaw -= yaw;
      }
      f.error = hypot(f.x - f.homeX, f.z - f.homeZ) + 0.32 * abs(f.yaw - f.s * 0.16);
    }

    cooldown -= dt;
    // Interrupting a tuck starts a new descent from the lifted pose.
    // Put that foot down before the supporting foot can take another step.
    const lowerTuck = !poised || feet[0].error > 0.12;
    const redirect = step === 1 && folding && lowerTuck;
    if ((step < 0 && !snap && dead < 0.12 && cooldown <= 0) || redirect) {
      const trailing = feet[0].error > feet[1].error ? 0 : 1;
      if (redirect || (feet[1].perch === 1 && lowerTuck)) step = 1;
      else if (poised && feet[0].error > 0.12) step = 0;
      else if (poised && !feet[1].perch) step = 1;
      else if (!poised && pace > 0.42) step = feet[trailing].error > feet[next].error + 0.31 ? trailing : next;
      else if (!poised && feet[trailing].error > 0.17) step = trailing;
      if (step >= 0) {
        const f = feet[step];
        startY = f.y;
        startPitch = f.pitch;
        startCurl = f.curl;
        startPerch = f.perch;
        folding = !lowerTuck && step === 1;
        // Set the cadence at takeoff. Yaw error in the supporting claw
        // must not speed up the last few centimetres of the other leg.
        const hurry = max(ramp(guard, 0.03, 0.24), startPerch);
        duration = min(0.92 * interval, folding ? 0.42 : lerp(0.4, 0.23, hurry));
        high = ramp(pace, 0.1, 1.95);
        progress = 0;
      }
    }

    let balance = 0, rise = 0, reach = 0;
    if (step >= 0) {
      const f = feet[step], hold = feet[1 - step];
      const early = (1 - ramp(progress, 0.04, 0.49)) * (1 - exp(-20 * dt));
      duration += (min(0.92 * interval, duration) - duration) * early;
      const u = min(1, progress + dt / duration);
      const w = ramp(u, 0, 1);
      const arc = sin(Math.PI * u) ** 2;
      // Forecast the middle of the next stance. Blending in world space
      // leaves the toe still for both the last and first instant of contact.
      const remain = (1 - u) * duration;
      const ahead = 0.55 * interval + remain;
      const travelX = lerp(vx, dx / dt, 0.7) * remain;
      const travelZ = lerp(vz, dz / dt, 0.7) * remain;
      const angle = clamp(turn * ahead, -0.70, 0.70);
      const landing = f.homeX * cos(angle) + f.homeZ * sin(angle) + clamp(vx * 0.55 * interval, -0.37, 0.37) + travelX;
      // In a side step the trailing claw closes beside its partner. Predict
      // where that partner will stand so neither set of talons crosses it.
      const beside = hold.x * cos(turn * remain) - hold.z * sin(turn * remain);
      const targetX = landing + f.s * clamp(0.40 - f.s * (landing - beside), 0, 0.24);
      const targetZ = f.homeZ * cos(angle) - f.homeX * sin(angle) + vz * 0.55 * interval + travelZ;
      // Move the planned foothold with the inverse root transform, like
      // a stance foot. Refine it early, then commit before descending.
      const lockX = c * aimX - s * aimZ - dx, lockZ = s * aimX + c * aimZ - dz;
      const steer = progress > 0 ? (1 - exp(-32 * dt)) * (1 - ramp(u, 0.25, 0.68)) : 1;
      aimX = lerp(lockX, targetX, steer);
      aimZ = lerp(lockZ, targetZ, steer);
      aimYaw = lerp(aimYaw - yaw, f.s * 0.16 + angle, steer);
      // Raise the claws before translating them. Open them before touchdown.
      const motion = ramp(u, 0.09, 0.91), prev = ramp(progress, 0.09, 0.91);
      const blend = motion >= 1 ? 1 : (motion - prev) / (1 - prev);
      f.x = lerp(f.x, folding ? -0.21 : aimX, blend);
      f.z = lerp(f.z, folding ? 0.27 : aimZ, blend);
      f.yaw = lerp(f.yaw, folding ? -0.16 : aimYaw, blend);
      f.perch = lerp(startPerch, folding ? 1 : 0, w);
      const swing = arc * (1 - startPerch) * (folding ? 0.22 : 1);
      const lift = 0.74 + 0.26 * ramp(duration, 0.16, 0.34);
      const toe = swing * arc * lift;
      f.y = lerp(startY, folding ? 0.68 : 0, w) + (0.22 + 0.23 * high) * swing * lift;
      const unfold = folding ? ramp(u, 0.18, 1) : ramp(u, 0, 0.80);
      f.pitch = lerp(startPitch, folding ? 0.91 : 0, unfold) + (0.28 + 0.35 * high) * toe * (1.35 - u);
      f.curl = lerp(startCurl, folding ? 0.69 : 0, unfold) + (0.18 + 0.23 * high) * toe;
      balance = -f.s * arc;
      rise = arc * (0.24 + 0.76 * high);
      reach = f.s * sin(Math.PI * 2 * w) * arc;
      progress = u;
      if (w >= 1) {
        if (!folding && !dead) gait.landing = f.s * (.48 + .52 * high);
        next = 1 - step;
        step = -1;
        cooldown = 0.10 * interval;
      }
    }
    const tucked = feet[1];
    if (tucked.perch === 1 && step !== 1) {
      tucked.x = -0.21;
      tucked.z = 0.27 + 0.025 * sin(time * 1.42);
      tucked.y = 0.68 + 0.022 * sin(time * 1.84 - 0.5);
      tucked.yaw = -0.16;
      tucked.pitch = 0.91 + 0.055 * sin(time * 1.42 + 1);
      tucked.curl = 0.69 + 0.04 * sin(time * 1.42 + 0.3);
    }
    const fade = snap ? 1 : 1 - exp(-17 * dt);
    gait.perch = tucked.perch;
    gait.weight += (balance - gait.weight) * fade;
    gait.rise += (rise - gait.rise) * fade;
    gait.reach += (reach - gait.reach) * fade;
  }

  function aim(bone, from, to) {
    bone.position.copy(from);
    bone.quaternion.setFromUnitVectors(down, line.subVectors(to, from).normalize());
  }

  function solve(fall, gather) {
    // Lower the pelvis before IK runs out of reach. The small soft margin
    // preserves the backwards hock bend on the long supporting leg.
    const span = upper + lower - 0.011;
    for (let i = 0; i < 2; i++) {
      const f = feet[i], leg = sides[i], settle = 1 - fall;
      // The fan stroke stands on one leg. The other tucks up under the
      // breast, uncurls and strikes the same footing it lifted from.
      const step = i === 1 ? gather : 0;
      const swing = ramp(step, 0.09, 0.89);
      const pitch = lerp(f.pitch, 0.94, step) * settle;
      const curl = lerp(f.curl, 0.62, step) * settle;
      // Clearance at the long centre talon as the heel peels up.
      const toe = 0.03 * cos(pitch) + 0.05 * sin(pitch) + 0.12 * cos(pitch + curl) + 0.37 * sin(pitch + curl);
      f.ankle.set(lerp(lerp(f.x, -0.35, swing), f.s * 0.32, fall),
        max(footY + lerp(f.y, 0.83, step) * settle, toe + 0.009),
        lerp(lerp(f.z, 0.58, swing), 0.12, fall));
      leg.foot.rotation.set(pitch, lerp(f.yaw, f.s * 0.48, fall), 0);
      leg.toes.rotation.x = curl;
      f.hip.copy(leg.socket).applyQuaternion(body.quaternion);
      const dx = f.ankle.x - f.hip.x - body.position.x, dz = f.ankle.z - f.hip.z - body.position.z;
      const planar = dx * dx + dz * dz, wide = ramp(planar, 0.29, 1.15);
      const limit = span - 0.04 * wide, soft = 0.09 + 0.17 * wide;
      const cap = f.ankle.y - f.hip.y + sqrt(max(0.70, limit * limit - planar));
      const h = max(0, soft - abs(cap - body.position.y));
      body.position.y = min(body.position.y, cap) - h * h / (4 * soft);
    }
    for (let i = 0; i < 2; i++) {
      const { hip, ankle, s } = feet[i], leg = sides[i];
      hip.add(body.position);
      line.subVectors(ankle, hip);
      const d = clamp(line.length(), 0.19, span);
      line.normalize();
      ankle.copy(hip).addScaledVector(line, d);
      pole.set(s * 0.11, 0, -1);
      pole.addScaledVector(line, -pole.dot(line)).normalize();
      const along = (upper * upper - lower * lower + d * d) / (2 * d);
      knee.copy(hip).addScaledVector(line, along).addScaledVector(pole, sqrt(max(0, upper * upper - along * along)));
      aim(leg.upper, hip, knee);
      aim(leg.lower, knee, ankle);
      leg.foot.position.copy(ankle);
    }
  }

  return gait;
}

// One duellist, two handed cuts, then the camellia opens. All impact poses
// use the shared contact clock directly. Only the lighter ornaments drag.
export function createCamelliaMotion({
  body, necks, head, jaw, crest, fan, outer, inner, sides, uniforms,
  upper, lower, footY, outerStep, innerStep,
}) {
  const gait = footwork(sides, body, upper, lower, footY);
  const neckWorld = new Quaternion(), gaze = new Euler(0, 0, 0, 'YXZ');
  let fresh = true, walk = 0, guard = 0, trail = 0, twist = 0, plume = 0, jolt = 0;
  let finish = 0, tailDrive = 0, tailSweep = 0;
  let ceremony = -1, dismissed = 0;

  // Guide the cutting edge, not the wrist. The two stations are the point
  // and the last bend of the authored scimitar, relative to its hinge.
  // Rotate the shoulder as one unit so the steel keeps its length and roll.
  const edge = new Vector3(), target = new Vector3();
  const correction = new Quaternion(), inverse = new Quaternion();
  function guideCut(s, arm, blade, distance, age, amount) {
    const inside = clamp((2.36 - distance) / 0.54, 0, 1);
    edge.set(s * (0.845 - 0.115 * inside), 1.18 - 0.46 * inside, -0.04 + 0.05 * inside);
    edge.applyQuaternion(blade.quaternion).add(blade.position).applyQuaternion(arm.quaternion);
    // Let the steel travel through the torso across a frame boundary. A
    // 30 Hz damage frame can land as much as 33 ms past exact contact.
    const cross = ramp(age, -0.059, 0.069);
    target.set(s * (0.23 - 0.54 * cross), 1.35 + s * (0.18 - 0.39 * cross), distance + 0.048);
    target.sub(body.position).applyQuaternion(inverse.copy(body.quaternion).invert()).sub(arm.position);
    correction.setFromUnitVectors(edge.normalize(), target.normalize()).multiply(arm.quaternion);
    arm.quaternion.slerp(correction, amount);
  }

  function update({
    time = 0, dt = 0, reset = false, phase = 0, speed = 0, forward = speed, side = 0, turn = 0,
    stepX = side * dt, stepZ = forward * dt, stepYaw = turn * dt, reach = 2.22, impactAge = 0,
    combo = 0, windup = 0, attack = 0, follow = 0, accent = 0, brace = 0, rage = 0,
    entrance = 0, hit = 0, sight = 0, stagger = 0, dead = 0, challenge = -1, winded = 0, regroup = 0,
  } = {}) {
    const snap = fresh || reset || dt <= 0;
    fresh = false;
    uniforms.hit.value = hit;
    uniforms.time.value = time;

    // A proud flare before the knees buckle. The head, blades and fan
    // finish at different times, all before the silhouette shrinks away.
    const defy = pulse(dead, 0, 0.13, 0.39);
    const fall = ramp(dead, 0.14, 0.56);
    const droop = ramp(dead, 0.29, 0.73);
    const settle = pulse(dead, 0.46, 0.56, 0.70);
    const live = 1 - ramp(dead, 0, 0.35);
    const bud = ramp(entrance, 0.25, 0.94) * live;
    const salute = pulse(entrance, 0.02, 0.36, 0.74) * live;
    // Half-health salute. Present the sabres first, bow to the opponent,
    // then open the fan between them. If defeated, release the held pose
    // into the fall even though the combat clock has already stopped.
    if (snap || challenge >= 0) {
      ceremony = challenge;
      dismissed = 0;
    } else if (ceremony >= 0) {
      dismissed += dt;
      if (dismissed >= 0.22) ceremony = -1;
    }
    const ceremonyWeight = live * (1 - ramp(dismissed, 0, 0.22));
    const present = ramp(ceremony, 0, 0.27) * (1 - ramp(ceremony, 0.87, 1.26)) * ceremonyWeight;
    const nod = ramp(ceremony, 0.105, 0.42) * (1 - ramp(ceremony, 0.48, 0.76)) * ceremonyWeight;
    const shut = ramp(ceremony, 0.045, 0.42) * (1 - ramp(ceremony, 0.51, 0.68)) * ceremonyWeight;
    const open = ramp(ceremony, 0.51, 0.68) * (1 - ramp(ceremony, 0.72, 1.22)) * ceremonyWeight;
    const flutter = pulse(ceremony, 0.61, 0.81, 1.21) * ceremonyWeight;
    const bloom = combo === 2 ? 1 : 0, reverse = combo === 1 ? 1 : 0;
    const cut = 1 - bloom, hand = 1 - 2 * reverse;
    const w = windup * live, a = attack * live, f = follow * live, b = brace * live, tap = accent * live;
    const busy = min(1, 1.6 * (w + a + f + b));
    const shock = hit * live * (1 - 0.56 * busy);
    const distance = clamp(reach, 1.82, 2.65);
    const extension = 0.117 + clamp(distance - 2.29, 0, 0.36);
    const t = time + phase * 1.7;
    const breath = sin(t * 1.84) * live, drift = sin(t * 0.91 + 0.55) * live;
    const steer = clamp(turn * 0.31, -1, 1) * live;
    const slip = clamp(side * 0.88, -1, 1) * live;
    const advance = clamp(forward * 0.48, -1, 1) * live;

    const light = snap ? 1 : 1 - exp(-13 * dt), soft = snap ? 1 : 1 - exp(-8 * dt);
    walk += (ramp(speed + 0.28 * abs(turn), 0.05, 1.2) * live - walk) * soft;
    guard += (busy - guard) * (snap ? 1 : 1 - exp(-(busy > guard ? 16 : 4.8) * dt));
    jolt += (shock - jolt) * light;
    gait.plant(dt, snap, t, speed, side, forward, turn, stepX, stepZ, stepYaw, guard, dead);
    const perch = gait.perch * live;
    const weight = gait.weight * live, rise = gait.rise * live, stride = gait.reach * live;
    const still = (1 - busy) * (1 - walk) * live * (1 - present);
    const glance = (ramp(sin(t * 0.79 - 1), 0.76, 0.97) - ramp(sin(t * 0.79 + 1.8), 0.84, 0.98)) * still;

    // Settle on the standing leg. Coil away from the threatened side,
    // then drive the shoulder through it and check the recoil at the hip.
    // Carry the signed finishing pose across the pause between strokes.
    // The next blade lifts from this guard, without passing through idle.
    const followRate = f > abs(finish) ? 25 : 2.8 + 6 * (w + b);
    finish += (hand * cut * f - finish) * (snap ? 1 : 1 - exp(-followRate * dt));
    const held = finish * (1 - a) * (1 - w) * live;
    const bend = hand * cut * (0.42 * w - 0.49 * a - 0.17 * f - 0.09 * b) - 0.19 * held;
    // Fold inward after the broad arc. She checks one blade low, brings
    // the other up to cover, then reopens the fan from the centre out.
    const dip = winded * (1 - 0.63 * walk);
    const set = regroup * (1 - 0.33 * walk);
    const highGuard = rage * (1 - guard) * (1 - present) * live * (1 - dip);
    const tuck = bloom * w * (1.48 - 0.48 * w);
    const turnBody = bend + bloom * (-0.42 * w + 0.455 * a + 0.01 * f);
    body.position.set(
      0.098 * perch + 0.072 * weight + 0.041 * slip + 0.014 * drift + 0.193 * tuck - 0.078 * bloom * tap
        + hand * cut * (-0.080 * w + 0.066 * a + 0.035 * f) - 0.13 * fall,
      1.916 - 0.205 * dip + 0.018 * breath - 0.128 * walk * live + 0.067 * rise - 0.045 * guard * live
        - (0.145 - 0.063 * bloom + 0.047 * reverse) * w - 0.043 * b
        + (-0.136 * bloom - 0.125 * cut) * a - 0.038 * tap - 0.031 * f
        - 0.113 * nod + 0.023 * open - 0.061 * shock - 0.265 * bud + 0.026 * salute - 0.035 * defy - 1.22 * fall - 0.035 * settle - 0.053 * droop,
      0.058 * advance + 0.014 * breath - 0.108 * w + 0.044 * b + 0.062 * nod
        + extension * a * cut + 0.041 * f - 0.063 * shock + 0.177 * fall);
    body.rotation.set(
      0.18 * dip - 0.083 * set + 0.084 * advance + 0.019 * breath + 0.067 * w + 0.044 * b
        + (0.19 * cut - 0.056 * reverse - 0.18 * bloom) * a + 0.039 * tap
        + 0.157 * nod - 0.082 * open - 0.130 * shock + 0.12 * tuck + 0.18 * bud - 0.081 * salute - 0.21 * defy + 0.52 * fall,
      turnBody - 0.175 * dip + 0.065 * weight - 0.038 * stride + 0.051 * drift - 0.092 * steer
        + 0.086 * shut - 0.094 * open - 0.25 * bud + 0.10 * salute + 0.10 * defy - 0.18 * fall,
      -0.043 * perch - 0.042 * weight - 0.05 * steer - 0.043 * slip
        + hand * cut * (0.095 * w - 0.078 * a - 0.059 * f) + 0.063 * shock + 0.165 * fall);
    gait.solve(ramp(dead, 0.09, 0.47), tuck);
    trail += (a + 0.35 * tap - 0.64 * w - 0.45 * shock + 0.21 * rise + 0.53 * salute - trail) * soft;
    twist += (body.rotation.y + 0.31 * steer - twist) * soft;
    plume += (trail - plume) * soft;

    // The eyes choose a line before the breast follows. Counter-rotate
    // the entire neck chain to hold that line through a large shoulder arc.
    neckWorld.copy(body.quaternion);
    for (let i = 0; i < necks.length; i++) {
      const n = necks[i], high = i * 0.25;
      const flex = 0.020 * sin(t * 1.84 - 0.57 * i) * live + 0.033 * (rise - 0.42 * walk) * (1 - 2 * high);
      n.rotation.set(
        flex + 0.67 * dip * dart[i] + gather[i] * (w + 0.42 * shock + 0.45 * bud)
          + dart[i] * (cut * (a + 0.23 * f) + 0.17 * b + 0.24 * advance + 0.64 * nod)
          + lift[i] * (bloom * a + 0.58 * salute + 0.42 * open + defy) + bow[i] * droop,
        (0.068 * sight + 0.049 * stagger) * high - body.rotation.y * (0.13 + 0.08 * high) + 0.05 * glance * high + 0.052 * steer * high,
        -0.143 * body.rotation.z + 0.021 * drift + 0.016 * stride
          + hand * cut * (0.085 * w - 0.066 * a) * (1 - high) + 0.067 * droop);
      neckWorld.multiply(n.quaternion);
    }
    gaze.set(
      0.215 * dip - 0.068 * set + 0.036 * drift + 0.060 * glance + 0.027 * advance + 0.12 * w + 0.105 * cut * a
        - 0.315 * bloom * a + 0.105 * bud - 0.165 * salute - 0.23 * shock
        + 0.084 * jolt - 0.39 * defy + 1.17 * droop,
      0.53 * sight + 0.31 * stagger + 0.19 * glance + 0.055 * drift + 0.165 * steer + hand * cut * (-0.14 * w - 0.11 * f)
        + bloom * (0.13 * w - 0.16 * a) - 0.33 * droop,
      -0.22 * stagger + 0.061 * glance - 0.045 * steer + hand * cut * (0.14 * w - 0.10 * f) + 0.09 * jolt + 0.32 * droop);
    if (present > 0) {
      gaze.x = lerp(gaze.x, 0.16 + 0.052 * nod - 0.076 * open, present);
      gaze.y *= 1 - present;
      gaze.z = lerp(gaze.z, 0.065 * nod, present);
    }
    head.quaternion.setFromEuler(gaze).premultiply(neckWorld.invert());
    jaw.rotation.x = 0.041 * abs(glance) + 0.06 * w + (0.14 + 0.19 * bloom) * a + 0.13 * tap
      + 0.09 * shock + 0.16 * salute + 0.32 * defy + 0.065 * droop;
    crest.rotation.set(0.081 * tuck + 0.055 * sin(t * 1.84 - 0.91) * live + 0.09 * rise + 0.13 * tap
      + 0.15 * nod - 0.19 * flutter - 0.28 * trail - 0.17 * jolt - 0.19 * droop, -0.12 * twist, 0.08 * steer);

    // Close in a staggered high and low guard, then open the sabres on
    // opposite diagonals. The inner petals lead the broader tail feathers.
    // Return below the outbound arc on cut one and above it on the reverse.
    const recover = 3.3 * f * (1 - a);
    // Stagger the blades in depth, even at rest. In profile the forward
    // wing guards the breast while the other outlines the base of the fan.
    const ready = (1 - guard) * (1 - bud) * live;
    for (let i = 0; i < sides.length; i++) {
      const { s, arm, blade, cover, skirt } = sides[i];
      const lead = cut * (s === hand ? 1 : 0), guardWing = cut - lead;
      const endPose = max(0, s * held);
      // The first sabre is drawn high and cuts down across centre. Its
      // partner starts almost at the hip and finishes with a rising return.
      // A small change in wrist pitch is large at the end of a 1.9 m wing.
      const draw = lead * ((-0.13 + 0.28 * reverse) * w + (1.16 - 0.06 * reverse) * a + 0.147 * f + 0.13 * b - 0.13 * recover)
        + guardWing * ((0.06 + 0.22 * reverse) * w - 0.14 * a + 0.15 * f)
        + bloom * ((1.48 + 0.12 * s) * w + (0.19 + 0.19 * s) * a - 0.23 * f)
        + ready * (0.175 + s * (0.274 + 0.10 * weight)) + 0.90 * endPose
        + (0.31 - 0.16 * s) * dip + (0.13 + 0.08 * s) * highGuard;
      const sweep = lead * ((-0.102 + 1.242 * reverse) * w + (0.77 - 0.03 * reverse) * a + (0.14 - 0.45 * reverse) * f + (0.22 - 0.35 * reverse) * recover)
        + guardWing * ((0.40 - 0.54 * reverse) * w - 0.102 * a + 0.24 * f)
        + bloom * ((0.42 + 0.50 * s) * w + (0.42 - 0.37 * s) * a - (0.31 - 0.19 * s) * f) + (0.30 + 0.48 * s) * endPose;
      const fold = ramp(dead, s > 0 ? 0.17 : 0.26, s > 0 ? 0.53 : 0.65);
      const lowerWing = sweep - s * (0.39 * dip + 0.18 * highGuard) + 0.10 * b + 0.09 * walk * live - 0.061 * breath + (0.084 + 0.155 * s) * ready
        + s * (0.053 * drift - 0.093 * steer + 0.11 * weight) + 0.12 * jolt * live
        + 0.77 * bud - 0.26 * salute - 0.26 * defy + (0.964 + 0.214 * s) * fold - 0.012 * settle;
      arm.rotation.set(
        lead * (0.11 * w - 0.08 * a) + bloom * (0.09 * w - 0.08 * f) + 0.055 * rise - 0.18 * fold + (0.057 + s * 0.055) * ready,
        -s * (draw + 0.068 * walk * live - 0.058 * advance + 0.045 * drift + 0.94 * bud
          - 0.13 * salute - 0.09 * shock + 0.17 * fold) - 0.10 * steer - 0.11 * stride,
        -s * lowerWing);
      blade.rotation.set(
        0.087 * lead * (w - f) + (0.046 * trail + 0.050 * jolt) * live,
        -s * (lead * ((-0.025 - 0.085 * reverse) * w + 0.24 * a + 0.11 * f) + guardWing * ((0.04 + 0.09 * reverse) * w - 0.05 * f)
          + bloom * (0.19 * w - 0.14 * a) + 0.19 * bud + 0.037 * breath),
        -s * (lead * ((-0.04 + 0.178 * reverse) * w + 0.30 * a + (0.09 - 0.31 * reverse) * f)
          + bloom * ((0.12 + 0.16 * s) * w + 0.090 * tap - 0.14 * f) + (0.065 * trail + 0.07 * jolt) * live
          + 0.031 * sin(t * 1.84 - 0.7 * s) * live + 0.092 * bud + 0.15 * fold));

      if (ceremony >= 0) {
        // Keep the two points outside the crown. Offset the wrists on
        // both the lift and the release, like closing a pair of scissors.
        const delay = i * 0.048;
        const high = ramp(ceremony, 0.01 + delay, 0.28 + delay)
          * (1 - ramp(ceremony, 0.81 + delay, 1.19 + delay)) * ceremonyWeight;
        const wrist = ramp(ceremony, 0.07 + delay, 0.34 + delay)
          * (1 - ramp(ceremony, 0.86 + delay, 1.24 + delay)) * ceremonyWeight;
        arm.rotation.set(lerp(arm.rotation.x, 0.12 + 0.048 * s, high),
          lerp(arm.rotation.y, -s * (0.39 + 0.09 * s + 0.13 * nod - 0.25 * open), high),
          lerp(arm.rotation.z, s * (0.47 - 0.051 * s - 0.19 * open), high));
        blade.rotation.set(lerp(blade.rotation.x, 0.08 + 0.11 * flutter, wrist),
          lerp(blade.rotation.y, -s * 0.13, wrist), lerp(blade.rotation.z, s * (0.12 - 0.10 * flutter), wrist));
      }
      if (lead && tap > 0) guideCut(s, arm, blade, distance, impactAge, tap);

      const sway = 0.044 * sin(t * 1.63 + s) * live + 0.071 * s * weight;
      cover.rotation.set(sway + 0.14 * trail + 0.32 * fall, -0.12 * twist, s * (0.052 * breath + 0.15 * a - 0.10 * w));
      skirt.rotation.set(1.4 * sway + 0.19 * advance + 0.24 * plume + 0.71 * fall,
        -0.32 * twist, s * (0.059 * breath + 0.17 * trail + 0.20 * flutter + 0.29 * bloom * a - 0.06 * w + 0.12 * fall));
    }

    // A two-stage delay lets the red fan follow the edge through the
    // cut, catching up as the weight settles on the front leg.
    const tailRate = snap ? 1 : 1 - exp(-19 * dt);
    const swing = hand * cut * (0.42 * w - 0.36 * tap - 0.21 * a - 0.12 * f) - 0.15 * held;
    tailDrive += (swing - tailDrive) * tailRate;
    tailSweep += (tailDrive - tailSweep) * tailRate;
    // The little inner petals lead the outer ones. A travelling fold
    // through the rim gives the fan weight without spinning the bird.
    const spread = 1 + 0.027 * breath - 0.104 * walk + 0.054 * rage * live - 0.41 * dip + 0.072 * set - (0.15 + 0.59 * bloom) * w
      - 0.68 * shut + 0.175 * open + (0.038 + 0.16 * bloom) * a - 0.087 * jolt - 0.76 * bud + 0.116 * salute + 0.111 * defy - 0.73 * droop;
    fan.rotation.set(
      -0.20 - 0.121 * dip + 0.041 * breath - 0.183 * tuck + 0.16 * bloom * a - 0.14 * plume
        - 0.21 * shut + 0.14 * open - 0.22 * bud + 0.06 * salute - 1.53 * ramp(dead, 0.23, 0.69),
      -0.38 * turnBody - 0.62 * bend + 0.84 * tailSweep - 0.35 * twist - 0.17 * steer + 0.11 * drift,
      0.042 * drift - 0.069 * weight - 0.19 * twist + 0.26 * tailSweep + bloom * (-0.45 * w + 0.39 * a + 0.19 * f) + 0.18 * fall);
    for (let i = 0; i < outer.length; i++) {
      const k = i - 5, rim = abs(k) * 0.2;
      const ripple = sin(t * 1.91 - 2.8 * rim) * live;
      const lag = rim * (0.041 * dip - 0.032 * set + 0.08 * bloom * (f - tap) + 0.046 * (plume - trail));
      const wave = flutter > 0 ? flutter * sin((ceremony - 0.60) * 22 - rim * 3.3) : 0;
      outer[i].rotation.set(0.027 * ripple + 0.074 * wave - 0.093 * trail * (0.35 + rim), 0,
        -k * outerStep * (spread + lag + 0.013 * ripple + 0.036 * wave) - 0.046 * rim * twist);
    }
    for (let i = 0; i < inner.length; i++) {
      const k = i - 4;
      inner[i].rotation.set(0.05 + 0.028 * sin(t * 1.91 - abs(k) * 0.59 - 0.78) * live + 0.117 * bloom * a,
        0, -k * innerStep * (0.89 * spread + 0.11 + 0.045 * tap));
    }
    return gait.landing;
  }

  update();
  fresh = true;
  return update;
}

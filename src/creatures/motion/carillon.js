import { Euler, Matrix4, Quaternion, Vector3 } from 'three';

const { sin, cos, exp, abs, PI, max, min, sqrt, hypot } = Math;
const sat = x => max(0, min(1, x));
const mix = (a, b, t) => a + (b - a) * t;
function ease(x, a = 0, b = 1) {
  x = sat((x - a) / (b - a));
  return x * x * (3 - 2 * x);
}
const pulse = (x, a, b, c, d) => ease(x, a, b) * (1 - ease(x, c, d));

// All four supports use the same ground frame. A diagonal pair moves together,
// with the lighter claw leading the bronze rim. Radians are relative to the actor.
function support(x, z, offset) {
  return { homeX: x, homeZ: z, offset, x, z, yaw: 0, toX: x, toZ: z, toYaw: 0,
    progress: 1, length: 0, lift: 0, pitch: 0, stamp: 0, force: 0, landed: 1, duration: 0 };
}

function resetSupport(p) {
  p.x = p.toX = p.homeX;
  p.z = p.toZ = p.homeZ;
  p.yaw = p.toYaw = p.lift = p.pitch = p.stamp = p.force = 0;
  p.progress = p.landed = 1;
}

function step(p, gait) {
  const { c, s, dx, dz, yaw, dt, hz, travel, turn, side, forward } = gait;
  const x = p.x, z = p.z;
  p.x = x * c - p.z * s - dx;
  p.z = x * s + p.z * c - dz;
  p.yaw -= yaw;
  p.landed += dt;
  // At a tight pivot the next lift can start before this impact has settled.
  // Keep the strength of that landing independent of the upcoming stride.
  p.stamp = p.force * pulse(p.landed, 0, .066, .066, .18);

  // Finish the step on braking. If a support is still far behind, gather
  // it under the body with a short, staggered step instead of sliding home.
  if (p.progress === 1) {
    const drift = hypot(p.x - p.homeX, p.z - p.homeZ);
    const scheduled = (gait.cycle - p.offset + 1) % 1 < gait.advance;
    const gather = !travel && gait.gather && (drift > .14 || abs(p.yaw) > .18);
    // A fast pivot or committed step can carry a trailing claw to full
    // extension before the next beat. Lift early on the retreating side.
    const inside = p.homeZ > 0 && (abs(p.x) < 1.198 || p.z < .452);
    const trailing = (drift > gait.trail || inside) && drift > hypot(x - p.homeX, z - p.homeZ);
    if (!scheduled && !gather && (!travel || (!trailing && abs(p.yaw) < .58))) return;
    p.duration = min(travel ? gait.flight / hz : .195, gait.brake);
    p.progress = 0;
  }

  // Both ends of the arc are carried through the exact inverse root motion.
  // Predict the landing through half of the following stance, then stop
  // steering the destination just before the last part of the downswing.
  if (travel) p.duration = min(p.duration, gait.flight / hz);
  const prev = p.progress;
  const u = p.progress = min(1, prev + dt / p.duration);
  const lead = travel ? min(gait.horizon, (1 - u) * p.duration + .5 * (1 - gait.flight) / hz) : 0;
  const a = turn * lead, sn = sin(a), cs = cos(a);
  // Spread the forelimbs before a turn or a gallop. These offsets are
  // landing targets, so they never drag a planted support sideways.
  const reach = p.homeZ > 0 ? .107 : -.093;
  const width = reach * ease(abs(side) + .65 * abs(turn) + .36 * abs(forward), .38, 1.64);
  const stance = p.homeX + Math.sign(p.homeX) * width;
  const tx = cs * stance + sn * p.homeZ + lead * (side + .5 * a * forward);
  const tz = cs * p.homeZ - sn * stance + lead * (forward - .5 * a * side);
  const track = prev ? (1 - exp(-dt * 19)) * (1 - ease(u, .6, .89)) : 1;
  const old = p.toX;
  p.toX = mix(c * old - s * p.toZ - dx, tx, track);
  p.toZ = mix(s * old + c * p.toZ - dz, tz, track);
  p.toYaw = mix(p.toYaw - yaw, a, track);
  if (p.homeZ > 0) {
    // During a reversal the old forecast can cross under the breast.
    // Correct the downswing while it is clear of the floor, then plant.
    const rim = 1.329 - abs(p.toX);
    const guide = ease(u, .27, .62) * (1 - ease(u, .80, .925));
    p.toX += Math.sign(p.homeX) * .5 * (rim + sqrt(rim * rim + .0004)) * (1 - exp(-dt * 94 * guide));
  }
  // An inside ankle can barely move on a turn while its long toes sweep
  // through half a metre. Count that rotation when lifting the foot.
  if (!prev) p.length = min(1, hypot(p.toX - p.x, p.toZ - p.z, .57 * (p.toYaw - p.yaw)) / .94);
  // The rim and the claws peel vertically before they travel. Put them
  // down at their final XZ while there is still clearance under the lip.
  const blend = u >= .953 ? 1 : 1 - ease(1 - u, .047, .953) / ease(1 - prev, .047, .953);
  p.x = mix(p.x, p.toX, blend);
  p.z = mix(p.z, p.toZ, blend);
  p.yaw = mix(p.yaw, p.toYaw, blend);
  const amplitude = .085 + .915 * p.length;
  p.lift = amplitude * pulse(u, 0, .435, .435, 1);
  p.pitch = p.lift * cos(PI * u) * ease(u, 0, .19);
  if (u === 1) {
    p.landed = 0;
    p.force = p.length;
  }
}

// Lowest edge of the actual turned profile, including the little clapper.
// The contact switches from the flat lip to the sound bow as a bell rolls.
function rimHeight(tilt, bank) {
  const vertical = cos(tilt) * cos(bank);
  const radial = sqrt(max(0, 1 - vertical * vertical));
  return max(.91 * vertical, .905 * vertical + .575 * radial, .885 * vertical + .602 * radial);
}

export function createCarillonMotion({ body, head, home, limbs, cords, uniforms, upper, fore, thigh, shin }) {
  const axis = new Vector3(), pole = new Vector3(), hinge = new Vector3(), segment = new Vector3();
  const ex = new Vector3(), ey = new Vector3(), ez = new Vector3(), basis = new Matrix4();
  const align = new Quaternion(), gravity = new Quaternion(), euler = new Euler();
  const anchor = new Vector3(), q = new Quaternion();
  const neck = head.position.clone();
  const gait = { cycle: 0, stopped: 1, load: 0, walk: 0, pace: 0, sink: 0, resist: 0 };
  for (const l of limbs) {
    l.hand = support(1.396 * l.s, .701, l.s > 0 ? .085 : .585);
    l.claw = support(.504 * l.s, -.31, l.s > 0 ? .5 : 0);
    l.wrist = new Vector3();
    l.ankle = new Vector3();
    l.socket = new Vector3();
    l.pelvis = new Vector3();
  }

  function walk(dt, reset, side, forward, turn, dx, dz, yaw, engage, age, dead) {
    const g = gait;
    g.dt = dt;
    g.c = cos(yaw); g.s = sin(yaw);
    g.yaw = yaw; g.dx = dx; g.dz = dz;
    // The committed approach and a pivot also need footfalls, even when
    // the chase speed channel has already reached zero.
    g.side = mix(side, dt ? dx / dt : 0, .72);
    g.forward = mix(forward, dt ? dz / dt : 0, .72);
    g.turn = mix(turn, dt ? yaw / dt : 0, .72);
    const rate = hypot(g.side, g.forward) + abs(g.turn) * 1.26;
    g.travel = rate > .072;
    const fast = ease(rate, 1.65, 5.6);
    g.hz = min(2.6, max(.82, rate / (1.025 + .12 * min(3, rate))));
    g.flight = .39 + .24 * fast;
    g.stopped = g.travel ? 0 : reset ? 1 : g.stopped + dt;
    if (reset || g.stopped > .43) g.cycle = .999999;
    g.advance = !reset && g.travel ? dt * g.hz : 0;
    g.cycle = (g.cycle + g.advance) % 1;
    g.trail = .51 - .132 * ease(rate, 1.4, 3.6);
    g.brake = engage && age < 0 ? max(.128, -age - .162) : 1;
    // The approach coasts to rest before the strike. Shorten the final
    // forecast with it so the elbow still has room to cushion the landing.
    g.horizon = engage && age < 0 ? .65 * max(0, -age - .19) : 1;
    const damp = reset ? 1 : 1 - exp(-10 * dt);
    // The feet respond to the exact displacement above. Ease the weight
    // transfer twice so the looking pose winds down from zero velocity.
    g.load = mix(g.load, ease(rate, .025, .72), reset ? 1 : 1 - exp(-23 * dt));
    g.walk = mix(g.walk, g.load, reset ? 1 : 1 - exp(-16 * dt));
    g.pace = mix(g.pace, fast, damp);
    for (let i = 0; i < limbs.length; ++i) {
      const l = limbs[i];
      if (reset) { resetSupport(l.hand); resetSupport(l.claw); }
      else {
        const other = limbs[1 - i];
        const plant = engage && age > -.32 && age < -.185;
        const settle = !dead && (plant || (!engage && g.stopped > .052));
        g.gather = settle && other.hand.progress === 1 && l.claw.progress === 1;
        step(l.hand, g);
        g.gather = settle && other.claw.progress === 1 && l.hand.progress === 1;
        step(l.claw, g);
      }
    }
  }

  // Transport one lateral axis down both links. A separate world-axis
  // projection on each segment would flip a shoulder as it passes horizontal.
  function solve(a, b, from, target, lenA, lenB, side, arm) {
    axis.subVectors(target, from);
    const raw = max(.17, axis.length()), limit = lenA + lenB - .004;
    // Trade a little airborne reach for a gradual stop before the hinge
    // straightens. A grounded bell or claw retains its full planting range.
    const soft = arm ? .086 * ease(target.y, 1.044, 1.18) : .082 * ease(target.y, .19, .256);
    const reach = soft && raw > limit - soft
      ? limit - soft * exp((limit - soft - raw) / soft) : min(limit, raw);
    axis.normalize();
    target.copy(from).addScaledVector(axis, reach);
    pole.set(side * (arm ? 1 : .54), arm ? .04 : 0, arm ? -.62 : 1);
    pole.addScaledVector(axis, -pole.dot(axis)).normalize();
    const along = (lenA * lenA - lenB * lenB + reach * reach) / (2 * reach);
    const radius = sqrt(max(0, lenA * lenA - along * along));
    hinge.copy(from).addScaledVector(axis, along);
    if (!arm) {
      // With a trailing claw and a deep crouch the domed kneecap can
      // meet the floor first. Open the bend outward on its IK circle.
      const clearance = hinge.y + radius * pole.y;
      if (clearance < .34) {
        pole.y += (.34 - clearance) * 10.5 * (1 - ease(clearance, .25, .34));
        pole.addScaledVector(axis, -pole.dot(axis)).normalize();
      }
    }
    hinge.addScaledVector(pole, radius);
    ey.copy(axis).negate();
    ex.set(1, 0, 0).addScaledVector(ey, -ey.x).normalize();
    ez.crossVectors(ex, ey);
    align.setFromRotationMatrix(basis.makeBasis(ex, ey, ez));
    a.position.copy(from);
    a.quaternion.setFromUnitVectors(axis, segment.subVectors(hinge, from).normalize()).multiply(align);
    b.position.copy(hinge);
    b.quaternion.setFromUnitVectors(axis, segment.subVectors(target, hinge).normalize()).multiply(align);
  }

  // A planted toe is the hinge when the deep bend rolls the greave
  // forward. Raise the heel just clear of the floor, keeping the three
  // claw tips at their world points instead of driving the cuff underground.
  function rollHeel(leg, boot, foot, pelvis, ankle, s) {
    const rise = (boot.position.y - ankle.y) / shin;
    const lip = .274 * sqrt(max(0, 1 - rise * rise)) - .03 * rise;
    // A hard cutoff snaps the heel as the claw starts to clear the floor.
    // Blend the release over the first few centimetres of the upswing.
    const pressure = lip - ankle.y + .017, release = .058;
    if (pressure <= -release) return;
    const bend = 2.28 * (pressure >= release ? pressure : (pressure + release) ** 2 / (4 * release));
    const slide = .57 * (1 - cos(bend)) + .19 * sin(bend);
    ankle.x += slide * sin(foot.rotation.y);
    ankle.z += slide * cos(foot.rotation.y);
    ankle.y += .57 * sin(bend) - .19 * (1 - cos(bend));
    foot.rotation.x += bend;
    solve(leg, boot, pelvis, ankle, thigh, shin, s, false);
  }

  // Ground takes priority over an overlong stride. Return the pelvis height
  // limit for this support, allowing the knees to give before a claw slips.
  function ceiling(socket, end, reach) {
    const dx = socket.x - end.x, dz = socket.z - end.z;
    return end.y - socket.y + sqrt(max(.08, reach * reach - dx * dx - dz * dz));
  }

  // Each knot carries a small damped planar pendulum. Express its world tilt
  // back in the parent's frame, including the head's independent cock.
  function hang(reset, t, life) {
    const { dt, c, s, dx, dz } = gait;
    const drag = exp(-dt * 8.8), follow = reset ? 1 : 1 - exp(-dt * 34);
    for (let i = 0; i < cords.length; ++i) {
      const p = cords[i], parent = p.bone.parent;
      anchor.copy(p.bone.position).applyQuaternion(parent.quaternion).add(parent.position);
      q.copy(parent.quaternion);
      if (parent === head) {
        anchor.applyQuaternion(body.quaternion).add(body.position);
        q.premultiply(body.quaternion);
      }
      if (reset) {
        p.x = anchor.x; p.z = anchor.z; p.vx = p.vz = p.pitch = p.bank = 0;
      } else {
        const x = p.x, vx = p.vx;
        p.x = c * x - s * p.z - dx;
        p.z = s * x + c * p.z - dz;
        const k = 190 * dt / p.scale;
        p.vx = (c * vx - s * p.vz + k * (anchor.x - p.x)) * drag;
        p.vz = (s * vx + c * p.vz + k * (anchor.z - p.z)) * drag;
        p.x += p.vx * dt;
        p.z += p.vz * dt;
      }
      const x = p.x - anchor.x, z = p.z - anchor.z;
      const scale = 1 / sqrt(.075 * p.scale * p.scale + x * x + z * z);
      // The fringe trails the knot through the change of direction.
      p.pitch = mix(p.pitch, -z * scale, follow);
      p.bank = mix(p.bank, x * scale, follow);
      euler.set(p.pitch + .04 * life * sin(t * 1.83 + i), 0, p.bank + .035 * life * sin(t * 1.46 - i));
      p.bone.quaternion.copy(q.invert()).multiply(gravity.setFromEuler(euler));
    }
  }

  // Half health. First he weighs up the challenger, then tests one bell
  // against the other. All the movement stays below the shoulder line.
  function appraise(age, amount, ready) {
    const catchWeight = amount * pulse(age, 0, .128, .14, .315);
    const listen = amount * pulse(age, .061, .245, .351, .585);
    const reply = amount * pulse(age, .367, .593, .675, .886);
    const nod = amount * pulse(age, .684, .806, .812, .965);
    body.position.x += -.069 * listen + .092 * reply + .038 * ready;
    body.position.y += -.098 * catchWeight + .038 * listen + .052 * reply - .055 * nod - .048 * ready;
    body.position.z += -.035 * catchWeight - .021 * reply + .061 * ready;
    const torso = body.rotation, fork = head.rotation;
    torso.set(torso.x + .067 * catchWeight - .041 * listen - .073 * reply + .063 * ready,
      torso.y - .079 * listen + .122 * reply - .044 * ready,
      torso.z + .059 * listen - .079 * reply - .032 * ready);
    fork.set(fork.x + .074 * catchWeight - .109 * listen - .042 * reply + .131 * nod - .086 * ready,
      fork.y + .156 * listen - .195 * reply + .051 * ready,
      fork.z - .313 * listen + .202 * reply - .047 * nod - .066 * ready);
  }

  // Clapper contact, in seconds after the change of stance. A short
  // outward flick on +X, a longer forward roll on -X, then a quiet guard.
  function soundBell(limb, age, amount, ready) {
    const { s, wrist, fist, clapper, paul, shell } = limb;
    const first = s > 0, d = age - (first ? .36 : .67);
    const lift = amount * pulse(d, -.253, -.076, .038, first ? .305 : .357);
    const turn = amount * pulse(d, first ? -.113 : -.145, 0, 0, first ? .174 : .221);
    const echo = amount * pulse(d, .018, .124, .127, .302);
    const guard = ready * (first ? 1 : .44);
    // Raise before rotating the mouth, and roll it back under the wrist
    // before setting it down. No attack lunge or ground strike.
    wrist.x += s * (.088 * lift + (first ? .166 : .057) * turn + .062 * guard);
    wrist.y += (first ? .324 : .411) * lift + .045 * turn + .116 * guard;
    wrist.z += .114 * lift + (first ? .042 : .188) * turn - .048 * echo + .092 * guard;
    const bell = fist.rotation;
    bell.set(bell.x - .357 * lift - (first ? .252 : .527) * turn - .154 * guard,
      bell.y + s * (.134 * turn - .072 * echo), bell.z + s * (.104 * lift + (first ? .39 : -.042) * turn));
    // The two swing planes meet different facets of the inner waist.
    // Stop at first contact, then rebound without a third note.
    const contact = first ? .5579 : .5535;
    const swing = -.201 * pulse(d, -.208, -.112, -.105, 0) + contact * pulse(d, -.092, 0, 0, .103)
      - .182 * pulse(d, .038, .135, .143, .247) + .062 * pulse(d, .16, .252, .258, .369);
    const grip = amount * pulse(d, -.259, -.128, .155, .382);
    const tongue = clapper.rotation;
    tongue.set(mix(tongue.x, first ? 0 : swing, grip), 0, mix(tongue.z, first ? -swing : 0, grip));
    const plate = paul.rotation;
    plate.set(plate.x - .163 * lift + .053 * echo, plate.y - s * .091 * turn,
      plate.z + s * (.14 * lift + .073 * turn + .061 * guard));
    const flare = .086 * echo + .047 * lift + .067 * ready;
    const wing = shell.rotation;
    wing.set(wing.x + .5 * flare, wing.y - s * .4 * flare, wing.z + s * flare);
  }

  let cue = -1, interrupted = 0;
  function update({
    time = 0, phase = 0, dt = 0, reset = false, speed = 0, side = 0, forward = speed, turn = 0,
    stepX = side * dt, stepZ = forward * dt, stepYaw = turn * dt, hit = 0, sight = 0, stagger = 0, dead = 0, rage = 0,
    entrance = 0, combo = 0, reach = 2, windup = 0, attack = 0, follow = 0, accent = 0,
    brace = 0, previous = -1, carry = 0, impactAge = 10, action = false, challenge = -1, winded = 0, regroup = 0,
  } = {}) {
    reset = reset || !dt;
    walk(dt, reset, side, forward, turn, stepX, stepZ, stepYaw, action, impactAge, dead);
    const t = time + phase, both = combo === 2, reverse = combo === 1;
    const lead = both ? 0 : reverse ? -1 : 1;
    const alive = 1 - ease(dead, 0, .54), rageWeight = rage * alive;
    // An early killing blow can meet the incoming guard. Release that
    // additional neck dip before the fork comes to rest on the ground.
    entrance *= alive;
    // Flash immediately, but give the brass shell time to absorb the hit.
    gait.resist = reset ? hit : mix(gait.resist, hit, 1 - exp(-dt * 36));
    const resist = gait.resist * alive * (1 - .64 * attack - .28 * windup);
    const breathe = sin(1.77 * t + .28 * sin(.68 * t)) * alive;
    // Defeat clears the challenge clock immediately, even on the frame
    // when dead is still zero. Ease the last held pose into the collapse.
    if (challenge >= 0 || reset || action || cue + dt >= 1.32 - 1e-6) {
      cue = challenge;
      interrupted = 0;
    } else if (cue >= 0) {
      interrupted += dt;
      if (interrupted >= .176) cue = -1;
    }
    const speaking = cue < 0 ? 0 : (1 - ease(interrupted, 0, .176)) * alive;
    const focus = speaking && speaking * pulse(cue, 0, .18, 1.056, 1.32);
    const ready = speaking && speaking * pulse(cue, .73, .945, 1.055, 1.32);
    const attention = (t % 8.4) / 8.4;
    const watch = (pulse(attention, .11, .19, .26, .33) - .75 * pulse(attention, .37, .45, .48, .61))
      * (1 - ease(gait.walk)) * (1 - sat(windup + attack + brace)) * alive * (1 - entrance) * (1 - focus);

    // Unfold from a guard. Catch the weight on one bell and then the other.
    const entry = 1 - entrance;
    const catchWeight = pulse(entry, .15, .31, .34, .61) * alive;
    const salute = pulse(entry, .34, .62, .68, 1) * alive;
    // The fork snaps back first. One knee gives, the forward bell rolls
    // out under him, then the shell tips onto the lower shoulder.
    const jolt = pulse(dead, 0, .115, .14, .31);
    const knee = ease(dead, .14, .355);
    const crash = ease(dead, .36, .63);
    const bounce = pulse(dead, .625, .69, .69, .83);

    const r = limbs[0], l = limbs[1];
    const moving = gait.walk * alive;
    const weight = (r.hand.lift - l.hand.lift) * alive;
    const heave = (r.hand.lift + l.hand.lift) * alive;
    const thud = (r.hand.stamp + l.hand.stamp) * alive;
    const twist = max(-.14, min(.14, (l.hand.z - r.hand.z) * .19)) * moving;
    const steer = max(-1, min(1, turn / 2)) * alive;
    // Hips and shoulder girdle unwind before the bell. The chest keeps
    // dropping into the impact while the arm folds at a stationary wrist.
    const coil = windup * (1 - .42 * attack);
    const drive = attack * (1 + .42 * windup);
    const recoil = follow * sin(max(0, impactAge) * 23);
    // One elbow unlocks first after the two-handed blow. Roll across the
    // other bell while the first is pulled free of the floor.
    // Right bell into left hook. Let his back take the weight while
    // the free bell swings out from the shoulder instead of resting both.
    const hook = previous === 0 ? carry * (1 - sat(coil + drive)) : 0;
    const pry = both ? 4 * attack * (1 - attack) * follow : 0;
    // The double toll spends his weight. Set both rims down and roll the
    // brass plates apart. The fork lifts before he pushes off the bells.
    const sag = winded * (1 - .69 * moving);
    const push = regroup * (1 - .41 * moving);
    body.position.set(
      home.x - .072 * weight + .024 * watch - .055 * steer
        + lead * (-.105 * coil + .127 * drive + .039 * follow) + .101 * pry - .058 * jolt + .114 * knee + .054 * crash,
      home.y - .25 * sag + .048 * push + .022 * breathe - .087 * moving - .055 * gait.pace + .042 * heave - .032 * thud
        - .077 * hook - .034 * rageWeight - (both ? .194 : .112) * brace + (both ? .079 : .026) * coil
        - (both ? .219 : .177) * drive - .089 * follow - .052 * resist
        - .101 * entrance - .161 * catchWeight + .057 * salute + .038 * jolt - .278 * knee - .190 * crash + .043 * bounce,
      home.z + .095 * sag - .06 * push + .023 * moving + .034 * heave - .096 * coil + .156 * drive + .039 * follow
        - .061 * resist - .073 * jolt - .039 * knee + .215 * crash);
    body.rotation.set(
      .182 * sag - .09 * push + .013 * breathe + .076 * moving + .052 * gait.pace - .035 * heave + .041 * thud
        + .06 * rageWeight + .108 * brace - (both ? .265 : .122) * coil
        + (both ? .39 : .326) * drive + .076 * follow - .072 * resist
        + .105 * entrance + .211 * catchWeight - .167 * salute - .185 * jolt + .137 * knee + .283 * crash - .058 * bounce,
      twist - .167 * hook + .04 * watch + .062 * steer + lead * ((reverse ? .345 : .27) * coil - .283 * drive - .043 * follow)
        - .074 * entrance + .091 * salute - .087 * pry + .083 * jolt - .132 * knee + .376 * crash,
      .061 * weight - .012 * watch - .041 * steer + lead * ((reverse ? .152 : .113) * coil - .085 * drive)
        + .012 * resist - .083 * pry + .105 * jolt - .228 * knee - .008 * crash);

    // Cock the fork against the turn. On the double blow the neck
    // retracts and the fork rolls aside, clearing the pocket between
    // the bells while both wrists keep their original contact targets.
    const tuck = both ? .47 * attack + .53 * follow + .28 * sag : 0;
    head.position.set(neck.x, neck.y - .036 * tuck, neck.z - .091 * tuck);
    head.rotation.set(
      .104 * sag - .15 * push + .031 * sin(t * 1.77 - .8) * alive - .04 * abs(watch) - .07 * moving + .046 * heave - .05 * rageWeight
        + .07 * brace + (both ? -.054 : .096) * coil - .235 * drive + .117 * follow
        + .037 * recoil - .093 * resist + .124 * entrance - .125 * salute
        - .139 * tuck - .105 * jolt + .105 * knee + .042 * crash - .08 * bounce,
      .086 * hook + .162 * sight * (1 - tuck) + .156 * stagger + .223 * watch + .105 * steer - twist * .9 - .032 * weight + lead * (-.215 * coil + .11 * drive)
        - .141 * salute + .053 * pry - .30 * tuck + .059 * jolt + .076 * knee + .009 * crash,
      -.185 * stagger - .071 * watch - .041 * weight + lead * (-.061 * coil + .042 * drive) + .145 * tuck - .068 * jolt + .096 * knee - .369 * crash);
    if (speaking) appraise(cue, speaking, ready);
    uniforms.hit.value = hit;
    uniforms.dim.value = dead;
    uniforms.glow.value = sat(.17 + .098 * breathe + .19 * rageWeight + .67 * windup + .63 * attack + .19 * accent + .42 * salute);

    let sink = 0;
    for (let i = 0; i < limbs.length; ++i) {
      const limb = limbs[i], { s, hand, claw, socket, pelvis, ankle, wrist } = limb;
      socket.copy(limb.shoulder).applyQuaternion(body.quaternion).add(body.position);
      pelvis.copy(limb.hip).applyQuaternion(body.quaternion).add(body.position);
      const on = both || s === lead;
      // Feed the shared stroke directly into a curved path. Bend the
      // crossover toward the high pose for a late, accelerating release.
      const delay = both ? s * .18 * (1 - windup) : 0;
      const high = on ? windup * (1 + attack + delay * (1 - attack)) : 0;
      const low = on ? attack * (1 - windup) + s * .179 * pry : 0;
      const rest = max(0, 1 - high - low);
      const hoist = 4 * high * rest, sweep = 4 * high * low;
      const retrieve = 4 * low * rest * follow * (both ? 1 - s * .547 : 1);
      const unfold = (1 - ease(entry, .055 + .079 * i, .219 + .079 * i)) * alive;
      const spill = ease(dead, i ? .345 : .173, i ? .618 : .428);
      // Lead: tall hammer. Reverse: low outside hook. Quake: mirrored,
      // mouth-up bells with the elbows far apart and the rib cage exposed.
      const highX = socket.x + s * (reverse ? .844 : both ? .506 : .31);
      const highY = socket.y + (reverse ? .376 : both ? .861 : .914);
      const highZ = socket.z + (reverse ? .416 : both ? .176 : .364);
      const hitX = both ? 1.312 : .591;
      const hitZ = both ? 1.354 : 1.37 + .412 * ease(reach, 1.12, 2.02);
      const prop = sag * rest;
      // Let the inside wrist roll out as the knee passes underneath.
      // The outer arm can still carry the full weight of a planted bell.
      const flareHand = ease(hand.lift, .035, .91);
      // The bell is already airborne in this guard. Let the stride carry
      // it around the turn without lowering and re-lifting the same arm.
      const chamber = s < 0 ? hook : 0;
      const cant = mix((.246 + .121 * flareHand) * (rest - prop) + (reverse ? .781 : both ? .411 : .119) * high
        + .248 * chamber + .217 * hoist + .13 * sweep + .137 * unfold, i ? .659 : 1.02, spill);
      const tilt = mix(.316 * (rest - prop) + (reverse ? 1.921 : both ? 2.959 : 2.778) * high
        + .815 * chamber - .123 * hoist + .218 * sweep + .298 * retrieve + .143 * hand.lift * rest
        + .924 * unfold + (i ? .135 : .417) * jolt, i ? 1.083 : 1.313, spill);
      const bottom = rimHeight(tilt, cant) - (on ? .005 * low * accent : 0);
      const stretch = (reverse ? .116 : .21) * hoist + .225 * sweep;
      wrist.set(
        mix((hand.x + s * .159 * flareHand) * rest + s * .154 * prop + highX * high + s * (hitX * low + stretch + .293 * chamber + .193 * retrieve + .18 * unfold), s * (i ? 1.186 : 1.564), spill),
        max(bottom, 1.044 * rest + .741 * chamber - .156 * prop + highY * high + .905 * low + .226 * hand.lift * rest + .092 * hoist
          + .155 * sweep + .315 * retrieve + (on ? 1.64 * accent * (1 - attack) : 0) + .635 * unfold + (i ? .147 : .36) * jolt) * (1 - spill) + bottom * spill,
        mix(hand.z * rest + .272 * chamber + .13 * prop + highZ * high + hitZ * low + .365 * hoist + .281 * sweep + .169 * unfold, i ? 1.218 : .622, spill));
      limb.fist.rotation.set(-tilt, hand.yaw * (1 - .51 * flareHand) * rest * (1 - spill), s * cant);
      limb.clapper.rotation.set(.079 * sin(t * 1.94 - i) * alive + .19 * hand.pitch + .17 * high
        - .287 * sweep - (on ? .204 * accent : 0) + (on ? .412 : .111) * recoil - .258 * spill, 0, s * (.12 * high + .064 * weight + .198 * spill + (on ? .19 * accent : 0)));
      limb.paul.rotation.set(-.427 * high + .18 * low - .098 * hand.lift + .172 * crash,
        -s * (.133 * hoist + .125 * high), s * (.514 * high + .186 * chamber + .073 * hand.lift + .078 * unfold - .087 * low + .122 * jolt - .093 * spill));
      const flare = .016 + .162 * sag + .012 * breathe + .032 * rageWeight + (both ? .319 : .126) * coil
        + .079 * high + .05 * resist + .052 * follow + .028 * recoil + .179 * salute + s * .048 * pry
        + .246 * jolt + .153 * knee - .11 * crash + .091 * bounce;
      limb.shell.rotation.set(.5 * flare, -s * .4 * flare, s * flare);
      if (speaking) soundBell(limb, cue, speaking, ready);

      // Fold the trailing toes inward in flight to clear the braced rim.
      ankle.set(claw.x - s * .096 * claw.lift * claw.lift, .19 + .215 * claw.lift, claw.z);
      limb.foot.rotation.set(.304 * claw.pitch, s * (.273 - .181 * claw.lift) + claw.yaw, -.055 * s * claw.lift);
      if (wrist.y < 1.34) sink = min(sink, ceiling(socket, wrist, upper + fore - .017) * (1 - ease(wrist.y, 1.11, 1.34)));
      sink = min(sink, ceiling(pelvis, ankle, thigh + shin - .016));
    }

    // The mass above the hips should absorb short reach corrections,
    // particularly where a trailing toe peels away during a fast turn.
    sink = gait.sink = mix(gait.sink, max(-.116, sink), reset ? 1 : 1 - exp(-dt * 16));
    body.position.y += sink;
    for (let i = 0; i < limbs.length; ++i) {
      const { s, socket, wrist, pelvis, ankle, arm, gauntlet, fist, leg, boot, foot } = limbs[i];
      socket.y += sink; pelvis.y += sink;
      solve(arm, gauntlet, socket, wrist, upper, fore, s, true);
      solve(leg, boot, pelvis, ankle, thigh, shin, s, false);
      rollHeel(leg, boot, foot, pelvis, ankle, s);
      fist.position.copy(wrist);
      foot.position.copy(ankle);
    }
    hang(reset, t, alive);
    // Signed support strength locates a real bell-foot landing in the mix.
    if (!dead && !entrance && !attack && !windup) {
      if (r.hand.landed === 0) return .4 + .6 * r.hand.length;
      if (l.hand.landed === 0) return -(.4 + .6 * l.hand.length);
    }
    return 0;
  }

  return update;
}

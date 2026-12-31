import { MathUtils, Matrix4, Vector3, Quaternion } from 'three';

const { PI, abs, sin, cos, exp, min, max, sqrt } = Math;
const { clamp, lerp, smoothstep: ease } = MathUtils;
const Y = new Vector3(0, 1, 0);
const EMPTY = {};

// All four tips are measured at the end of the curved claw, not at the ankle.
// The last ring is 2 mm below the foot axis. Keep this point fixed as it flexes.
const TOE = .108, HOOK = .002, SLOPE = .535;
const SOLE = TOE * cos(SLOPE) - HOOK * sin(SLOPE);
const pulse = (t, start, peak, leave, end) => ease(t, start, peak) * (1 - ease(t, leave, end));

// Alternating diagonals. A planted toe inherits the inverse of the root's full
// movement. Feet in flight instead aim ahead of the hip by half a support step.
function bindFeet({ body, legs, coxa, femur, tibia }) {
  const hip = new Vector3(), joint = new Vector3(), knee = new Vector3(), ankle = new Vector3();
  const dir = new Vector3(), pole = new Vector3(), out = new Vector3();
  const swing = new Quaternion(), downAxis = new Vector3(0, -1, 0);
  const ax = new Vector3(), ay = new Vector3(), az = new Vector3(), basis = new Matrix4();
  const gait = { weight: 0, beat: 0, yaw: 0, x: 0, z: 0 };
  let pair = 0, phase = 1, pace = 0, lastLunge = 0;
  for (const leg of legs) {
    const { x, z } = leg.ankle;
    const radius = Math.hypot(x, z);
    leg.u = x / radius;
    leg.v = z / radius;
    leg.homeX = x + leg.u * SOLE;
    leg.homeZ = z + leg.v * SOLE;
  }

  function aim(b, from, to, face) {
    ay.subVectors(to, from).normalize();
    // Transport the bind face with the bone. A projected up vector
    // flips when the high knee passes over its socket in a stagger.
    swing.setFromUnitVectors(face === Y ? out : downAxis, ay);
    az.copy(face).applyQuaternion(swing);
    ax.crossVectors(ay, az);
    b.position.copy(from);
    b.quaternion.setFromRotationMatrix(basis.makeBasis(ax, ay, az));
  }

  function step(state, dt, reset) {
    const { speed = 0, turn = 0, forward = speed, side = 0, lunge = 0 } = state;
    const dx = state.stepX ?? side * dt;
    // An interruption fades the pose while the actor can stay at its
    // last position. Remove only the travel actually made by the root.
    const dz = state.stepZ ?? forward * dt;
    const travel = dz - clamp(lunge - lastLunge, min(0, dz), max(0, dz));
    lastLunge = lunge;

    // The mask leads. Let the waist swivel over the four supports while
    // they catch up, accounting for that swivel in each planted claw.
    const turnStep = state.stepYaw ?? turn * dt;
    const oldYaw = gait.yaw;
    const decay = exp(-7.2 * dt);
    const invDt = dt && !reset ? 1 / dt : 0;
    gait.yaw = reset ? 0 : oldYaw * decay - turnStep * invDt * (1 - decay) / 7.2;
    const yaw = turnStep + gait.yaw - oldYaw, c = cos(yaw), s = sin(yaw);
    const sy = sin(gait.yaw), cy = cos(gait.yaw);
    const x = cy * dx - sy * travel, z = cy * travel + sy * dx;
    const vx = lerp(cy * side - sy * forward, clamp(x * invDt, -2.5, 2.5), .62);
    const vz = lerp(cy * forward + sy * side, clamp(z * invDt, -2.5, 2.5), .62);
    const spin = yaw * invDt;
    const rate = Math.hypot(vx, vz) + .55 * abs(spin);
    const motion = ease(max(rate, speed), .015, .8);
    const cadence = min(9.3, 3.65 + 2.25 * rate);
    if (reset) {
      pair = 0;
      phase = 1;
      pace = cadence;
      gait.weight = motion;
    }
    gait.weight += (motion - gait.weight) * (1 - exp(-13 * dt));
    pace += (cadence - pace) * (1 - exp(-dt * (pace < cadence ? 42 : 18)));

    let drift = 0, next = 1 - pair, loadX = 0, loadZ = 0;
    for (let i = 0; i < 4; i++) {
      const leg = legs[i];
      if (reset) {
        leg.x = leg.toX = leg.homeX;
        leg.z = leg.toZ = leg.homeZ;
        leg.roll = leg.toRoll = leg.lift = leg.bow = leg.out = 0;
        leg.progress = 1;
        continue;
      }
      const px = leg.x, pz = leg.z;
      leg.x = c * px - s * pz - x;
      leg.z = c * pz + s * px - z;
      leg.roll -= yaw;
      if (leg.progress < 1) {
        const tx = leg.toX, tz = leg.toZ;
        leg.toX = c * tx - s * tz - x;
        leg.toZ = c * tz + s * tx - z;
        leg.toRoll -= yaw;
      }
      const load = ease(Math.hypot(leg.x, leg.z), .61, .766);
      loadX += load * leg.x;
      loadZ += load * leg.z;
      const error = Math.hypot(leg.x - leg.homeX, leg.z - leg.homeZ);
      if (leg.progress === 1 && error > drift) {
        drift = error;
        next = leg.pair;
      }
    }

    // Carry the pelvis toward a stretched support before the knee can
    // straighten and lock. The upper body arrives after the hips.
    const transfer = reset ? 1 : 1 - exp(-21 * dt);
    gait.x += (.065 * (cy * loadX + sy * loadZ) - gait.x) * transfer;
    gait.z += (.065 * (cy * loadZ - sy * loadX) - gait.z) * transfer;

    // Complete the swing before handing weight to the next diagonal.
    // Carry fractional time across that handoff, even at low frame rates.
    if (phase === 1 && rate > .35) pace = max(pace, 7.5);
    if (!reset) phase += dt * pace;
    if (!reset && phase >= 1 && (rate > .35 || drift > .041)) {
      pair = rate > .35 ? 1 - pair : next;
      phase -= 1;
      for (let i = 0; i < 4; i++) {
        const leg = legs[i];
        if (leg.pair === pair) {
          leg.progress = 0;
          leg.height = .035 + .042 * ease(max(rate, drift * 5), .18, 1.9);
        }
      }
    }
    phase = min(1, phase);
    gait.beat = PI * (pair + phase);

    // Predict the supporting arc of a turn. Correct the destination in early
    // flight only, then freeze it in world space for the descent and stance.
    const ahead = (1.56 - phase) / pace;
    const angle = spin * ahead * (1 - .26 * ease(abs(spin), 2.7, 5.5));
    const a = cos(angle), b = sin(angle);
    const along = abs(angle) < .001 ? 1 : b / angle;
    const across = abs(angle) < .001 ? .5 * angle : (1 - a) / angle;
    const targetX = ahead * (vx * along + vz * across);
    const targetZ = ahead * (vz * along - vx * across);
    const chase = 1 - exp(-dt * 38);
    const narrow = 1 - .083 * ease(rate, .45, 2.1);
    gait.planted = 0;
    for (let i = 0; i < 4; i++) {
      const leg = legs[i];
      if (leg.progress === 1) continue;
      const prev = leg.progress;
      const u = leg.pair === pair ? clamp((phase - .04 * leg.row) / .955, 0, 1) : 1;
      const adjust = prev === 0 ? 1 : chase * (1 - ease(u, .24, .72));
      leg.toX = lerp(leg.toX, narrow * (a * leg.homeX + b * leg.homeZ) + targetX, adjust);
      leg.toZ = lerp(leg.toZ, narrow * (a * leg.homeZ - b * leg.homeX) + targetZ, adjust);
      leg.toRoll = lerp(leg.toRoll, angle, adjust);
      // Compensate for the chord between rotating placements. The knee
      // keeps its natural bend even on the inside of a pivot.
      if (prev === 0) leg.bow = .45 * (1 - cos((angle - leg.roll) * .5));
      const amount = .5 - .5 * cos(PI * clamp((u - .025) / .95, 0, 1));
      const last = .5 - .5 * cos(PI * clamp((prev - .025) / .95, 0, 1));
      const blend = last < 1 ? (amount - last) / (1 - last) : 0;
      leg.x = lerp(leg.x, leg.toX, blend);
      leg.z = lerp(leg.z, leg.toZ, blend);
      leg.roll = lerp(leg.roll, leg.toRoll, blend);
      leg.out = 4 * leg.bow * amount * (1 - amount);
      leg.lift = leg.height * 16 * u * u * (1 - u) * (1 - u);
      if (u >= 1 && leg.row === 0) gait.planted = leg.pair ? -1 : 1;
      leg.progress = u;
    }
    return gait;
  }

  function plant(state, drop, shock) {
    const { attack = 0, lunge = 0, combo = 0, entrance = 0 } = state;
    const bound = attack > .0001 ? lunge / attack : 0;
    const spring = ease(bound, 0, .21);
    const cy = cos(gait.yaw), sy = sin(gait.yaw);
    for (let i = 0; i < 4; i++) {
      const leg = legs[i], rear = leg.row;
      const off = leg.s === (combo === 0 ? -1 : 1) ? 0 : .045;
      // Launch off the hind pair, present the leading claw and catch the
      // lunge with the front pair. Reverse the transfer on the withdrawal.
      const swing = clamp((attack - off - .1 * rear) / .81, 0, 1);
      const stride = ease(swing, .04, .96);
      const lift = leg.lift + sin(PI * swing) * (rear ? .094 * spring : .044 + .077 * spring);
      const px = leg.x + leg.u * leg.out, pz = leg.z + leg.v * leg.out;
      const tipX = cy * px + sy * pz + leg.s * (.038 * drop + .017 * shock - .065 * entrance);
      const tipZ = cy * pz - sy * px + (rear ? -1 : 1) * (.036 * drop - .05 * entrance)
        + stride * (bound + (rear ? .042 * spring : .06)) - lunge;
      const c = cos(leg.roll + gait.yaw), s = sin(leg.roll + gait.yaw);
      out.set(leg.u * c + leg.v * s, 0, leg.v * c - leg.u * s);
      const angle = SLOPE + lift * 2.7;
      const along = cos(angle), down = sin(angle);
      const reach = TOE * along - HOOK * down;
      ankle.set(tipX - reach * out.x, .001 + lift + TOE * down + HOOK * along, tipZ - reach * out.z);

      // Swing the short hip link toward an extended foot before solving
      // the long links. The high, outward knee pole keeps the petals clear.
      hip.copy(leg.hip).applyMatrix4(body.matrix);
      joint.copy(leg.joint).applyMatrix4(body.matrix).sub(hip);
      joint.x += (ankle.x - leg.ankle.x) * .25;
      joint.z += (ankle.z - leg.ankle.z) * .25;
      joint.y += .25 * lift + .05 * drop;
      joint.setLength(coxa).add(hip);
      dir.subVectors(ankle, hip).normalize();
      const stretch = ease(joint.distanceTo(ankle), .445, femur + tibia);
      joint.sub(hip).lerp(dir.multiplyScalar(coxa), stretch).setLength(coxa).add(hip);
      // When the pelvis folds over a rear toe the two long bones can
      // run out of room to bend. Open the hip on its own sphere so
      // the claw stays on the floor instead of pushing down through it.
      const folded = tibia - femur + .008;
      const space = joint.distanceTo(ankle);
      if (space < folded + .014) {
        dir.subVectors(ankle, hip);
        const distance = dir.length();
        dir.normalize();
        const reach = folded + .014 * exp((space - folded - .014) / .014);
        const along = clamp((distance * distance + coxa * coxa - reach * reach) / (2 * distance), -coxa, coxa);
        pole.subVectors(joint, hip);
        pole.addScaledVector(dir, -pole.dot(dir)).setLength(sqrt(max(0, coxa * coxa - along * along)));
        joint.copy(hip).addScaledVector(dir, along).add(pole);
      }
      dir.subVectors(ankle, joint);
      const length = clamp(dir.length(), folded, tibia + femur - .006);
      dir.normalize();
      ankle.copy(joint).addScaledVector(dir, length);
      pole.copy(out).multiplyScalar(.42);
      pole.y = 1;
      pole.addScaledVector(dir, -pole.dot(dir)).normalize();
      const a = (femur * femur - tibia * tibia + length * length) / (2 * length);
      knee.copy(joint).addScaledVector(dir, a).addScaledVector(pole, sqrt(max(femur * femur - a * a, 0)));
      aim(leg.parts[0], hip, joint, out);
      aim(leg.parts[1], joint, knee, Y);
      aim(leg.parts[2], knee, ankle, out);
      dir.copy(out).multiplyScalar(along).addScaledVector(Y, -down).add(ankle);
      aim(leg.parts[3], ankle, dir, Y);
    }
  }
  return { step, plant };
}

// Shoulder pitch, outward yaw, outward lift, elbow hinge, blade hinge (radians).
// The left blade chops down from the high line. The right one draws low and
// cuts back up. At contact the last third of each blade passes through +Z.
// Lift the tip clear of the lead knee as it comes under the guard.
const REST = [[-.082, -.092, .051, .055, -.06], [-.16, .25, .105, -.09, -.05]];
const CHAMBER = [[-1.23, .56, .46, .46, -1.26], [-.13, .34, .78, .18, -.62]];
const CUT = [[-1.73, .071, .06, 1.77, -1.64], [-1.91, .176, .08, 1.94, -1.77]];
const THROUGH = [[-1.43, -.12, .05, 1.55, -1.21], [-2.28, -.87, -.04, 1.75, -1.96]];
const COVER = [[0, .38, .14, -.29, -.36], [-.54, 1.28, .18, .04, -.41]];
// The descending cut folds across the breast. Meanwhile the other
// elbow rises to roll the second blade around into an uppercut.
const CHECK = [[-.36, .41, .54, .09, -.66], [-.84, .63, .25, .51, -.68]];
const OPEN = [-.16, .42, .21, -.14, -.36];
const FALL = [[-1.44, .83, .32, .46, -.88], [-1.22, .74, .30, .78, -.96]];

export function bindShear(rig) {
  const { body, chest, head, tail, feelers, wings, pads, uppers, fores, scythes, hitUniform, eyeUniform } = rig;
  const feet = bindFeet(rig), arm = new Float64Array(5), parentRotation = new Quaternion();
  const restY = body.position.y;
  let lastTime = -1, trail = 0, recoil = 0;

  return function update(state = EMPTY) {
    const { time = 0, dt = 0, phase = 0, dead = 0, stun = 0, entrance = 0, hit = 0, sight = 0, stagger = 0,
      brace = 0, windup = 0, attack = 0, accent = 0, follow = 0, combo = 0, side = 0, turn = 0 } = state;
    const reset = !dt || state.reset || abs(time - lastTime) > .25;
    lastTime = time;
    const gait = feet.step(state, dt, reset);
    const t = time + phase * .63, watch = t % 8.7;
    const look = pulse(watch, .54, .72, 1.5, 1.83) - .75 * pulse(watch, 4.62, 4.76, 5.18, 5.74);
    const alive = 1 - ease(dead, .06, .48);
    const active = min(1, windup + attack + .6 * windup * attack);
    const free = (1 - active) * (1 - stun) * (1 - entrance) * alive;
    const walk = gait.weight * free, quiet = free - walk;
    const breath = sin(t * 2.13) * free, sway = sin(t * 1.07) * quiet;
    const shift = sin(gait.beat) * walk, tread = cos(gait.beat * 2) * walk;
    const turnIn = clamp(turn * .23, -1, 1) * free, bank = clamp(side * .72, -1, 1) * free;
    const move = combo === 0 ? 0 : 1, cutSide = move ? 1 : -1;
    const readyWeight = state.previous === 0 ? state.carry * (1 - active) : 0;
    const flick = hit * (1 - .72 * active) * alive;
    // The root settles at the hit. Carry the steel through that instant
    // with a short tangent on either side of the contact pose.
    const cross = clamp((state.impactAge ?? 10) / .085, -1, 1);
    const tangent = cross * (1 - cross * cross) ** 2 * accent * attack;
    const arc = 4 * windup * attack;
    const recover = 4 * follow * (1 - attack);
    const land = 4 * entrance * (1 - entrance);

    // The thorax jolts upright, the legs buckle, then the head and blades
    // topple past the hips. Let the antennae finish the fall a beat later.
    const shock = pulse(dead, 0, .145, .18, .45);
    const drop = ease(dead, .16, .54);
    const fold = ease(dead, .31, .66);
    const fall = ease(dead, .19, .63);
    const loadY = move ? .075 : .02, strikeY = move ? .075 : .055;
    const yaw = cutSide * ((move ? .43 : .39) * windup - (move ? .25 : .24) * attack
      - .26 * follow + .115 * arc - .08 * brace) + .265 * readyWeight;
    const pitch = (move ? .10 : -.095) * windup + (move ? .35 : .34) * attack
      + (move ? -.17 : .05) * follow;

    // Stay poised through the hold. Transfer the pelvis before the ribs,
    // then rotate across a planted front claw with a lower centre of mass.
    body.position.set(
      lerp(gait.x * free + .009 * sway + .013 * shift + .022 * bank + .018 * flick
        + cutSide * ((move ? .04 : .03) * windup - .02 * attack - (move ? 0 : .03) * follow), .02, drop),
      lerp(restY + .007 * breath - .031 * walk - .009 * tread - .036 * brace - .03 * flick
        - .061 * readyWeight - loadY * windup - strikeY * attack + .047 * arc + .056 * recover + (move ? .015 : 0) * follow
        - .056 * stun - .088 * entrance + .032 * land + .018 * shock, .134, drop),
      lerp(gait.z * free + .008 * sway + .009 * walk - .042 * flick - .021 * brace
        - (move ? .032 : .05) * windup + (move ? .061 : .065) * attack
        + (move ? .009 : .016) * follow - .022 * stun, .035, drop)
    );
    body.rotation.set(
      lerp(.075 * walk + (move ? .08 : -.07) * windup + .18 * attack + .02 * follow
        + .055 * arc - .07 * flick - .07 * shock, .28, drop),
      lerp(gait.yaw + .044 * shift - .063 * turnIn + cutSide * (.09 * windup - .05 * attack - .05 * follow), -.085, drop),
      lerp(.023 * shift - .058 * bank + cutSide * ((move ? -.03 : .02) * windup
        + (move ? .02 : -.03) * attack + (move ? .02 : -.01) * follow), -.17, drop)
    );
    body.updateMatrix();
    chest.rotation.set(
      lerp(.022 * breath + pitch + .104 * walk + .092 * brace + .21 * entrance - .21 * flick
        + .29 * stun - .24 * shock, 1.24, fold),
      lerp(yaw - .72 * gait.yaw - .065 * shift + .083 * turnIn + .037 * sway + .135 * flick, .16, fold),
      lerp(.028 * sway - .034 * shift - .062 * bank + .09 * flick + cutSide * ((move ? -.24 : .13) * windup
        + (move ? .12 : .01) * attack + (move ? .08 : -.14) * follow), -.15, fold)
    );

    // Aim in the creature frame, cancelling the inherited wind-up and lean.
    // The mask makes quick, infrequent glances. The abdomen and antennae lag.
    head.rotation.set(
      lerp(-.075 + .022 * breath + .042 * walk - .08 * windup + .115 * attack
        - .052 * follow + .24 * flick + .49 * stun - .15 * shock + .24 * entrance, 1.45, ease(dead, .38, .71)),
      lerp(.545 * sight + .39 * stagger + .205 * look * quiet + .205 * turnIn + .064 * bank - .15 * yaw + .082 * flick, .32, fold),
      lerp(-.17 * stagger - .087 * look * quiet + .038 * sway - .064 * turnIn - .13 * cutSide * windup
        + .105 * cutSide * attack - .19 * flick + .27 * stun, -.30, fold)
    );
    head.quaternion.premultiply(parentRotation.multiplyQuaternions(body.quaternion, chest.quaternion).invert());
    const lag = reset ? 1 : 1 - exp(-16 * dt);
    trail += (yaw - trail) * lag;
    recoil += (flick + accent + .55 * shock - recoil) * lag;
    tail.rotation.set(
      lerp(.042 * sin(t * 2.13 - .84) * free + .042 * tread + .095 * windup
        - .09 * attack + .105 * recoil + .14 * entrance + .10 * shock, -.29, drop),
      lerp(-.31 * trail + .085 * turnIn - .058 * shift + .04 * sway, .16, drop),
      lerp(-.031 * shift + .09 * bank + .085 * trail, .13, drop)
    );

    for (let i = 0; i < 2; i++) {
      const s = i ? -1 : 1, striking = s === cutSide;
      const ready = striking ? CHAMBER[move] : COVER[move];
      const contact = striking ? CUT[move] : OPEN;
      const finish = striking ? THROUGH[move] : OPEN;
      const rest = REST[i];
      for (let j = 0; j < 5; j++) {
        arm[j] = rest[j] + (CHECK[i][j] - rest[j]) * readyWeight + (ready[j] - rest[j]) * windup
          + (contact[j] - rest[j]) * attack + (finish[j] - contact[j]) * follow;
      }
      const float = sin(t * 2.13 - .86 - i * .8) * free;
      const parry = (striking ? -.19 : -.05) * brace;
      const swing = striking ? arc : 0;
      const slice = striking ? tangent : 0;
      const x = lerp(arm[0] + parry + .058 * float - s * .098 * shift - .19 * flick - .28 * shock
        - .13 * entrance - (i ? .38 : .49) * land - .195 * walk - .23 * abs(gait.yaw) + .14 * stun, FALL[i][0], fall);
      const y = lerp(arm[1] + .10 * brace + .29 * swing - .25 * slice + .135 * recover + .21 * flick
        + .47 * shock + (i ? .47 : .77) * land + .16 * stun, FALL[i][1], fall);
      const z = lerp(arm[2] + .025 * float + .12 * flick + .18 * swing
        + .21 * shock + .38 * land + .15 * stun, FALL[i][2], fall);
      const elbow = lerp(arm[3] - .064 * float + s * .058 * shift - .24 * swing
        + .16 * flick - .06 * entrance - .125 * land - .21 * stun - .051 * walk, FALL[i][3], fall);
      const blade = lerp(arm[4] + .081 * sin(t * 2.13 - 1.49 - i * .81) * free + .055 * s * shift
        + .15 * swing - .19 * cutSide * slice - .17 * recover - .29 * land
        - .26 * recoil * (striking ? 1 - attack : 1) - .22 * shock - .43 * stun, FALL[i][4], fall);
      uppers[i].rotation.set(x, s * y, s * z);
      pads[i].rotation.set(.34 * x, s * .25 * y, s * .48 * z);
      fores[i].rotation.set(elbow, 0, 0);
      scythes[i].rotation.set(blade, 0, 0);

      const twitch = pulse(watch, 1.59 + i * .12, 1.66 + i * .12, 1.69 + i * .12, 1.92 + i * .12);
      const feel = sin(t * 2.78 + i * 2.1) * .042 + sin(t * 4.32 + i) * .023;
      feelers[i].rotation.set(
        lerp(feel * free + .15 * twitch * quiet + .095 * windup - .25 * accent
          + .21 * recoil + .21 * stun - .13 * walk - .24 * shock, .52, ease(dead, .49, .78)),
        -.35 * (yaw - trail) + .065 * look * quiet,
        -s * (.055 * float + .1 * windup + .11 * recoil + .18 * stun + .32 * fold)
      );
      const flare = .018 * breath + .039 * walk + (striking ? .28 : .18) * windup
        + .19 * readyWeight + .25 * attack + .145 * recoil + .23 * land + .19 * stun + .64 * shock + .22 * drop;
      wings[i].rotation.set(.56 * flare + .016 * s * shift, -s * flare, s * .29 * flare);
    }

    const blink = pulse(watch, 2.79, 2.85, 2.865, 2.96) + pulse(watch, 6.15, 6.19, 6.21, 6.3);
    eyeUniform.value = max(0, 1 - .94 * blink * quiet - .39 * windup - .5 * flick - .69 * stun) * alive;
    hitUniform.value = hit;
    feet.plant(state, drop, shock);
    return gait.planted * walk;
  };
}

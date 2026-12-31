import { MathUtils, Vector3, Quaternion } from 'three';

const { clamp, smoothstep: ease, smootherstep: glide } = MathUtils;
const { PI, sin, cos, abs, min, max, exp, hypot } = Math;
const TAU = 2 * PI;
const fract = x => x - Math.floor(x);
const pulse = (x, a, b, c) => ease(x, a, b) * (1 - ease(x, b, c));
const UP = new Vector3(0, 1, 0);
const DOWN = new Vector3(0, -1, 0);
const INVERT_THIGH = new Quaternion(1, 0, 0, 0);
const WAIST = new Vector3(0, 0.17, -0.03);
const STANCE = 0.535;
const SIDE_TRAVEL = 0.276, FORE_TRAVEL = 0.322;
const ROLL_AXIS = new Vector3(0, 0, -1);

// Linear over a regular stroke. The suspension yields over the last few
// centimetres if a sudden turn brings the target outside the wheel's reach.
function suspension(distance, stroke, limit) {
  const extra = abs(distance) - stroke;
  if (extra <= 0) return distance;
  const range = limit - stroke;
  return Math.sign(distance) * (stroke + range * extra / (range + extra));
}

export function animateFizzy({
  body, head, shell, cap, gun, stalks, legs, glass, glassU, hitU, eyeOpen, glow,
  CAP_TILT, GUN_TILT, THIGH,
}) {
  const neck = head.position.clone(), seat = gun.position.clone(), plug = cap.position.clone();
  const hip = new Vector3(), joint = new Vector3(), plane = new Vector3(), orientation = new Quaternion();
  const topple = new Quaternion();
  const radius = plug.length();
  let cycle = 0, distance = 0, drag = 0, flinch = 0, focus = 0, yawLag = 0;
  let prevX = 0, prevZ = 0, sx = 0, sz = 0, vx = 0, vz = 0, bubbles = 0;

  return function update({
    time = 0, phase = 0, dt = 0, reset = false, entrance = 0, hit = 0, sight = 0, stagger = 0, stun = 0, dead = 0,
    speed = 0, forward = speed, side = 0, turn = 0,
    stepX = side * dt, stepZ = forward * dt, stepYaw = turn * dt,
    brace = 0, windup = 0, attack = 0, follow = 0, combo = 0, impactAge, reach = 0,
  } = {}) {
    const snap = reset || !dt;
    const t = time + phase * 0.83;
    const awake = 1 - ease(dead, 0, 0.42);
    const motion = hypot(forward, side * 1.21) + 0.36 * abs(turn);
    const walk = ease(motion, 0.015, 0.43) * awake;
    // A short first step puts the feet under the load before the long haul.
    if (snap) distance = motion ? 0.3 : 0;
    else distance = motion < 0.02 ? 0 : min(distance + dt * motion, 0.3);
    const stride = 0.16 + 0.14 * ease(distance, 0.08, 0.25);
    const rate = clamp(motion / stride, 1.25, 3.12);
    const advance = snap ? 0 : dt * rate;
    if (snap) {
      cycle = fract(phase / TAU);
      prevX = side; prevZ = forward;
      sx = sz = vx = vz = 0;
      bubbles = time + phase;
    }
    cycle = fract(cycle + advance);
    const inertia = snap ? 1 : 1 - exp(-9 * dt);
    drag += (clamp(turn * 0.46 + side * 0.78, -1, 1) - drag) * inertia;
    focus += (walk - focus) * inertia;
    // The saddle resists changes in yaw, then follows the rolling chassis.
    yawLag = snap ? 0 : clamp(yawLag * exp(-13 * dt) + 0.54 * (turn * dt - stepYaw), -0.14, 0.14);
    flinch += (hit - flinch) * (snap ? 1 : 1 - exp(-16 * dt));

    // Launch is a separate beat. At impact the snail is following its shot with its eyes.
    // If interrupted, the shared clock coasts and fades the action channels.
    const shot = impactAge == null ? (windup ? 1.27 * windup - 0.8 : 0.47) : impactAge + 0.47;
    const weight = (windup + attack + follow + brace) * awake;
    const action = ease(weight, 0, 0.65);
    const lean = combo === 1 ? 1 : combo === 2 ? -1 : 0;
    const power = combo === 2 ? 1.15 : combo === 1 ? 0.92 : 1;
    const aim = ease(shot, -0.71, -0.19) * (1 - ease(shot, 0.05, 0.59)) * action;
    const gulp = pulse(shot, -0.58, -0.13, 0.012) * action;
    const fire = pulse(shot, -0.11, 0, 0.068) * action;
    const slam = pulse(shot, 0, 0.069, 0.21) * action * power;
    const kick = pulse(shot, 0.018, 0.114, 0.296) * action * power;
    const rebound = pulse(shot, 0.15, 0.286, 0.44) * action;
    const watch = pulse(shot, 0.16, 0.31, 0.52) * action;
    const ready = brace * awake;
    const shoulder = lean * (0.87 * ready + 0.62 * gulp + 0.87 * watch + 0.55 * attack);
    const pump = combo === 2 ? pulse(shot, -0.73, -0.448, -0.23) * action : 0;

    // A startle, then the rear suspension folds and the glass carries it over.
    const pop = pulse(dead, 0.025, 0.185, 0.375);
    const fold = ease(dead, 0.22, 0.54);
    const drop = ease(dead, 0.365, 0.66);
    const spill = ease(dead, 0.14, 0.63);
    const after = pulse(dead, 0.61, 0.715, 0.85);
    const daze = stun * awake, wobble = daze * sin(t * 6.3);
    const curled = ease(entrance, 0.19, 0.82) * awake;
    const peek = pulse(entrance, 0.01, 0.19, 0.49) * awake;
    const free = (1 - max(action, daze, entrance, hit)) * awake;
    const breath = sin(t * 2.14 + 0.46 * sin(t * 0.86)) * free;
    const step = TAU * cycle;
    // Treads take over in a fast strafe. The carriage stays low as it rolls.
    const rolling = ease(motion, 0.93, 1.85);
    const haul = walk * (1 - 0.41 * rolling);
    const sway = haul * sin(step + 0.41);
    const press = haul * sin(2 * step - 0.85);
    const lift = Math.sqrt(walk) * (1 - 0.07 * rolling);

    // Compress into the spring legs. The saddle, the glass and the cap stay rigid.
    const pitch = 0.018 * press + 0.054 * gulp - 0.10 * pump - 0.065 * watch + 0.035 * fire - 0.129 * kick + 0.049 * rebound
      - 0.069 * hit + 0.024 * flinch + 0.056 * daze - 0.092 * pop - 0.07 * fold + 0.116 * drop;
    const roll = 0.041 * sway + 0.066 * drag * awake + 0.195 * shoulder - 0.093 * lean * kick
      + 0.044 * wobble - 0.065 * hit + 0.061 * flinch - 0.073 * fold;
    body.rotation.set(pitch, (yawLag - 0.081 * drag) * awake + 0.026 * sway + 0.151 * shoulder, roll);
    body.position.copy(WAIST).applyQuaternion(body.quaternion).multiplyScalar(-1).add(WAIST);
    body.position.x += 0.011 * sway + 0.029 * shoulder + 0.015 * fold;
    body.position.y += 0.006 * breath - 0.009 * press + 0.018 * ready + 0.016 * pump + 0.013 * watch - 0.022 * gulp + 0.019 * fire
      - 0.031 * kick + 0.009 * rebound - 0.029 * curled + 0.016 * peek - 0.014 * flinch
      - 0.025 * daze + 0.029 * pop - 0.039 * fold - 0.006 * drop + 0.007 * after;
    body.position.z += 0.011 * haul * cos(2 * step) - 0.021 * gulp + 0.012 * fire - 0.036 * kick
      + 0.012 * rebound + 0.019 * watch - 0.023 * hit - 0.019 * pop + 0.016 * drop;
    // A stun can land at the bottom of the recoil. Limit the combined dip
    // against the low belly, the tail rib and the flat underside of the jaw.
    const up = plane.copy(UP).applyQuaternion(orientation.copy(body.quaternion).invert());
    const edgeX = abs(up.x);
    const clearance = body.position.y + min(
      0.068 * up.y - 0.094 * edgeX + min(0.165 * up.z, -0.258 * up.z),
      0.084 * up.y - 0.069 * edgeX - 0.35 * up.z,
      0.082 * up.y - 0.084 * edgeX + 0.372 * up.z);
    const stop = max(0, 0.009 - clearance);
    body.position.y += stop < 0.018 ? stop * stop / 0.036 : -clearance;
    body.updateMatrix();

    // The mortar carriage rolls over the sphere; the glass itself moves just a little.
    // At launch the bore points along the start of the arc, even at short range.
    const cock = 0.69 * aim - 0.115 * ready - 0.14 * pump + 0.145 * lean * watch + 0.04 * fire - 0.108 * kick + 0.045 * rebound;
    shell.rotation.set(cock - 0.28 * curled - 0.19 * flinch + 0.05 * peek - 0.43 * fold
      - 0.017 * press + 0.011 * breath, 0, -0.026 * sway + 0.05 * drag - 0.16 * fold);
    glass.rotation.set(-0.84 * shell.rotation.x, 0, 0);
    const valve = (0.025 * sin(27 * t) + 0.064) * gulp + 0.021 * sway;
    cap.rotation.set(CAP_TILT - 0.12 * slam + 0.14 * pop, 0.73 * gulp + 0.23 * aim - 0.42 * kick, valve, 'ZXY');
    cap.position.copy(plug).multiplyScalar(1 + 0.024 * gulp + 0.069 * slam + 0.062 * pop);
    const angle = Math.atan2(max(0.1, reach - 0.12), 3.35);
    const tilt = GUN_TILT + aim * (angle - GUN_TILT - pitch - shell.rotation.x)
      - 0.13 * kick + 0.078 * rebound - 0.066 * flinch - 0.137 * drop;
    gun.rotation.set(tilt, 0, 0.065 * lean * gulp - 0.115 * fold);
    gun.position.copy(seat).addScaledVector(joint.copy(UP).applyQuaternion(gun.quaternion),
      -0.025 * gulp + 0.021 * fire - 0.062 * slam + 0.012 * rebound - 0.036 * curled - 0.033 * drop);

    // A quick look to either side, a longer inspection, and an occasional double blink.
    const glance = fract(t / 7.46) * 7.46;
    const look = pulse(glance, 0.33, 0.76, 1.56) - 0.88 * pulse(glance, 3.42, 3.73, 5.38);
    const study = pulse(glance, 3.51, 4.06, 4.94);
    const idle = (1 - 0.82 * focus) * free;
    const blink = max(pulse(glance, 1.5, 1.56, 1.68), pulse(glance, 4.89, 4.94, 5.04), pulse(glance, 5.1, 5.15, 5.27));
    head.position.set(neck.x, neck.y + 0.005 * breath + 0.012 * peek - 0.016 * gulp - 0.012 * drop,
      neck.z + 0.016 * haul * sin(2 * step - 1.66) + 0.023 * study * idle + 0.018 * watch
      - 0.038 * gulp + 0.017 * fire - 0.027 * hit - 0.048 * curled - 0.032 * drop);
    head.rotation.set(-0.105 - 0.041 * breath + 0.13 * study * idle - 0.082 * ready + 0.185 * gulp
      - 0.104 * fire + 0.162 * kick - 0.218 * watch + 0.114 * attack - 0.037 * follow
      + 0.18 * hit + 0.20 * daze + 0.135 * curled - 0.115 * peek - 0.215 * pop + 0.28 * drop - 0.081 * after,
      (0.35 * look + 0.065 * sin(t * 1.48)) * idle + 0.21 * drag * free - 0.045 * sway
      + 0.392 * sight + 0.215 * stagger + 0.265 * shoulder + 0.163 * wobble - 0.304 * drop,
      -0.194 * stagger + 0.22 * look * idle + 0.03 * breath - 0.31 * shoulder - 0.086 * hit + 0.19 * wobble + 0.37 * drop);
    for (let i = 0; i < 2; i++) {
      const s = i ? -1 : 1;
      const feel = sin(2.63 * t + i * 1.74) * free;
      const lag = pulse(shot, 0.038 + i * 0.024, 0.172 + i * 0.025, 0.344 + i * 0.028) * action;
      stalks[i].rotation.set(0.19 * feel + 0.12 * press - 0.55 * gulp + s * 0.33 * shoulder - 0.27 * slam + 0.57 * lag
        - 0.099 * watch + 0.48 * flinch + 0.71 * curled + 0.51 * daze - 0.21 * pop + (0.83 + 0.16 * s) * drop,
        0.25 * look * idle + 0.097 * feel + 0.11 * drag - s * (0.24 * gulp + 0.31 * drop),
        -s * (0.085 + 0.088 * feel + 0.19 * study * idle + 0.21 * gulp - 0.14 * lag
        + 0.32 * curled + 0.48 * daze + 0.47 * drop) - 0.18 * drag + 0.17 * wobble + 0.16 * shoulder);
    }
    eyeOpen.value = clamp(1 - 0.96 * blink * free - 0.58 * gulp - 0.89 * slam + 0.2 * watch
      - 0.76 * hit - 0.62 * daze - 0.92 * curled + 0.19 * pop - 0.95 * drop, 0.08, 1.25);
    glow.value = (1 + 0.42 * gulp + 0.64 * fire - 0.54 * daze - 0.53 * curled) * (1 - 0.95 * drop);
    hitU.value = hit;

    // Keep the surface in the level actor frame. Rotate the stored wave with the
    // old velocity before applying acceleration, so turns don't spin the water.
    const c = cos(stepYaw), s = sin(stepYaw);
    if (!snap) {
      const x = sx, dx = vx;
      sx = x * c - sz * s; sz = x * s + sz * c;
      vx = dx * c - vz * s - 3.12 * (side - (prevX * c - prevZ * s));
      vz = dx * s + vz * c - 3.12 * (forward - (prevX * s + prevZ * c));
      const pushX = 1.15 * sway + 5 * hit + 6.8 * lean * kick - 11 * pop + 18 * after;
      const pushZ = 1.8 * press + 15 * slam - 7 * rebound + 8 * hit - 5 * pop + 5 * after;
      for (let i = 0, h = dt / 3; i < 3; i++) {
        vx += (pushX - 39 * sx - 4.2 * vx) * h;
        vz += (pushZ - 39 * sz - 4.2 * vz) * h;
        sx += vx * h; sz += vz * h;
      }
      bubbles += dt * (0.91 + 0.61 * walk + 5.4 * gulp + 3.9 * slam + 1.2 * aim + 3 * pop);
    }
    prevX = side; prevZ = forward;
    orientation.copy(body.quaternion).multiply(shell.quaternion).multiply(glass.quaternion).invert();
    plane.set(-clamp(sx, -0.38, 0.38), 1, -clamp(sz, -0.38, 0.38)).normalize().applyQuaternion(orientation);
    glassU.time.value = t;
    glassU.fizz.value = bubbles;
    glassU.boil.value = max(gulp, slam, hit, pop);
    glassU.slosh.value.set(-plane.x / plane.y, -plane.z / plane.y,
      0.011 + 0.006 * walk + 0.024 * gulp + 0.032 * kick + 0.019 * flinch,
      (0.14 + 0.054 * gulp - 0.035 * kick) / plane.y);

    // A hard impact rolls the little tracks with the chassis. Preserve exact
    // ground displacement for the crawl, absorbing only the knockback impulse.
    const impulseX = stepX - side * dt, impulseZ = stepZ - forward * dt;
    const coast = snap ? 0 : ease(max(hit, flinch, dead), 0, 0.21)
      * ease(hypot(impulseX, impulseZ), dt * 0.025, dt * 0.18);
    const travelX = stepX - 0.92 * coast * impulseX, travelZ = stepZ - 0.92 * coast * impulseZ;
    // Finish a step after braking, but never start another on the lagging
    // speed signal when the chassis has already stopped.
    const moving = hypot(travelX, travelZ) + 0.36 * abs(stepYaw) > 0.012 * dt;

    let plant = 0;
    // Each tread supports a little over half the cycle. A quarter-cycle stagger
    // sends the push along each flank. Only the middle foot has to change
    // its beat for a reversal and it waits for touchdown before switching.
    for (let i = 0; i < legs.length; i++) {
      const leg = legs[i], { foot, thigh, row, side: sign, k } = leg;
      const home = sign * leg.x, yaw = sign * leg.yaw;
      const localForward = forward - turn * home;
      // A cleat sticks while the required stride fits the suspension travel.
      // At higher speeds only the excess rolls through the track. Measure it
      // at each wheel, since opposite sides can be travelling in reverse.
      const sweepX = travelX + (1 - c) * home + s * leg.z;
      const sweepZ = travelZ + (1 - c) * leg.z - s * home;
      const effort = hypot(sweepX / SIDE_TRAVEL, sweepZ / FORE_TRAVEL);
      const grip = effort > advance ? advance / effort : 1;
      const estimate = hypot((side + turn * leg.z) / SIDE_TRAVEL, localForward / FORE_TRAVEL);
      const lead = min(1, rate / max(estimate, 0.01));
      if (snap) leg.offbeat = row === 1 && localForward < 0 ? 0.5 : 0;
      const p = fract(cycle + leg.offset + leg.offbeat);
      // Grip before the very end of the downswing. At a low frame rate a
      // whole landing can fall between samples, so also test the wrapped arc.
      const wrapped = p < advance && leg.arc > 0;
      if (!snap && wrapped && row === 0) plant = sign * walk;
      // A resting foot must not acquire a half-finished swing on the first
      // moving frame. It keeps its plant until the next toe-off.
      const pickup = snap || leg.arc > 0 || (moving && (leg.grounded || p - advance < STANCE + 0.01));
      leg.grounded = p <= STANCE;
      const air = glide(p, STANCE, 1);
      const before = glide((wrapped ? 1 + p : p) - advance, STANCE, 1);
      // Predict the stance midpoint on the turning arc, including translation
      // during the turn. A tangent approximation makes the last frame skate.
      const span = (STANCE * 0.5 - p + (snap ? air : p > STANCE ? 1 : 0)) * lead / rate;
      const angle = turn * span, sn = sin(angle), cs = cos(angle);
      const along = abs(turn) > 0.0001 ? sn / turn : span;
      const across = abs(turn) > 0.0001 ? (1 - cs) / turn : 0;
      const footX = home * cs + leg.z * sn + side * along + forward * across;
      const footZ = leg.z * cs - home * sn + forward * along - side * across;
      if (row === 1 && p < advance && abs(localForward) > 0.09) leg.offbeat = localForward < 0 ? 0.5 : 0;
      if (snap) {
        leg.px = leg.goalX = footX;
        leg.pz = leg.goalZ = footZ;
        leg.yawAt = leg.goalYaw = yaw + span * turn;
        leg.arc = 0;
      } else {
        // Advance in the moving frame. During flight, interpolate the *remaining*
        // arc to the predicted stance centre, never lerp a supporting foot.
        const x = leg.px + grip * ((c - 1) * leg.px - s * leg.pz - travelX);
        const z = leg.pz + grip * ((c - 1) * leg.pz + s * leg.px - travelZ);
        const amount = wrapped ? 1 : air;
        const engage = pickup ? ease(max(leg.arc, walk), 0, 0.62) : 0;
        const land = amount > before ? engage * (amount - before) / (1 - before) : 0;
        // Once the tread starts descending, carry the predicted footprint
        // with the ground. A sharp turn cannot steer the last centimetre.
        const commit = ease(wrapped ? 1 : p, 0.605, 0.936);
        const gx = leg.goalX + grip * ((c - 1) * leg.goalX - s * leg.goalZ - travelX);
        const gz = leg.goalZ + grip * ((c - 1) * leg.goalZ + s * leg.goalX - travelZ);
        leg.goalX = footX + commit * (gx - footX);
        leg.goalZ = footZ + commit * (gz - footZ);
        leg.goalYaw = yaw + span * turn + commit * (leg.goalYaw - stepYaw * grip - yaw - span * turn);
        leg.px = x + land * (leg.goalX - x);
        leg.pz = z + land * (leg.goalZ - z);
        leg.yawAt -= stepYaw * grip;
        leg.yawAt += land * (leg.goalYaw - leg.yawAt);
      }
      const px = leg.px = home + suspension(leg.px - home, 0.076, 0.098);
      const pz = leg.pz = leg.z + suspension(leg.pz - leg.z, 0.088, 0.107);
      const facing = leg.yawAt = yaw + suspension(leg.yawAt - yaw, 0.31, 0.4);
      leg.arc = p > STANCE && pickup ? max(lift, leg.arc) : 0;
      const u = clamp((p - STANCE) / (1 - STANCE), 0, 1);
      const swing = (4 * u * (1 - u)) ** 2 * leg.arc * awake;
      const toe = row === 0 ? 0.047 * kick + 0.037 * pop + 0.028 * ready * (lean === sign ? 1 : 0)
        + 0.018 * hit + 0.023 * watch * (lean === -sign ? 1 : 0) : 0;
      const splay = ease(dead, 0.25 + 0.036 * (2 - row), 0.54 + 0.036 * (2 - row));
      const squash = 0.061 * walk * pulse(fract(p + 0.026), 0, 0.084, 0.22) + 0.13 * gulp + 0.20 * kick + 0.34 * splay;
      // One side folds under the tank while the opposite legs scrabble for purchase.
      const foldX = sign > 0 ? home - 0.056 : home - 0.029;
      const paw = sign < 0 ? pulse(dead, 0.4 + 0.053 * row, 0.58 + 0.053 * row, 0.79 + 0.053 * row) : 0;
      foot.position.set(px + 0.014 * sign * swing + (foldX - px) * splay,
        0.059 * k * swing + toe + 0.048 * paw, pz + (leg.z + (1 - row) * 0.025 - pz) * splay);
      foot.rotation.set((0.18 - 0.38 * air) * clamp(localForward * 3, -1, 1) * swing - 4.5 * toe,
        facing * (1 - splay) + sign * (1 - row) * 0.21 * splay, -sign * 0.08 * swing + 0.39 * paw);
      foot.scale.y = 1 - squash;
      hip.copy(leg.socket).applyMatrix4(body.matrix);
      joint.set(-sign * 0.012, 0.10 * k * foot.scale.y, -0.012).applyQuaternion(foot.quaternion).add(foot.position).sub(hip);
      const length = max(joint.length(), 0.001);
      thigh.position.copy(hip);
      // The cylinder is built upward but hangs downward. Flip its bind axis
      // first, keeping the swing away from the antipodal rotation singularity.
      thigh.quaternion.setFromUnitVectors(DOWN, joint.divideScalar(length)).multiply(INVERT_THIGH);
      thigh.scale.y = length / THIGH;
    }

    if (spill) {
      // As the centre of mass passes the outer tread, roll onto the glass.
      // The two contact heights meet at the instant the tank hits the floor.
      const rock = pulse(dead, 0.4, 0.625, 0.78);
      topple.setFromAxisAngle(ROLL_AXIS, 1.496 * spill + 0.19 * rock - 0.057 * after);
      const shift = -0.156 * spill;
      body.position.applyQuaternion(topple);
      body.position.x += shift;
      body.quaternion.premultiply(topple);
      const tank = plane.copy(shell.position).applyQuaternion(body.quaternion).add(body.position);
      let floor = radius - tank.y;
      for (let i = 0; i < legs.length; i++) {
        const { foot, thigh, side: sign, k } = legs[i];
        foot.position.applyQuaternion(topple);
        foot.position.x += shift;
        foot.quaternion.premultiply(topple);
        thigh.position.applyQuaternion(topple);
        thigh.position.x += shift;
        thigh.quaternion.premultiply(topple);
        // Project the track, the lower wheel bolts and the upper axle onto Y.
        foot.updateMatrix();
        const e = foot.matrix.elements;
        const edge = min(0, -0.042 * abs(e[1]) + 0.002 * e[5], 0.052 * sign * e[1] + 0.033 * e[5]);
        const tread = edge + 0.006 * e[9] - 0.051 * abs(e[9]);
        const hub = 0.068 * sign * e[1] + 0.094 * e[5] - 0.035 * e[9];
        floor = max(floor, 0.005 * sin(PI * spill) - foot.position.y - k * min(tread, hub));
      }
      body.position.y += floor;
      for (let i = 0; i < legs.length; i++) {
        legs[i].foot.position.y += floor;
        legs[i].thigh.position.y += floor;
      }
      // The spherical tank can roll without turning the liquid upside down.
      glass.quaternion.copy(body.quaternion).multiply(shell.quaternion).invert().multiply(orientation.invert());
    }
    return plant;
  };
}

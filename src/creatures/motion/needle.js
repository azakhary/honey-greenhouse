import { MathUtils, Quaternion } from 'three';

const { sin, cos, exp, PI } = Math;
const { clamp, lerp, smoothstep: ease } = MathUtils;

export function createNeedleMotion({
  body, head, lance, tail, sting, limbs, wings, uniforms, sleevePitch, limbPoses, wingPoses,
}) {
  const hover = body.position.y;
  const mountY = lance.position.y, mountZ = lance.position.z;
  const slideY = -sin(sleevePitch), slideZ = cos(sleevePitch);
  const axisY = mountY * slideZ - mountZ * slideY;
  const axialRoll = new Quaternion();
  const angles = [0, 0, 0, 0];
  const extension = new Float32Array(tail.length);
  let move = 0, surge = 0, drift = 0;
  let lastForward = 0, lastSide = 0, lastHit = 0, lastBeat = 0;

  return function update({
    time = 0, dt = 0, reset = false, phase = 0, speed = 0, forward = speed, side = 0, turn = 0,
    combo = 0, windup = 0, brace = 0, attack = 0, accent = 0, follow = 0, reach = 1,
    entrance = 0, hit = 0, sight = 0, stagger = 0, stun = 0, dead = 0,
  } = {}) {
    const snap = reset || dt === 0;
    const t = time + phase * 1.7;
    const hand = sin(phase + 1) < 0 ? -1 : 1;
    // The attack controller stops chase as soon as it locks the lane.
    // Keep the old bank for a moment while the hornet checks its flight.
    const coast = snap ? 1 : 1 - exp(-dt * 12);
    move += (clamp(speed / 2.15, 0, 1) - move) * coast;
    surge += (clamp(forward / 2.15, -1, 1) - surge) * coast;
    drift += (clamp(side / 1.4, -1, 1) - drift) * coast;
    const yawRate = clamp(turn / 5, -1, 1);
    const lag = snap ? 1 : 1 - exp(-dt * 7);
    lastForward += (surge - lastForward) * lag;
    lastSide += (drift - lastSide) * lag;
    lastHit += (hit - lastHit) * lag;
    const rebound = lastHit * (1 - hit);

    // The locked lane is always straight. Vary the approach above, to one
    // side, then underneath it. Hold the point level through the pass.
    const bank = combo === 1 ? 1 : combo === 2 ? -1 : 0;
    const low = combo === 2 ? 1 : 0;
    const drive = attack + (1 - attack) * follow;
    const brake = 4 * follow * attack * (1 - attack);
    const stream = drive * (1 - brake);
    const loaded = windup * windup;
    const close = clamp((.78 - reach) / .28, 0, 1) * drive;
    const charge = ease(windup + drive, 0, .92);
    const quiet = (1 - charge) * (1 - stun) * (1 - entrance);
    const flinch = hit * (1 - .76 * drive);
    const lift = 4 * entrance * (1 - entrance);

    // One wing stalls. The last kick pitches the nose up, then the folded
    // body turns onto its shell. Let the lower wing catch the short rebound.
    const kick = ease(dead, 0, .105) * (1 - ease(dead, .105, .39));
    const fold = ease(dead, .035, .37);
    const tumble = ease(dead, .045, .56);
    const drop = ease(dead, .13, .58);
    const bounce = ease(dead, .58, .67) * (1 - ease(dead, .67, .80));
    const rock = ease(dead, .54, .73);
    const alive = 1 - fold;

    // A quick side-to-side correction and a longer dwell over each point.
    // Pitch and bank lead the displacement; the visor stabilizes independently.
    const hoverPhase = 3.66 * t + .38 * sin(1.18 * t);
    const bob = sin(hoverPhase);
    const track = 1.88 * t + .62 * sin(1.14 * t);
    const scan = 2 * ease(sin(track), -.75, .75) - 1;
    const sway = (1 - .72 * move) * quiet;
    const lean = .24 * surge + .22 * (surge - lastForward);
    const roll = -.27 * drift - .21 * (drift - lastSide) - .28 * yawRate;
    const pitch = (.047 * sin(hoverPhase - 1.5) + lean) * quiet
      + .18 * brace - (.36 + .12 * low) * windup - sleevePitch * drive - .27 * brake
      - .24 * flinch + .18 * rebound + .25 * stun + .22 * entrance - .23 * lift;
    const yaw = (.13 * scan + .12 * yawRate) * quiet + .17 * bank * windup
      - .21 * bank * brake + hand * (.14 * flinch - .11 * rebound + .17 * stun * sin(4 * t));
    const bankAngle = roll * quiet + .095 * sin(track - .54) * sway
      - bank * (.49 * windup - .47 * brake) + hand * (.34 * flinch - .28 * rebound
      + stun * (.31 + .13 * cos(5 * t)) - .38 * entrance + .16 * lift);
    const height = hover + (.05 * bob + .013 * sin(7.1 * t) + .047 * move) * quiet
      - .072 * brace + (.22 - .25 * low) * windup + .136 * drive + .087 * brake
      + .071 * flinch - .057 * rebound - .113 * stun - .205 * entrance + .18 * lift;
    const retreat = .038 * cos(track * 1.61) * sway + .06 * brace - .217 * loaded
      - .18 * close - .078 * flinch + .052 * rebound - .10 * brake - .11 * entrance;
    body.position.set(
      (.084 * scan * sway + bank * (.15 * loaded - .12 * brake)) * alive + hand * .125 * tumble,
      lerp(height, .151, drop) + .094 * kick + .047 * bounce,
      retreat * alive - .11 * tumble
    );
    body.rotation.set(
      pitch * alive - .38 * kick + .059 * tumble - .12 * bounce,
      yaw * alive + hand * (.59 * tumble - .08 * rock),
      bankAngle * alive + hand * (2.78 * tumble - .18 * rock)
    );
    // Roll about the extended weapon, keeping the tip on the target line.
    // The second pass stays on its side, the rising third opens its wings.
    const twist = (-.46 * bank - .20 * low) * stream * alive;
    if (twist) {
      const s = sin(twist * .5), c = cos(twist * .5);
      body.quaternion.premultiply(axialRoll.set(0, 0, s, c));
      body.position.x += axisY * 2 * s * c;
      body.position.y += axisY * 2 * s * s;
    }
    head.rotation.set(
      (-.74 * pitch + .056 * sin(hoverPhase - .84) * quiet + .09 * windup
        + .31 * stun - .14 * flinch + .17 * rebound) * alive + .27 * fold,
      (.335 * sight + .31 * stagger + .29 * sin(track + .93) * sway + .17 * yawRate * quiet - .82 * yaw) * alive + hand * .22 * fold,
      (-.23 * stagger - .71 * bankAngle + .098 * sin(1.5 * t) * sway) * alive - .54 * twist - hand * .21 * fold
    );

    // Slide along the actual sleeve axis. With the chest pitched up by the
    // sleeve angle, the point reaches .78 m forward at the contact frame.
    const slide = (-.071 * loaded + .054 * drive + .025 * accent - .10 * close
      - .032 * brake - .021 * flinch) * alive - .067 * fold;
    lance.rotation.x = sleevePitch;
    lance.position.set(0, mountY + slideY * slide, mountZ + slideZ * slide);
    uniforms.hit.value = hit;
    uniforms.charge.value = charge * alive;
    const eyelid = 1 - exp(-((((t * .29) % 1 - .5) * 48) ** 2)) * quiet;
    uniforms.eye.value.set(
      alive * eyelid * (1 - .59 * windup - .25 * drive) * (1 - .75 * hit) * (1 - .68 * stun),
      alive * (1 + .38 * loaded + .42 * accent - .52 * stun)
    );

    // Stream the abdomen from its hinge out to the stinger. A common delayed
    // extension also lets each pair of legs catch up at a different time.
    const stretch = .48 * move * quiet + .64 * entrance + stream * (1 - .14 * low);
    // Keep the mean lag at 14 ms per joint across different render rates.
    const hinge = snap ? 1 : dt / (dt + .014);
    const coil = windup + .55 * brake + .5 * flinch - .25 * rebound;
    for (let j = 0; j < tail.length; ++j) {
      const prev = j ? extension[j - 1] : stretch;
      extension[j] += (prev - extension[j]) * hinge;
      const wave = sin(hoverPhase - .7 - j * .45) * quiet;
      const bend = j
        ? -.263 + .263 * extension[j] - .062 * coil + .024 * wave
        : 2.5 + .69 * extension[j] - .19 * coil + .085 * wave - .1 * stun;
      const trail = (.034 * sin(track - .57 * j) + .06 * yawRate) * quiet
        + .043 * bank * (windup - brake) - .062 * hand * flinch;
      tail[j].rotation.set(lerp(bend, j ? -.31 : 2.67 + .25 * bounce, fold),
        (j ? trail : 2.5 * trail) * alive, 0);
    }
    sting.rotation.x = -.14 + (.1 * sin(hoverPhase - 2.95) * quiet
      + .12 * extension[4] - .2 * loaded) * alive - .26 * fold;

    for (let row = 0; row < limbs.length; ++row) {
      const pose = limbPoses[row];
      const tuck = extension[3 - row] * (1 - .63 * windup);
      const curl = ease(dead, .06 + .04 * row, .4 + .04 * row);
      for (let i = 0; i < 2; ++i) {
        const s = i ? -1 : 1;
        const chain = limbs[row][i], upper = chain[0], fore = chain[1], claw = chain[2];
        const lagPhase = hoverPhase - .82 * row - .58 * i;
        const cock = windup * ((row ? .78 : .63) + .07 * s * bank) + .38 * brake + .34 * kick;
        for (let k = 0; k < 4; ++k) {
          const v = lerp(pose.rest[k], pose.tuck[k], tuck);
          angles[k] = lerp(lerp(v, pose.cock[k], cock), pose.curl[k], curl);
        }
        const flutter = quiet * alive;
        upper.rotation.set(angles[0] + .105 * sin(lagPhase) * flutter + .18 * flinch * alive,
          0, s * (angles[1] + (row * .14 * tuck + .26 * brake + .15 * flinch) * alive));
        // Keep the inner claws outside the helmet when raised, and above
        // the sides of the first abdominal ring when swept underneath.
        const splay = row === 0 ? .39 * windup * alive + .44 * curl : 0;
        fore.rotation.set(angles[2] + .14 * sin(lagPhase - .67) * flutter,
          0, s * (splay + .32 * tuck * alive));
        claw.rotation.x = angles[3] + .17 * sin(lagPhase - 1.22) * flutter - .31 * bounce;
        claw.rotation.z = row < 2 ? s * .17 * sin(track + row + i) * flutter : 0;
      }
    }

    // At the 20 fps idle cap a full beat still gets about four samples.
    // The existing three translucent trails supply the faster buzz.
    const beat = 2 * PI * 4.82 * time + phase + .5 * bob + .32 * sin(6.4 * t);
    const buzz = alive * (1 - .73 * stun) * (1 - .8 * stream) * (1 - .68 * entrance);
    uniforms.buzz.value = buzz;
    for (let k = 0; k < wings.length; ++k) {
      const wing = wingPoses[k];
      const tuck = (stream * (1 - .55 * low) + entrance) * (k ? .88 : 1);
      const dihedral = lerp(wing.roll, wing.dash[0], tuck)
        + (.24 * windup - .32 * brake - .25 * stun + .16 * flinch + .25 * low * stream) * (k ? .57 : 1);
      const sweep = lerp(wing.sweep, wing.dash[1], tuck) - .19 * windup - .51 * brake;
      const feather = lerp(wing.feather + .24 * tuck + .34 * move * quiet
        + .22 * windup + .14 * low * stream - .17 * brake, .21, fold);
      for (let i = 0; i < 2; ++i) {
        const s = i ? -1 : 1;
        const lower = s !== hand;
        const trail = wings[k][i];
        const open = ease(dead, .38, .64) * (lower ? 1 : .49);
        const spread = lerp(sweep - s * roll * .24 * quiet, 1.32 - .51 * open + .15 * k, fold);
        const tilt = lerp(dihedral - s * bankAngle * .2, -.12 - .23 * open + .10 * bounce, fold);
        for (let g = 0; g < trail.length; ++g) {
          const p = beat - .57 * g - .61 * k;
          const flap = sin(p) * buzz, feathering = cos(p) * buzz;
          trail[g].rotation.set(feather + .24 * feathering, s * (spread + .071 * feathering),
            s * (tilt + (k ? .125 : .182) * flap));
        }
      }
    }
    // One passing hum every four downstrokes, never a continuous drone.
    const cycle = Math.floor(beat / (8 * PI));
    const sound = !snap && cycle !== lastBeat;
    lastBeat = cycle;
    return sound ? buzz * move * quiet : 0;
  };
}

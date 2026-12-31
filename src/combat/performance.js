import { MathUtils } from 'three'

const {smoothstep: ease} = MathUtils

// The strike clock is measured relative to the instant damage is tested.
// Release and settle have independent durations. The tip can arrive on the
// beat while the mass behind it continues through the pose.
export function sampleAction(state, age) {
  const {lead, release, recover} = state
  const t = age + lead
  const load = lead - release
  const through = Math.min(.115, recover * .26)
  state.action = t >= 0 && age <= recover
  state.impactAge = age
  state.brace = ease(t, 0, load * .21) * (1 - ease(t, load * .21, load * .66))
  state.windup = ease(t, load * .085, load * .84) * (1 - ease(age, -release, -.015))
  state.attack = ease(age, -release, 0) * (1 - ease(age, .05, recover))
  state.accent = ease(age, -release * .42, 0) * (1 - ease(age, .012, .165))
  state.follow = ease(age, 0, through) * (1 - ease(age, through, recover))
  return state
}

export function createPerformance(phase) {
  return {
    time:0, dt:0, phase, reset:true, entrance:0, dead:0, hit:0, stun:0, rage:0,
    speed:0, support:0, open:0, forward:0, side:0, turn:0, stepX:0, stepZ:0, stepYaw:0,
    sight:0, sightRate:0, stagger:0, staggerRate:0,
    speedRate:0, forwardRate:0, sideRate:0, turnRate:0,
    challenge:-1, winded:0, regroup:0, previous:-1, carry:0, combo:0, action:false, lead:1, release:.2, recover:.5, impactAge:10, reach:0,
    windup:0, attack:0, accent:0, brace:0, follow:0, lunge:0,
  }
}

// Changing species or rejoining the field gives the new occupant its own
// inertial history. Never interpret an offscreen reposition as a huge step.
export function resetPerformance(b) {
  Object.assign(b.state, createPerformance(b.phase))
  b.velocity.set(0, 0, 0)
  b.impulse.set(0, 0, 0)
  b.stunAt = b.hurt = b.airborneAt = -Infinity
  b.reaction = b.tracking = b.hitSide = 0
  b.weight = 1
  b.cancelled = b.swing = null
  b.yawSpeed = 0
  b.plantUntil = b.challengeAt = b.restAt = b.contactAt = -Infinity
  b.challengeQueued = false
  b.resetPose = true
}

// End the damage test immediately. The arm still has momentum. Let its clock
// coast to a stop while the stun or defeat pose takes the weight.
export function interrupt(b, time) {
  const swing = b.swing
  if (!swing) return
  const duration = b.boss ? .31 : .218
  const travel = swing.speed || 0
  b.cancelled = {
    time, duration, age:time-swing.end, lunge:b.state.lunge,
    dx:Math.sin(swing.aim)*travel, dz:Math.cos(swing.aim)*travel, previous:0,
  }
  b.swing = null
}

function coast(b, time) {
  const cut = b.cancelled
  const s = b.state
  const elapsed = Math.max(0, time - cut.time)
  const duration = cut.duration
  const drag = .57 * duration
  const skip = drag * (1 - Math.max(0, 1 - elapsed / drag) ** 3) / 3
  const k = 1 - ease(elapsed, 0, duration)
  sampleAction(s, cut.age + skip)
  s.windup *= k
  s.attack *= k
  s.brace *= k
  s.accent *= k
  s.follow *= k
  s.lunge = cut.lunge * k
  // Already airborne when hit? Carry the centre of mass along the old line.
  b.pos.x += cut.dx * (skip - cut.previous)
  b.pos.z += cut.dz * (skip - cut.previous)
  cut.previous = skip
  if (!k) {
    s.action = false
    s.impactAge = 10
    b.cancelled = null
  }
}

// Critical damping, solved over dt. A planted foot reads the exact step
// below. A trailing wing or long neck follows the change in velocity.
function easeMotion(s, value, rate, target, hz, dt) {
  if (s.reset) {
    s[value] = target
    s[rate] = 0
    return
  }
  const x = s[value] - target
  const v = s[rate]
  const d = (v + hz * x) * dt
  const decay = Math.exp(-hz * dt)
  s[value] = target + (x + d) * decay
  s[rate] = (v - hz * d) * decay
}

export function react(b, time, crit=false, impulse, id) {
  b.reaction = b.state.hit
  // White-out on every droplet of a multi-hit skill hid the acting. Heavy
  // armor barely flinches, with a clear accent reserved for a critical blow.
  const strength = b.boss ? (crit ? .48 : .26) : (crit ? .67 : .45)
  b.weight = Math.max(strength, b.reaction, !b.hp ? .55 : 0)
  // A wheel glances across the cheek. A straight jet recoils along
  // its heading. Apply this only to the head and soft secondary parts.
  const yaw = b.root.rotation.y
  const across = impulse ? impulse.x*Math.cos(yaw) - impulse.z*Math.sin(yaw) : 0
  b.hitSide = id===1 ? -.94 : id===7 ? .89 : across
  b.hurt = time
}

export function perform(b, time, dt) {
  const s = b.state
  const yaw = b.root.rotation.y
  const sin = Math.sin(yaw), cos = Math.cos(yaw)
  const vx = b.velocity.x, vz = b.velocity.z
  const elapsed = time - b.hurt
  const born = time - b.born
  const dying = time - b.deadAt

  s.support = 0
  s.time = time
  s.dt = dt
  s.reset = b.resetPose
  if (b.cancelled) coast(b, time)
  const response = b.boss ? 24 : 39
  easeMotion(s, 'speed', 'speedRate', Math.hypot(vx, vz), response, dt)
  easeMotion(s, 'forward', 'forwardRate', vx * sin + vz * cos, response, dt)
  easeMotion(s, 'side', 'sideRate', vx * cos - vz * sin, response, dt)
  if (s.reset) {
    s.stepX = s.stepZ = s.stepYaw = s.turn = 0
  } else {
    const dx = b.pos.x - b.prevX, dz = b.pos.z - b.prevZ
    s.stepX = dx * cos - dz * sin
    s.stepZ = dx * sin + dz * cos
    s.stepYaw = yaw - b.prevYaw
    if (dt > 0) easeMotion(s, 'turn', 'turnRate', s.stepYaw / dt, 27, dt)
  }
  b.prevX = b.pos.x
  b.prevZ = b.pos.z
  b.prevYaw = yaw
  const lift = ease(elapsed, 0, .038)
  s.hit = (b.reaction + (b.weight - b.reaction) * lift) * (1 - ease(elapsed, .042, .185))
  s.dead = ease(dying, 0, b.boss ? 1.1 : .58)
  s.entrance = b.born < 0 ? 0 : 1 - ease(born, 0, b.boss ? 1.25 : .55)
  s.stun = ease(time - b.stunAt, 0, .12) * (1 - ease(time - b.stunnedUntil, -.18, 0)) * (1 - s.dead)
  // A dodging target can draw the eyes away from a missed strike. Hold
  // the line through release, then look back before turning the body.
  const track = (1-s.stun)*(1-s.dead)*(1-s.entrance)
  const gaze = b.tracking*track*(1-.54*s.windup)*(1-.86*s.attack)
  easeMotion(s, 'sight', 'sightRate', gaze, b.boss ? 15 : 22, dt)
  easeMotion(s, 'stagger', 'staggerRate', s.hit*b.hitSide*(1-s.dead), b.boss ? 29 : 41, dt)
  const signal = time - b.challengeAt
  s.challenge = b.hp > 0 && signal >= 0 && signal < 1.32 ? signal : -1
  // Carry the finishing hand across the gap between linked strikes. Start
  // on a real contact, so a cancelled swing can never cue the next pose.
  // If the target escapes, allow the same guard to settle on its own.
  const past = time - b.contactAt
  const signalPull = b.challengeAt > b.contactAt ? 1 - ease(signal, 0, .265) : 1
  const linking = ease(past, .071, .34) * (1 - ease(past, .448, .824))
  s.carry = linking * signalPull * (1 - ease(s.dead, 0, .22)) * (1 - s.stun)
  // The vulnerability window already exists in the damage model. Give
  // it a visible breath with time to push off again before the next tell.
  const rest = time - b.restAt
  const regain = b.exposedUntil - b.restAt
  const yieldToSignal = b.challengeAt > b.restAt ? 1 - ease(signal, 0, .32) : 1
  const weight = (1 - ease(s.dead, 0, .155)) * yieldToSignal
  s.winded = ease(rest, .272, .893) * (1 - ease(rest, 1.12, 1.702)) * weight
  s.regroup = ease(rest, 1.08, 1.632) * (1 - ease(rest, 1.65, Math.min(2.22,regain))) * weight
  const angry = b.boss && b.hp < .5 * b.maxHp && b.hp > 0
  s.rage += ((angry ? 1 : 0) - s.rage) * (1 - Math.exp(-dt * 3.8))
}

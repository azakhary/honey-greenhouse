import { MathUtils } from 'three';

const { sin, cos, min, max } = Math;
const { clamp, lerp, smoothstep: ease } = MathUtils;
const crest = (t, a, b, c) => ease(t, a, b) * (1 - ease(t, b, c));
const mirror = (bone, s, x, y, z) => bone.rotation.set(x, s * y, s * z);

// Shoulder, elbow, wrist. The rig applies each (x, y, z) in YXZ order.
// The upper claws direct the spell and the lower hands tend the lantern.
const rest =   [-.09, -.08, .16,  -.17, -.07, .03,   .17,  .04, -.15];
const veil =   [-.56, -.47, .22, -1.32, -.57,-.24,  -.33, -.10,  .16];
const spread = [-.25, -.22, .88,  -.05,  .15, .41,   .25,  .07, -.18];
const crown =  [-.14, -.54,1.02,  -.34, -.44,1.27,  -.31, -.22,  .34];
const press =  [-.34, -.22, .04,   .04,  .02,-.03,   .24,  .02,  .14];
const aim =    [-1.16,-.44,-.21,  -.18, -.03, .01,   .16, -.11, -.14];
const draw =   [-.45, -.59, .36, -1.15, -.42,-.23,   .10, -.14, -.08];
const lifted = [-.10, -.41, .97,  -.65, -.33, .65,  -.43, -.24,  .34];
const swept =  [-.08, -.19, .39,  -.02,  .10, .29,   .16,  .12, -.37];
const low =    [-.11, -.12, .15,  -.12, -.08, .22,   .18,  .00, -.22];
const clasp =  [-.46, -.21,-.14,  -.61, -.19,-.12,   .21, -.19, -.23];
const part =   [-.15, -.15, .36,  -.04, -.10, .59,   .18,  .07,  .08];
const high =   [-.51, -.35, .29,  -.92, -.09,-.28,   .20,  .00, -.27];
const offer =  [-.42, -.40, .27,  -.38, -.15, .27,   .15, -.10, -.23];
const cradle = [-.46, -.30, .03,  -.15, -.19,-.74,   .12,  .12, -.16];
const tend =   [-.43, -.29,-.04,  -.68, -.11,-.16,   .20, -.06, -.14];
const arch =   [-.20, -.32,1.19,  -.09,  .05,1.12,  -.62,  .02,  .16];
const calls = [
  // Great pair drawn, cast, then lower pair drawn, cast. +X hand first.
  [[veil, veil],   [spread, spread], [clasp, clasp], [part, part]],
  [[crown, crown], [press, press],   [offer, offer], [high, high]],
  [[draw, lifted], [aim, aim],       [clasp, high],  [part, part]],
  [[lifted, draw], [swept, lifted],  [part, clasp],  [offer, part]],
];

// Change the timing along each chain. The initiating hand moves first,
// fingers curl through the release and uncurl on the other side of contact.
function arms(chain, s, base, from, to, load, strike, delay, sway, fold, recoil, fall, cup, open, bridge, carry) {
  const closed = base === rest ? veil : clasp, spreadOut = base === rest ? spread : part;
  for (let j = 0; j < 3; ++j) {
    const k = 3 * j, lag = delay + j * .16;
    const w = load * (1 - lag * (1 - load)), a = strike * (1 - lag * (1 - strike));
    const free = (1 - w - a) * (1 - cup - open), trail = j === 2 ? fold : j === 1 ? -.35 * fold : 0;
    const c = cup * (1 - w - a), o = open * (1 - w - a);
    // The leading wrist trails the shoulder through each change of guard.
    const next = free * carry * (1 - .21 * j * (1 - carry));
    const ax = base[k] * (free - next) + bridge[k] * next + from[k] * w + to[k] * a + closed[k] * c + spreadOut[k] * o;
    const ay = base[k + 1] * (free - next) + bridge[k + 1] * next + from[k + 1] * w + to[k + 1] * a + closed[k + 1] * c + spreadOut[k + 1] * o;
    const az = base[k + 2] * (free - next) + bridge[k + 2] * next + from[k + 2] * w + to[k + 2] * a + closed[k + 2] * c + spreadOut[k + 2] * o;
    mirror(chain[j], s, ax + (j === 1 ? -sway : sway) + trail + recoil,
      ay - .06 * fall, az + sway * .65 - .09 * fall);
  }
}

function blendRotation(bone, amount, x, y, z) {
  const r = bone.rotation;
  r.set(lerp(r.x, x, amount), lerp(r.y, y, amount), lerp(r.z, z, amount));
}

function unfurl(chain, side, amount, from, to, peel, wrist) {
  for (let j = 0; j < 3; ++j) {
    const k = 3 * j, u = peel * (1 - .34 * j * (1 - peel));
    blendRotation(chain[j], amount, lerp(from[k], to[k], u) + (j === 2 ? wrist : 0),
      side * lerp(from[k + 1], to[k + 1], u), side * lerp(from[k + 2], to[k + 2], u));
  }
}

export function createVesperMotion(bone, two, shared) {
  const body = bone('body'), hips = bone('hips'), chest = bone('chest'), head = bone('head');
  const abdomen = bone('abdomen'), petalF = bone('petalF'), petalB = bone('petalB');
  const y = body.position.y;
  const pair = Object.fromEntries(['petalS', 'antenna', 'pauldron', 'thigh', 'shin', 'foot', 'wing', 'hind', 'sash']
    .map(name => [name, two(name)]));
  const great = [0, 1].map(i => [bone('arm' + i), bone('fore' + i), bone('hand' + i)]);
  const fine = [0, 1].map(i => [bone('armB' + i), bone('foreB' + i), bone('handB' + i)]);
  let beat = 0, fresh = true, lastStroke = 0;
  let bank = 0, rush = 0, shock = 0;
  let held = -1, interrupted = 0;

  // The half-health salute. She bows into a low folded mantle, lifts the
  // lantern between her hands, then crowns it with the two great claws.
  // Keep the wingbeat clock running under the pose for the return to flight.
  function salute(age, weight, hit) {
    const rise = ease(age, .31, .68), look = ease(age, .39, .61);
    const reveal = ease(age, .49, .675), silk = crest(age, .53, .84, 1.24);
    const breatheOut = ease(age, .75, 1.23);
    const amount = weight * ease(age, 0, .31) * (1 - ease(age, .84, 1.32));
    const mantle = weight * ease(age, .055, .33) * (1 - ease(age, .78, 1.28));
    const light = weight * ease(age, .01, .26) * (1 - ease(age, .84, 1.19));
    const turn = -.145 + .315 * rise - .16 * breatheOut;
    body.position.x = lerp(body.position.x, -.042 + .067 * rise, amount);
    body.position.y = lerp(body.position.y, y - .13 + .27 * rise - .108 * breatheOut, amount);
    body.position.z = lerp(body.position.z, .045 * look, amount);
    blendRotation(body, amount, .075 - .116 * rise, turn, .047 - .079 * rise);
    blendRotation(chest, amount, .073 - .131 * look, .38 * turn, -.032 + .053 * look);
    blendRotation(head, amount, .28 - .42 * look + .166 * breatheOut + .1 * hit, -1.1 * turn, -.064 + .12 * look);
    blendRotation(hips, amount, -.038 + .077 * silk, -.68 * turn, -.03 + .067 * rise);
    blendRotation(abdomen, amount, -.083 - .19 * reveal + .26 * breatheOut, 0, .029 * turn);
    petalF.rotation.x = lerp(petalF.rotation.x, -.018 - .78 * reveal, light);
    petalB.rotation.x = lerp(petalB.rotation.x, .023 + .52 * reveal, light);
    shared.uGlow.value = lerp(shared.uGlow.value, .51 + 1.08 * reveal - .48 * breatheOut, light);
    shared.uTrail.value = lerp(shared.uTrail.value, .23 + .53 * silk, amount);
    const curl = shared.uCurl.value;
    curl.x = lerp(curl.x, -.084 + .17 * crest(age, .39, .61, .78) - .1 * silk, mantle);
    curl.y = lerp(curl.y, -.018 + .112 * crest(age, .48, .66, .82) - .073 * silk, mantle);

    for (let i = 0; i < 2; ++i) {
      const s = 1 - 2 * i, lag = .031 * i;
      // One shoulder initiates. The lantern is bare at .675. The rear pair,
      // small hands and silk play through that pose instead of striking it.
      const fore = ease(age, .438 + lag, .66 + lag), hind = ease(age, .51 + lag, .735 + lag);
      const raise = ease(age, .37 + lag, .655 + lag), palms = ease(age, .49 + lag, .762 + lag);
      const flick = crest(age, .56 + lag, .723 + lag, .96 + lag);
      blendRotation(pair.wing[i], mantle, -.064 - .193 * fore,
        s * (1.086 - .99 * fore + .109 * silk), s * (-.48 + .696 * fore + .135 * silk));
      blendRotation(pair.hind[i], mantle, .245 - .041 * hind,
        s * (1.22 - .85 * hind + .1 * silk), s * (-.416 + .113 * hind + .083 * breatheOut));
      blendRotation(pair.antenna[i], amount, .175 - .37 * look + .27 * flick, 0, s * (.084 - .33 * reveal));
      blendRotation(pair.pauldron[i], amount, -.034, -.042 * s, s * (.027 + .34 * raise));
      unfurl(great[i], s, amount, cradle, arch, raise, .37 * flick - .11 * silk);
      unfurl(fine[i], s, amount, tend, part, palms, -.24 * flick + .26 * silk);
      pair.petalS[i].rotation.z = lerp(pair.petalS[i].rotation.z, s * (.019 + .55 * palms), light);
      blendRotation(pair.thigh[i], amount, .158 - .34 * palms, 0, s * (.18 + .34 * reveal));
      blendRotation(pair.shin[i], amount, .18 + .24 * silk, 0, s * (-.16 + .067 * silk));
      blendRotation(pair.foot[i], amount, .15 - .39 * palms + .21 * silk, .064 * s, 0);
      blendRotation(pair.sash[i], amount, .05 - .124 * silk, s * (.043 - .11 * silk),
        s * (-.056 + .32 * crest(age, .51 + lag, .82 + lag, 1.24)));
    }
  }

  function update({ time = 0, dt = 0, reset = false, phase = 0, speed = 0, forward = speed, side = 0, turn = 0,
    hit = 0, sight = 0, stagger = 0, dead = 0, rage = 0, entrance = 0, windup = 0, attack = 0, combo = 0, challenge = -1, winded = 0, regroup = 0,
    brace = 0, follow = 0, accent = 0, previous = -1, carry = 0, reach = 2.7, impactAge = -1, release = .2 } = {}) {
    const t = time + phase;
    const move = min(1, speed / 2.15);
    // The centre moves first. Let the long sails carry through a turn or
    // shell hit instead of amplifying a one-frame change at their tips.
    const snap = fresh || reset || dt <= 0;
    const inertia = snap ? 1 : 1 - Math.exp(-dt * 16);
    bank = lerp(bank, clamp(side * .43 + turn * .13, -1, 1), inertia);
    rush = lerp(rush, clamp(forward / 2.2, -.6, 1), inertia);
    shock = lerp(shock, hit, snap ? 1 : 1 - Math.exp(-dt * 28));
    // Speed changes the rate, never the phase. A short power stroke and a
    // longer upstroke leave time for the glass tips to bend and catch up.
    const rate = 4.4 + 2.3 * move + 1.34 * rage;
    // Carry the last part of the gesture into a lethal interruption.
    if (snap || challenge >= 0) {
      held = challenge;
      interrupted = 0;
    } else if (held >= 0) {
      interrupted += dt;
      if (held + dt >= 1.32 || interrupted >= .26) held = -1;
    }
    if (snap) beat = time * rate + phase;
    else beat += dt * rate;
    fresh = false;
    const wingTime = beat + .22 * sin(beat - .6) + .21 * sin(.93 * t);
    const down = sin(wingTime), after = sin(wingTime - .74), billow = sin(wingTime - 1.43);
    const breath = sin(1.94 * t + .27 * cos(t)), sway = sin(1.32 * t), drift = cos(1.32 * t);

    // Unfurl the hind pair first, pull up on the first stroke, then hover.
    const alive = 1 - ease(dead, 0, .35);
    const bud = ease(entrance, .35, .83) * alive, burst = crest(entrance, .115, .37, .83) * alive;
    const rise = crest(entrance, 0, .22, .67) * alive;
    // A last attempt to stay aloft. One wing fails before the other. The
    // lantern swings behind her knees as the crown pitches into the floor.
    const gasp = crest(dead, 0, .155, .39), spent = ease(dead, .17, .44);
    const fall = ease(dead, .255, .645), buckle = crest(dead, .47, .635, .8);
    const bow = ease(dead, .31, .76);
    // She catches her weight on the two forearms, one just before the
    // other. The long tips take a final beat to stop after contact.
    const settle = .006 * ease(dead, .56, .65) + .019 * ease(dead, .69, .825);

    const w = windup * alive, a = attack * alive, f = follow * alive, flash = accent * alive;
    const prep = brace * alive, quiet = alive * (1 - bud) * (1 - .93 * burst);
    // The eclipse exhausts a full stroke. Lose altitude and draw the
    // upper sails together before the next downbeat carries her up.
    const sink = winded * (1 - .36 * move);
    const liftOff = regroup * (1 - .28 * move);
    const hover = quiet * max(0, 1 - w - a) * (1 - .74 * sink), resistance = 1 - .7 * (w + a);
    const flinch = shock * resistance * alive * (held >= 0 && interrupted > 0 ? .19 : 1), heat = rage * quiet;
    // Ring opens outwards. Pulse pins the centre. The lance is a pendulum
    // thrust on the locked attack axis. The final fan crosses the entire torso.
    const gather = combo === 0 ? w : 0, ring = combo === 0 ? a : 0;
    const vault = combo === 1 ? w : 0, pulse = combo === 1 ? a : 0;
    const drawBack = combo === 2 ? w : 0, lance = combo === 2 ? a : 0;
    const coil = combo === 3 ? w : 0, fan = combo === 3 ? a : 0, fanTail = combo === 3 ? f : 0;
    // Sweep the glass back just ahead of the short forward stab. The sting
    // still peaks at contact even when the enrage shortens the preparation.
    const tuck = drawBack * ease(impactAge, -release - .095, -release + .095);
    // At full extension the lantern pivot sits 3 cm ahead of the waist
    // and the sting measures 1.55 m. Fly only the remaining distance to
    // the locked target. The wings pull first, then brake as the tip recoils.
    const aimAngle = .88 + .28 * ease(reach, 1.6, 4.1);
    const sting = .034 + 1.55 * sin(aimAngle) - .01 * cos(aimAngle);
    const travel = max(.15, min(reach, 2.78) - sting);
    const dart = travel * (lance + .65 * tuck + .04 * lance * f);
    const sweep = fan - coil, twist = .16 * (gather - ring) - .31 * drawBack - .68 * coil + .30 * fan;
    const pitch = (.16 * rush + .035 * breath) * hover - .09 * prep - .12 * gather + .045 * ring
      - .17 * vault + .16 * pulse + .19 * drawBack - .24 * lance + .13 * fan + .08 * f;
    const tilt = (.057 * drift - .17 * bank) * hover + .085 * drawBack + .2 * coil - .11 * fan;
    body.position.set(.074 * sway * hover + .065 * sweep + .17 * fall,
      y - .327 * sink + .135 * liftOff + (.103 * after + .047 * drift + .058 * move) * hover - .081 * prep
        + .23 * gather + .025 * ring + .32 * vault - .40 * pulse - .095 * drawBack + (.067 * f - .077) * lance
        + .16 * coil - .08 * fan + .045 * flinch - .22 * bud + .26 * rise + .19 * gasp - 1.36 * fall - .045 * buckle - settle,
      (.07 * drift - .045 * move) * hover - .04 * w + dart + .075 * fan - .069 * flinch + .18 * fall);
    body.rotation.set(pitch + .124 * sink - .063 * liftOff + .14 * bud - .09 * rise - .085 * flinch - .24 * gasp + .63 * fall,
      .57 * twist + .065 * sway * hover - .25 * bud + .19 * rise + .24 * fall,
      tilt - .055 * flinch + .12 * gasp - .24 * fall);
    chest.rotation.set(.035 * breath * hover + .05 * heat - .13 * w + .11 * ring + .17 * pulse
      + .19 * lance + .065 * f + .15 * bud - .13 * burst - .09 * gasp + .45 * bow + .14 * buckle,
      .43 * twist + .045 * drift * hover + .068 * flinch + .09 * f, .037 * sweep - .1 * bow);
    // Keep the mask on the target while the shoulders turn underneath it.
    head.rotation.set(.065 + .11 * sink - .056 * liftOff + (.044 * sin(1.9 * t - .6) - .105 * rush) * hover + .10 * w
      - .14 * pulse + .21 * lance - .08 * flash + .17 * flinch + .28 * bud - .23 * gasp + .43 * bow,
      .433 * sight + .29 * stagger - .76 * twist + (.124 * sin(.89 * t) + .17 * bank) * hover - .13 * flinch - .18 * bow,
      -.225 * stagger + .069 * sin(1.48 * t) * hover - .56 * tilt + .1 * prep + .16 * bow);
    hips.rotation.set(.046 * after * hover + .115 * w - .12 * pulse - .15 * lance + .21 * fall,
      -.43 * twist - .075 * drift * hover, -.52 * tilt + .18 * fall);

    const open = .73 * a + .22 * f + .52 * burst + .43 * gasp;
    abdomen.rotation.set((.058 + .089 * billow + .19 * rush) * hover + .12 * prep + .15 * gather
      + .14 * vault + .095 * drawBack - .06 * pulse - (aimAngle - .39) * lance - .06 * ring
      - .13 * fan + .12 * f + .14 * bud + .39 * fall,
      -.14 * twist, (.06 * sin(1.32 * t - .83) - .077 * bank) * hover - .067 * sweep + .035 * flinch);
    abdomen.scale.setScalar(1 + .016 * breath * hover - .025 * w + .027 * a - .025 * spent);
    const crack = .034 + .025 * breath * hover - .028 * w + .032 * heat;
    petalF.rotation.x = -crack - .91 * open;
    petalB.rotation.x = crack + .57 * open;

    shared.uTime.value = t;
    shared.hit.value = hit;
    shared.uGlow.value = (.47 + .10 * breath + .22 * heat + .53 * w + .91 * a + .46 * flash + .71 * burst + .42 * gasp)
      * (1 - .94 * spent);
    shared.uTrail.value = .19 + .54 * move * hover + .19 * w + .41 * a + .22 * f + .28 * bud + .42 * burst + .24 * fall + .14 * tuck + .08 * lance;
    shared.uCurl.value.set(.024 - .125 * billow * hover + .846 * gather + .09 * vault + .056 * pulse + .16 * drawBack - .25 * tuck
      + .13 * coil - .12 * ring - .16 * lance - .11 * fan + .115 * f - .055 * bud - .11 * burst + .24 * fall,
      .047 - .14 * sin(wingTime - 1.85) * hover + .713 * gather + .08 * vault + .22 * drawBack - .19 * tuck
      + .19 * coil - .15 * ring - .21 * lance - .12 * fan + .14 * f - .042 * bud - .105 * rise + .26 * fall);

    // Her hands part as the cocoon opens. On the last failing beat
    // they manage only half the same gesture.
    const opening = burst + .47 * gasp, cup = bud * (1 - burst);
    // The outside ring leaves the arms aloft. Draw them in on the inner
    // pulse, then pass the lead to the other claw before the final sweep.
    const cue = calls[combo], next = calls[(previous + 1) % calls.length];
    const prepare = previous >= 0 && previous < 3 ? carry : 0;
    for (let i = 0; i < 2; ++i) {
      const s = 1 - 2 * i, own = sin(t * 1.71 + i * 2.25), slow = sin(t * 1.37 + i * 2.45);
      const wingDrop = ease(dead, .18 + i * .105, .57 + i * .105);
      const flutter = crest(dead, .613 + i * .089, .728 + i * .089, .938 + i * .052);
      const openHind = ease(entrance, .55 + i * .05, .94) * alive;
      // A large elliptical stroke. Keep the lower membranes behind the
      // leading edges, with extra drag on the outside of a turn.
      const catchAir = (.302 + .072 * move + .043 * heat) * hover;
      const fold = .41 + (-.135 + .045 * move + s * .078 * bank) * hover - down * catchAir;
      const lift = .55 - .19 * after * hover - .032 * s * bank * hover;
      const wingYaw = fold + (.146 + .031 * s) * sink - .178 * liftOff + .23 * a - .47 * ring - .13 * pulse + .51 * lance + .48 * tuck - .43 * fan - .105 * fanTail
        - .30 * gather + .18 * vault + .12 * drawBack + .35 * coil + s * (.28 * coil - .09 * fan)
        - .14 * prep + .121 * f + .07 * flinch + .75 * bud - .35 * burst - .22 * gasp;
      const wingRaise = lift - .471 * sink + .112 * liftOff - .08 * gather + .075 * vault - .34 * ring + .188 * pulse - .22 * lance
        + .14 * s * drawBack - (.18 + .09 * s) * tuck + s * (.27 * fan - .39 * coil) - .19 * fan
        - .20 * coil - .055 * f - .09 * fanTail + .15 * bud - .16 * burst + .25 * gasp;
      mirror(pair.wing[i], s, -.22 - .291 * sink + (.095 * billow - .094 * move) * hover + .07 * gather - .11 * a - .066 * pulse
        - .09 * tuck - .07 * fan - .14 * fanTail + .16 * bud - .1 * gasp - (.46 - i * .13) * wingDrop,
        lerp(wingYaw, .32 + .1 * s, wingDrop), lerp(wingRaise, -.40 + .16 * s, wingDrop) + .06 * buckle + .084 * flutter);
      const hindYaw = .55 + .188 * sink - .087 * liftOff - .28 * after * hover + (-.13 + .05 * move + s * .077 * bank) * hover
        - .04 * gather + .22 * vault + .19 * drawBack + .18 * coil + s * .13 * (coil - fan)
        - .25 * ring + .07 * pulse + .43 * lance + .42 * tuck - .17 * fan + .095 * f + .63 * openHind - .23 * burst;
      // Fold the lower panes away from the opened lantern on tight turns.
      const hindRaise = -.24 - .164 * sink + .096 * liftOff - .116 * billow * hover + .12 * gather + .14 * vault + .11 * drawBack
        - .11 * ring + .22 * pulse + .21 * lance - .075 * fan + .16 * s * sweep - .042 * f + .19 * openHind;
      // The leading edge can catch a hind wing on a fast backstroke.
      // Leave hinge clearance with a rounded limit instead of a hard stop.
      const sweepBack = lerp(hindYaw, .65 + .055 * i, wingDrop);
      const gap = s * pair.wing[i].rotation.y + .115 - sweepBack;
      mirror(pair.hind[i], s, .101 + .033 * after * hover - (.765 - .035 * i) * wingDrop,
        sweepBack + .5 * (gap + Math.sqrt(gap * gap + .0049)), lerp(hindRaise, -.715 + .129 * s, wingDrop) + .112 * flutter);

      mirror(pair.antenna[i], s, (.10 * own - .17 * rush) * hover - .17 * w + .29 * a - .24 * f
        + .18 * flinch + .17 * bud + .37 * bow, .055 * slow * hover, -.079 * own * hover - .15 * w + .11 * flash - .2 * bow);
      pair.petalS[i].rotation.z = s * (crack + .69 * open + .061 * s * f);

      const drag = .075 * sin(t * 1.71 + i * 2.25 - .75) * hover + .17 * prep - .19 * flash + .24 * f;
      const delay = i ? .23 : -.10;
      const support = i ? .17 * fall : .50 * fall + .084 * buckle;
      arms(great[i], s, rest, cue[0][i], cue[1][i], w - .34 * tuck, a + .34 * tuck, delay, .087 * own * hover, drag,
        -.11 * prep - .08 * flinch + .11 * gasp - support, fall, cup, opening, next[0][i], (.6 - i * .075) * prepare);
      arms(fine[i], s, low, cue[2][i], cue[3][i], w, a, .34 - delay, .076 * slow * hover,
        .11 * slow * hover + .66 * drag, -.055 * move * hover - .05 * prep - .04 * flinch - .09 * gasp - .84 * support, fall, cup, opening, next[2][i], (.325 + i * .1) * prepare);
      const shoulder = great[i][0].rotation;
      mirror(pair.pauldron[i], s, .13 * shoulder.x, .14 * shoulder.y, .31 * s * shoulder.z + .024 * breath * hover);

      // The knees clear the opening side plates. Weight travels from knee to
      // heel and only then to each gold talon and trailing ribbon.
      const knee = .065 * slow * hover + .33 * rush * hover + .19 * bud - .31 * vault
        - .11 * gather - .1 * ring - .46 * lance - .24 * fan - .12 * f + .45 * fall;
      mirror(pair.thigh[i], s, knee, .07 * s * bank * hover,
        .15 + (.041 * own + .135 * move) * hover + .08 * w + .36 * open + .19 * lance + .38 * fall);
      mirror(pair.shin[i], s, .095 * sin(1.37 * t + i * 2.45 - .75) * hover + .29 * move * hover
        + .36 * w + .21 * ring + .39 * lance + .34 * fan - .13 * pulse + .42 * fall,
        0, -.11 * w - .12 * open + .15 * s * fan - .22 * fall);
      mirror(pair.foot[i], s, .16 * sin(1.37 * t + i * 2.45 - 1.52) * hover + .25 * move * hover
        + .23 * w - .32 * a + .24 * f + .27 * bow, .11 * slow * hover, .09 * s * bank * hover);
      mirror(pair.sash[i], s, .07 * billow * hover + .135 * rush * hover + .13 * f - .18 * pulse + .14 * fall,
        .06 * slow * hover, .068 * s * drift * hover + .12 * open - .068 * w + .19 * burst - .11 * fall);
    }
    if (held >= 0) {
      const coast = .06 * (1 - max(0, 1 - interrupted / .18) ** 3);
      salute(held + coast, (1 - ease(interrupted, 0, .26)) * (1 - ease(dead, 0, .19)), hit);
    }
    // An opening stroke pushes the air once, never from a timer or in a fold.
    const crossed = lastStroke < 0 && down >= 0;
    lastStroke = down;
    return crossed && held < 0 && dt > 0 && !reset && hover > .78 && !entrance ? .62 + .38 * move : 0;
  }

  update();
  fresh = true;
  return update;
}

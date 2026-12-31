// Throw, the acorn wakes. A thrown acorn sticks at the feet of the enemy, holds its breath, and an oak shoots up
// around them, opens its crown and blows apart into leaves, petals and light.
import { Object3D, Vector3, type BufferGeometry } from "three";
const darkness=()=>0; // Honey studio daylight

import type { Cast, Part, Skill, Stage } from "../stage.ts";
import { beats, glide, SHORTEST, SPEED } from "./clock.ts";
import { growWood } from "./growth.ts";
import { wind } from "./wind.ts";

const contact = .33;
/** Metres. The farthest throw, and where it goes when there is nobody. */
const FARTHEST = 14, NOBODY = 5;
/** Points of the grid of ground heights along one side, and the metres it spans at size 1. As in tree.glsl. */
const GRID = 11, SPAN = 9;
/** The second of the effect at which the acorn hits. The longest flight fits before it. */
const HIT = 1;
let wood: { all: BufferGeometry; bark: BufferGeometry } | undefined, users = 0;

function make(stage: Stage): Part {
  users++;
  wood ??= growWood();
  const fx = stage.effect("skill-toss"), gale = wind(), tree = new Object3D();
  fx.geometry("oak", wood.all);
  fx.geometry("bark", wood.bark);
  fx.geometry("wind", gale.geometry);
  const [r, g, b] = fx.authored("groundGlow"), glow = [r, g, b] as const, night = fx.authored("windNight"), [cover] = fx.authored("windCover");
  const heights = new Float32Array(GRID * GRID), inverse = new Vector3(), hand = new Vector3(), foot = new Vector3(), thrown = new Vector3(), acorn = new Vector3(), numbers = [0, 0, 0];
  const place = (name: string, v: Vector3) => fx.set(name, v.toArray(numbers));
  let landed = false, away = false, size = 1, turn = 0, flight = SHORTEST;

  /** Where the acorn will come down, as long as it is in the air. */
  function aim({ target, from }: Cast) {
    if (target) foot.set(target.x, target.y, target.z);
    else {
      foot.set(from.x - Math.sin(from.yaw) * NOBODY, 0, from.z - Math.cos(from.yaw) * NOBODY);
      foot.y = stage.ground(foot.x, foot.z);
    }
    const height = target?.height ?? 1, radius = target?.radius ?? .4;
    // Low enough to see the whole tree from behind him, 6 to 8 m away.
    size = Math.min(1.9, .64 + .2 * height);
    // A wide, low body gets wide roots, and still a narrow trunk.
    fx.set("broad", (radius + .07) / size);
    fx.set("brow", height / size);
    flight = Math.max(SHORTEST, Math.min(FARTHEST, Math.hypot(foot.x - from.x, foot.z - from.z)) / SPEED);
    tree.position.copy(foot);
    tree.scale.setScalar(size);
    tree.rotation.y = turn;
    tree.updateMatrixWorld();
    fx.slot("tree", tree.matrixWorld);
  }
  function land() {
    landed = true;
    gale.lay(foot, size, Math.atan2(stage.camera.position.z - foot.z, stage.camera.position.x - foot.x), stage.ground);
    place("strokeOrigin", foot);
    const c = Math.cos(turn), s = Math.sin(turn);
    for (let j = 0; j < GRID; j++) for (let i = 0; i < GRID; i++) {
      const x = (i / (GRID - 1) - .5) * SPAN * size, z = (j / (GRID - 1) - .5) * SPAN * size, high = (stage.ground(foot.x + x * c + z * s, foot.z - x * s + z * c) - foot.y) / size;
      // A cliff or a roof next to them must not tear the roots apart.
      heights[j * GRID + i] = Math.min(1.6, Math.max(-1.6, high));
    }
    fx.set("heights", heights);
  }

  return {
    begin(cast) {
      turn = cast.seed * Math.PI * 2;
      landed = away = false;
      fx.set("heights", heights.fill(0));
      hand.set(cast.from.x - Math.sin(cast.from.yaw) * .4, cast.from.y + 1.6, cast.from.z - Math.cos(cast.from.yaw) * .4);
      fx.visible = true;
      aim(cast);
    },
    update(cast) {
      const { time } = cast;
      if (!landed) aim(cast);
      const since = time - contact - flight;
      if (!landed && since >= 0) land();
      fx.set("since", since);
      fx.set("fade", cast.fade);
      // In his hand until the throw, and from where that hand is at the throw itself.
      if (!away) {
        cast.joint("LeftHand", hand);
        // That joint is the wrist: the acorn sits past the knuckles, or the forearm would hide it.
        if (cast.joint("LeftHandMiddle1", inverse)) hand.addScaledVector(inverse.sub(hand), 1.65);
      }
      away = time >= contact;
      // The flight, in the space of the tree.
      const flown = Math.min(1, Math.max(0, (time - contact) / flight));
      thrown.copy(tree.worldToLocal(inverse.copy(hand)));
      const far = Math.max(.5, thrown.length());
      place("thrown", thrown);
      fx.set("flown", time < contact ? 0 : Math.max(.001, flown));
      fx.set("far", far);
      acorn.copy(thrown).multiplyScalar(1 - flown);
      acorn.y += Math.sin(Math.PI * flown) * far * .045 + flown * .07;
      place("acornAt", acorn);
      fx.set("acornSize", glide(contact - .3, contact - .2, time) * (1 - glide(beats.roots + .05, beats.trunk + .1, since)) * cast.fade / size);
      // It tumbles in the air, not in his hand.
      fx.set("acornTurn", 1.1 - 19 * Math.min(flight, Math.max(0, -since)));
      const dark = darkness();
      for (let i = 0; i < 3; i++) numbers[i] = 1 - night[i] * dark;
      fx.set("strokeShade", numbers);
      fx.set("strokeClock", since);
      fx.set("strokeFade", cast.fade * cover);
      fx.at(since + HIT);
      if (cast.mine) stage.screen.dim = Math.max(stage.screen.dim, .5 * glide(-.03, .02, since) * (1 - glide(.16, .52, since)));
      // A meadow would hide veins and roots.
      if (since >= 0 && since < beats.pull) stage.flatten(foot.x, foot.z, (.6 + 1.9 * glide(0, .3, since)) * size);
      // Light on the ground and on whoever stands there.
      const { x, y, z } = foot, flash = glide(0, .02, since) * (1 - glide(.03, .2, since)), veins = glide(beats.veins, .3, since) * (1 - glide(.6, .85, since)) * .4;
      const crown = glide(beats.crown - .05, beats.crown + .04, since) * (1 - glide(beats.crown + .1, beats.crown + .32, since)), blow = glide(beats.blow - .04, beats.blow + .03, since) * (1 - glide(beats.blow + .12, beats.burnt + .2, since));
      stage.shine(x, y + .5 * size, z, 5 * size, glow, .5 * Math.max(flash, veins, blow * .9));
      stage.shine(x, y + 2.8 * size, z, 5 * size, glow, .35 * Math.max(crown, blow));
    },
    end() {
      fx.visible = false;
    },
    dispose() {
      fx.dispose();
      gale.dispose();
      if (--users || !wood) return;
      wood.all.dispose();
      wood.bark.dispose();
      wood = undefined;
    },
  };
}

export const toss: Skill = {
  move: "toss", length: contact + FARTHEST / SPEED + beats.still,
  make,
};

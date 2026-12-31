import { Vector3 } from "three";
const darkness=()=>0; // Honey studio daylight
import type { Cast, Part, Stage } from "../stage.ts";
import { beats, burst, smooth, TIP, worldX, worldZ, type Place } from "./clock.ts";
import { drawFire, drawSparks } from "./fire.ts";
import { createFloor } from "./floor.ts";
import { drawClouds, drawStorm } from "./ribbons.ts";
import { createStones } from "./stones.ts";
import { createStrips } from "./strips.ts";

const blue = [.10, .34, 1] as const, pale = [.10, .42, 1] as const;

/** Clear the Room: he pulls a black storm down round himself, drives it into the ground and lets it out as fire. */
export function stormPart(stage: Stage): Part {
  const fx = stage.effect("skill-storm"), floor = createFloor(fx), stones = createStones(fx), strips = createStrips(), eye = new Vector3();
  fx.geometry("ink", strips.geometry);
  const place: Place = { x: 0, y: 0, z: 0, sin: 0, cos: 1, ground: (x, z) => stage.ground(x, z) };
  /** Whom the eye has to find in the burst. */
  const who: ({ x: number; z: number } | undefined)[] = [place, undefined];
  let laid = false;
  function stand({ x, y, z, yaw }: Cast["at"]) {
    place.x = x; place.y = y; place.z = z;
    place.sin = Math.sin(yaw); place.cos = Math.cos(yaw);
  }
  function hide() { fx.visible = false; }
  return {
    begin(cast) { laid = false; stand(cast.at); hide(); },
    update(cast) {
      const { time, fade } = cast, t = time - beats.blow;
      stage.camera.getWorldPosition(eye);
      // The storm goes with him until the blow. From then on it belongs to the place.
      if (!laid) {
        if (!cast.left) stand(cast.at);
        if (t >= 0) { laid = true; floor.lay(place); stones.lay(place, eye); }
      }
      who[1] = cast.target;
      strips.begin();
      fx.visible = true;
      fx.set("fade", fade);
      fx.set("dark", darkness());
      floor.update(time, eye);
      stones.update(place, time, fade, strips);
      strips.pen.cover = 1;
      drawClouds(strips, place, eye, time);
      if (t < .1) { drawFire(strips, place, eye, time, who); drawStorm(strips, place, eye, time); }
      else { drawStorm(strips, place, eye, time); drawFire(strips, place, eye, time, who); }
      drawSparks(strips, place, eye, time, cast.seed);
      strips.finish();
      fx.slotVisible("ink", strips.drawn);
      fx.at(time);
      if (cast.mine) stage.screen.dim = fade * ((.58 * smooth(.22, .62, time) + .24 * smooth(0, .1, t)) * (1 - smooth(.55, 1.1, t)));
      const x = worldX(place, TIP.x, TIP.z), z = worldZ(place, TIP.x, TIP.z);
      // Grass and corn lie down before the front, and rise while the cracks fade.
      if (t >= 0 && time < 1.95 && fade > .5) stage.flatten(place.x, place.z, .5 + 3.3 * burst(t / .19, 2));
      if (t < 0) stage.shine(x, place.y + .7, z, 1.9, blue, fade * .5 * smooth(.55, .85, time) * (.7 + .3 * Math.sin(time * 90)));
      else if (t < 1.2) {
        const burn = fade * (1 - smooth(.55, 1.15, t)) * (.9 + .1 * Math.sin(time * 47));
        stage.shine(place.x, place.y + .55, place.z, 5.2, blue, burn * .85);
        // The fire on this side of him, or he would stand there as a cutout.
        const d = Math.hypot(eye.x - place.x, eye.z - place.z) || 1;
        stage.shine(place.x + (eye.x - place.x) / d * 1.3, place.y + .7, place.z + (eye.z - place.z) / d * 1.3, 2.6, pale, burn * .5);
      }
    },
    end: hide,
    dispose() {
      fx.dispose();
      floor.dispose(); stones.dispose(); strips.dispose();
    },
  };
}

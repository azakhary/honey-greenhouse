const darkness=()=>0; // Honey studio daylight
import { sampleRequests } from "../prefab.ts";
import type { Cast, Part, Stage, Target } from "../stage.ts";
import { beats } from "./beats.ts";
import { ground as shape } from "./shape.ts";

/** Carry the ground and joint snapshots. The prefab owns the ring, flash and scene response. */
export function sunwheelPart(stage: Stage): Part {
  const fx = stage.effect("skill-sunwheel"), floor = shape(), position = floor.getAttribute("position"), level = Float32Array.from(position.array);
  const driver = fx.components?.driver;
  if (!driver) throw Error("Wide Swing needs its sunwheel component.");
  fx.geometry("ground", floor);
  const anchor = { x: 0, y: 0, z: 0, yaw: 0 }, slope = { forward: 0, right: 0 };
  const blade = { grip: { x: 0, y: 0, z: 0 }, tip: { x: 0, y: 0, z: 0 } };
  const contact: Target = { x: 0, y: 0, z: 0, height: 0, radius: 0 };
  const inputs = {
    placement: { at: anchor }, slope, mine: false, darkness: 0, fade: 1,
    contact: null as Target | null, blade: null as typeof blade | null,
  };
  let laid = false, failed = false;
  function stand(at: Cast["at"]) {
    Object.assign(anchor, at);
    const { x, z, yaw } = at, s = Math.sin(yaw), c = Math.cos(yaw);
    const rise = (dx: number, dz: number) => (stage.ground(x + dx, z + dz) - stage.ground(x - dx, z - dz)) / 5;
    slope.forward = rise(-s * 2.5, -c * 2.5);
    slope.right = rise(c * 2.5, -s * 2.5);
  }
  function lay({ x, y, z, yaw }: Cast["at"]) {
    const s = Math.sin(yaw), c = Math.cos(yaw);
    for (let i = 0; i < level.length; i += 3) {
      const a = level[i], b = level[i + 2];
      position.array[i + 1] = level[i + 1] + stage.ground(x + a * c + b * s, z - a * s + b * c) - y;
    }
    position.needsUpdate = true;
  }
  function hide() { fx.visible = false; }
  return {
    begin(cast) {
      driver.reset();
      laid = failed = false;
      inputs.contact = null;
      stand(cast.at);
      hide();
    },
    update(cast) {
      if (failed) return;
      const { time, at, target } = cast;
      if (!laid) {
        if (!cast.left) stand(at);
        if (time >= beats.swing) { laid = true; lay(at); }
      }
      inputs.mine = cast.mine;
      inputs.fade = cast.fade;
      inputs.darkness = darkness();
      inputs.blade = !cast.left && cast.joint("Grip", blade.grip) && cast.joint("Blade tip", blade.tip) ? blade : null;
      // Freeze at contact. A first observation after impact still needs a fresh target.
      if (!target) inputs.contact = null;
      else if (!inputs.contact || time < beats.blow + .03) inputs.contact = Object.assign(contact, target);
      fx.visible = true;
      if (!sampleRequests(stage, fx, time, cast.seed, inputs)) { failed = true; return; }
      fx.at(time);
    },
    end: hide,
    dispose() { fx.dispose(); floor.dispose(); },
  };
}

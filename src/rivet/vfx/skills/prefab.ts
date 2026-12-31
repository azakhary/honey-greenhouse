// Shared by the game and its NixieFX preview pack. A prefab receives plain input data.
// The only operations it may request here are cosmetic. Damage and stun stay on the server.
import { createInputHistory, type ComponentRequest } from "nixie-fx/components";
import type { Drive } from "./show.ts";
import type { Part, Spot, Stage, Target } from "./stage.ts";
import { layGround } from "./terrain.ts";

type VisualStage = Pick<Stage, "camera" | "screen" | "ground" | "flatten" | "shine" | "componentFault">;
type VisualDrive = Pick<Drive, "components" | "visible" | "mesh" | "geometry" | "at" | "dispose">;
type Placement = { at: Spot; target: Target | null };
type Terrain = { y: number; sx: number; sz: number };
const color: [number, number, number] = [0, 0, 0];

/** Check the whole batch before applying any scene requests. The VM has already checked finiteness. */
export function applyRequests(stage: VisualStage, requests: readonly ComponentRequest[]) {
  for (const { kind, data } of requests) {
    if (kind === "ground" && data.length === 3 && data[2] > 0 && data[2] <= 100) continue;
    if (kind === "dim" && data.length === 1 && data[0] >= 0 && data[0] <= 1) continue;
    if (kind === "flatten" && data.length === 3 && data[2] >= 0 && data[2] <= 100) continue;
    if (kind === "shine" && data.length === 8 && data[3] > 0 && data[3] <= 100 && data[7] >= 0 && data[7] <= 4) continue;
    throw Error("Unsupported visual request " + kind);
  }
  for (const { kind, data } of requests) {
    if (kind === "dim") stage.screen.dim = Math.max(stage.screen.dim, data[0]);
    if (kind === "flatten") stage.flatten(data[0], data[1], data[2]);
    if (kind === "shine") {
      color[0] = data[4]; color[1] = data[5]; color[2] = data[6];
      stage.shine(data[0], data[1], data[2], data[3], color, data[7]);
    }
  }
}

function fault(stage: VisualStage, fx: VisualDrive, error: unknown): false {
  fx.visible = false;
  if (!stage.componentFault) throw error;
  stage.componentFault(error);
  return false;
}

export function sampleRequests(stage: VisualStage, fx: VisualDrive, time: number, seed: number, inputs: Record<string, unknown>) {
  try {
    if (!fx.components) throw Error("No prefab component driver");
    applyRequests(stage, fx.components.driver.sample(time, seed, inputs));
    return true;
  } catch (error) {
    return fault(stage, fx, error);
  }
}

/** Terrain probes are only needed at a change of placement, never on every frame of a static decal. */
function sampleGround(stage: VisualStage, x: number, z: number, radius: number, fallback: number): Terrain {
  if (!(radius > 0 && radius <= 100)) throw Error("Invalid terrain query radius");
  const rise = (dx: number, dz: number) => {
    const s = (stage.ground(x + dx, z + dz) - stage.ground(x - dx, z - dz)) / (2 * radius);
    return Number.isFinite(s) ? s : 0;
  };
  const y = stage.ground(x, z);
  return { y: Number.isFinite(y) ? y : fallback, sx: rise(radius, 0), sz: rise(0, radius) };
}

/** A reusable world placement binding. The project supplies its lock times and optional ground footprint. */
export function prefabPart(stage: VisualStage, fx: VisualDrive, darkness: () => number,
  placementClock?: (seconds: number) => number): Part & { readonly placementTimes: readonly number[] } {
  if (!fx.components) throw Error("Missing prefab component driver");
  const { bindings, driver } = fx.components;
  const ground = bindings.find(binding => binding.requests?.includes("ground"));
  const props = ground?.props ?? bindings.find(binding => binding.inputs?.includes("placement"))?.props;
  const locks = [0];
  if (typeof props?.lock1 === "number") locks.push(props.lock1 + 1e-12);
  if (typeof props?.lock2 === "number") locks.push(props.lock2);
  const placementTimes = [...new Set(locks)].sort((a, b) => a - b);
  const history = createInputHistory<Placement>(placementTimes);
  const reach = Number(props?.reach ?? 1);
  const patch = ground ? fx.mesh("ground").clone() : undefined;
  if (patch) {
    if (!(reach > 0 && reach <= 100) || !patch.hasAttribute("plane")) throw Error("Invalid prefab terrain patch");
    fx.geometry("ground", patch);
  }
  const anchor = { x: 0, y: 0, z: 0, yaw: 0 };
  const camera = { x: 0, y: 0, z: 0, qx: 0, qy: 0, qz: 0, qw: 1 };
  const live: Placement = { at: anchor, target: null };
  const inputs = {
    from: anchor, at: anchor, target: null as Target | null, camera, mine: false, fade: 1, darkness: 0,
    terrain: null as Terrain | null, fitGround: !!patch, placement: live,
  };
  return {
    placementTimes,
    begin() {
      driver.reset();
      history.reset();
      inputs.placement = live;
      inputs.terrain = null;
      fx.visible = true;
    },
    update(cast) {
      if (!fx.visible) return;
      const { position: p, quaternion: q } = stage.camera;
      camera.x = p.x; camera.y = p.y; camera.z = p.z;
      camera.qx = q.x; camera.qy = q.y; camera.qz = q.z; camera.qw = q.w;
      inputs.from = cast.from;
      live.at = inputs.at = cast.at;
      live.target = inputs.target = cast.target ?? null;
      inputs.mine = cast.mine;
      inputs.fade = cast.fade;
      inputs.darkness = darkness();
      const { time, seed } = cast;
      // During a preview scrub, only a completed simulation tick can lock the target.
      const placement = history.observe(placementClock?.(time) ?? time, live);
      if (placement !== inputs.placement) {
        inputs.placement = placement;
        if (patch) {
          try {
            // The script chooses the footprint. Only its final sample may touch the scene.
            inputs.terrain = null;
            const probe = driver.sample(time, seed, inputs).find(request => request.kind === "ground");
            if (!probe || probe.data.length !== 3) throw Error("Missing prefab terrain query");
            const [x, z, size] = probe.data;
            const terrain = inputs.terrain = sampleGround(stage, x, z, size, placement.target?.y ?? placement.at.y);
            layGround(patch, reach, x, terrain.y, z, size, stage.ground);
          } catch (error) {
            fault(stage, fx, error);
            return;
          }
        }
      }
      if (sampleRequests(stage, fx, time, seed, inputs)) fx.at(time);
    },
    end() { fx.visible = false; },
    dispose() { fx.dispose(); patch?.dispose(); },
  };
}

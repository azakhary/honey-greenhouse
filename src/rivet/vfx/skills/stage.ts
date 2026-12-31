// What a skill of its own is made of. A skill owns a folder here, and its parts never touch another one's.
// The troupe in troupe.ts makes every part behind the loading screen, starts and ends it.
import type { Object3D, PerspectiveCamera } from "three";
type Move = "bell" | "toss" | "line" | "storm";
import type { Drive } from "./show.ts";

/** A place in the world. `yaw` is the heading of the body: it looks along (-sin yaw, 0, -cos yaw). */
export interface Spot { x: number; y: number; z: number; yaw: number }
/** Whom it is meant for, where they stand now. */
export interface Target { x: number; y: number; z: number; /** Metres. */ height: number; radius: number }

/** One use of a skill, from the first frame of the gesture until its last spark. */
export interface Cast {
  /** Seconds since the gesture began. Late frames and late news skip ahead, so build from this and not from sums of dt. */
  time: number;
  /** Where the body was when it began, and where it is now. */
  readonly from: Spot;
  readonly at: Spot;
  target?: Target;
  /** Used by the player at this screen. Only they see the screen dim or turn to paper. */
  mine: boolean;
  /** Another draw of the dice for every use, 0 to 1. */
  seed: number;
  /** The body has gone on to something else. Finish what stands in the world, let go of what hangs on the body. */
  left: boolean;
  /** 1, and down to 0 within .2 s when he breaks off before the blow. Multiply every opacity with it. The show then ends. */
  fade: number;
  /** A joint, the grip or the tip of the blade, in the world. False while nobody draws the body. */
  joint(name: string, out: { x: number; y: number; z: number }): boolean;
}

/** The whole picture, for the one who casts. All 0 to 1, and back at 0 by itself in the next frame. */
export interface Screen {
  /** Darkens the world to a deep blue. Effects keep their light. */
  dim: number;
  /** White paper, with the caster and the target as ink. Softened for whoever has asked for softer flashes. */
  paper: number;
  /** A white frame. Softened too. */
  flash: number;
}

export interface Stage {
  /** A bad component stops only its cast in play. Rehearsal and the editor fail visibly. */
  componentFault?(error: unknown): void;
  /** Solid things: ink outlines, light, shade and the grade of the hour, like everything in the valley. */
  readonly world: Object3D;
  /** Light, smoke and ink over the finished picture. Half float, premultiplied, tested against the depth of the world.
   * Light may pass 1 and glows from .7. Set renderOrder within your own part from 0 to 99. */
  readonly flares: Object3D;
  readonly camera: PerspectiveCamera;
  readonly screen: Screen;
  ground(x: number, z: number): number;
  /** Lays grass, flowers and corn flat in a circle, so that they do not hide what happens on the ground. Call it every
   * frame from the blow on, with a radius that grows. They rise again within a second after the last call. */
  flatten(x: number, z: number, radius: number): void;
  /** Plays an effect of the NixieFX project at a place in the world. Returns a handle to move or end it. */
  play(effect: string, spot: Spot, scale?: number): { move(spot: Spot): void; end(): void };
  /** An effect of the project that the show drives itself, by its id. Make it in the constructor, not in play. */
  effect(id: string): Drive;
  /** Lights the ground and whoever stands there. Call it every frame while it burns. Linear colour, 0 to 1 in power. */
  shine(x: number, y: number, z: number, radius: number, color: readonly [number, number, number], power: number): void;
}

/** Everything one use shows. All meshes, buffers and textures are made in the constructor and hidden until begin. */
export interface Part {
  begin(cast: Cast): void;
  /** Every frame, also once in the frame of begin. Allocates nothing. */
  update(cast: Cast, dt: number): void;
  /** Hides all of it. Called at `length`, or earlier when the player leaves. */
  end(): void;
  dispose(): void;
}

export interface Skill {
  move: Move;
  /** Seconds from the start of the gesture to the last spark. */
  length: number;
  /** Effects of the NixieFX project that it plays, so that they are ready. */
  effects?: readonly string[];
  /** Loads pictures and meshes once. They lie in src/art/skills/<move>, found with new URL(path, import.meta.url). */
  load?(): Promise<void>;
  make(stage: Stage): Part;
}

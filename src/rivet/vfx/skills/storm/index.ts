import type { Skill } from "../stage.ts";
import { beats } from "./clock.ts";
import { stormPart } from "./part.ts";

/** Clear the Room, "The Storm Cellar". The effect skill-storm of the NixieFX project holds its look. */
export const storm: Skill = { move: "storm", length: beats.length, make: stormPart };

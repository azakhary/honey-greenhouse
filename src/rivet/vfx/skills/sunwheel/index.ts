import type { Skill } from "../stage.ts";
import { beats } from "./beats.ts";
import { sunwheelPart } from "./part.ts";

/** Wide Swing, "The Sun Wheel". Its look is the effect skill-sunwheel of the NixieFX project. */
export const sunwheel: Skill = { move: "line", length: beats.length, make: sunwheelPart };

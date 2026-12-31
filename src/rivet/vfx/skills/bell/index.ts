const darkness=()=>0; // Honey studio daylight
import { prefabPart } from "../prefab.ts";
import type { Skill } from "../stage.ts";
import { CONTACT, STUN } from "./beats.ts";

/** Knock. Combat owns contact and daze duration. The project owns the whole visual sequence. */
export const knock: Skill = {
  move: "bell", length: CONTACT + STUN,
  make: stage => prefabPart(stage, stage.effect("skill-bell"), darkness),
};

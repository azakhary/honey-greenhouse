// When things happen, in seconds after the bell lands, as far as the game has to know. What only the look needs stands in the
// effect skill-bell. Where both know a time, tests/skill-bell.test.ts holds them together.
/** The gesture lands here, see `moves` in gestures.ts. */
export const CONTACT = .5;
export const FALL = .17;
/** The crown breaks first, the rim last. */
export const BREAK = [.92, 1.26] as const;
/** When a sound wave leaves the bell. It rests in between. */
export const WAVES = [.09, .64, 1.0] as const;
/** The server lets go of the target here. */
export const STUN = 2;

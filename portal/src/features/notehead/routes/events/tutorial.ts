/**
 * The tutorial route (`../keno-tutorial.route.json`, id `keno-tutorial`,
 * origin `landing`). Levels, in order: `notch`, `landing`, `stairs-zig`,
 * `8thTail`. Stairs and zig are one level. Arrival stories are not on the
 * level: each plays from `zoneEnter`, keyed by the story zone's id, the
 * first time the ship enters that zone. `notch-z` waits until the ship sits
 * down, because the repair line plays after the fall onto the band.
 *
 * - `landing-z` — launch enter, on entry. The slingshot lesson stays on the level.
 * - `notch-z` — Anachrometer repair enter, after the ship seats. The grant,
 *   the rise-gate GI, the Ascending 4th, and the hull GIs stay on the level.
 *   The E4–A4 gems sit in container `notch-b` (pays 5), so that container
 *   banks the interval.
 * - `zone-1` (named stairs-z) — interval-direction GI. The C–E–G gems sit in
 *   container `stairs-b` (pays 9).
 * - `zig-z` — perspective enter. The C–E–A gems sit in container `zig-b`
 *   (pays 10).
 * - The white void on `stairs-zig` is not a zone. The first time the ship
 *   comes within rescue range, the captain names it. That also adds the
 *   Void GI to this level's info replay.
 * - `eighthTail-z` — eighth-tail enter. The Note-Tail spot stays on the level.
 */
import { WIDE_REMAP } from "../../modules/sim";
import type { RouteEvents } from "./types";

/**
 * Logical height of the pocket shelf on notch: the first rise past it teaches
 * the Anachrometer. Not drawn.
 */
export const NOTCH_TEACH_Y = 906 * WIDE_REMAP.y;

/** Once per run, when the ship first draws near the void on stairs-zig. */
export const STAIRS_VOID_STORY = "stairs-void";

export const TUTORIAL_EVENTS: RouteEvents = {
  routeId: "keno-tutorial",
  zoneEnter: {
    "landing-z": { events: ["launch-enter"] },
    "notch-z": { events: ["notch-calibrate-enter"], when: "seat" },
    "zone-1": { events: ["stairs-interval-direction"] },
    "zig-z": { events: ["zig-perspective-enter"] },
    "eighthTail-z": { events: ["8thTail1-enter"] },
  },
  levels: {
    landing: {
      slingshot: {
        goal: "G4",
        miss: "launch-guide-miss",
        hint: "Pull the Frequency Band. Reach the guide, then the fall will break through.",
        clearHint: "Through the band",
      },
    },
    notch: {
      grant: { anachrometer: true },
      riseGate: { y: NOTCH_TEACH_Y, event: "notch-calibrate-first-warp" },
      // Block (high) E4, then pocket (low) A4.
      tonation: { pitches: ["E4", "A4"], label: "Ascending 4th", payout: 5 },
      hull: {
        hit: "notch-calibrate-hull-hit",
        breach: "notch-calibrate-hull-breach",
      },
      departMs: 280,
    },
    "8thTail": {
      // Above the band, outside the start magnet range.
      noteTail: { x: 450 * WIDE_REMAP.x, y: 724 * WIDE_REMAP.y },
    },
  },
};

/**
 * The tutorial route (`../tutorial-world.route.json`, id `tutorial-world`, origin
 * `landing`). It carries the game's special events: the slingshot lesson on
 * `landing` (the start; breaking its band crashes the ship into `notch`), the
 * Anachrometer repair and first Tonation interval on `notch`, an interval on
 * each of `stairs` (opened by a GI about interval direction) and `zig`, and the first Note-Tail on `8thTail`, the last
 * level (the route has no `heatsink` yet).
 *
 * Level ids are fixed names in route order (notch, landing, stairs, zig,
 * 8thTail, heatsink), independent of the route's own name.
 */
import type { RouteEvents } from "./types";

/**
 * Logical height of the pocket shelf on notch: the first rise past it teaches
 * the Anachrometer. Not drawn.
 */
export const NOTCH_TEACH_Y = 906;

export const TUTORIAL_EVENTS: RouteEvents = {
  routeId: "tutorial-world",
  levels: {
    landing: {
      enter: ["launch-enter"],
      slingshot: {
        goal: "G4",
        miss: "launch-guide-miss",
        hint: "Pull the Frequency Band. Reach the guide, then the fall will break through.",
        clearHint: "Through the band",
      },
    },
    notch: {
      enter: ["notch-calibrate-enter"],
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
    stairs: {
      enter: ["stairs-interval-direction"],
      tonation: { pitches: ["C4", "E4", "G4"], label: "Arpeggio", payout: 9 },
    },
    zig: {
      enter: ["zig-perspective-enter"],
      tonation: { pitches: ["C4", "E4", "A4"], label: "Contour", payout: 10 },
    },
    "8thTail": {
      enter: ["8thTail1-enter"],
      // Above the band, outside the start magnet range.
      noteTail: { x: 450, y: 724 },
    },
  },
};

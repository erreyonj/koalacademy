/**
 * Captain monologue (CM) and game interrupt (GI) copy.
 * Draft source: story-content.md — this module is what the game reads.
 */

export type InterruptKind = "cm" | "gi";

export type StoryEventId =
  | "launch-enter"
  | "launch-guide-miss"
  | "notch-calibrate-enter"
  | "notch-calibrate-first-warp"
  | "notch-calibrate-hull-hit"
  | "notch-calibrate-hull-breach"
  | "tonation-first"
  | "stairs-interval-direction"
  | "zig-perspective-enter"
  | "stairs-void-enter"
  | "stairs-void-tip"
  | "8thTail1-enter"
  | "watchers-enter"
  | "watchers-spotted"
  | "watchers-order";

/** Optional one-shot SFX when a CM/GI line begins. */
export type StoryLineSfx = "anach-repair";

/** One interrupt box: advance through `lines`, then dismiss / queue next. */
export interface StoryInterrupt {
  kind: InterruptKind;
  speaker: string;
  lines: readonly string[];
  /** Parallel to `lines` — play when that line index starts. */
  lineSfx?: readonly (StoryLineSfx | null)[];
  /** Optional HUD accent while this interrupt is on screen. */
  accent?: "hull" | "tonation" | "interval";
  /**
   * Stays up until that control is used. Taps, keys, and Escape do not dismiss it.
   * `interval` waits for a tap on the Interval display.
   * `map` waits for a tap on the level-map button.
   * `shifter` waits until the Note-Tail wheel locks open.
   * `eighth` waits until the 8th Tail is centered and the wheel is closed.
   * `stealth` waits until a stick tap turns the cloak on.
   */
  hold?: "interval" | "map" | "shifter" | "eighth" | "stealth";
  /**
   * `stay` — the Note-Tail wheel is already open. A tap advances and leaves it open.
   * Skipped by the level's info replay.
   */
  radial?: "stay";
  /** When this card closes, set that system back to idle. */
  replenish?: "stealth";
  /** While this card is up, mark the quest's first Borealis. */
  cue?: "first-borealis";
}

const CAPTAIN = "Captain LittleCastle";
const SYSTEM = "Notehead";

const EVENTS: Record<StoryEventId, readonly StoryInterrupt[]> = {
  "launch-enter": [
    {
      kind: "cm",
      speaker: CAPTAIN,
      lines: [
        "Darn it!... This planet has huge raw Borealis readings, but that landing scattered every one of the ship's Note-Tails...",
        "Wait a minute... there's almost no Tonal Force on this planet either!! The ship will need to be recalibrated. At least the Frequency Band is still working...",
      ],
    },
    {
      kind: "gi",
      speaker: SYSTEM,
      lines: ["Pull the ship against the Frequency Band to launch the ship"],
    },
  ],
  "launch-guide-miss": [
    {
      kind: "cm",
      speaker: CAPTAIN,
      lines: ["Hmm. Gotta try a stronger pull!"],
    },
  ],
  "notch-calibrate-enter": [
    {
      kind: "cm",
      speaker: CAPTAIN,
      lines: [
        "Great... the ship's hull can't take much more of those!",
        "We need to mitigate our fall speed",
        "I'll try to divert power away from some damaged components to repair the Anachrometer!",
        "... ... ...",
        "... ... ...",
        "Got it!",
      ],
      lineSfx: [null, null, null, null, null, "anach-repair"],
    },
  ],
  "notch-calibrate-first-warp": [
    {
      kind: "gi",
      speaker: SYSTEM,
      lines: [
        "You can now engage the Anachrometer! Pull against the band in mid air to jump again... and again!",
      ],
    },
  ],
  "notch-calibrate-hull-hit": [
    {
      kind: "gi",
      speaker: SYSTEM,
      accent: "hull",
      lines: ["Hard hits or impacts against terrain damage your ship."],
    },
  ],
  "notch-calibrate-hull-breach": [
    {
      kind: "gi",
      speaker: SYSTEM,
      accent: "hull",
      lines: [
        "If there's a breach in the hull, the Anachrometer resets you to try again.",
      ],
    },
  ],
  "tonation-first": [
    {
      kind: "gi",
      speaker: SYSTEM,
      accent: "tonation",
      lines: [
        "Tonation is the ship's internal energy source.",
        "Collecting Borealis orbs in the correct interval order calibrates Tonation for the ship.",
        "Other routes may have other requirements.",
      ],
    },
  ],
  "stairs-interval-direction": [
    {
      kind: "gi",
      speaker: SYSTEM,
      accent: "interval",
      lines: [
        "Remember, intervals have a direction. Tap the Interval display to hear the order. Tap Borealis to hear its Tonation.",
      ],
    },
    {
      kind: "gi",
      speaker: SYSTEM,
      accent: "interval",
      hold: "interval",
      lines: [
        "Click the Interval Indicator in the upper right to continue.",
      ],
    },
  ],
  "zig-perspective-enter": [
    {
      kind: "cm",
      speaker: CAPTAIN,
      lines: [
        "Uh-oh... gravitational readings are completely out of whack. No telling what anomalies may occur here...",
      ],
    },
  ],
  "stairs-void-enter": [
    {
      kind: "cm",
      speaker: CAPTAIN,
      lines: [
        "... ... What is that white space there?",
        "Wait... that's why this planet has no Tonation. It's the void!! Better not run into it.",
      ],
    },
  ],
  "stairs-void-tip": [
    {
      kind: "gi",
      speaker: SYSTEM,
      lines: [
        "Watch out for the Void. The planet's core is unstable and the Void is spilling out. It destroys your ship automatically.",
      ],
    },
  ],
  "8thTail1-enter": [
    {
      kind: "cm",
      speaker: CAPTAIN,
      lines: [
        "Wait a minute… that reading — that's a Note-Tail signature!!",
        "The first missing tail… it's floating right above the Frequency Band. Grab it!",
      ],
    },
    {
      kind: "gi",
      speaker: SYSTEM,
      lines: ["Launch up and collect the Note-Tail"],
    },
  ],
  "watchers-enter": [
    {
      kind: "cm",
      speaker: CAPTAIN,
      lines: [
        "Hmm.. I've heard of these.",
        "Watchers. They're living beings from this planet, but they're moving erratically...",
        "I wonder what their deal is?...",
        "... ... Oh! I found the schematic for the 8thTail",
      ],
    },
    {
      kind: "gi",
      speaker: SYSTEM,
      lines: [
        "You acquired and repaired the 8thNote Tail.",
        "It measures ambient rhythmic movement with echolocation.",
        "It also cloaks the ship to hide from Watchers!",
      ],
    },
    {
      kind: "gi",
      speaker: SYSTEM,
      hold: "shifter",
      lines: ["Pull the Shifter to arm a new Note Tail"],
    },
    {
      kind: "gi",
      speaker: SYSTEM,
      radial: "stay",
      lines: ["Your collected Note Tails live here."],
    },
    {
      kind: "gi",
      speaker: SYSTEM,
      hold: "eighth",
      lines: [
        "Swipe the shifter to choose a Tail. Scroll to the 8thTail, then tap the screen to continue.",
      ],
    },
  ],
  "watchers-spotted": [
    {
      kind: "gi",
      speaker: SYSTEM,
      hold: "stealth",
      lines: ["The Watcher spotted you! Tap the shifter to engage stealth mode."],
    },
    {
      kind: "gi",
      speaker: SYSTEM,
      replenish: "stealth",
      lines: [
        "Your stealth slowly depletes but refreshes quickly.",
        "It goes on cooldown if exhausted. Tap anywhere to continue.",
      ],
    },
  ],
  "watchers-order": [
    {
      kind: "cm",
      speaker: CAPTAIN,
      lines: ["Wait... is this the right Borealis order?"],
    },
    {
      kind: "gi",
      speaker: SYSTEM,
      hold: "map",
      lines: ["Try this map button."],
    },
    {
      kind: "gi",
      speaker: SYSTEM,
      cue: "first-borealis",
      lines: [
        "Here you can view the map, but also tap Borealis and the Interval Indicator to plan your path through a level. You should be starting with This one:",
      ],
    },
  ],
};

/**
 * True when a collect on `watchers_1` is not the quest's first gem, and that
 * first gem has not been gathered yet. Later mistakes in the order are not
 * this lesson.
 */
export function openingGemMiss(opts: {
  levelId: string;
  first: { levelId: string; gemId: string } | null;
  alreadyCollected: number;
  gemId: string;
}): boolean {
  if (opts.levelId !== "watchers_1") return false;
  if (!opts.first || opts.first.levelId !== opts.levelId) return false;
  if (opts.alreadyCollected > 0) return false;
  return opts.gemId !== opts.first.gemId;
}

/**
 * Whether a level's pending enter story may open. Normally it waits for the
 * arrival to finish (ship seated, idle). A `mustCatch` Enter point may never
 * seat on its own, so its story opens while the ship is still in flight.
 */
export function enterStoryReady(opts: {
  pending: boolean;
  phase: string;
  seated: boolean;
  mustCatch: boolean;
}): boolean {
  if (!opts.pending) return false;
  if (opts.phase === "idle" && opts.seated) return true;
  return opts.mustCatch && opts.phase === "flight";
}

export function interruptsForEvent(
  id: StoryEventId,
): readonly StoryInterrupt[] {
  return EVENTS[id] ?? [];
}

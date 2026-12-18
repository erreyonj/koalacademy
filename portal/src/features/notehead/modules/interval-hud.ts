/**
 * Persistent Interval HUD: once a Borealis interval has been shown, the chip
 * stays up. Inside a container it shows that order; after leaving, it holds
 * the last order for {@link INTERVAL_HUD_HOLD_S} seconds, then goes empty
 * until the ship enters another container.
 */
import type { PitchName } from "./sim";

/** Seconds outside a Borealis container before the HUD drops its last order. */
export const INTERVAL_HUD_HOLD_S = 15;

export interface IntervalHudMemory {
  unlocked: boolean;
  lastPitches: readonly PitchName[];
  outsideS: number;
  empty: boolean;
  /** The ship has been inside a container this run. The hold timer starts after leaving. */
  wasIn: boolean;
}

export interface IntervalHudView {
  visible: boolean;
  pitches: readonly PitchName[];
}

export function emptyIntervalHud(): IntervalHudMemory {
  return {
    unlocked: false,
    lastPitches: [],
    outsideS: 0,
    empty: false,
    wasIn: false,
  };
}

function samePitches(
  a: readonly PitchName[],
  b: readonly PitchName[],
): boolean {
  return a.length === b.length && a.every((pitch, i) => pitch === b[i]);
}

export function stepIntervalHud(
  mem: IntervalHudMemory,
  containerPitches: readonly PitchName[] | null,
  fallbackPitches: readonly PitchName[] | null,
  dt: number,
): IntervalHudMemory {
  if (containerPitches && containerPitches.length >= 2) {
    if (
      mem.unlocked &&
      mem.wasIn &&
      !mem.empty &&
      mem.outsideS === 0 &&
      samePitches(mem.lastPitches, containerPitches)
    ) {
      return mem;
    }
    return {
      unlocked: true,
      lastPitches: containerPitches,
      outsideS: 0,
      empty: false,
      wasIn: true,
    };
  }
  if (!mem.wasIn) {
    if (fallbackPitches && fallbackPitches.length >= 2) {
      if (
        mem.unlocked &&
        !mem.empty &&
        samePitches(mem.lastPitches, fallbackPitches)
      ) {
        return mem;
      }
      return {
        unlocked: true,
        lastPitches: fallbackPitches,
        outsideS: 0,
        empty: false,
        wasIn: false,
      };
    }
    return mem;
  }
  if (mem.empty) return mem;
  const outsideS = mem.outsideS + dt;
  if (outsideS >= INTERVAL_HUD_HOLD_S) {
    return { ...mem, outsideS, empty: true };
  }
  return { ...mem, outsideS };
}

export function intervalHudView(mem: IntervalHudMemory): IntervalHudView {
  if (!mem.unlocked) return { visible: false, pitches: [] };
  return { visible: true, pitches: mem.empty ? [] : mem.lastPitches };
}

/**
 * How many leading notes of the interval on screen were gathered in order.
 * A failed attempt pulses nothing. Pass an empty order when the ship has
 * left the zone, so the pulse stops even while the HUD still holds the text.
 */
export function intervalPulseCount(
  order: readonly PitchName[],
  collected: readonly PitchName[],
  failed: boolean,
): number {
  if (failed) return 0;
  let count = 0;
  for (const pitch of collected) {
    if (order[count] !== pitch) break;
    count += 1;
  }
  return count;
}

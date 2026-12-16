/**
 * 8th Tail stealth: a short cloak with a draining gauge. While engaged the
 * ship is invisible to watcher cones, and a chase already walking gives up.
 * This module only owns engage, drain, and pulse.
 */

export const STEALTH_CAP = 50;
/** Gauge points lost each second of played time. */
export const STEALTH_DECAY_PER_SEC = 1;
/** Source loop was authored at this tempo; scale playback to the level BPM. */
export const METRONOME_BPM = 115;

export interface StealthState {
  engaged: boolean;
  /** 0..STEALTH_CAP. Full on engage; empty ends the cloak. */
  gauge: number;
}

export function idleStealth(): StealthState {
  return { engaged: false, gauge: 0 };
}

/**
 * HUD reading for a tail meter. Armed and not yet engaged shows the full
 * charge. Engaged shows the live gauge. Null hides the meter.
 */
export function stealthHud(
  armedTail: string | null,
  state: StealthState,
): number | null {
  if (state.engaged || state.gauge > 0) return state.gauge;
  if (armedTail === "eighth") return STEALTH_CAP;
  return null;
}

export function engageStealth(): StealthState {
  return { engaged: true, gauge: STEALTH_CAP };
}

export function disengageStealth(): StealthState {
  return { engaged: false, gauge: 0 };
}

/** Press on the stick: on fills to 50, off clears. */
export function toggleStealth(prev: StealthState): StealthState {
  return prev.engaged ? disengageStealth() : engageStealth();
}

/**
 * Drain while the cloak is up. Call only with played time (skip while the
 * radial, menu, story, or a region fade is holding the sim).
 */
export function stepStealth(state: StealthState, dt: number): StealthState {
  if (!state.engaged) return state;
  const gauge = Math.max(0, state.gauge - STEALTH_DECAY_PER_SEC * Math.max(0, dt));
  if (gauge <= 0) return disengageStealth();
  return { engaged: true, gauge };
}

/**
 * Opacity while cloaked. Pulses between 0.45 and 1 from a played-time clock so
 * a pause freezes the pose. Reduced motion holds a mid dim.
 */
export function stealthOpacity(clock: number, still: boolean): number {
  if (still) return 0.7;
  // Full pulse twice a second: dim at 0, bright at 0.25s, dim at 0.5s.
  const wave = (1 - Math.cos(clock * Math.PI * 4)) / 2;
  return 0.45 + 0.55 * wave;
}

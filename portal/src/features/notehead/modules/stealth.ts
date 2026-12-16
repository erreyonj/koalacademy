/**
 * 8th Tail stealth: a short cloak with a draining gauge. While engaged the
 * ship is invisible to watcher cones, and a chase already walking gives up.
 * This module only owns engage, drain, and pulse.
 */

export const STEALTH_CAP = 64;
/** Gauge points lost each second the cloak is up. A full bar lasts 8 seconds. */
export const STEALTH_DECAY_PER_SEC = 8;
/**
 * Points restored each second the cloak is down. Exhausting the bar and
 * dropping it with some left both fill back at this rate, and the cloak
 * stays off until the bar is full.
 */
export const STEALTH_RECOVER_PER_SEC = STEALTH_DECAY_PER_SEC;
/** Source loop was authored at this tempo; scale playback to the level BPM. */
export const METRONOME_BPM = 115;

export interface StealthState {
  engaged: boolean;
  /** 0..STEALTH_CAP. Drains while engaged. Refills while the cloak is down. */
  gauge: number;
}

export function idleStealth(): StealthState {
  return { engaged: false, gauge: STEALTH_CAP };
}

/** The cloak can turn on only from a full bar. */
export function stealthReady(state: StealthState): boolean {
  return !state.engaged && state.gauge >= STEALTH_CAP;
}

/**
 * HUD reading for a tail meter. Armed and ready shows the full charge.
 * Engaged, or refilling after a use, shows the live gauge. Null hides it.
 */
export function stealthHud(
  armedTail: string | null,
  state: StealthState,
): number | null {
  if (state.engaged || state.gauge < STEALTH_CAP) return state.gauge;
  if (armedTail === "eighth") return STEALTH_CAP;
  return null;
}

export function engageStealth(prev: StealthState = idleStealth()): StealthState {
  if (!stealthReady(prev)) return { engaged: false, gauge: prev.gauge };
  return { engaged: true, gauge: STEALTH_CAP };
}

/** Cloak off. The gauge stays so a partial bar can refill. */
export function disengageStealth(prev: StealthState = idleStealth()): StealthState {
  return { engaged: false, gauge: prev.gauge };
}

/** Press on the stick: on from a full bar, off keeps whatever is left. */
export function toggleStealth(prev: StealthState): StealthState {
  if (prev.engaged) return disengageStealth(prev);
  return engageStealth(prev);
}

/**
 * Drain while the cloak is up, refill while it is down. Call only with
 * played time (skip while the radial, menu, story, or a region fade is
 * holding the sim). An empty bar ends the cloak and starts the same refill.
 */
export function stepStealth(state: StealthState, dt: number): StealthState {
  const step = Math.max(0, dt);
  if (step === 0) return state;
  if (state.engaged) {
    const gauge = state.gauge - STEALTH_DECAY_PER_SEC * step;
    if (gauge <= 0) return { engaged: false, gauge: 0 };
    return { engaged: true, gauge };
  }
  if (state.gauge >= STEALTH_CAP) return state;
  return {
    engaged: false,
    gauge: Math.min(STEALTH_CAP, state.gauge + STEALTH_RECOVER_PER_SEC * step),
  };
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

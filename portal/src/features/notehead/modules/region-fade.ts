/**
 * The picture between regions. Fade the current one out, hold on black long
 * enough that the cut is not a blink, then fade the next one in. `swap` runs
 * while the veil is opaque, so the new region never flashes on.
 *
 * Same-level restarts do not call this. Reduced motion swaps immediately.
 */

export const REGION_FADE_OUT_MS = 240;
export const REGION_FADE_HOLD_MS = 90;
export const REGION_FADE_IN_MS = 320;

export type RegionFadePhase = "idle" | "out" | "hold" | "in";

export function regionVeilClass(phase: RegionFadePhase): string {
  return `notehead-region-veil is-${phase}`;
}

export interface RegionFadeController {
  phase(): RegionFadePhase;
  /** The outgoing picture should stay put, and the sim should wait. */
  holding(): boolean;
  play(args: {
    reduce: boolean;
    swap: () => void;
    onPhase: (phase: RegionFadePhase) => void;
  }): void;
  /** Drop a fade in progress. `silent` skips the phase callback (unmount). */
  cancel(silent?: boolean): void;
}

export function createRegionFade(): RegionFadeController {
  let gen = 0;
  let phase: RegionFadePhase = "idle";
  let pending: (() => void) | null = null;
  let notify: (phase: RegionFadePhase) => void = () => {};
  let timers: ReturnType<typeof setTimeout>[] = [];

  const clearTimers = () => {
    for (const timer of timers) clearTimeout(timer);
    timers = [];
  };

  const setPhase = (next: RegionFadePhase) => {
    phase = next;
    notify(next);
  };

  return {
    phase: () => phase,
    holding: () => phase === "out" || phase === "hold",
    cancel(silent = false) {
      gen += 1;
      clearTimers();
      pending = null;
      phase = "idle";
      if (!silent) notify("idle");
    },
    play({ reduce, swap, onPhase }) {
      notify = onPhase;
      if (reduce) {
        gen += 1;
        clearTimers();
        pending = null;
        if (phase !== "idle") setPhase("idle");
        swap();
        return;
      }
      // Still fading out: the latest destination wins, under the same veil.
      if (phase === "out") {
        pending = swap;
        return;
      }
      // Already black: land the new region now. The fade-in is still ahead.
      if (phase === "hold") {
        swap();
        return;
      }
      clearTimers();
      const token = ++gen;
      pending = swap;
      setPhase("out");
      timers.push(
        setTimeout(() => {
          if (token !== gen) return;
          setPhase("hold");
          const fn = pending;
          pending = null;
          fn?.();
          timers.push(
            setTimeout(() => {
              if (token !== gen) return;
              setPhase("in");
              timers.push(
                setTimeout(() => {
                  if (token !== gen) return;
                  setPhase("idle");
                }, REGION_FADE_IN_MS),
              );
            }, REGION_FADE_HOLD_MS),
          );
        }, REGION_FADE_OUT_MS),
      );
    },
  };
}

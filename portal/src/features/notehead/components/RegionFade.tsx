"use client";

import { useEffect, useRef, useState, type CSSProperties } from "react";
import { settingsStore } from "../modules/settings";
import {
  REGION_FADE_IN_MS,
  REGION_FADE_OUT_MS,
  createRegionFade,
  regionVeilClass,
  type RegionFadeController,
  type RegionFadePhase,
} from "../modules/region-fade";

/** The player's reduce-motion setting, or the system one. */
export function regionFadeReduced(): boolean {
  const system =
    typeof window !== "undefined" &&
    window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  return system || settingsStore.get().reduceMotion;
}

/**
 * One fade controller for a surface (the game, the playtest). The phase is
 * what `RegionFade` paints. `play` runs around the actual region swap.
 */
export function useRegionFade(): {
  phase: RegionFadePhase;
  play: (swap: () => void) => void;
  holding: () => boolean;
  cancel: () => void;
} {
  const ref = useRef<RegionFadeController | null>(null);
  if (!ref.current) ref.current = createRegionFade();
  const fade = ref.current;
  const [phase, setPhase] = useState<RegionFadePhase>("idle");

  useEffect(() => {
    return () => fade.cancel(true);
  }, [fade]);

  return {
    phase,
    play: (swap) => {
      fade.play({
        reduce: regionFadeReduced(),
        swap,
        onPhase: setPhase,
      });
    },
    holding: () => fade.holding(),
    cancel: () => {
      fade.cancel();
      setPhase("idle");
    },
  };
}

/**
 * The black veil over a region. Out fades it up, hold keeps it there, in
 * fades it away. Drop it over whatever picture should not cut.
 */
export function RegionFade({ phase }: { phase: RegionFadePhase }) {
  return (
    <div
      className={regionVeilClass(phase)}
      data-region-fade={phase}
      data-testid="region-fade"
      aria-hidden="true"
      style={
        {
          "--nh-region-fade-out": `${REGION_FADE_OUT_MS}ms`,
          "--nh-region-fade-in": `${REGION_FADE_IN_MS}ms`,
        } as CSSProperties
      }
    />
  );
}

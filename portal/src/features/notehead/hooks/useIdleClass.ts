"use client";

import { useEffect, type RefObject } from "react";

/**
 * Puts `className` on the root after `ms` without pointer, key or wheel
 * activity, and takes it off on the next activity. Separate from
 * `useIdleAttract`, which has its own, shorter clock and walks the HUD.
 */
export function useIdleClass(
  rootRef: RefObject<HTMLElement | null>,
  className: string,
  ms: number,
): void {
  useEffect(() => {
    const root = rootRef.current;
    if (!root) return;

    let timer = 0;
    const arm = () => {
      root.classList.remove(className);
      window.clearTimeout(timer);
      timer = window.setTimeout(() => root.classList.add(className), ms);
    };

    const opts: AddEventListenerOptions = { capture: true, passive: true };
    const events = ["pointerdown", "pointermove", "keydown", "wheel", "touchstart"] as const;
    for (const type of events) root.addEventListener(type, arm, opts);
    arm();

    return () => {
      window.clearTimeout(timer);
      root.classList.remove(className);
      for (const type of events) root.removeEventListener(type, arm, opts);
    };
  }, [rootRef, className, ms]);
}

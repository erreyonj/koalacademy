"use client";

import {
  type CSSProperties,
  type PointerEvent as ReactPointerEvent,
  useRef,
  useState,
} from "react";
import { Map } from "lucide-react";

/** Downward travel (px) before a pull opens the planet map. */
const PULL_LOCK_PX = 72;
/** How far the knob can travel while dragging. */
const PULL_MAX_PX = 96;
/** Movement under this is a tap, which opens this level's map. */
const TAP_PX = 14;

/**
 * Left-gutter map control. A tap opens this level. A pull down past the
 * lock opens the planet map.
 */
export function MapStick({
  open,
  pulse = false,
  onTap,
  onPullDown,
}: {
  /** This level's map is showing. */
  open: boolean;
  /** The order lesson is waiting for a tap on this button. */
  pulse?: boolean;
  onTap: () => void;
  onPullDown: () => void;
}) {
  const pullActiveRef = useRef(false);
  const startRef = useRef({ x: 0, y: 0 });
  const [pullY, setPullY] = useState(0);

  const endPull = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (!pullActiveRef.current) return;
    pullActiveRef.current = false;
    try {
      event.currentTarget.releasePointerCapture(event.pointerId);
    } catch {
      // Already released.
    }
    const dx = event.clientX - startRef.current.x;
    const dy = event.clientY - startRef.current.y;
    setPullY(0);
    if (Math.max(0, dy) >= PULL_LOCK_PX) {
      onPullDown();
      return;
    }
    if (Math.hypot(dx, dy) < TAP_PX) onTap();
  };

  return (
    <div
      className={["nh-map-stick", open ? "is-open" : "", pulse ? "is-gi-pulse" : "", pullY > 0 ? "is-pulling" : ""]
        .filter(Boolean)
        .join(" ")}
      data-testid="map-stick"
      data-open={open ? "1" : "0"}
      style={
        pullY > 0
          ? ({ "--nh-map-pull": `${pullY}px` } as CSSProperties)
          : undefined
      }
      onPointerDown={(event) => {
        if (event.button !== 0) return;
        event.preventDefault();
        event.stopPropagation();
        pullActiveRef.current = true;
        startRef.current = { x: event.clientX, y: event.clientY };
        setPullY(0);
        try {
          event.currentTarget.setPointerCapture(event.pointerId);
        } catch {
          // Synthetic pointers have nothing to capture.
        }
      }}
      onPointerMove={(event) => {
        if (!pullActiveRef.current) return;
        const dy = Math.max(
          0,
          Math.min(PULL_MAX_PX, event.clientY - startRef.current.y),
        );
        setPullY(dy);
      }}
      onPointerUp={endPull}
      onPointerCancel={endPull}
    >
      <button
        type="button"
        className="nh-map-stick-knob"
        data-testid="map-stick-knob"
        aria-label={
          open
            ? "Close level map. Pull down for the planet map."
            : "Level map. Pull down for the planet map."
        }
        aria-pressed={open}
        tabIndex={-1}
      >
        <Map size={16} strokeWidth={2.2} aria-hidden="true" />
      </button>
    </div>
  );
}

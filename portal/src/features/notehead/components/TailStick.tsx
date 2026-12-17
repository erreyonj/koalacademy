"use client";

import {
  type CSSProperties,
  type PointerEvent as ReactPointerEvent,
  useEffect,
  useRef,
  useState,
} from "react";
import ethArt from "../assets/art/notehead-ship-eth.png";
import noneArt from "../assets/art/notehead-ship-none.png";

/** Downward travel (px) before the Note-Tail overlay locks open. */
const PULL_LOCK_PX = 72;
/** How far the knob can travel while dragging. */
const PULL_MAX_PX = 96;
/** Movement under this is a tap, which engages the current tail. */
const TAP_PX = 14;
/** Icon distance from the fan hinge, in px. */
const FAN_RADIUS = 86;
/** Degrees between neighboring tails. The selected one sits at 0, level with the stick. */
const SLOT_STEP_DEG = 36;
/** Vertical travel that rotates the wheel one slot. */
const SWIPE_PX = 28;

/** Bare ship is the Anachrometer. Eighth is the collected 8th Tail. */
export type TailChoice = "none" | "eighth";

type TailSlotId = "none" | "quarter" | "eighth" | "sixteenth" | "half";

/**
 * Wheel order. Swipe up brings the next slot into the center.
 * Starts on no tail. Only the bare ship and the gathered 8th Tail have art.
 * The others show a build mark.
 */
const SLOTS: { id: TailSlotId; art: string | null; playable: TailChoice }[] = [
  { id: "none", art: noneArt.src, playable: "none" },
  { id: "quarter", art: null, playable: "none" },
  { id: "eighth", art: ethArt.src, playable: "eighth" },
  { id: "sixteenth", art: null, playable: "none" },
  { id: "half", art: null, playable: "none" },
];

const NONE_SLOT = SLOTS.findIndex((slot) => slot.id === "none");

/**
 * Left-side Note-Tail stick.
 * Pull down past the lock to open a gray overlay with a radial of tail icons
 * beside the stick. The selected tail sits in the center, level with the
 * stick. Swipe up or down to rotate the wheel. After the overlay closes, a
 * tap on the stick engages that tail.
 */
export function TailStick({
  open,
  engaged,
  onLockOpen,
  onClose,
  onArm,
  onEngage,
  variant = "gutter",
}: {
  open: boolean;
  engaged: boolean;
  /** Fired once the stick is pulled far enough to lock the overlay. */
  onLockOpen: () => void;
  onClose: () => void;
  /** The tail marked current. A metered tail can show its meter before engage. */
  onArm?: (tail: TailChoice) => void;
  /** Tap, after a tail has been chosen and the overlay is closed. */
  onEngage: (tail: TailChoice) => void;
  /** `gutter` sits beside the game frame; `overlay` sits on the playtest edge. */
  variant?: "gutter" | "overlay";
}) {
  const rootRef = useRef<HTMLDivElement>(null);
  const pullActiveRef = useRef(false);
  const startRef = useRef({ x: 0, y: 0 });
  const [pullY, setPullY] = useState(0);
  const [current, setCurrent] = useState<TailChoice | null>(null);
  const [slot, setSlot] = useState(NONE_SLOT);
  const slotRef = useRef(slot);
  slotRef.current = slot;
  const onArmRef = useRef(onArm);
  onArmRef.current = onArm;
  const gestureRef = useRef<{ x: number; y: number } | null>(null);
  const gestureMovedRef = useRef(false);
  const [anchor, setAnchor] = useState<{ x: number; y: number } | null>(null);
  const [spotlight, setSpotlight] = useState<{ x: number; y: number } | null>(
    null,
  );

  useEffect(() => {
    if (!open) {
      setSpotlight(null);
      setAnchor(null);
      return;
    }
    const sync = () => {
      const knob = rootRef.current?.querySelector(".nh-tail-stick-knob");
      if (knob) {
        const box = knob.getBoundingClientRect();
        setAnchor({
          x: box.right + 4,
          y: box.top + box.height / 2,
        });
      }
      const ship =
        document.querySelector<SVGElement>('[data-testid="level-ship"]') ??
        document.querySelector<SVGElement>('[data-testid="playtest-ship"]');
      if (!ship) {
        setSpotlight(null);
        return;
      }
      const box = ship.getBoundingClientRect();
      setSpotlight({
        x: box.left + box.width / 2,
        y: box.top + box.height / 2,
      });
    };
    sync();
    const id = window.setInterval(sync, 120);
    window.addEventListener("resize", sync);
    return () => {
      window.clearInterval(id);
      window.removeEventListener("resize", sync);
    };
  }, [open]);

  const armSlot = (index: number) => {
    const next = ((index % SLOTS.length) + SLOTS.length) % SLOTS.length;
    const chosen = SLOTS[next];
    if (!chosen) return;
    setSlot(next);
    setCurrent(chosen.playable);
    onArmRef.current?.(chosen.playable);
  };

  useEffect(() => {
    if (!open) return;
    armSlot(slotRef.current);
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault();
        event.stopImmediatePropagation();
        onClose();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onClose]);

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
    const down = Math.max(0, dy);
    setPullY(0);
    if (down >= PULL_LOCK_PX) {
      onLockOpen();
      return;
    }
    if (Math.hypot(dx, dy) < TAP_PX && current) onEngage(current);
  };

  const hint = engaged ? "on" : current ? "tap" : "pull";

  return (
    <>
      <div
        ref={rootRef}
        className={[
          "nh-tail-stick",
          `nh-tail-stick--${variant}`,
          open ? "is-open" : "",
          engaged ? "is-engaged" : "",
          current === "eighth" && !engaged ? "is-armed" : "",
          pullY > 0 ? "is-pulling" : "",
        ]
          .filter(Boolean)
          .join(" ")}
        data-testid="tail-stick"
        data-open={open ? "1" : "0"}
        data-engaged={engaged ? "1" : "0"}
        data-current={current ?? ""}
        style={
          pullY > 0
            ? ({ "--nh-tail-pull": `${pullY}px` } as CSSProperties)
            : undefined
        }
        onPointerDown={(event) => {
          if (event.button !== 0) return;
          if (open) return;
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
          className="nh-tail-stick-knob"
          data-tail-stick-hit=""
          data-testid="tail-stick-knob"
          aria-label={
            engaged
              ? "8th Tail on"
              : current === "eighth"
                ? "Engage 8th Tail"
                : current === "none"
                  ? "Anachrometer only"
                  : "Note-Tail stick"
          }
          aria-pressed={engaged}
          tabIndex={-1}
        >
          <StickGlyph />
        </button>
        <span className="nh-tail-stick-hint" aria-hidden="true">
          {hint}
        </span>
      </div>

      {open ? (
        <div
          className="nh-tail-veil"
          data-testid="tail-radial"
          role="dialog"
          aria-modal="true"
          aria-label="Note-Tail select"
          style={
            spotlight
              ? ({
                  "--nh-tail-spot-x": `${spotlight.x}px`,
                  "--nh-tail-spot-y": `${spotlight.y}px`,
                } as CSSProperties)
              : undefined
          }
          onPointerDown={(event) => {
            if (event.button !== 0) return;
            event.preventDefault();
            gestureMovedRef.current = false;
            gestureRef.current = { x: event.clientX, y: event.clientY };
            try {
              event.currentTarget.setPointerCapture(event.pointerId);
            } catch {
              // Synthetic pointers have nothing to capture.
            }
          }}
          onPointerMove={(event) => {
            const start = gestureRef.current;
            if (!start) return;
            if (
              Math.hypot(event.clientX - start.x, event.clientY - start.y) > 10
            ) {
              gestureMovedRef.current = true;
            }
          }}
          onPointerUp={(event) => {
            const start = gestureRef.current;
            gestureRef.current = null;
            if (!start) return;
            const dx = event.clientX - start.x;
            const dy = event.clientY - start.y;
            if (Math.abs(dy) >= SWIPE_PX && Math.abs(dy) > Math.abs(dx)) {
              armSlot(slotRef.current + (dy < 0 ? 1 : -1));
              return;
            }
            const onFan =
              event.target instanceof Element &&
              event.target.closest(".nh-tail-fan");
            if (!gestureMovedRef.current && !onFan) onClose();
          }}
          onPointerCancel={() => {
            gestureRef.current = null;
          }}
        >
          <div
            className="nh-tail-fan"
            data-testid="tail-fan"
            data-slot={SLOTS[slot]?.id ?? ""}
            style={
              anchor
                ? { left: anchor.x, top: anchor.y }
                : { visibility: "hidden" }
            }
          >
            <div className="nh-tail-fan-disk" aria-hidden="true" />
            {SLOTS.map((tail, index) => {
              const center = index === slot;
              return (
                <button
                  key={tail.id}
                  type="button"
                  className={[
                    "nh-tail-icon",
                    center ? "is-current" : "",
                    tail.art ? "" : "is-unknown",
                  ]
                    .filter(Boolean)
                    .join(" ")}
                  style={iconPlace(index, slot, SLOTS.length)}
                  data-tail-icon={tail.id}
                  data-testid={`tail-icon-${tail.id}`}
                  data-center={center ? "1" : "0"}
                  data-unknown={tail.art ? "0" : "1"}
                  aria-pressed={center}
                  aria-label={tail.art ? "Tail" : "Unknown tail"}
                  onClick={(event) => {
                    event.stopPropagation();
                    if (gestureMovedRef.current) return;
                    armSlot(index);
                  }}
                >
                  {tail.art ? <TailArt src={tail.art} /> : <UnknownTail />}
                </button>
              );
            })}
          </div>
        </div>
      ) : null}
    </>
  );
}

/** Circle with a wrench, for a tail that has not been gathered. */
function UnknownTail() {
  return (
    <svg
      className="nh-tail-icon-unknown"
      viewBox="0 0 24 24"
      aria-hidden="true"
    >
      <circle
        cx="12"
        cy="12"
        r="8.7"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.6"
      />
      <g
        transform="rotate(-40 12 12)"
        fill="none"
        stroke="currentColor"
        strokeWidth="2.15"
        strokeLinecap="round"
        strokeLinejoin="round"
      >
        <path d="M9.2 7.2A3.2 3.2 0 1 0 14.8 7.2" />
        <path d="M12 10.4v5.9" />
      </g>
    </svg>
  );
}

function TailArt({ src }: { src: string }) {
  return (
    <span className="nh-tail-icon-art">
      <img className="nh-tail-icon-fit" src={src} alt="" draggable={false} />
    </span>
  );
}

/**
 * The selected slot sits at angle 0, to the right of the stick and level with it.
 * The others step up and down the right-hand arc.
 */
function iconPlace(index: number, selected: number, count: number): CSSProperties {
  let delta = index - selected;
  if (delta > count / 2) delta -= count;
  if (delta < -count / 2) delta += count;
  const rad = (delta * SLOT_STEP_DEG * Math.PI) / 180;
  return {
    left: Math.cos(rad) * FAN_RADIUS,
    top: Math.sin(rad) * FAN_RADIUS,
  };
}

function StickGlyph() {
  return (
    <svg
      viewBox="0 0 24 24"
      width="100%"
      height="100%"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.6"
      strokeLinecap="round"
      aria-hidden="true"
    >
      <circle cx="12" cy="9" r="4.2" />
      <path d="M12 13.2v6.2" />
      <path d="M9.2 17.6h5.6" />
    </svg>
  );
}

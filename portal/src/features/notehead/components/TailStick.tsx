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

/** Bare ship is the Anachrometer. Eighth is the collected 8th Tail. */
export type TailChoice = "none" | "eighth";

const TAILS: { id: TailChoice; label: string }[] = [
  { id: "none", label: "Anachrometer" },
  { id: "eighth", label: "8th Tail" },
];

/**
 * Left-side Note-Tail stick.
 * Pull down past the lock to open a gray overlay with a radial of tail icons
 * beside the stick. A click there only marks the current tail. After the
 * overlay closes, a tap on the stick engages that tail.
 */
export function TailStick({
  open,
  engaged,
  onLockOpen,
  onClose,
  onEngage,
  variant = "gutter",
}: {
  open: boolean;
  engaged: boolean;
  /** Fired once the stick is pulled far enough to lock the overlay. */
  onLockOpen: () => void;
  onClose: () => void;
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

  useEffect(() => {
    if (!open) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault();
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
            if (
              event.target instanceof Element &&
              event.target.closest(".nh-tail-fan")
            ) {
              return;
            }
            event.preventDefault();
            event.stopPropagation();
            onClose();
          }}
        >
          <div
            className="nh-tail-fan"
            data-testid="tail-fan"
            style={
              anchor
                ? { left: anchor.x, top: anchor.y }
                : { visibility: "hidden" }
            }
            onPointerDown={(event) => event.stopPropagation()}
          >
            <div className="nh-tail-fan-disk" aria-hidden="true" />
            {TAILS.map((tail, index) => (
              <button
                key={tail.id}
                type="button"
                className={[
                  "nh-tail-icon",
                  current === tail.id ? "is-current" : "",
                ]
                  .filter(Boolean)
                  .join(" ")}
                style={iconPlace(index, TAILS.length)}
                data-tail-icon={tail.id}
                data-testid={`tail-icon-${tail.id}`}
                aria-pressed={current === tail.id}
                aria-label={tail.label}
                onClick={(event) => {
                  event.stopPropagation();
                  setCurrent(tail.id);
                }}
              >
                <TailArt id={tail.id} />
              </button>
            ))}
          </div>
        </div>
      ) : null}
    </>
  );
}

function TailArt({ id }: { id: TailChoice }) {
  const art = id === "eighth" ? ethArt : noneArt;
  return (
    <span className="nh-tail-icon-art">
      <img
        className="nh-tail-icon-fit"
        src={art.src}
        alt=""
        draggable={false}
      />
    </span>
  );
}

/** Place an icon on the right-hand arc, hinged at the stick. */
function iconPlace(index: number, count: number): CSSProperties {
  const spread = count <= 1 ? 0 : 130;
  const start = -spread / 2;
  const step = count <= 1 ? 0 : spread / (count - 1);
  const rad = ((start + step * index) * Math.PI) / 180;
  const x = Math.cos(rad) * FAN_RADIUS;
  const y = Math.sin(rad) * FAN_RADIUS;
  return {
    left: x,
    top: y,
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

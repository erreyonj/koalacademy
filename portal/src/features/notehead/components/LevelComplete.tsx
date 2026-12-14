"use client";

import {
  useEffect,
  useRef,
  type KeyboardEvent as ReactKeyboardEvent,
  type PointerEvent as ReactPointerEvent,
} from "react";
import ethArt from "../assets/art/notehead-ship-eth-blue.png";
import restArt from "../assets/reference/ship/notehead-ship-blue-rest-1.png";
import halfArt from "../assets/reference/ship/notehead-ship-hlf-blue.png";
import pulseArt from "../assets/reference/ship/notehead-ship-energy-pulse-tail.png";
import quarterArt from "../assets/reference/ship/notehead-ship-qtr-blue.png";
import sixteenthArt from "../assets/reference/ship/notehead-ship-sxth-blue.png";
import type { LevelReport } from "../modules/level-report";
import "../notehead-menu.css";

const SRC_W = 1920;
const SRC_H = 1080;
/** Same crop as the floating eighth Note-Tail. */
const ETH_FRAME = { x: 787, y: 366, w: 403, h: 369 };

const TAIL_ART: Record<string, string> = {
  none: restArt.src,
  quarter: quarterArt.src,
  half: halfArt.src,
  sixteenth: sixteenthArt.src,
  pulse: pulseArt.src,
};

/**
 * Review shown when a public level's goal is met. Stats first, then the
 * Notehead wearing the tail it flew with the longest.
 */
export function LevelComplete({
  report,
  onClose,
}: {
  report: LevelReport;
  onClose: () => void;
}) {
  const windowRef = useRef<HTMLDivElement>(null);
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  useEffect(() => {
    const before = document.activeElement;
    windowRef.current?.focus();
    return () => {
      if (before instanceof HTMLElement) before.focus();
    };
  }, []);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== "Escape" || event.repeat) return;
      event.preventDefault();
      event.stopPropagation();
      onCloseRef.current();
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, []);

  const stop = (event: ReactPointerEvent<HTMLDivElement>) =>
    event.stopPropagation();

  const onKeyDown = (event: ReactKeyboardEvent<HTMLDivElement>) => {
    if (event.key === "Escape") event.preventDefault();
  };

  return (
    <div
      className="nh-menu nh-level-complete"
      data-testid="level-complete"
      onPointerDown={stop}
      onPointerMove={stop}
      onPointerUp={stop}
      onKeyDown={onKeyDown}
    >
      <div className="nh-menu-scrim" aria-hidden="true" onClick={onClose} />
      <div
        ref={windowRef}
        className="nh-menu-window nh-level-complete-window"
        role="dialog"
        aria-modal="true"
        aria-label={`Level complete, ${report.levelLabel}`}
        tabIndex={-1}
      >
        <span className="nh-menu-corner" data-corner="tl" aria-hidden="true" />
        <span className="nh-menu-corner" data-corner="tr" aria-hidden="true" />
        <span className="nh-menu-corner" data-corner="bl" aria-hidden="true" />
        <span className="nh-menu-corner" data-corner="br" aria-hidden="true" />

        <header className="nh-menu-header">
          <div className="nh-menu-heading">
            <span className="nh-eyebrow">{report.levelLabel}</span>
            <h2 className="nh-menu-title">Level complete</h2>
          </div>
        </header>

        <div className="nh-level-complete-body">
          <p className="nh-level-complete-goal">{report.goalLabel}</p>
          <dl className="nh-level-complete-stats">
            {report.rows.map((row) => (
              <div key={row.id} className="nh-level-complete-row">
                <dt>{row.label}</dt>
                <dd>{row.value}</dd>
              </div>
            ))}
          </dl>

          <section className="nh-level-complete-hero" aria-label="Most used Note-Tail">
            <p className="nh-eyebrow">Most used Note-Tail</p>
            <div className="nh-level-complete-art" aria-hidden="true">
              {report.hero.kind === "eighth" ? (
                <svg
                  className="nh-level-complete-ship"
                  viewBox={`${ETH_FRAME.x} ${ETH_FRAME.y} ${ETH_FRAME.w} ${ETH_FRAME.h}`}
                  overflow="visible"
                >
                  <image
                    href={ethArt.src}
                    width={SRC_W}
                    height={SRC_H}
                    preserveAspectRatio="none"
                  />
                </svg>
              ) : (
                <img
                  className="nh-level-complete-plate"
                  src={TAIL_ART[report.hero.kind] ?? TAIL_ART.none}
                  alt=""
                />
              )}
            </div>
            <h3 className="nh-level-complete-tail">{report.hero.name}</h3>
            <p className="nh-level-complete-detail">{report.hero.detail}</p>
          </section>

          <button
            type="button"
            className="nh-level-complete-continue"
            data-testid="level-complete-continue"
            onClick={onClose}
          >
            Continue
          </button>
        </div>
      </div>
    </div>
  );
}

"use client";

import {
  useEffect,
  useRef,
  type KeyboardEvent as ReactKeyboardEvent,
  type PointerEvent as ReactPointerEvent,
} from "react";
import { X } from "lucide-react";
import ethArt from "../assets/art/notehead-ship-eth-blue.png";
import "../notehead-menu.css";

const SRC_W = 1920;
const SRC_H = 1080;
/** Same crop as the floating Note-Tail pickup. */
const FRAME = { x: 787, y: 366, w: 403, h: 369 };

const CAPTAIN = "Captain LittleCastle";
const QUOTE =
  "8th Note Tail acquired... Hmm. What does it do again? Where's my ship schematics?...";

/**
 * Review dialog after the 8th Note-Tail is gathered. Menu glass shell, ship
 * art, and a Captain line until the ability list is ready.
 */
export function NoteTailSpec({ onClose }: { onClose: () => void }) {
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
      className="nh-menu nh-tail-spec"
      data-testid="note-tail-spec"
      onPointerDown={stop}
      onPointerMove={stop}
      onPointerUp={stop}
      onKeyDown={onKeyDown}
    >
      <div className="nh-menu-scrim" aria-hidden="true" onClick={onClose} />
      <div
        ref={windowRef}
        className="nh-menu-window nh-tail-spec-window"
        role="dialog"
        aria-modal="true"
        aria-label="8th Note Tail"
        tabIndex={-1}
      >
        <span className="nh-menu-corner" data-corner="tl" aria-hidden="true" />
        <span className="nh-menu-corner" data-corner="tr" aria-hidden="true" />
        <span className="nh-menu-corner" data-corner="bl" aria-hidden="true" />
        <span className="nh-menu-corner" data-corner="br" aria-hidden="true" />

        <header className="nh-menu-header">
          <div className="nh-menu-heading">
            <span className="nh-eyebrow">Ship systems</span>
            <h2 className="nh-menu-title">8th Note Tail</h2>
          </div>
          <button
            type="button"
            className="nh-menu-close"
            aria-label="Close Note Tail schematics"
            data-testid="note-tail-spec-close"
            onClick={onClose}
          >
            <X size={18} strokeWidth={2.4} aria-hidden="true" />
          </button>
        </header>

        <div className="nh-tail-spec-body" onClick={onClose}>
          <div className="nh-tail-spec-art" aria-hidden="true">
            <svg
              className="nh-tail-spec-ship"
              viewBox={`${FRAME.x} ${FRAME.y} ${FRAME.w} ${FRAME.h}`}
              overflow="visible"
            >
              <image
                href={ethArt.src}
                width={SRC_W}
                height={SRC_H}
                preserveAspectRatio="none"
              />
            </svg>
          </div>

          <div className="nh-tail-spec-quote">
            <p className="notehead-cutscene-speaker">{CAPTAIN}</p>
            <p className="nh-tail-spec-line">{QUOTE}</p>
            <p className="nh-tail-spec-prompt" aria-hidden="true">
              tap to continue
            </p>
          </div>
        </div>
      </div>
    </div>
  );
}

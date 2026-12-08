"use client";

import { useEffect, useRef, useState } from "react";
import type { PitchName } from "../modules/sim";

const CIPHER_LETTERS = ["A", "B", "C", "D", "E", "F", "G"] as const;
const FADE_MS = 140;
const SPIN_MS = 220;
const LOCK_STEP_MS = 110;
const SCRAMBLE_MS = 50;

function prefersReducedMotion(): boolean {
  return (
    typeof window !== "undefined" &&
    window.matchMedia("(prefers-reduced-motion: reduce)").matches
  );
}

function splitPitch(pitch: PitchName): { letter: string; octave: string } {
  const octave = pitch.match(/\d+$/)?.[0] ?? "";
  return { letter: pitch.slice(0, pitch.length - octave.length), octave };
}

export function IntervalHud({
  pitches,
  regen,
  accent,
  onPlay,
}: {
  pitches: readonly PitchName[];
  regen: number | null;
  accent: boolean;
  onPlay: (pitches: readonly PitchName[]) => void;
}) {
  const targetKey = pitches.join(",");
  const [display, setDisplay] = useState<readonly PitchName[]>(pitches);
  const displayRef = useRef(display);
  displayRef.current = display;
  const [mode, setMode] = useState<"fade" | "spin" | "hold">("spin");
  const [locked, setLocked] = useState(0);
  const [tick, setTick] = useState(0);

  useEffect(() => {
    if (targetKey === displayRef.current.join(",")) return;
    if (prefersReducedMotion()) {
      setDisplay(pitches);
      setLocked(pitches.length);
      setMode("hold");
      return;
    }
    setMode("fade");
    const swap = window.setTimeout(() => {
      setDisplay(pitches);
      setLocked(0);
      setTick(0);
      setMode("spin");
    }, FADE_MS);
    return () => window.clearTimeout(swap);
  }, [targetKey, pitches]);

  useEffect(() => {
    if (mode !== "spin") return;
    if (prefersReducedMotion() || display.length === 0) {
      setLocked(display.length);
      setMode("hold");
      return;
    }
    const scramble = window.setInterval(() => {
      setTick((n) => n + 1);
    }, SCRAMBLE_MS);
    const locks = display.map((_, index) =>
      window.setTimeout(() => {
        setLocked(index + 1);
      }, SPIN_MS + index * LOCK_STEP_MS),
    );
    const done = window.setTimeout(
      () => {
        window.clearInterval(scramble);
        setMode("hold");
      },
      SPIN_MS + display.length * LOCK_STEP_MS,
    );
    return () => {
      window.clearInterval(scramble);
      locks.forEach((id) => window.clearTimeout(id));
      window.clearTimeout(done);
    };
  }, [mode, display]);

  const label =
    pitches.length >= 2 ? `Interval ${pitches.join(" ")}` : "Interval";

  return (
    <button
      type="button"
      className={`notehead-interval-btn${accent ? " is-gi-pulse" : ""}`}
      data-testid="interval-hud"
      data-empty={pitches.length === 0 ? "true" : "false"}
      data-idle-flash=""
      aria-label={label}
      onClick={() => {
        if (pitches.length >= 2) onPlay(pitches);
      }}
    >
      <span>interval:</span>
      <span
        className={`notehead-interval-pitches${mode === "fade" ? " is-fading" : ""}`}
      >
        {display.map((pitch, index) => {
          const lockedIn = index < locked;
          const { letter, octave } = splitPitch(pitch);
          const glyph = lockedIn
            ? letter
            : CIPHER_LETTERS[(tick + index * 2) % CIPHER_LETTERS.length];
          return (
            <span key={`${pitch}-${index}`} className="notehead-interval-slot">
              {index > 0 ? (
                <span className="notehead-interval-sep">→</span>
              ) : null}
              <strong
                className={
                  lockedIn ? undefined : "notehead-interval-glyph is-scrambling"
                }
              >
                {glyph}
                {lockedIn && octave ? <sub>{octave}</sub> : null}
              </strong>
            </span>
          );
        })}
      </span>
      {regen !== null ? (
        <span className="notehead-interval-sep" data-testid="interval-regen">
          resets in {regen}s
        </span>
      ) : null}
    </button>
  );
}

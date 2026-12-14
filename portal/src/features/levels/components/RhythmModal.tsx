"use client";

import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { X } from "lucide-react";
import {
  DropdownMenu,
  DropdownMenuCheckboxItem,
  DropdownMenuContent,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { NotationStaff } from "@/components/notation/NotationStaff";
import type { HitEvent } from "@/components/notation/renderScore";
import { eventBeats, measureBeats } from "@/lib/notation/parse";
import { removeEvent, replaceEvent } from "@/lib/notation/score";
import type { Duration, ScoreEvent, ScoreExcerpt } from "@/lib/notation/types";
import type { WatcherRhythmSlot } from "../types";
import { eventLabel, scoreFromSlots, slotsFromScore } from "../rhythm-edit";

type RhythmCursor = "note" | "rest" | "erase";

const CURSORS: { id: RhythmCursor; label: string }[] = [
  { id: "note", label: "Note" },
  { id: "rest", label: "Rest" },
  { id: "erase", label: "Erase" },
];

const DURATIONS: { id: Duration; label: string }[] = [
  { id: "q", label: "Quarter" },
  { id: "8", label: "Eighth" },
  { id: "16", label: "16th" },
];

const EXTRAS: { id: "dotted" | "triplets"; label: string }[] = [
  { id: "dotted", label: "Dotted" },
  { id: "triplets", label: "Triplets" },
];

const PITCH = "G4";
const BEAT = 1;

/**
 * One-beat staff for a Watcher's attack rhythm. The staff and cursor buttons
 * are the notation tool's. Close discards the draft. Set Rhythm writes attacks.
 */
export function RhythmModal({
  slots,
  onClose,
  onSet,
}: {
  slots: readonly WatcherRhythmSlot[];
  onClose: () => void;
  onSet: (slots: WatcherRhythmSlot[]) => void;
}) {
  const [cursor, setCursor] = useState<RhythmCursor>("note");
  const [duration, setDuration] = useState<Duration>("q");
  const [dotted, setDotted] = useState(false);
  const [triplets, setTriplets] = useState(false);
  const [score, setScore] = useState<ScoreExcerpt>(() => scoreFromSlots(slots));

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  const extrasOn = dotted || triplets;
  const placed = cursor === "rest" ? restEvent(duration, dotted, triplets) : noteEvent(duration, dotted, triplets);

  function handleStaffClick() {
    if (cursor === "erase") return;
    setScore((current) => appendBeat(current, placed));
  }

  function handleEventClick(hit: HitEvent) {
    if (cursor === "erase") {
      setScore((current) => removeEvent(current, hit.measureIndex, hit.eventIndex));
      return;
    }
    setScore((current) => replaceIfFits(current, hit, placed));
  }

  const label = (score.measures[0]?.events ?? []).map(eventLabel).join(" · ") || "quarter";

  return createPortal(
    <div className="fixed inset-0 z-50 flex items-center justify-center p-6">
      <div className="absolute inset-0 bg-black/60" aria-hidden="true" />
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="rhythm-modal-title"
        data-testid="rhythm-modal"
        className="relative flex w-full max-w-xl flex-col rounded-xl border border-zinc-700 bg-zinc-950 text-zinc-100 shadow-2xl"
      >
        <header className="flex items-center justify-between border-b border-zinc-800 px-4 py-3">
          <div>
            <p className="text-[10px] font-medium uppercase tracking-[0.14em] text-zinc-500">Watcher</p>
            <h2 id="rhythm-modal-title" className="text-sm font-medium">
              Rhythm
            </h2>
          </div>
          <button
            type="button"
            className="tools-button"
            aria-label="Close"
            data-testid="rhythm-modal-close"
            onClick={onClose}
          >
            <X size={16} strokeWidth={2.4} aria-hidden="true" />
          </button>
        </header>

        <div className="bg-[var(--ka-snow)] px-4 py-4 text-[var(--ka-ink)]">
          <div className={`notation-sandbox cursor-${cursor}`}>
            <div className="notation-controls tools-buttons" role="toolbar" aria-label="Rhythm tools">
              <div className="notation-control">
                <p className="eyebrow">Cursor</p>
                <DropdownMenu>
                  <DropdownMenuTrigger className="tools-button" data-testid="rhythm-cursor">
                    {CURSORS.find((item) => item.id === cursor)?.label}
                  </DropdownMenuTrigger>
                  <DropdownMenuContent side="bottom" align="start" className="notation-menu z-[80]">
                    <DropdownMenuRadioGroup
                      value={cursor}
                      onValueChange={(value) => setCursor(value as RhythmCursor)}
                    >
                      {CURSORS.map((item) => (
                        <DropdownMenuRadioItem key={item.id} value={item.id}>
                          {item.label}
                        </DropdownMenuRadioItem>
                      ))}
                    </DropdownMenuRadioGroup>
                  </DropdownMenuContent>
                </DropdownMenu>
              </div>
              <div className="notation-control">
                <p className="eyebrow">Duration</p>
                <DropdownMenu>
                  <DropdownMenuTrigger
                    className="tools-button"
                    disabled={cursor === "erase"}
                    data-testid="rhythm-duration"
                  >
                    {DURATIONS.find((item) => item.id === duration)?.label}
                  </DropdownMenuTrigger>
                  <DropdownMenuContent side="bottom" align="start" className="notation-menu z-[80]">
                    <DropdownMenuRadioGroup
                      value={duration}
                      onValueChange={(value) => setDuration(value as Duration)}
                    >
                      {DURATIONS.map((item) => (
                        <DropdownMenuRadioItem key={item.id} value={item.id}>
                          {item.label}
                        </DropdownMenuRadioItem>
                      ))}
                    </DropdownMenuRadioGroup>
                  </DropdownMenuContent>
                </DropdownMenu>
              </div>
              <div className="notation-control">
                <p className="eyebrow">Extras</p>
                <DropdownMenu>
                  <DropdownMenuTrigger
                    className="tools-button"
                    disabled={cursor === "erase"}
                    data-testid="rhythm-extras"
                  >
                    {extrasOn ? "On" : "Off"}
                  </DropdownMenuTrigger>
                  <DropdownMenuContent side="bottom" align="start" className="notation-menu z-[80]">
                    {EXTRAS.map((item) => (
                      <DropdownMenuCheckboxItem
                        key={item.id}
                        checked={item.id === "dotted" ? dotted : triplets}
                        onCheckedChange={(checked) => {
                          if (item.id === "dotted") setDotted(checked === true);
                          else setTriplets(checked === true);
                        }}
                        onSelect={(event) => event.preventDefault()}
                      >
                        {item.label}
                      </DropdownMenuCheckboxItem>
                    ))}
                  </DropdownMenuContent>
                </DropdownMenu>
              </div>
            </div>
            <div className="notation-stage">
              <NotationStaff
                score={score}
                interactive
                compact
                label={label}
                tapClick={cursor === "note"}
                restClicks={cursor !== "erase"}
                immediateErase={cursor === "erase"}
                onStaffClick={handleStaffClick}
                onEventClick={handleEventClick}
                onEventDoubleClick={(hit) =>
                  setScore((current) => removeEvent(current, hit.measureIndex, hit.eventIndex))
                }
              />
              <p className="text-center text-[11px] text-[var(--ka-charcoal)]" data-testid="rhythm-label">
                {label}
              </p>
            </div>
          </div>
        </div>

        <footer className="flex items-center justify-between gap-3 border-t border-zinc-800 px-4 py-3">
          <p className="text-[10px] leading-snug text-zinc-500">
            One beat. Each note is an attack; the watcher holds the next beat.
          </p>
          <button
            type="button"
            className="tools-button"
            data-testid="rhythm-set"
            onClick={() => onSet(slotsFromScore(score))}
          >
            Set Rhythm
          </button>
        </footer>
      </div>
    </div>,
    document.body,
  );
}

function modifiers(dotted: boolean, triplets: boolean): { dots?: 1; tuplet?: "3:2" } {
  return {
    ...(dotted ? { dots: 1 as const } : {}),
    ...(triplets ? { tuplet: "3:2" as const } : {}),
  };
}

function noteEvent(duration: Duration, dotted: boolean, triplets: boolean): ScoreEvent {
  return { kind: "note", pitch: PITCH, duration, ...modifiers(dotted, triplets) };
}

function restEvent(duration: Duration, dotted: boolean, triplets: boolean): ScoreEvent {
  return { kind: "rest", duration, ...modifiers(dotted, triplets) };
}

function appendBeat(score: ScoreExcerpt, event: ScoreEvent): ScoreExcerpt {
  const measure = score.measures[0] ?? { events: [] };
  if (measureBeats(measure) + eventBeats(event) > BEAT + 1e-6) return score;
  return { ...score, measures: [{ events: [...measure.events, event] }] };
}

function replaceIfFits(score: ScoreExcerpt, hit: HitEvent, event: ScoreEvent): ScoreExcerpt {
  const measure = score.measures[hit.measureIndex];
  if (!measure) return score;
  const beats = measure.events.reduce(
    (sum, current, index) => sum + eventBeats(index === hit.eventIndex ? event : current),
    0,
  );
  if (beats > BEAT + 1e-6) return score;
  return replaceEvent(score, hit.measureIndex, hit.eventIndex, event);
}

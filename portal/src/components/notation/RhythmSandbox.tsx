"use client";

import { useState, type ReactNode } from "react";
import {
  DropdownMenu,
  DropdownMenuCheckboxItem,
  DropdownMenuContent,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
  anyRhythmExtras,
  appendRhythmEvent,
  clearRhythm,
  EMPTY_RHYTHM_EXTRAS,
  nearestDrumHit,
  randomRhythm,
  removeRhythmEvent,
  retuneDrumNote,
  RHYTHM_BAR_COUNTS,
  RHYTHM_TIMES,
  setEventHand,
  withDrumHits,
  type RhythmBarCount,
  type RhythmExtras,
} from "@/lib/notation/randomRhythm";
import { replaceEvent } from "@/lib/notation/score";
import type { Duration, NoteHand, ScoreEvent, TimeSignature } from "@/lib/notation/types";
import type { HitEvent } from "./renderScore";
import { NotationStaff } from "./NotationStaff";

type RhythmMode = "notation" | "drumming";

const MODES: { id: RhythmMode; label: string }[] = [
  { id: "notation", label: "Notation" },
  { id: "drumming", label: "Drumming" },
];

const HANDS: { id: NoteHand; label: string }[] = [
  { id: "L", label: "Left" },
  { id: "R", label: "Right" },
];

type RhythmCursor = "note" | "rest" | "erase";

const CURSORS: { id: RhythmCursor; label: string }[] = [
  { id: "note", label: "Note" },
  { id: "rest", label: "Rest" },
  { id: "erase", label: "Erase" },
];

const DURATIONS: { id: Duration; label: string }[] = [
  { id: "w", label: "Whole" },
  { id: "h", label: "Half" },
  { id: "q", label: "Quarter" },
  { id: "8", label: "Eighth" },
  { id: "16", label: "16th" },
];

const EXTRA_FLAGS: { id: keyof RhythmExtras; label: string }[] = [
  { id: "dotted", label: "Dotted" },
  { id: "triplets", label: "Triplets" },
  { id: "sixteenths", label: "16ths" },
  { id: "eighthRests", label: "8th rests" },
];

function Control({
  eyebrow,
  children,
}: {
  eyebrow: string;
  children: ReactNode;
}) {
  return (
    <div className="notation-control">
      <p className="eyebrow">{eyebrow}</p>
      {children}
    </div>
  );
}

export function RhythmSandbox() {
  const [time, setTime] = useState<TimeSignature>("4/4");
  const [bars, setBars] = useState<RhythmBarCount>(2);
  const [extras, setExtras] = useState<RhythmExtras>(EMPTY_RHYTHM_EXTRAS);
  const [mode, setMode] = useState<RhythmMode>("notation");
  const [hand, setHand] = useState<NoteHand>("R");
  const [cursor, setCursor] = useState<RhythmCursor>("note");
  const [duration, setDuration] = useState<Duration>("q");
  const [score, setScore] = useState(() => randomRhythm({ time: "4/4", bars: 2 }));

  function generate(
    nextTime = time,
    nextBars = bars,
    nextExtras = extras,
    nextMode = mode,
    nextHand = hand,
  ) {
    const rhythm = randomRhythm({ time: nextTime, bars: nextBars, extras: nextExtras });
    setScore(nextMode === "drumming" ? withDrumHits(rhythm, nextHand) : rhythm);
  }

  function noteEvent(pitch: string): ScoreEvent {
    if (mode === "notation") return { kind: "note", pitch: "G4", duration };
    const hit = nearestDrumHit(pitch);
    return {
      kind: "note",
      pitch: hit.pitch,
      duration,
      hand,
      ...(hit.notehead ? { notehead: hit.notehead } : {}),
    };
  }

  function handleStaffClick(pitch: string) {
    if (cursor === "erase") return;
    const event: ScoreEvent = cursor === "rest" ? { kind: "rest", duration } : noteEvent(pitch);
    setScore((current) => appendRhythmEvent(current, event, bars));
  }

  function handleEventClick(hit: HitEvent, pitch: string) {
    if (cursor === "erase") {
      setScore((current) => removeRhythmEvent(current, hit.measureIndex, hit.eventIndex, bars));
      return;
    }
    if (cursor === "rest") {
      setScore((current) =>
        replaceEvent(current, hit.measureIndex, hit.eventIndex, { kind: "rest", duration }),
      );
      return;
    }
    setScore((current) => {
      const event = current.measures[hit.measureIndex]?.events[hit.eventIndex];
      if (!event) return current;
      if (event.kind === "rest") {
        return replaceEvent(current, hit.measureIndex, hit.eventIndex, noteEvent(pitch));
      }
      if (mode === "drumming") {
        return setEventHand(current, hit.measureIndex, hit.eventIndex, hand);
      }
      return current;
    });
  }

  function handleDrop(hit: HitEvent, pitch: string) {
    setScore((current) => {
      if (mode === "drumming") {
        return retuneDrumNote(current, hit.measureIndex, hit.eventIndex, pitch);
      }
      const event = current.measures[hit.measureIndex]?.events[hit.eventIndex];
      if (!event || event.kind !== "note" || event.pitch === "G4") return current;
      const { notehead: _notehead, hand: _hand, ...rest } = event;
      return replaceEvent(current, hit.measureIndex, hit.eventIndex, { ...rest, pitch: "G4" });
    });
  }

  function eraseEvent(hit: HitEvent) {
    setScore((current) => removeRhythmEvent(current, hit.measureIndex, hit.eventIndex, bars));
  }

  function toggleExtra(id: keyof RhythmExtras) {
    const next = { ...extras, [id]: !extras[id] };
    setExtras(next);
    generate(time, bars, next);
  }

  const extrasOn = anyRhythmExtras(extras);

  return (
    <div className={`notation-sandbox rhythm-sandbox cursor-${cursor}${mode === "drumming" ? " is-drumming" : ""}`}>
      <div className="deck-screen">
        <span className="lcd">
          {score.time} · {score.measures.length} bar
          {score.measures.length === 1 ? "" : "s"}
        </span>
      </div>

      <div className="notation-controls tools-buttons" role="toolbar" aria-label="Rhythm settings">
        <div className="notation-controls-main">
          <Control eyebrow="Time">
            <DropdownMenu>
              <DropdownMenuTrigger className="tools-button">{time}</DropdownMenuTrigger>
              <DropdownMenuContent side="bottom" align="start" className="notation-menu">
                <DropdownMenuRadioGroup
                  value={time}
                  onValueChange={(value) => {
                    const next = value as TimeSignature;
                    setTime(next);
                    generate(next, bars, extras);
                  }}
                >
                  {RHYTHM_TIMES.map((item) => (
                    <DropdownMenuRadioItem key={item} value={item}>
                      {item}
                    </DropdownMenuRadioItem>
                  ))}
                </DropdownMenuRadioGroup>
              </DropdownMenuContent>
            </DropdownMenu>
          </Control>

          <Control eyebrow="Bars">
            <DropdownMenu>
              <DropdownMenuTrigger className="tools-button">{bars}</DropdownMenuTrigger>
              <DropdownMenuContent side="bottom" align="start" className="notation-menu">
                <DropdownMenuRadioGroup
                  value={String(bars)}
                  onValueChange={(value) => {
                    const next = Number(value) as RhythmBarCount;
                    setBars(next);
                    generate(time, next, extras);
                  }}
                >
                  {RHYTHM_BAR_COUNTS.map((count) => (
                    <DropdownMenuRadioItem key={count} value={String(count)}>
                      {count}
                    </DropdownMenuRadioItem>
                  ))}
                </DropdownMenuRadioGroup>
              </DropdownMenuContent>
            </DropdownMenu>
          </Control>

          <Control eyebrow="Division">
            <DropdownMenu>
              <DropdownMenuTrigger className="tools-button">
                {extrasOn ? "On" : "Off"}
              </DropdownMenuTrigger>
              <DropdownMenuContent side="bottom" align="start" className="notation-menu">
                {EXTRA_FLAGS.map((item) => {
                  const disabled = item.id === "triplets" && time === "6/8";
                  return (
                    <DropdownMenuCheckboxItem
                      key={item.id}
                      checked={extras[item.id]}
                      disabled={disabled}
                      onCheckedChange={() => toggleExtra(item.id)}
                      onSelect={(event) => event.preventDefault()}
                    >
                      {item.label}
                    </DropdownMenuCheckboxItem>
                  );
                })}
              </DropdownMenuContent>
            </DropdownMenu>
          </Control>

          <Control eyebrow="Mode">
            <DropdownMenu>
              <DropdownMenuTrigger className="tools-button">
                {mode === "notation" ? "Notation" : "Drumming"}
              </DropdownMenuTrigger>
              <DropdownMenuContent side="bottom" align="start" className="notation-menu">
                <DropdownMenuRadioGroup
                  value={mode}
                  onValueChange={(value) => {
                    const next = value as RhythmMode;
                    setMode(next);
                    generate(time, bars, extras, next, hand);
                  }}
                >
                  {MODES.map((item) => (
                    <DropdownMenuRadioItem key={item.id} value={item.id}>
                      {item.label}
                    </DropdownMenuRadioItem>
                  ))}
                </DropdownMenuRadioGroup>
              </DropdownMenuContent>
            </DropdownMenu>
          </Control>

          {mode === "drumming" ? (
            <Control eyebrow="Hand">
              <DropdownMenu>
                <DropdownMenuTrigger className="tools-button">
                  {hand === "L" ? "Left" : "Right"}
                </DropdownMenuTrigger>
                <DropdownMenuContent side="bottom" align="start" className="notation-menu">
                  <DropdownMenuRadioGroup
                    value={hand}
                    onValueChange={(value) => setHand(value as NoteHand)}
                  >
                    {HANDS.map((item) => (
                      <DropdownMenuRadioItem key={item.id} value={item.id}>
                        {item.label}
                      </DropdownMenuRadioItem>
                    ))}
                  </DropdownMenuRadioGroup>
                </DropdownMenuContent>
              </DropdownMenu>
            </Control>
          ) : null}

          <Control eyebrow="Cursor">
            <DropdownMenu>
              <DropdownMenuTrigger className="tools-button">
                {CURSORS.find((item) => item.id === cursor)?.label}
              </DropdownMenuTrigger>
              <DropdownMenuContent side="bottom" align="start" className="notation-menu">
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
          </Control>

          <Control eyebrow="Duration">
            <DropdownMenu>
              <DropdownMenuTrigger className="tools-button" disabled={cursor === "erase"}>
                {DURATIONS.find((item) => item.id === duration)?.label}
              </DropdownMenuTrigger>
              <DropdownMenuContent side="bottom" align="start" className="notation-menu">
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
          </Control>
        </div>

        <div className="notation-controls-end">
          <Control eyebrow="Clear">
            <button
              type="button"
              className="tools-button"
              onClick={() => setScore((current) => clearRhythm(current, bars))}
            >
              Clear
            </button>
          </Control>
          <Control eyebrow="Generate">
            <button type="button" className="tools-button" onClick={() => generate()}>
              Generate
            </button>
          </Control>
        </div>
      </div>

      <div className="notation-stage">
        <NotationStaff
          score={score}
          wrapSystems
          interactive
          label={mode === "drumming" ? "Drum rhythm" : "Random rhythm"}
          pitchDrag={cursor === "note"}
          showDragGuide={false}
          tapClick={cursor === "note"}
          restClicks={cursor === "note"}
          onStaffClick={(click) => handleStaffClick(click.pitch)}
          onEventClick={handleEventClick}
          onEventDoubleClick={eraseEvent}
          onEventPitchDrop={handleDrop}
        />
      </div>
    </div>
  );
}

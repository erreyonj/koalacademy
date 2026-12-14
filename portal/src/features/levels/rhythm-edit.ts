import { eventBeats } from "@/lib/notation/parse";
import type { Duration, ScoreEvent, ScoreExcerpt, TupletRatio } from "@/lib/notation/types";
import { canonicalRhythm, rhythmTicks } from "../notehead/modules/watchers";
import type { WatcherRhythmSlot } from "./types";

const RHYTHM_PITCH = "G4";
const GRID = 24;

/** One sounding or silent slice. Spans are 24ths of a beat and sum to 24. */
export type RhythmEvent = {
  kind: "note" | "rest";
  span: number;
};

type Spelling = { span: number; duration: Duration; dots?: 1; tuplet?: TupletRatio; name: string };

const SPELL: readonly Spelling[] = [
  { span: 24, duration: "q", name: "quarter" },
  { span: 18, duration: "8", dots: 1, name: "dotted 8th" },
  { span: 16, duration: "q", tuplet: "3:2", name: "quarter triplet" },
  { span: 12, duration: "8", name: "8th" },
  { span: 9, duration: "16", dots: 1, name: "dotted 16th" },
  { span: 8, duration: "8", tuplet: "3:2", name: "8th triplet" },
  { span: 6, duration: "16", name: "16th" },
  { span: 4, duration: "16", tuplet: "3:2", name: "16th triplet" },
];

const SPELL_BY_SPAN = new Map(SPELL.map((item) => [item.span, item]));

/** Break a gap into note values, fewest pieces first, longer values first. */
function spellSpans(span: number): number[] {
  if (span <= 0) return [];
  const sizes = SPELL.map((item) => item.span);
  const best: (number[] | null)[] = Array.from({ length: span + 1 }, () => null);
  best[0] = [];
  for (let i = 1; i <= span; i++) {
    for (const size of sizes) {
      if (size > i || !best[i - size]) continue;
      const next = [...best[i - size]!, size];
      const prev = best[i];
      if (!prev || next.length < prev.length || (next.length === prev.length && next[0]! > prev[0]!)) {
        best[i] = next;
      }
    }
  }
  return best[span] ?? [span];
}

/** Notes become attacks; the gaps before them are rests. A missing rhythm is a quarter note. */
export function eventsFromSlots(slots: readonly WatcherRhythmSlot[] | undefined): RhythmEvent[] {
  const ticks = rhythmTicks(slots);
  const marks = new Set(ticks);
  const events: RhythmEvent[] = [];
  let cursor = 0;
  for (const stop of [...ticks, GRID]) {
    if (stop <= cursor) continue;
    const pieces = spellSpans(stop - cursor);
    const attack = marks.has(cursor);
    pieces.forEach((span, index) => {
      events.push({ kind: attack && index === 0 ? "note" : "rest", span });
    });
    cursor = stop;
  }
  return events.length > 0 ? events : [{ kind: "note", span: GRID }];
}

/** Attack onsets. An all-rest beat becomes the default quarter note. */
export function slotsFromEvents(events: readonly RhythmEvent[]): WatcherRhythmSlot[] {
  const ticks: number[] = [];
  let at = 0;
  for (const event of events) {
    if (event.kind === "note") ticks.push(at);
    at += event.span;
  }
  return canonicalRhythm(ticks.map((tick) => tick / GRID)) ?? [0];
}

/** Split an even span in half, keeping the same kind. Odd spans stay put. */
export function subdivideAt(events: readonly RhythmEvent[], index: number): RhythmEvent[] {
  const event = events[index];
  if (!event || event.span < 2 || event.span % 2 !== 0) return [...events];
  const half = event.span / 2;
  const next = [...events];
  next.splice(index, 1, { kind: event.kind, span: half }, { kind: event.kind, span: half });
  return next;
}

/**
 * Drop an event into its neighbor. The first note becomes a rest when another
 * note still follows, so the beat never loses its last attack.
 */
export function eraseAt(events: readonly RhythmEvent[], index: number): RhythmEvent[] {
  const event = events[index];
  if (!event || events.length === 0) return [...events];
  const next = events.map((e) => ({ ...e }));
  if (index > 0) {
    next[index - 1] = {
      kind: next[index - 1]!.kind,
      span: next[index - 1]!.span + event.span,
    };
    next.splice(index, 1);
  } else if (event.kind === "note" && events.slice(1).some((e) => e.kind === "note")) {
    next[0] = { kind: "rest", span: event.span };
  } else if (event.kind === "rest" && events.length > 1) {
    next[1] = { kind: next[1]!.kind, span: next[1]!.span + event.span };
    next.shift();
  } else {
    return [...events];
  }
  if (!next.some((e) => e.kind === "note")) return [...events];
  return next;
}

function eventFromSpan(span: number, kind: "note" | "rest"): ScoreEvent {
  const spelled = SPELL_BY_SPAN.get(span);
  const dur = spelled
    ? { duration: spelled.duration, ...(spelled.dots ? { dots: spelled.dots } : {}), ...(spelled.tuplet ? { tuplet: spelled.tuplet } : {}) }
    : { duration: "16" as const };
  return kind === "rest" ? { kind: "rest", ...dur } : { kind: "note", pitch: RHYTHM_PITCH, ...dur };
}

/** One 1/4 bar. Notes sit on G4, the same rhythm pitch the notation tool uses. */
export function scoreFromSlots(slots: readonly WatcherRhythmSlot[] | undefined): ScoreExcerpt {
  const events = eventsFromSlots(slots).map((event) => eventFromSpan(event.span, event.kind));
  return { clef: "treble", key: "C", time: "1/4", measures: [{ events }] };
}

/** Attack onsets in the first beat. An empty bar becomes the default quarter note. */
export function slotsFromScore(score: ScoreExcerpt): WatcherRhythmSlot[] {
  const ticks: number[] = [];
  let at = 0;
  for (const event of score.measures[0]?.events ?? []) {
    if (event.kind === "note") ticks.push(at);
    at += Math.round(eventBeats(event) * GRID);
  }
  return canonicalRhythm(ticks.map((tick) => tick / GRID)) ?? [0];
}

export function rhythmLabel(events: readonly RhythmEvent[]): string {
  return events
    .map((event) => {
      const name = SPELL_BY_SPAN.get(event.span)?.name ?? `${event.span}`;
      return event.kind === "rest" ? `${name} rest` : name;
    })
    .join(" · ");
}

/** Name a staff event the way the rhythm button reads it. */
export function eventLabel(event: ScoreEvent): string {
  const name = event.duration === "q" ? "quarter" : event.duration === "8" ? "8th" : "16th";
  const dotted = event.dots === 1 ? "dotted " : "";
  const triplet = event.tuplet === "3:2" ? " triplet" : "";
  const rest = event.kind === "rest" ? " rest" : "";
  return `${dotted}${name}${triplet}${rest}`;
}

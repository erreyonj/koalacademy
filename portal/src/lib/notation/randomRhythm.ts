import { eventBeats, measureBeats, measureCapacity } from "./parse";
import type {
  Duration,
  Measure,
  NoteHand,
  ScoreEvent,
  ScoreExcerpt,
  TimeSignature,
  TupletRatio,
} from "./types";

const RHYTHM_PITCH = "G4";
const REST_WEIGHT = 0.2;
const QUARTER_WEIGHT = 0.4;

export const RHYTHM_TIMES: TimeSignature[] = ["4/4", "3/4", "6/8"];
export const RHYTHM_BAR_COUNTS = [1, 2, 3, 4] as const;

export type RhythmBarCount = (typeof RHYTHM_BAR_COUNTS)[number];

export type RhythmExtras = {
  dotted: boolean;
  triplets: boolean;
  sixteenths: boolean;
  eighthRests: boolean;
};

export const EMPTY_RHYTHM_EXTRAS: RhythmExtras = {
  dotted: false,
  triplets: false,
  sixteenths: false,
  eighthRests: false,
};

export function anyRhythmExtras(extras: RhythmExtras): boolean {
  return extras.dotted || extras.triplets || extras.sixteenths || extras.eighthRests;
}

type Cell = { beats: number; events: ScoreEvent[] };

type EventExtra = { dots?: 1; tuplet?: TupletRatio };

function clampBars(bars: number): RhythmBarCount {
  if (bars <= 1) return 1;
  if (bars >= 4) return 4;
  return bars as RhythmBarCount;
}

function roll(): 0 | 1 | 2 {
  const n = Math.random();
  if (n < REST_WEIGHT) return 0;
  if (n < REST_WEIGHT + QUARTER_WEIGHT) return 1;
  return 2;
}

function note(duration: Duration, pitch = RHYTHM_PITCH, extra?: EventExtra): ScoreEvent {
  return { kind: "note", pitch, duration, ...extra };
}

function rest(duration: Duration, extra?: EventExtra): ScoreEvent {
  return { kind: "rest", duration, ...extra };
}

function pick<T>(items: T[]): T {
  return items[Math.floor(Math.random() * items.length)];
}

/** Simple-meter beat: quarter rest, quarter note, or two eighths. */
function pickSimpleBeat(pitch: string): ScoreEvent[] {
  const pickRoll = roll();
  if (pickRoll === 0) return [rest("q")];
  if (pickRoll === 1) return [note("q", pitch)];
  return [note("8", pitch), note("8", pitch)];
}

/**
 * Compound beat in 6/8 (three eighths): three eighth rests, three eighth notes,
 * or quarter + eighth.
 */
function pickCompoundBeat(pitch: string): ScoreEvent[] {
  const pickRoll = roll();
  if (pickRoll === 0) return [rest("8"), rest("8"), rest("8")];
  if (pickRoll === 1) return [note("8", pitch), note("8", pitch), note("8", pitch)];
  return [note("q", pitch), note("8", pitch)];
}

function simpleCells(extras: RhythmExtras, pitch: string): Cell[] {
  const cells: Cell[] = [
    { beats: 1, events: [rest("q")] },
    { beats: 1, events: [note("q", pitch)] },
    { beats: 1, events: [note("8", pitch), note("8", pitch)] },
  ];
  if (extras.eighthRests) {
    cells.push(
      { beats: 1, events: [note("8", pitch), rest("8")] },
      { beats: 1, events: [rest("8"), note("8", pitch)] },
      { beats: 1, events: [rest("8"), rest("8")] },
    );
  }
  if (extras.sixteenths) {
    cells.push(
      { beats: 1, events: [note("16", pitch), note("16", pitch), note("16", pitch), note("16", pitch)] },
      { beats: 1, events: [note("8", pitch), note("16", pitch), note("16", pitch)] },
      { beats: 1, events: [note("16", pitch), note("16", pitch), note("8", pitch)] },
      { beats: 1, events: [note("16", pitch), rest("16"), note("16", pitch), rest("16")] },
      { beats: 1, events: [rest("16"), rest("16"), rest("16"), rest("16")] },
    );
  }
  if (extras.dotted) {
    cells.push(
      { beats: 1, events: [note("8", pitch, { dots: 1 }), note("16", pitch)] },
      { beats: 1, events: [note("16", pitch), note("8", pitch, { dots: 1 })] },
      { beats: 2, events: [note("q", pitch, { dots: 1 }), note("8", pitch)] },
    );
  }
  if (extras.triplets) {
    const t = { tuplet: "3:2" as const };
    cells.push(
      { beats: 1, events: [note("8", pitch, t), note("8", pitch, t), note("8", pitch, t)] },
      { beats: 1, events: [note("8", pitch, t), rest("8", t), note("8", pitch, t)] },
    );
  }
  return cells;
}

function compoundCells(extras: RhythmExtras, pitch: string): Cell[] {
  const cells: Cell[] = [
    { beats: 1, events: [rest("8"), rest("8"), rest("8")] },
    { beats: 1, events: [note("8", pitch), note("8", pitch), note("8", pitch)] },
    { beats: 1, events: [note("q", pitch), note("8", pitch)] },
  ];
  if (extras.eighthRests) {
    cells.push(
      { beats: 1, events: [note("8", pitch), rest("8"), note("8", pitch)] },
      { beats: 1, events: [rest("8"), note("8", pitch), note("8", pitch)] },
      { beats: 1, events: [note("8", pitch), note("8", pitch), rest("8")] },
      { beats: 1, events: [rest("8"), rest("8"), note("8", pitch)] },
      { beats: 1, events: [note("8", pitch), rest("8"), rest("8")] },
    );
  }
  if (extras.sixteenths) {
    cells.push(
      { beats: 1, events: [note("16", pitch), note("16", pitch), note("16", pitch), note("16", pitch), note("16", pitch), note("16", pitch)] },
      { beats: 1, events: [note("8", pitch), note("8", pitch), note("16", pitch), note("16", pitch)] },
      { beats: 1, events: [note("16", pitch), note("16", pitch), note("8", pitch), note("8", pitch)] },
      { beats: 1, events: [note("8", pitch), note("16", pitch), note("16", pitch), note("8", pitch)] },
      { beats: 1, events: [note("8", pitch), note("8", pitch), rest("16"), rest("16")] },
    );
  }
  if (extras.dotted) {
    cells.push({ beats: 1, events: [note("q", pitch, { dots: 1 })] });
  }
  return cells;
}

function beatsIn(time: TimeSignature): number {
  switch (time) {
    case "4/4":
      return 4;
    case "3/4":
      return 3;
    case "6/8":
      return 2;
    case "1/4":
      return 1;
  }
}

function fillFromPool(pool: Cell[], totalBeats: number): ScoreEvent[] {
  const events: ScoreEvent[] = [];
  let filled = 0;
  while (filled < totalBeats) {
    const remaining = totalBeats - filled;
    const fit = pool.filter((cell) => cell.beats <= remaining);
    const cell = pick(fit.length > 0 ? fit : pool.filter((item) => item.beats === 1));
    events.push(...cell.events);
    filled += cell.beats;
  }
  return events;
}

export function randomMeasure(
  time: TimeSignature,
  pitch = RHYTHM_PITCH,
  extras: RhythmExtras = EMPTY_RHYTHM_EXTRAS,
): Measure {
  if (!anyRhythmExtras(extras)) {
    const pickBeat = time === "6/8" ? pickCompoundBeat : pickSimpleBeat;
    const events: ScoreEvent[] = [];
    for (let i = 0; i < beatsIn(time); i += 1) {
      events.push(...pickBeat(pitch));
    }
    return { events };
  }

  const pool = time === "6/8" ? compoundCells(extras, pitch) : simpleCells(extras, pitch);
  return { events: fillFromPool(pool, beatsIn(time)) };
}

export function randomRhythm(options: {
  time: TimeSignature;
  bars: number;
  pitch?: string;
  extras?: RhythmExtras;
}): ScoreExcerpt {
  const time = options.time;
  const bars = clampBars(options.bars);
  const pitch = options.pitch ?? RHYTHM_PITCH;
  const extras = options.extras ?? EMPTY_RHYTHM_EXTRAS;
  return {
    clef: "treble",
    key: "C",
    time,
    measures: Array.from({ length: bars }, () => randomMeasure(time, pitch, extras)),
  };
}

/** Hand-drum sounds. Side and Click use an X notehead. */
export const DRUM_HITS: readonly { pitch: string; notehead?: "x" }[] = [
  { pitch: "F4" },
  { pitch: "C4" },
  { pitch: "G5", notehead: "x" },
  { pitch: "A4", notehead: "x" },
];

/**
 * Keep the generated rhythm, but place each note on a drum sound and stamp
 * the selected hand under it. Rests stay rests.
 */
export function withDrumHits(
  score: ScoreExcerpt,
  hand: NoteHand,
  roll: () => number = Math.random,
): ScoreExcerpt {
  return {
    ...score,
    measures: score.measures.map((measure) => ({
      events: measure.events.map((event) => {
        if (event.kind !== "note") return event;
        const index = Math.min(DRUM_HITS.length - 1, Math.floor(roll() * DRUM_HITS.length));
        const hit = DRUM_HITS[index];
        return {
          kind: "note" as const,
          pitch: hit.pitch,
          duration: event.duration,
          ...(event.dots ? { dots: event.dots as 1 } : {}),
          ...(event.tuplet ? { tuplet: event.tuplet } : {}),
          hand,
          ...(hit.notehead ? { notehead: hit.notehead } : {}),
        };
      }),
    })),
  };
}

const DIATONIC = "CDEFGAB";

function diatonic(pitch: string): number {
  const letter = DIATONIC.indexOf(pitch[0] ?? "");
  const octave = Number(pitch.replace(/[^0-9-]/g, ""));
  if (letter < 0 || Number.isNaN(octave)) return 0;
  return octave * 7 + letter;
}

/** Closest drum sound to a staff pitch. Ties stay with the lower sound. */
export function nearestDrumHit(pitch: string): (typeof DRUM_HITS)[number] {
  const target = diatonic(pitch);
  let best = DRUM_HITS[0];
  let bestDist = Infinity;
  for (const hit of DRUM_HITS) {
    const dist = Math.abs(diatonic(hit.pitch) - target);
    if (dist < bestDist) {
      best = hit;
      bestDist = dist;
    }
  }
  return best;
}

function withBarCount(measures: Measure[], barCount: number): Measure[] {
  const next = measures.map((measure) => ({ events: [...measure.events] }));
  while (next.length < barCount) next.push({ events: [] });
  return next;
}

/** Empty every bar, keeping the meter and the selected bar count. */
export function clearRhythm(score: ScoreExcerpt, barCount: number): ScoreExcerpt {
  return {
    ...score,
    measures: Array.from({ length: Math.max(1, barCount) }, () => ({ events: [] })),
  };
}

/** Add a note or rest into the first bar that has room, up to `barCount` bars. */
export function appendRhythmEvent(
  score: ScoreExcerpt,
  event: ScoreEvent,
  barCount: number,
): ScoreExcerpt {
  const measures = withBarCount(score.measures, barCount);
  const cap = measureCapacity(score.time);
  const beats = eventBeats(event);
  for (const measure of measures) {
    if (measureBeats(measure) + beats <= cap + 1e-6) {
      measure.events.push(event);
      return { ...score, measures };
    }
  }
  return score;
}

export function removeRhythmEvent(
  score: ScoreExcerpt,
  measureIndex: number,
  eventIndex: number,
  barCount: number,
): ScoreExcerpt {
  const measures = withBarCount(
    score.measures.map((measure, index) =>
      index === measureIndex
        ? { events: measure.events.filter((_, event) => event !== eventIndex) }
        : measure,
    ),
    barCount,
  );
  return { ...score, measures };
}

/** Move a drum note to the nearest mapped sound. Hand and duration stay put. */
export function retuneDrumNote(
  score: ScoreExcerpt,
  measureIndex: number,
  eventIndex: number,
  pitch: string,
): ScoreExcerpt {
  const event = score.measures[measureIndex]?.events[eventIndex];
  if (!event || event.kind !== "note") return score;
  const hit = nearestDrumHit(pitch);
  if (event.pitch === hit.pitch && event.notehead === hit.notehead) return score;
  const { notehead: _notehead, ...rest } = event;
  return {
    ...score,
    measures: score.measures.map((measure, index) =>
      index === measureIndex
        ? {
            events: measure.events.map((item, event) =>
              event === eventIndex
                ? {
                    ...rest,
                    pitch: hit.pitch,
                    ...(hit.notehead ? { notehead: hit.notehead } : {}),
                  }
                : item,
            ),
          }
        : measure,
    ),
  };
}

/** Paint one note with the selected hand. Rests and matching hands stay put. */
export function setEventHand(
  score: ScoreExcerpt,
  measureIndex: number,
  eventIndex: number,
  hand: NoteHand,
): ScoreExcerpt {
  const event = score.measures[measureIndex]?.events[eventIndex];
  if (!event || event.kind !== "note" || event.hand === hand) return score;
  return {
    ...score,
    measures: score.measures.map((measure, mi) => {
      if (mi !== measureIndex) return measure;
      return {
        events: measure.events.map((item, ei) =>
          ei === eventIndex && item.kind === "note" ? { ...item, hand } : item,
        ),
      };
    }),
  };
}

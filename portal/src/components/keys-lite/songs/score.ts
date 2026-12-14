import type { Finger } from "../timeline";

/**
 * One sounding slice: both hands share `beats` for playback.
 * A hand that holds is written again on the next slice with the same pitches.
 * The staff joins those slices into one longer note.
 */
export type SongStep = {
  beats: number;
  /** Null when this step is a rest. */
  bass: string | null;
  chord: string[];
  symbol: string;
  bassFinger: Finger;
  chordFingers: Finger[];
  section: string;
  rest?: boolean;
};

export type SongKeyboard = {
  startLetter: "C" | "D" | "E" | "F" | "G" | "A" | "B";
  startOctave: number;
  whiteCount: number;
};

export type SongSection = {
  id: string;
  label: string;
  /** Index into `steps` where this section starts. */
  startStep: number;
  /** First bar index (0-based) for staff labels. */
  startBar: number;
  barCount: number;
};

export type SongScore = {
  id: string;
  code: string;
  title: string;
  artist: string;
  description: string;
  href: string;
  bpm: number;
  key: string;
  timeSignature: "4/4";
  /** Lower staff clef. Grand staff uses bass. */
  lowerClef?: "bass" | "treble";
  /**
   * Draw the left hand on the treble staff with the right hand.
   * The brace and bass staff stay; the bass staff is tacet.
   */
  bassOnTreble?: boolean;
  steps: SongStep[];
  sections: SongSection[];
  keyboard: SongKeyboard;
};

export type HandEvent = {
  beats: number;
  pitches: string[];
  rest: boolean;
  /** First playback step this note covers. */
  fromStep: number;
  /** One past the last playback step this note covers. */
  toStep: number;
};

function samePitches(a: string[], b: string[]): boolean {
  return a.length === b.length && a.every((pitch, index) => pitch === b[index]);
}

/** One hand's rhythm. Consecutive slices with the same pitches become one note. */
export function handEvents(
  steps: SongStep[],
  hand: "bass" | "chord",
  stepOffset = 0,
): HandEvent[] {
  const events: HandEvent[] = [];
  steps.forEach((step, index) => {
    const silent = Boolean(step.rest) || step.bass == null;
    const pitches = silent
      ? []
      : hand === "chord"
        ? step.chord
        : step.bass
          ? [step.bass]
          : [];
    const rest = silent || pitches.length === 0;
    const fromStep = stepOffset + index;
    const prev = events[events.length - 1];
    if (prev && !prev.rest && !rest && samePitches(prev.pitches, pitches)) {
      prev.beats += step.beats;
      prev.toStep = fromStep + 1;
      return;
    }
    events.push({
      beats: step.beats,
      pitches: [...pitches],
      rest,
      fromStep,
      toStep: fromStep + 1,
    });
  });
  return events;
}

export type FormChunk = {
  id: string;
  label: string;
  bars: number;
  steps: SongStep[];
};

export function repeat<T>(times: number, factory: () => T[]): T[] {
  return Array.from({ length: times }, factory).flat();
}

export function buildForm(chunks: FormChunk[]): {
  steps: SongStep[];
  sections: SongSection[];
} {
  const steps: SongStep[] = [];
  const sections: SongSection[] = [];
  let bar = 0;
  for (const chunk of chunks) {
    sections.push({
      id: `${chunk.id}-${sections.length}`,
      label: chunk.label,
      startStep: steps.length,
      startBar: bar,
      barCount: chunk.bars,
    });
    steps.push(...chunk.steps);
    bar += chunk.bars;
  }
  return { steps, sections };
}

/** Group steps into 4/4 measures by cumulative beat length. */
export function stepsToMeasures(steps: SongStep[]): SongStep[][] {
  const measures: SongStep[][] = [];
  let current: SongStep[] = [];
  let beats = 0;
  for (const item of steps) {
    current.push(item);
    beats += item.beats;
    if (beats >= 4 - 1e-6) {
      measures.push(current);
      current = [];
      beats = 0;
    }
  }
  if (current.length > 0) measures.push(current);
  return measures;
}

export function stepToBar(steps: SongStep[], stepIndex: number): number {
  let beats = 0;
  for (let i = 0; i < stepIndex && i < steps.length; i += 1) {
    beats += steps[i].beats;
  }
  return Math.floor(beats / 4 + 1e-6);
}

export function barToStep(steps: SongStep[], barIndex: number): number {
  const measures = stepsToMeasures(steps);
  let index = 0;
  for (let bar = 0; bar < barIndex && bar < measures.length; bar += 1) {
    index += measures[bar].length;
  }
  return index;
}

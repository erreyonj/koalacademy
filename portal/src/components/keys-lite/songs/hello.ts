import type { Finger } from "../timeline";
import {
  buildForm,
  repeat,
  type SongKeyboard,
  type SongScore,
  type SongStep,
} from "./score";

const RH: Finger[] = [1, 3, 5];

/**
 * LH home: thumb on Ab3. Db3=5, Eb3=4, F3=3, Ab3=1.
 * C3 keeps 5 (pinky drop in the pre). Ab2 keeps 5 (bridge low note).
 */
const LH_HOME: Record<string, Finger> = {
  Ab3: 1,
  F3: 3,
  Eb3: 4,
  Db3: 5,
  C3: 5,
  Ab2: 5,
};

function lhFinger(bass: string, override?: Finger): Finger {
  return override ?? LH_HOME[bass] ?? 5;
}

function step(
  beats: number,
  bass: string,
  chord: string[],
  symbol: string,
  section: string,
  bassFinger?: Finger,
): SongStep {
  return {
    beats,
    bass,
    chord,
    symbol,
    bassFinger: lhFinger(bass, bassFinger),
    chordFingers: RH,
    section,
  };
}

function rest(beats: number, section: string): SongStep {
  return {
    beats,
    bass: null,
    chord: [],
    symbol: "",
    bassFinger: 5,
    chordFingers: RH,
    section,
    rest: true,
  };
}

/** Dotted quarter, then hold through the bar. */
function bar(
  first: { bass: string; chord: string[]; symbol: string },
  second: { bass: string; chord: string[]; symbol: string },
  section: string,
): SongStep[] {
  return [
    step(1.5, first.bass, first.chord, first.symbol, section),
    step(2.5, second.bass, second.chord, second.symbol, section),
  ];
}

const FM = { bass: "F3", chord: ["F4", "Ab4", "C5"], symbol: "Fm" };
const DB = { bass: "Db3", chord: ["Db4", "F4", "Ab4"], symbol: "Db" };
const EB = { bass: "Eb3", chord: ["Eb4", "G4", "Bb4"], symbol: "Eb" };
const AB = { bass: "Ab3", chord: ["Eb4", "Ab4", "C5"], symbol: "Ab" };
const AB_LOW = { bass: "Ab2", chord: ["Eb4", "Ab4", "C5"], symbol: "Ab" };
const CM = { bass: "C3", chord: ["C4", "Eb4", "G4"], symbol: "Cm" };

/** Verse cell: Fm → Ab → Eb → Db (2 bars). LH 3 → 1 → 4 → 5. */
function verseCell(section: string): SongStep[] {
  return [...bar(FM, AB, section), ...bar(EB, DB, section)];
}

/** Pre cell: Fm → Eb → Cm → Db (2 bars). LH 3 → 4 → 5 → 5. */
function preCell(section: string): SongStep[] {
  return [...bar(FM, EB, section), ...bar(CM, DB, section)];
}

/**
 * Full pre: normal cell, then Fm → Eb → Db on beat 4 of bar 3, held through
 * beats 1–3 of bar 4, then a quarter rest on beat 4.
 */
function preSection(section: string): SongStep[] {
  return [
    ...preCell(section),
    step(1.5, FM.bass, FM.chord, FM.symbol, section),
    step(1.5, EB.bass, EB.chord, EB.symbol, section),
    step(1, DB.bass, DB.chord, DB.symbol, section),
    step(3, DB.bass, DB.chord, DB.symbol, section),
    rest(1, section),
  ];
}

/** Chorus cell: Fm → Db → Ab → Eb (2 bars). LH 3 → 5 → 1 → 4. */
function chorusCell(section: string): SongStep[] {
  return [...bar(FM, DB, section), ...bar(AB, EB, section)];
}

/**
 * Bridge cell: Fm → Db in home (3 → 5), then shift for Eb → Ab2 (1 → 5).
 */
function bridgeCell(section: string): SongStep[] {
  return [
    ...bar(FM, DB, section),
    step(1.5, EB.bass, EB.chord, EB.symbol, section, 1),
    step(2.5, AB_LOW.bass, AB_LOW.chord, AB_LOW.symbol, section, 5),
  ];
}

/**
 * Bridge: three full cells, then Fm → Db, and a whole-bar Eb hold in home
 * position (finger 4 — no low Ab follows).
 */
function bridgeSection(section: string): SongStep[] {
  return [
    ...repeat(3, () => bridgeCell(section)),
    ...bar(FM, DB, section),
    step(4, EB.bass, EB.chord, EB.symbol, section),
  ];
}

/**
 * Chart half-unit = 4 bars (cell × 2). A full verse or chorus is two half-units
 * (8 bars). Intro / outro = 2 bars (one cell).
 * Form: intro, verse×2, pre, chorus×2, break, verse, pre, chorus×2, bridge,
 * chorus×2, outro.
 */
function verseSection(section: string): SongStep[] {
  return repeat(4, () => verseCell(section));
}

function chorusSection(section: string): SongStep[] {
  return repeat(4, () => chorusCell(section));
}

const helloForm = buildForm([
  { id: "half-verse", label: "Intro", bars: 2, steps: verseCell("Intro") },
  { id: "verse", label: "Verse", bars: 8, steps: verseSection("Verse") },
  { id: "verse", label: "Verse", bars: 8, steps: verseSection("Verse") },
  { id: "pre", label: "Pre", bars: 4, steps: preSection("Pre") },
  { id: "chorus", label: "Chorus", bars: 8, steps: chorusSection("Chorus") },
  { id: "chorus", label: "Chorus", bars: 8, steps: chorusSection("Chorus") },
  { id: "break", label: "Break", bars: 2, steps: verseCell("Break") },
  { id: "verse", label: "Verse", bars: 8, steps: verseSection("Verse") },
  { id: "pre", label: "Pre", bars: 4, steps: preSection("Pre") },
  { id: "chorus", label: "Chorus", bars: 8, steps: chorusSection("Chorus") },
  { id: "chorus", label: "Chorus", bars: 8, steps: chorusSection("Chorus") },
  { id: "bridge", label: "Bridge", bars: 8, steps: bridgeSection("Bridge") },
  { id: "chorus", label: "Chorus", bars: 8, steps: chorusSection("Chorus") },
  { id: "chorus", label: "Chorus", bars: 8, steps: chorusSection("Chorus") },
  { id: "half-verse", label: "Outro", bars: 2, steps: verseCell("Outro") },
]);

/** F2–C6: 26 white keys. */
const HELLO_KEYBOARD: SongKeyboard = {
  startLetter: "F",
  startOctave: 2,
  whiteCount: 26,
};

export const HELLO: SongScore = {
  id: "hello",
  code: "SG-01",
  title: "Hello",
  artist: "Adele",
  description:
    "Full form in F minor. Left hand holds the root; right hand holds the triad.",
  href: "/tools/keys-lite/songs/hello/",
  bpm: 80,
  key: "Fm",
  timeSignature: "4/4",
  keyboard: HELLO_KEYBOARD,
  steps: helloForm.steps,
  sections: helloForm.sections,
};

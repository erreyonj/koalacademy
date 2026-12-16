import type { Finger } from "../timeline";
import { buildForm, type SongKeyboard, type SongScore, type SongStep } from "./score";

const RH_THIRD: Finger[] = [1, 3];

/**
 * Left hand: thumb on every bass note, finger 2 on the low F.
 * Right hand holds the third above (thumb and 3).
 * A held hand repeats the same pitches; the staff prints that as one longer note.
 */
function bigKidStep(
  beats: number,
  bass: string,
  chord: string[],
  symbol: string,
): SongStep {
  return {
    beats,
    bass,
    chord,
    symbol,
    bassFinger: bass === "F4" ? 2 : 1,
    chordFingers: RH_THIRD,
    section: "Chords",
  };
}

/** G → G# → A under a held C–E. */
function bigKidWalk(): SongStep[] {
  return [
    bigKidStep(1, "G4", ["C5", "E5"], "C/G"),
    bigKidStep(1, "G#4", ["C5", "E5"], "C+/G#"),
    bigKidStep(2, "A4", ["C5", "E5"], "Am"),
  ];
}

/** Bar 2 holds C/F for three beats, then Bdim/F. */
function bigKidBar2(): SongStep[] {
  return [
    bigKidStep(3, "F4", ["C5", "E5"], "C/F"),
    bigKidStep(1, "F4", ["B4", "D5"], "Bdim/F"),
  ];
}

/** Bar 4 is F, then G#dim. */
function bigKidBar4(): SongStep[] {
  return [
    bigKidStep(2, "F4", ["A4", "C5"], "F"),
    bigKidStep(2, "G#4", ["B4", "D5"], "G#dim"),
  ];
}

/**
 * Four bars from the chord MIDI, quantized to the beat.
 * The right hand of bars 1 and 3 is a whole note; the staff joins the repeated slices.
 */
const bigKidForm = buildForm([
  {
    id: "chords",
    label: "Chords",
    bars: 4,
    steps: [...bigKidWalk(), ...bigKidBar2(), ...bigKidWalk(), ...bigKidBar4()],
  },
]);

/**
 * Same loop, plus an E passing tone into the F and a Bb/E passing chord
 * on beat 4 of bar 3.
 */
const bigKidLevel2 = buildForm([
  {
    id: "chords",
    label: "Chords",
    bars: 4,
    steps: [
      bigKidStep(1, "G4", ["C5", "E5"], "C/G"),
      bigKidStep(1, "G#4", ["C5", "E5"], "C+/G#"),
      bigKidStep(1, "A4", ["C5", "E5"], "Am"),
      bigKidStep(1, "E4", ["C5", "E5"], "C/E"),
      ...bigKidBar2(),
      bigKidStep(1, "G4", ["C5", "E5"], "C/G"),
      bigKidStep(1, "G#4", ["C5", "E5"], "C+/G#"),
      bigKidStep(1, "A4", ["C5", "E5"], "Am"),
      bigKidStep(1, "E4", ["Bb4", "D5"], "Bb/E"),
      ...bigKidBar4(),
    ],
  },
]);

/** C4–E5: the loop lives between F4 and E5. */
const BIG_KID_KEYBOARD: SongKeyboard = {
  startLetter: "C",
  startOctave: 4,
  whiteCount: 10,
};

export const BIG_KID_AGAIN: SongScore = {
  id: "big-kid-again",
  code: "SG-02",
  title: "Big Kid Again",
  artist: "Chance the Rapper",
  description:
    "Four-bar chord loop in C. Left hand plays the bottom note — thumb on every bass note, finger 2 on the low F.",
  href: "/tools/keys-lite/songs/big-kid-again/",
  bpm: 76.5,
  key: "C",
  timeSignature: "4/4",
  bassOnTreble: true,
  keyboard: BIG_KID_KEYBOARD,
  steps: bigKidForm.steps,
  sections: bigKidForm.sections,
};

export const BIG_KID_AGAIN_LV2: SongScore = {
  ...BIG_KID_AGAIN,
  id: "big-kid-again-lv2",
  description:
    "Same chord loop, with an E passing tone into the F and a Bb/E passing chord on beat 4 of bar 3.",
  steps: bigKidLevel2.steps,
  sections: bigKidLevel2.sections,
};

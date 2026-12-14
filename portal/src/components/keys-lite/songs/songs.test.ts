import { describe, expect, it } from "vitest";
import { Note } from "tonal";
import { BIG_KID_AGAIN, BIG_KID_AGAIN_LV2 } from "./big-kid-again";
import { handEvents, stepsToMeasures } from "./score";

describe("Big Kid Again", () => {
  it("is four bars, with the thumb on every bass note except the low F", () => {
    const measures = stepsToMeasures(BIG_KID_AGAIN.steps);
    expect(measures).toHaveLength(4);
    for (const measure of measures) {
      const beats = measure.reduce((sum, step) => sum + step.beats, 0);
      expect(beats).toBe(4);
    }
    for (const step of BIG_KID_AGAIN.steps) {
      expect(step.bassFinger).toBe(step.bass === "F4" ? 2 : 1);
      const bass = Note.midi(step.bass ?? "");
      for (const pitch of step.chord) {
        expect(Note.midi(pitch)).toBeGreaterThan(bass ?? 0);
      }
    }
    expect(BIG_KID_AGAIN.steps.some((step) => step.bass === "F4")).toBe(true);
    expect(BIG_KID_AGAIN.steps.every((step) => (Note.midi(step.bass ?? "") ?? 0) >= 65)).toBe(true);
    expect(BIG_KID_AGAIN.bassOnTreble).toBe(true);
    expect(BIG_KID_AGAIN.lowerClef).toBeUndefined();
  });

  it("prints held hands as one note", () => {
    const measures = stepsToMeasures(BIG_KID_AGAIN.steps);
    const bar1Chord = handEvents(measures[0], "chord", 0);
    const bar1Bass = handEvents(measures[0], "bass", 0);
    expect(bar1Chord).toEqual([
      { beats: 4, pitches: ["C5", "E5"], rest: false, fromStep: 0, toStep: 3 },
    ]);
    expect(bar1Bass.map((event) => event.pitches[0])).toEqual(["G4", "G#4", "A4"]);

    const bar2Bass = handEvents(measures[1], "bass", 3);
    const bar2Chord = handEvents(measures[1], "chord", 3);
    expect(bar2Bass).toEqual([
      { beats: 4, pitches: ["F4"], rest: false, fromStep: 3, toStep: 5 },
    ]);
    expect(bar2Chord.map((event) => event.beats)).toEqual([3, 1]);

    const bar4Chord = handEvents(measures[3], "chord", 8);
    expect(bar4Chord.map((event) => event.beats)).toEqual([2, 2]);
  });

  it("adds an E passing tone and a bar-3 passing chord at level 2", () => {
    const measures = stepsToMeasures(BIG_KID_AGAIN_LV2.steps);
    expect(measures).toHaveLength(4);
    expect(BIG_KID_AGAIN_LV2.bassOnTreble).toBe(true);

    const bar1Bass = handEvents(measures[0], "bass", 0);
    const bar1Chord = handEvents(measures[0], "chord", 0);
    expect(bar1Bass.map((event) => event.pitches[0])).toEqual(["G4", "G#4", "A4", "E4"]);
    expect(bar1Chord).toEqual([
      { beats: 4, pitches: ["C5", "E5"], rest: false, fromStep: 0, toStep: 4 },
    ]);
    expect(measures[0][3]?.symbol).toBe("C/E");
    expect(measures[0][3]?.bassFinger).toBe(1);

    const bar3Chord = handEvents(measures[2], "chord", 6);
    const bar3Bass = handEvents(measures[2], "bass", 6);
    expect(bar3Chord.map((event) => event.beats)).toEqual([3, 1]);
    expect(bar3Chord[1]?.pitches).toEqual(["Bb4", "D5"]);
    expect(bar3Bass.map((event) => event.pitches[0])).toEqual(["G4", "G#4", "A4", "E4"]);
    expect(measures[2][3]?.symbol).toBe("Bb/E");

    expect(handEvents(measures[1], "bass", 4)[0]).toMatchObject({
      beats: 4,
      pitches: ["F4"],
    });
    expect(handEvents(measures[3], "chord", 10).map((event) => event.beats)).toEqual([2, 2]);
  });
});
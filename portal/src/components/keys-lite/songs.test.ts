import { describe, expect, it } from "vitest";
import { Note } from "tonal";
import { BIG_KID_AGAIN, stepsToMeasures } from "./songs";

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
  });
});
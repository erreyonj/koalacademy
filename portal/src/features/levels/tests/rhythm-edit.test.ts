import { describe, expect, it } from "vitest";
import type { ScoreExcerpt } from "@/lib/notation/types";
import {
  eraseAt,
  eventsFromSlots,
  rhythmLabel,
  scoreFromSlots,
  slotsFromEvents,
  slotsFromScore,
  subdivideAt,
} from "../rhythm-edit";

describe("watcher rhythm staff", () => {
  it("reads a quarter note as one attack and a 16th–8th–16th as three", () => {
    expect(eventsFromSlots(undefined)).toEqual([{ kind: "note", span: 24 }]);
    expect(slotsFromEvents(eventsFromSlots([0, 1, 3]))).toEqual([0, 1, 3]);
    expect(rhythmLabel(eventsFromSlots([0, 1, 3]))).toBe("16th · 8th · 16th");
  });

  it("splits a quarter into eighths and erases back to one note", () => {
    const eighths = subdivideAt(eventsFromSlots(undefined), 0);
    expect(eighths).toEqual([
      { kind: "note", span: 12 },
      { kind: "note", span: 12 },
    ]);
    expect(slotsFromEvents(eighths)).toEqual([0, 2]);
    expect(eraseAt(eighths, 1)).toEqual([{ kind: "note", span: 24 }]);
  });

  it("refuses to erase the only attack", () => {
    const quarter = eventsFromSlots(undefined);
    expect(eraseAt(quarter, 0)).toEqual(quarter);
  });

  it("round-trips a 16th–8th–16th through a 1/4 VexFlow bar", () => {
    const score = scoreFromSlots([0, 1, 3]);
    expect(score.time).toBe("1/4");
    expect(score.measures[0]?.events.map((event) => event.duration)).toEqual(["16", "8", "16"]);
    expect(slotsFromScore(score)).toEqual([0, 1, 3]);
  });

  it("spells a dotted eighth plus a sixteenth, and three eighth triplets", () => {
    const dotted = scoreFromSlots([0, 3]);
    expect(dotted.measures[0]?.events.map((event) => ({ duration: event.duration, dots: event.dots }))).toEqual([
      { duration: "8", dots: 1 },
      { duration: "16", dots: undefined },
    ]);
    expect(slotsFromScore(dotted)).toEqual([0, 3]);

    const triplet: ScoreExcerpt = {
      clef: "treble",
      key: "C",
      time: "1/4",
      measures: [
        {
          events: [0, 1, 2].map(() => ({
            kind: "note" as const,
            pitch: "G4",
            duration: "8" as const,
            tuplet: "3:2" as const,
          })),
        },
      ],
    };
    const slots = slotsFromScore(triplet);
    expect(slots.map((onset) => Math.round(onset * 24))).toEqual([0, 8, 16]);
    const redraw = scoreFromSlots(slots);
    expect(redraw.measures[0]?.events.map((event) => event.tuplet)).toEqual(["3:2", "3:2", "3:2"]);
    expect(rhythmLabel(eventsFromSlots(slots))).toBe("8th triplet · 8th triplet · 8th triplet");
  });
});
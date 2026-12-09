import { describe, expect, it } from "vitest";
import {
  appendRhythmEvent,
  clearRhythm,
  nearestDrumHit,
  retuneDrumNote,
  setEventHand,
  withDrumHits,
} from "./randomRhythm";
import type { ScoreExcerpt } from "./types";

const rhythm: ScoreExcerpt = {
  clef: "treble",
  key: "C",
  time: "4/4",
  measures: [
    {
      events: [
        { kind: "note", pitch: "G4", duration: "q" },
        { kind: "rest", duration: "q" },
        { kind: "note", pitch: "G4", duration: "8" },
        { kind: "note", pitch: "G4", duration: "8", dots: 1 },
      ],
    },
  ],
};

describe("withDrumHits", () => {
  it("places middle hits as regular noteheads with the selected hand", () => {
    const drummed = withDrumHits(rhythm, "R", () => 0);
    expect(drummed.measures[0].events[1]).toEqual({ kind: "rest", duration: "q" });
    expect(drummed.measures[0].events[0]).toMatchObject({
      pitch: "F4",
      hand: "R",
      duration: "q",
    });
    expect(drummed.measures[0].events[0]).not.toHaveProperty("notehead");
  });

  it("places edge hits on C4", () => {
    const drummed = withDrumHits(rhythm, "L", () => 0.3);
    expect(drummed.measures[0].events[0]).toMatchObject({ pitch: "C4", hand: "L" });
    expect(drummed.measures[0].events[0]).not.toHaveProperty("notehead");
  });

  it("draws side hits and clicks as X noteheads", () => {
    const side = withDrumHits(rhythm, "L", () => 0.6);
    const click = withDrumHits(rhythm, "R", () => 0.9);
    expect(side.measures[0].events[2]).toMatchObject({
      pitch: "G5",
      notehead: "x",
      duration: "8",
      hand: "L",
    });
    expect(click.measures[0].events[3]).toMatchObject({
      pitch: "A4",
      notehead: "x",
      dots: 1,
      hand: "R",
    });
  });

  it("changes only the clicked note's hand", () => {
    const drummed = withDrumHits(rhythm, "R", () => 0);
    const next = setEventHand(drummed, 0, 0, "L");
    expect(next.measures[0].events[0]).toMatchObject({ hand: "L", pitch: "F4" });
    expect(next.measures[0].events[2]).toMatchObject({ hand: "R" });
    expect(setEventHand(next, 0, 0, "L")).toBe(next);
    expect(setEventHand(next, 0, 1, "L")).toBe(next);
  });
});

describe("nearestDrumHit", () => {
  it("snaps staff pitches onto the four drum sounds", () => {
    expect(nearestDrumHit("C4").pitch).toBe("C4");
    expect(nearestDrumHit("F4").pitch).toBe("F4");
    expect(nearestDrumHit("A4")).toMatchObject({ pitch: "A4", notehead: "x" });
    expect(nearestDrumHit("G5")).toMatchObject({ pitch: "G5", notehead: "x" });
    expect(nearestDrumHit("E4").pitch).toBe("F4");
    expect(nearestDrumHit("B4").pitch).toBe("A4");
  });
});

describe("clearRhythm", () => {
  it("empties every bar and keeps the meter and bar count", () => {
    const cleared = clearRhythm(rhythm, 2);
    expect(cleared.time).toBe("4/4");
    expect(cleared.measures).toHaveLength(2);
    expect(cleared.measures.every((measure) => measure.events.length === 0)).toBe(true);
  });
});

describe("appendRhythmEvent", () => {
  it("fills the next bar and stops at the bar count", () => {
    const full: ScoreExcerpt = {
      clef: "treble",
      key: "C",
      time: "4/4",
      measures: [
        {
          events: [
            { kind: "note", pitch: "G4", duration: "q" },
            { kind: "note", pitch: "G4", duration: "q" },
            { kind: "note", pitch: "G4", duration: "q" },
            { kind: "note", pitch: "G4", duration: "q" },
          ],
        },
      ],
    };
    const eighth = { kind: "note" as const, pitch: "G4", duration: "8" as const };
    const added = appendRhythmEvent(full, eighth, 2);
    expect(added.measures).toHaveLength(2);
    expect(added.measures[1].events).toEqual([eighth]);
    expect(appendRhythmEvent(full, eighth, 1)).toBe(full);
  });
});

describe("retuneDrumNote", () => {
  it("moves a note to the snapped sound and keeps its hand", () => {
    const drummed = withDrumHits(rhythm, "R", () => 0);
    const next = retuneDrumNote(drummed, 0, 0, "G5");
    expect(next.measures[0].events[0]).toMatchObject({
      pitch: "G5",
      notehead: "x",
      hand: "R",
      duration: "q",
    });
  });
});
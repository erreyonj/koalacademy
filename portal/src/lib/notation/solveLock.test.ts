import { describe, expect, it } from "vitest";
import { emptyScore } from "./parse";
import { placeNote, placeRest, removeUnlockedEvents, retuneNote } from "./score";
import { lockedEventKeys } from "./solveLock";

describe("lockedEventKeys", () => {
  it("locks a note when its letter matches that index of the target", () => {
    let score = emptyScore();
    score = placeNote(score, "F4", "8");
    score = placeNote(score, "C4", "8");
    score = placeNote(score, "E4", "8");
    score = placeNote(score, "D5", "8");
    expect(lockedEventKeys(score, "FEED")).toEqual(new Set(["0:0", "0:2", "0:3"]));
  });

  it("skips rests when counting letters and ignores octave", () => {
    let score = emptyScore();
    score = placeNote(score, "F5", "8");
    score = placeRest(score, "8");
    score = placeNote(score, "E4", "8");
    expect(lockedEventKeys(score, "FE")).toEqual(new Set(["0:0", "0:2"]));
  });

  it("matches the letter under a key signature", () => {
    const score = placeNote(emptyScore({ key: "G" }), "F4", "8");
    expect(score.measures[0].events[0]).toMatchObject({ pitch: "F#4" });
    expect(lockedEventKeys(score, "F").has("0:0")).toBe(true);
  });

  it("does not lock notes past the end of the target", () => {
    let score = emptyScore();
    score = placeNote(score, "F4", "8");
    score = placeNote(score, "E4", "8");
    score = placeNote(score, "E4", "8");
    expect(lockedEventKeys(score, "FE")).toEqual(new Set(["0:0", "0:1"]));
  });

  it("locks notes in a later measure by their event index", () => {
    let score = emptyScore();
    score = placeNote(score, "F4", "w");
    score = placeNote(score, "E4", "w");
    expect(lockedEventKeys(score, "FE")).toEqual(new Set(["0:0", "1:0"]));
  });
});

describe("retuneNote", () => {
  it("changes pitch, keeps duration, and applies the key", () => {
    const score = placeNote(emptyScore({ key: "G" }), "C4", "h");
    const next = retuneNote(score, 0, 0, "F4");
    expect(next.measures[0].events[0]).toMatchObject({
      kind: "note",
      pitch: "F#4",
      duration: "h",
    });
  });

  it("returns the same score when the pitch does not change", () => {
    const score = placeNote(emptyScore(), "E4", "8");
    expect(retuneNote(score, 0, 0, "E4")).toBe(score);
  });
});

describe("removeUnlockedEvents", () => {
  it("keeps locked notes and drops misses and rests", () => {
    let score = emptyScore();
    score = placeNote(score, "F4", "8");
    score = placeRest(score, "8");
    score = placeNote(score, "C4", "8");
    const locked = lockedEventKeys(score, "FE");
    const next = removeUnlockedEvents(score, locked);
    expect(next.measures[0].events).toEqual([
      { kind: "note", pitch: "F4", duration: "8" },
    ]);
  });
});

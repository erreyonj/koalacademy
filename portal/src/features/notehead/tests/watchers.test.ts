import { describe, expect, it } from "vitest";
import { addWatcher, createLevel, parseLevel, serializeLevel, validateLevel } from "../../levels/model";
import {
  DEFAULT_CHASE_BOUNDARY,
  facingAt,
  liveWatchers,
  outsideLeash,
  shipInCone,
  spinDegrees,
} from "../modules/watchers";

const SY = 1600 / 360;
const SX = 900 / 200;
const BEAT = 60 / 74;

describe("watcher beat clock", () => {
  it("steps on the downbeat and holds through the rest beat", () => {
    const spot = { facing: 0 as const, positions: [0, 1, 2] as const };
    // Quarter note: attack at t=0 → NE, rest holds NE.
    expect(facingAt(spot, 0)).toBe(1);
    expect(facingAt(spot, BEAT - 0.01)).toBe(1);
    expect(facingAt(spot, BEAT)).toBe(1);
    expect(facingAt(spot, BEAT * 2 - 0.01)).toBe(1);
    // Next rhythm pass → E
    expect(facingAt(spot, BEAT * 2)).toBe(2);
  });

  it("wraps onto N after three attacks when only N–E are enabled", () => {
    const spot = {
      facing: 0 as const,
      positions: [0, 1, 2] as const,
      rhythm: [0, 1, 3] as const, // 16th–8th–16th
    };
    const sixteenth = BEAT / 4;
    expect(facingAt(spot, 0)).toBe(1); // NE
    expect(facingAt(spot, sixteenth)).toBe(2); // E
    expect(facingAt(spot, sixteenth * 3)).toBe(0); // N — wrap
    // Rest holds N; next rhythm starts on N and steps to NE again
    expect(facingAt(spot, BEAT)).toBe(0);
    expect(facingAt(spot, BEAT * 2)).toBe(1);
  });

  it("carries past four rhythm passes without snapping at beat 4", () => {
    const spot = { facing: 0 as const, positions: [0, 1, 2] as const };
    // Passes: NE, E, N, NE — fourth rhythm is NE again, fifth is E
    expect(facingAt(spot, BEAT * 2 * 3)).toBe(1); // 4th pass start → NE
    expect(facingAt(spot, BEAT * 2 * 4)).toBe(2); // 5th pass → E
  });

  it("steps an eighth-note triplet on thirds of the beat", () => {
    const spot = {
      facing: 0 as const,
      positions: [0, 1, 2] as const,
      rhythm: [0, 1 / 3, 2 / 3],
    };
    expect(facingAt(spot, 0)).toBe(1);
    expect(facingAt(spot, BEAT / 4)).toBe(1);
    expect(facingAt(spot, BEAT / 3)).toBe(2);
    expect(facingAt(spot, (BEAT * 2) / 3)).toBe(0);
    expect(facingAt(spot, BEAT)).toBe(0);
  });

  it("treats a missing tempo and rhythm as 74 BPM and a quarter note", () => {
    const spot = { facing: 0 as const };
    expect(facingAt(spot, BEAT)).toBe(facingAt(spot, BEAT, 74));
    expect(facingAt({ facing: 0, rhythm: [0] }, 0)).toBe(1);
  });

  it("unwinds a return to the start instead of continuing clockwise", () => {
    expect(spinDegrees(2, 0, true)).toBe(-90);
    expect(spinDegrees(2, 0, false)).toBe(270);
    expect(spinDegrees(7, 0, true)).toBe(45);
    const spot = {
      id: "watcher-1",
      x: 1,
      y: 2,
      facing: 0 as const,
      positions: [0, 1, 2] as const,
    };
    const pose = (t: number) =>
      liveWatchers([spot], undefined, "portrait", t, { x: 0, y: 0 })[0]!;
    expect(pose(0).unwind).toBe(false);
    expect(pose(BEAT * 4).facing).toBe(0);
    expect(pose(BEAT * 4).unwind).toBe(true);
  });

  it("sees a ship inside the N wedge and not one beside it", () => {
    const spot = { x: 450, y: 800 };
    const inside = { x: 450, y: 800 + 40 * SY };
    const beside = { x: 450 + 30 * SX, y: 800 + 40 * SY };
    const behind = { x: 450, y: 800 - 40 * SY };
    expect(shipInCone(spot, 0, inside, "portrait")).toBe(true);
    expect(shipInCone(spot, 0, beside, "portrait")).toBe(false);
    expect(shipInCone(spot, 0, behind, "portrait")).toBe(false);
  });

  it("sees a ship along the NE diagonal", () => {
    const spot = { x: 450, y: 800 };
    const ne = {
      x: 450 + 30 * SX * Math.SQRT1_2,
      y: 800 + 30 * SY * Math.SQRT1_2,
    };
    expect(shipInCone(spot, 1, ne, "portrait")).toBe(true);
    expect(shipInCone(spot, 0, ne, "portrait")).toBe(false);
  });

  it("reports outside the leash in view units", () => {
    const spot = { x: 450, y: 800 };
    const inside = { x: 450, y: 800 + 40 * SY };
    const far = { x: 450, y: 800 + (DEFAULT_CHASE_BOUNDARY + 10) * SY };
    expect(outsideLeash(spot, inside, "portrait")).toBe(false);
    expect(outsideLeash(spot, far, "portrait")).toBe(true);
  });

  it("keeps non-default positions, rhythm, and leash, and drops the defaults", () => {
    const plain = addWatcher(createLevel(), { id: "watcher-1", x: 1, y: 2, facing: 0 });
    const plainText = serializeLevel({ ...plain, tempo: 74 });
    expect(plainText).not.toContain("positions");
    expect(plainText).not.toContain("rhythm");
    expect(plainText).not.toContain("chaseBoundary");
    expect(plainText).not.toContain("tempo");
    expect(plainText).not.toContain("subdivision");

    const rich = addWatcher(createLevel(), {
      id: "watcher-1",
      x: 1,
      y: 2,
      facing: 0,
      positions: [0, 1, 2],
      rhythm: [0, 1, 3],
      chaseBoundary: 200,
    });
    const text = serializeLevel({ ...rich, tempo: 96 });
    expect(text).toContain('"positions"');
    expect(text).toContain('"rhythm"');
    expect(text).toContain('"chaseBoundary": 200');
    expect(text).toContain('"tempo": 96');
    const parsed = parseLevel(text);
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;
    expect(parsed.level.watchers?.[0]?.positions).toEqual([0, 1, 2]);
    expect(parsed.level.watchers?.[0]?.rhythm).toEqual([0, 1, 3]);
    expect(parsed.level.watchers?.[0]?.chaseBoundary).toBe(200);
    expect(parsed.level.tempo).toBe(96);

    expect(validateLevel({ ...parsed.level, tempo: 0 })).toContain("tempo must be a positive number");
    expect(
      validateLevel({
        ...parsed.level,
        watchers: [{ id: "watcher-1", x: 1, y: 2, facing: 0, positions: [1, 2] }],
      }).some((error) => error.includes("positions must include facing")),
    ).toBe(true);
    expect(
      validateLevel({
        ...parsed.level,
        watchers: [{ id: "watcher-1", x: 1, y: 2, facing: 0, rhythm: [4] }],
      }).some((error) => error.includes("rhythm slots")),
    ).toBe(true);
    expect(
      validateLevel({
        ...parsed.level,
        watchers: [{ id: "watcher-1", x: 1, y: 2, facing: 0, rhythm: [0, 1 / 3, 2 / 3] }],
      }).filter((error) => error.includes("rhythm")),
    ).toEqual([]);
  });
});

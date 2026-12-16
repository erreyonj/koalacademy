import { describe, expect, it } from "vitest";
import { addWatcher, createLevel, parseLevel, serializeLevel, validateLevel } from "../../levels/model";
import {
  DEFAULT_CHASE_BOUNDARY,
  facingAt,
  liveWatchers,
  nextDownbeat,
  outsideLeash,
  shipInCone,
  spinDegrees,
  stepWatchers,
  WATCHER_PURSUE_SPEED,
} from "../modules/watchers";

const SY = 1600 / 360;
const SX = 900 / 200;
const BEAT = 60 / 74;

function toViewGap(
  home: { x: number; y: number },
  at: { x: number; y: number },
): number {
  return Math.hypot((at.x - home.x) / SX, (at.y - home.y) / SY);
}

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

  it("waits for the next downbeat unless the clock is already on one", () => {
    expect(nextDownbeat(0, 74)).toBe(0);
    expect(nextDownbeat(BEAT, 74)).toBe(BEAT);
    expect(nextDownbeat(0.02, 74)).toBe(0.02);
    expect(nextDownbeat(0.2, 74)).toBeCloseTo(BEAT);
    expect(nextDownbeat(BEAT + 0.2, 74)).toBeCloseTo(BEAT * 2);
    expect(nextDownbeat(0.4, undefined)).toBeCloseTo(BEAT);
  });

  it("treats a missing tempo and rhythm as 74 BPM and a quarter note", () => {
    const spot = { facing: 0 as const };
    expect(facingAt(spot, BEAT)).toBe(facingAt(spot, BEAT, 74));
    expect(facingAt({ facing: 0, rhythm: [0] }, 0)).toBe(1);
  });

  it("swings back across the open arc instead of the long clockwise way", () => {
    // NW → SW is six steps clockwise (through the closed side) and two steps back through W.
    expect(spinDegrees(7, 5)).toBe(-90);
    expect(spinDegrees(5, 6)).toBe(45);
    expect(spinDegrees(6, 7)).toBe(45);
    // Neighbors the other way around the circle stay clockwise.
    expect(spinDegrees(7, 0)).toBe(45);
    expect(spinDegrees(2, 0)).toBe(-90);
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

  it("walks the eye toward a ship in the cone until the leash, then home", () => {
    const spot = {
      id: "watcher-1",
      x: 450,
      y: 800,
      facing: 0 as const,
      positions: [0] as const,
      chaseBoundary: 30,
    };
    const ship = { x: 450, y: 800 + 50 * SY };
    const dt = 10 / WATCHER_PURSUE_SPEED;
    const chasing = stepWatchers([spot], [], dt, 74, "portrait", 0, ship, false);
    expect(chasing[0]?.mode).toBe("pursue");
    expect(chasing[0]?.aim).toBe(0);
    expect(chasing[0]!.y).toBeGreaterThan(spot.y);
    expect(chasing[0]!.x).toBeCloseTo(spot.x);

    const gone = { x: 450, y: 800 + 200 * SY };
    const atEdge = stepWatchers([spot], chasing, 5, 74, "portrait", 0, gone, false);
    expect(atEdge[0]?.mode).toBe("return");
    expect(outsideLeash(spot, atEdge[0]!, "portrait")).toBe(false);
    const edge = toViewGap(spot, atEdge[0]!);
    expect(edge).toBeCloseTo(30, 0);

    const homeward = stepWatchers([spot], atEdge, dt, 74, "portrait", 0, gone, false);
    expect(homeward[0]!.y).toBeLessThan(atEdge[0]!.y);
  });

  it("ignores a cloaked ship and gives up a chase already walking", () => {
    const spot = {
      id: "watcher-1",
      x: 450,
      y: 800,
      facing: 0 as const,
      positions: [0] as const,
    };
    const ship = { x: 450, y: 800 + 40 * SY };
    const hidden = stepWatchers([spot], [], 0.5, 74, "portrait", 0, ship, true);
    expect(hidden[0]).toMatchObject({ mode: "scan", x: spot.x, y: spot.y });
    expect(liveWatchers([spot], 74, "portrait", 0, ship, hidden, true)[0]?.alert).toBe(false);

    const chasing = stepWatchers([spot], [], 0.1, 74, "portrait", 0, ship, false);
    expect(chasing[0]?.mode).toBe("pursue");
    const dropped = stepWatchers([spot], chasing, 0.05, 74, "portrait", 0, ship, true);
    expect(dropped[0]?.mode).toBe("return");
    expect(dropped[0]!.y).toBeLessThan(chasing[0]!.y);
    expect(liveWatchers([spot], 74, "portrait", 0, ship, dropped, true)[0]?.alert).toBe(false);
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

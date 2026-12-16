import { describe, expect, it } from "vitest";
import { addWatcher, createLevel, parseLevel, serializeLevel, validateLevel } from "../../levels/model";
import {
  DEFAULT_CHASE_BOUNDARY,
  DEFAULT_IN_RANGE,
  DEFAULT_TEMPO,
  facingAt,
  liveWatchers,
  nextDownbeat,
  outsideLeash,
  shipInCone,
  spinDegrees,
  stepWatcherShots,
  stepWatchers,
  watcherTouchesShip,
  WATCHER_PURSUE_SPEED,
  WATCHER_SHOT_SPEED,
} from "../modules/watchers";

const SY = 1600 / 360;
const SX = 900 / 200;
const BEAT = 60 / DEFAULT_TEMPO;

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
    expect(nextDownbeat(0, DEFAULT_TEMPO)).toBe(0);
    expect(nextDownbeat(BEAT, DEFAULT_TEMPO)).toBe(BEAT);
    expect(nextDownbeat(0.02, DEFAULT_TEMPO)).toBe(0.02);
    expect(nextDownbeat(0.2, DEFAULT_TEMPO)).toBeCloseTo(BEAT);
    expect(nextDownbeat(BEAT + 0.2, DEFAULT_TEMPO)).toBeCloseTo(BEAT * 2);
    expect(nextDownbeat(0.4, undefined)).toBeCloseTo(BEAT);
  });

  it("treats a missing tempo and rhythm as 115 BPM and a quarter note", () => {
    const spot = { facing: 0 as const };
    expect(facingAt(spot, BEAT)).toBe(facingAt(spot, BEAT, DEFAULT_TEMPO));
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
    const chasing = stepWatchers([spot], [], dt, DEFAULT_TEMPO, "portrait", 0, ship, false);
    expect(chasing[0]?.mode).toBe("pursue");
    expect(chasing[0]?.aim).toBe(0);
    expect(chasing[0]!.y).toBeGreaterThan(spot.y);
    expect(chasing[0]!.x).toBeCloseTo(spot.x);

    const gone = { x: 450, y: 800 + 200 * SY };
    const atEdge = stepWatchers([spot], chasing, 5, DEFAULT_TEMPO, "portrait", 0, gone, false);
    expect(atEdge[0]?.mode).toBe("return");
    expect(outsideLeash(spot, atEdge[0]!, "portrait")).toBe(false);
    const edge = toViewGap(spot, atEdge[0]!);
    expect(edge).toBeCloseTo(30, 0);

    const homeward = stepWatchers([spot], atEdge, dt, DEFAULT_TEMPO, "portrait", 0, gone, false);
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
    const hidden = stepWatchers([spot], [], 0.5, DEFAULT_TEMPO, "portrait", 0, ship, true);
    expect(hidden[0]).toMatchObject({ mode: "scan", x: spot.x, y: spot.y });
    expect(liveWatchers([spot], DEFAULT_TEMPO, "portrait", 0, ship, hidden, true)[0]?.alert).toBe(false);

    const chasing = stepWatchers([spot], [], 0.1, DEFAULT_TEMPO, "portrait", 0, ship, false);
    expect(chasing[0]?.mode).toBe("pursue");
    const dropped = stepWatchers([spot], chasing, 0.05, DEFAULT_TEMPO, "portrait", 0, ship, true);
    expect(dropped[0]?.mode).toBe("return");
    expect(dropped[0]!.y).toBeLessThan(chasing[0]!.y);
    expect(liveWatchers([spot], DEFAULT_TEMPO, "portrait", 0, ship, dropped, true)[0]?.alert).toBe(false);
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
    const plainText = serializeLevel({ ...plain, tempo: DEFAULT_TEMPO });
    expect(plainText).not.toContain("positions");
    expect(plainText).not.toContain("rhythm");
    expect(plainText).not.toContain("chaseBoundary");
    expect(plainText).not.toContain("inRange");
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
      inRange: 48,
    });
    const text = serializeLevel({ ...rich, tempo: 140 });
    expect(text).toContain('"positions"');
    expect(text).toContain('"rhythm"');
    expect(text).toContain('"chaseBoundary": 200');
    expect(text).toContain('"inRange": 48');
    expect(text).toContain('"tempo": 140');
    const parsed = parseLevel(text);
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;
    expect(parsed.level.watchers?.[0]?.positions).toEqual([0, 1, 2]);
    expect(parsed.level.watchers?.[0]?.rhythm).toEqual([0, 1, 3]);
    expect(parsed.level.watchers?.[0]?.chaseBoundary).toBe(200);
    expect(parsed.level.watchers?.[0]?.inRange).toBe(48);
    expect(parsed.level.tempo).toBe(140);

    expect(validateLevel({ ...parsed.level, tempo: 0 })).toContain("tempo must be at least 115");
    expect(validateLevel({ ...parsed.level, tempo: 96 })).toContain("tempo must be at least 115");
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
    expect(
      validateLevel({
        ...parsed.level,
        watchers: [{ id: "watcher-1", x: 1, y: 2, facing: 0, inRange: 0 }],
      }).some((error) => error.includes("inRange")),
    ).toBe(true);
  });

  it("holds at inRange and walks again when the ship leaves it", () => {
    const spot = {
      id: "watcher-1",
      x: 450,
      y: 800,
      facing: 0 as const,
      positions: [0] as const,
      inRange: 20,
      chaseBoundary: 80,
    };
    const ship = { x: 450, y: 800 + 50 * SY };
    const started = stepWatchers([spot], [], 0.05, DEFAULT_TEMPO, "portrait", 0, ship, false);
    expect(started[0]?.mode).toBe("pursue");
    const held = stepWatchers([spot], started, 2, DEFAULT_TEMPO, "portrait", 0.05, ship, false);
    expect(held[0]?.mode).toBe("pursue");
    expect(toViewGap(ship, held[0]!)).toBeGreaterThanOrEqual(19.5);
    expect(toViewGap(ship, held[0]!)).toBeLessThanOrEqual(20.5);
    const still = stepWatchers([spot], held, 1, DEFAULT_TEMPO, "portrait", 2, ship, false);
    expect(still[0]!.y).toBeCloseTo(held[0]!.y);
    expect(still[0]!.x).toBeCloseTo(held[0]!.x);

    const farther = { x: 450, y: 800 + 70 * SY };
    const again = stepWatchers([spot], still, 0.2, DEFAULT_TEMPO, "portrait", 3, farther, false);
    expect(again[0]?.mode).toBe("pursue");
    expect(again[0]!.y).toBeGreaterThan(still[0]!.y);
  });

  it("sends a watcher home when the ship is beyond the leash", () => {
    const spot = {
      id: "watcher-1",
      x: 450,
      y: 800,
      facing: 0 as const,
      positions: [0] as const,
      inRange: DEFAULT_IN_RANGE,
      chaseBoundary: 30,
    };
    const seen = { x: 450, y: 800 + 50 * SY };
    const chasing = stepWatchers([spot], [], 0.1, DEFAULT_TEMPO, "portrait", 0, seen, false);
    expect(chasing[0]?.mode).toBe("pursue");
    const ship = { x: 450, y: 800 + 200 * SY };
    const homeward = stepWatchers([spot], chasing, 5, DEFAULT_TEMPO, "portrait", 0.1, ship, false);
    expect(homeward[0]?.mode).toBe("return");
    expect(toViewGap(spot, homeward[0]!)).toBeCloseTo(30, 0);
  });

  it("touches the ship only inside the combined radii", () => {
    const watcher = { x: 450, y: 800 };
    expect(watcherTouchesShip(watcher, watcher, "portrait", 8)).toBe(true);
    expect(
      watcherTouchesShip(watcher, { x: 450, y: 800 + 10 * SY }, "portrait", 8),
    ).toBe(true);
    expect(
      watcherTouchesShip(watcher, { x: 450, y: 800 + 30 * SY }, "portrait", 8),
    ).toBe(false);
  });

  it("fires on an attack onset, then hits the hull or dissolves at inRange", () => {
    const spot = {
      id: "watcher-1",
      x: 450,
      y: 800,
      facing: 0 as const,
      positions: [0] as const,
      inRange: 36,
    };
    const ship = { x: 450, y: 800 + 20 * SY };
    const held = stepWatchers([spot], [], 0.05, DEFAULT_TEMPO, "portrait", 0.05, ship, false);
    expect(held[0]?.mode).toBe("pursue");
    expect(held[0]!.y).toBeCloseTo(spot.y);

    const fired = stepWatcherShots(
      [spot],
      held,
      [],
      0.02,
      DEFAULT_TEMPO,
      "portrait",
      BEAT * 2 + 0.005,
      BEAT * 2 - 0.005,
      ship,
      8,
    );
    const flying = fired.shots.filter((shot) => shot.phase === "fly");
    expect(fired.hits).toBe(0);
    expect(flying).toHaveLength(1);

    const hit = stepWatcherShots(
      [spot],
      held,
      flying,
      0.2,
      DEFAULT_TEMPO,
      "portrait",
      BEAT * 2 + 0.2,
      BEAT * 2 + 0.005,
      ship,
      8,
    );
    expect(hit.hits).toBe(1);
    expect(hit.shots.some((shot) => shot.phase === "absorb")).toBe(true);

    const aside = { x: 450 + 80 * SX, y: 800 };
    const missed = stepWatcherShots(
      [spot],
      held,
      flying,
      36 / WATCHER_SHOT_SPEED + 0.05,
      DEFAULT_TEMPO,
      "portrait",
      BEAT * 2 + 0.4,
      BEAT * 2 + 0.2,
      aside,
      8,
    );
    expect(missed.hits).toBe(0);
    expect(missed.shots.some((shot) => shot.phase === "dissolve")).toBe(true);

    const returning = [{ ...held[0]!, mode: "return" as const }];
    const kept = stepWatcherShots(
      [spot],
      returning,
      flying,
      0.05,
      DEFAULT_TEMPO,
      "portrait",
      BEAT * 2 + 0.1,
      BEAT * 2 + 0.05,
      aside,
      8,
    );
    expect(kept.shots.filter((shot) => shot.phase === "fly")).toHaveLength(1);
    expect(kept.shots[0]!.traveled).toBeGreaterThan(0);
    expect(kept.hits).toBe(0);
  });
});

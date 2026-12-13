import { describe, expect, it } from "vitest";
import { WIDE_REMAP, worldOfView } from "../../notehead/modules/sim";
import { createLevel } from "../model";
import { needsWidePromote, promoteWideLevel } from "../promote-wide";
import type { LevelFile } from "../types";

function oldWide(): LevelFile {
  const level = createLevel("landing", "wide");
  level.terrain = [
    {
      id: "t",
      closed: true,
      tickSeed: 1,
      points: [
        { x: 0, y: 0 },
        { x: 1800, y: 0 },
        { x: 1800, y: 3200 },
        { x: 0, y: 3200 },
      ],
    },
  ];
  level.enters = [{ id: "enter", x: 400, y: 900, vx: 10, vy: -20 }];
  level.bands = [{ id: "b", x0: 100, x1: 200, y: 500, kind: "band", slope: 0.5 }];
  return level;
}

describe("promoteWideLevel", () => {
  it("puts an old wide level back on the same view coordinates", () => {
    const level = oldWide();
    expect(needsWidePromote(level)).toBe(true);
    const next = promoteWideLevel(level);
    const world = worldOfView("wide");
    expect(next.terrain[0]!.points[1]!.x).toBeCloseTo(world.w, 4);
    expect(next.terrain[0]!.points[2]!.y).toBeCloseTo(world.h, 4);
    expect(next.enters[0]!.x).toBeCloseTo(400 * WIDE_REMAP.x, 4);
    expect(next.enters[0]!.vy).toBeCloseTo(-20 * WIDE_REMAP.y, 4);
    expect(next.bands[0]!.slope).toBeCloseTo(0.5 * (WIDE_REMAP.y / WIDE_REMAP.x), 6);
    expect(needsWidePromote(next)).toBe(false);
  });

  it("leaves a level that already fills the wide world", () => {
    const level = createLevel("big", "wide");
    level.terrain = [
      {
        id: "t",
        closed: true,
        tickSeed: 1,
        points: [
          { x: 0, y: 0 },
          { x: 9000, y: 5000 },
        ],
      },
    ];
    expect(promoteWideLevel(level)).toBe(level);
  });

  it("leaves a portrait level and a small wide sketch", () => {
    const portrait = createLevel("stairs");
    portrait.terrain = [
      {
        id: "t",
        closed: true,
        tickSeed: 1,
        points: [
          { x: 0, y: 0 },
          { x: 900, y: 1600 },
        ],
      },
    ];
    const sketch = createLevel("doodle", "wide");
    sketch.terrain = [
      {
        id: "t",
        closed: false,
        tickSeed: 1,
        points: [
          { x: 40, y: 80 },
          { x: 120, y: 200 },
        ],
      },
    ];
    expect(promoteWideLevel(portrait)).toBe(portrait);
    expect(promoteWideLevel(sketch)).toBe(sketch);
  });
});

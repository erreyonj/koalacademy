import { describe, expect, it } from "vitest";
import { pointInPolygon, terrainOutline, viewSizeOf } from "../geometry";
import { createLevel, validateLevel } from "../model";
import { applySkeleton, generateSkeleton, traceWalls, wallGridFor, type SkeletonOptions } from "../skeleton";

const cave: SkeletonOptions = { algorithm: "cave", seed: 7, cell: 18 };

/** Parse "#" as wall and "." as floor, row 0 first. */
const grid = (rows: string[]) => rows.map((row) => [...row].map((ch) => ch === "#"));

/** View-space centre of a cell in a grid laid over the portrait frame. */
function centre(rows: number, cols: number, c: number, r: number) {
  const size = viewSizeOf("portrait");
  return { x: ((c + 0.5) * size.w) / cols, y: ((r + 0.5) * size.h) / rows };
}

describe("generateSkeleton", () => {
  it("gives the same shapes for the same seed", () => {
    expect(generateSkeleton("portrait", cave)).toEqual(generateSkeleton("portrait", cave));
    const rooms: SkeletonOptions = { algorithm: "rooms", seed: 3, cell: 18 };
    expect(generateSkeleton("wide", rooms)).toEqual(generateSkeleton("wide", rooms));
  });

  it("gives different shapes for a different seed", () => {
    const a = generateSkeleton("portrait", cave);
    const b = generateSkeleton("portrait", { ...cave, seed: 8 });
    expect(b).not.toEqual(a);
  });

  it("makes terrain with unique ids and enough points, for every view and algorithm", () => {
    for (const view of ["portrait", "landscape", "wide"] as const) {
      for (const algorithm of ["cave", "rooms"] as const) {
        const shapes = generateSkeleton(view, { algorithm, seed: 5, cell: 18 });
        expect(shapes.length).toBeGreaterThan(0);
        expect(new Set(shapes.map((s) => s.id)).size).toBe(shapes.length);
        for (const s of shapes) expect(s.points.length).toBeGreaterThanOrEqual(s.closed ? 3 : 2);
      }
    }
  });

  it("replaces only the terrain and leaves the level valid-shaped", () => {
    const base = createLevel("sketch");
    const next = applySkeleton(base, cave);
    expect(next.terrain.length).toBeGreaterThan(0);
    expect(next.bands).toBe(base.bands);
    expect(next.borealis).toBe(base.borealis);
    expect(next.enters).toBe(base.enters);
    expect(next.exits).toBe(base.exits);
    expect(validateLevel(next).filter((e) => /terrain/i.test(e))).toEqual([]);
  });
});

describe("generated grids", () => {
  it("fill exactly the wall cells, for both algorithms", () => {
    for (const algorithm of ["cave", "rooms"] as const) {
      for (const seed of [1, 2, 3, 11]) {
        const opts: SkeletonOptions = { algorithm, seed, cell: 18 };
        const wall = wallGridFor("portrait", opts);
        const outlines = traceWalls(wall, "portrait").map((s) =>
          terrainOutline("portrait", { id: "t", points: s.points, closed: s.closed, tickSeed: 1 }),
        );
        const rows = wall.length;
        const cols = wall[0]!.length;
        for (let r = 0; r < rows; r++) {
          for (let c = 0; c < cols; c++) {
            const hit = outlines.some((o) => pointInPolygon(centre(rows, cols, c, r), o));
            expect(hit, `${algorithm} seed ${seed} cell ${c},${r}`).toBe(wall[r]![c]);
          }
        }
      }
    }
  });
});

describe("traceWalls", () => {
  it("traces a free-standing wall as a ring with rock on its solid side", () => {
    const rows = grid(["....", ".##.", ".##.", "...."]);
    const shapes = traceWalls(rows, "portrait");
    expect(shapes).toHaveLength(1);
    const ring = terrainOutline("portrait", { id: "t", points: shapes[0]!.points, closed: shapes[0]!.closed, tickSeed: 1 });
    expect(shapes[0]!.closed).toBe(true);
    for (let r = 0; r < 4; r++) {
      for (let c = 0; c < 4; c++) {
        const inside = pointInPolygon(centre(4, 4, c, r), ring);
        expect(inside).toBe(rows[r]![c]);
      }
    }
  });

  it("traces a wall that reaches the frame as an open line, rock below it", () => {
    const rows = grid(["....", "....", "####", "####"]);
    const shapes = traceWalls(rows, "portrait");
    expect(shapes).toHaveLength(1);
    expect(shapes[0]!.closed).toBe(false);
    const outline = terrainOutline("portrait", { id: "t", points: shapes[0]!.points, closed: false, tickSeed: 1 });
    expect(pointInPolygon(centre(4, 4, 1, 3), outline)).toBe(true);
    expect(pointInPolygon(centre(4, 4, 1, 2), outline)).toBe(true);
    expect(pointInPolygon(centre(4, 4, 1, 1), outline)).toBe(false);
    expect(pointInPolygon(centre(4, 4, 2, 0), outline)).toBe(false);
  });

  it("leaves a floor cell outside every mass", () => {
    const rows = grid(["#####", "#...#", "#.#.#", "#...#", "#####"]);
    const outlines = traceWalls(rows, "portrait").map((s) =>
      terrainOutline("portrait", { id: "t", points: s.points, closed: s.closed, tickSeed: 1 }),
    );
    for (let r = 0; r < 5; r++) {
      for (let c = 0; c < 5; c++) {
        const hit = outlines.some((o) => pointInPolygon(centre(5, 5, c, r), o));
        expect(hit).toBe(rows[r]![c]);
      }
    }
  });
});

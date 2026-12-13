import { describe, expect, it } from "vitest";
import { pointInPolygon, terrainOutline, toView } from "../geometry";
import { hashSeed } from "../model";
import { applyPencilStroke, eraseTerrainShapes } from "../tools/terrain-stroke";
import type { TerrainShape } from "../types";
import { harness, v } from "./harness";

function near(points: readonly { x: number; y: number }[], x: number, y: number): boolean {
  return points.some((p) => Math.abs(p.x - x) < 0.75 && Math.abs(p.y - y) < 0.75);
}

function viewPts(points: readonly { x: number; y: number }[]) {
  return points.map((p) => toView("portrait", p));
}

function line(points: [number, number][], closed = false): TerrainShape {
  return {
    id: "terrain-1",
    points: points.map(([x, y]) => v(x, y)),
    closed,
    tickSeed: 1,
  };
}

function triangle(h: ReturnType<typeof harness>) {
  h.tool("terrain");
  h.click(v(40, 200));
  h.click(v(120, 200));
  h.click(v(80, 120));
}

describe("terrain tool", () => {
  it("builds a draft vertex by vertex without touching the level", () => {
    const h = harness();
    h.tool("terrain");
    h.click(v(40, 200));
    h.click(v(120, 200));
    expect(h.state.draft?.points).toHaveLength(2);
    expect(h.level.terrain).toHaveLength(0);
    expect(h.undoDepth).toBe(0);
  });

  it("snaps vertices to the view grid", () => {
    const h = harness();
    h.tool("terrain");
    h.click(v(41.3, 198.9));
    const p = toView("portrait", h.state.draft!.points[0]!);
    expect(p.x).toBeCloseTo(40, 1);
    expect(p.y).toBeCloseTo(200, 1);
  });

  it("closes the ring by clicking the first vertex", () => {
    const h = harness();
    triangle(h);
    h.click(v(40, 200));
    expect(h.level.terrain).toHaveLength(1);
    const shape = h.level.terrain[0]!;
    expect(shape.closed).toBe(true);
    expect(shape.points).toHaveLength(3);
    expect(shape.tickSeed).toBe(hashSeed(shape.id));
    expect(h.state.draft).toBeNull();
    expect(h.state.selection).toEqual({ kind: "terrain", id: shape.id });
    expect(h.undoDepth).toBe(1);
  });

  it("Enter finishes an open line", () => {
    const h = harness();
    h.tool("terrain");
    h.click(v(0, 280));
    h.click(v(100, 260));
    expect(h.key("Enter")).toBe(true);
    expect(h.level.terrain[0]!.closed).toBe(false);
    expect(h.level.terrain[0]!.points).toHaveLength(2);
    expect(h.state.draft).toBeNull();
  });

  it("Enter with a single point does nothing", () => {
    const h = harness();
    h.tool("terrain");
    h.click(v(40, 200));
    h.key("Enter");
    expect(h.level.terrain).toHaveLength(0);
    expect(h.state.draft?.points).toHaveLength(1);
  });

  it("clicking the first vertex of a two-point draft adds a point instead of closing", () => {
    const h = harness();
    h.tool("terrain");
    h.click(v(40, 200));
    h.click(v(120, 200));
    h.click(v(40, 200));
    expect(h.level.terrain).toHaveLength(0);
    expect(h.state.draft?.points).toHaveLength(3);
  });

  it("Backspace pops the last draft point", () => {
    const h = harness();
    h.tool("terrain");
    h.click(v(40, 200));
    h.click(v(120, 200));
    h.key("Backspace");
    expect(h.state.draft?.points).toHaveLength(1);
    h.key("Backspace");
    expect(h.state.draft).toBeNull();
  });

  it("Esc discards the draft but a tool switch keeps it", () => {
    const h = harness();
    h.tool("terrain");
    h.click(v(40, 200));
    h.click(v(120, 200));
    h.tool("select");
    expect(h.state.draft?.points).toHaveLength(2);
    h.tool("terrain");
    h.click(v(80, 120));
    expect(h.state.draft?.points).toHaveLength(3);
    h.key("Escape");
    expect(h.state.draft).toBeNull();
    expect(h.level.terrain).toHaveLength(0);
  });

  it("drags a vertex of finished terrain as one undo step", () => {
    const h = harness();
    triangle(h);
    h.click(v(40, 200));
    const before = h.undoDepth;
    h.drag(v(80, 120), v(80, 60));
    const moved = toView("portrait", h.level.terrain[0]!.points[2]!);
    expect(moved.y).toBeCloseTo(60, 1);
    expect(h.undoDepth).toBe(before + 1);
    h.key("z", { ctrlKey: true });
    expect(toView("portrait", h.level.terrain[0]!.points[2]!).y).toBeCloseTo(120, 1);
  });

  it("clicking a segment inserts a vertex", () => {
    const h = harness();
    triangle(h);
    h.click(v(40, 200));
    h.click(v(80, 200));
    const shape = h.level.terrain[0]!;
    expect(shape.points).toHaveLength(4);
    expect(toView("portrait", shape.points[1]!).x).toBeCloseTo(80, 1);
    expect(h.state.draft).toBeNull();
    expect(h.state.selection).toEqual({ kind: "terrain", id: shape.id, vertex: 1 });
  });

  it("Alt starts a new line on top of existing terrain", () => {
    const h = harness();
    triangle(h);
    h.click(v(40, 200));
    h.click(v(80, 200), { alt: true });
    expect(h.level.terrain[0]!.points).toHaveLength(3);
    expect(h.state.draft?.points).toHaveLength(1);
  });

  it("gives each shape a unique id and its own seed", () => {
    const h = harness();
    triangle(h);
    h.click(v(40, 200));
    h.click(v(40, 320));
    h.click(v(140, 320));
    h.click(v(100, 260));
    h.click(v(40, 320));
    const [a, b] = h.level.terrain;
    expect(a!.id).not.toBe(b!.id);
    expect(a!.tickSeed).not.toBe(b!.tickSeed);
  });

  it("does nothing while the terrain layer is locked", () => {
    const h = harness();
    h.store.dispatch({ type: "layer", layer: "terrain", patch: { locked: true } });
    h.tool("terrain");
    h.click(v(40, 200));
    expect(h.state.draft).toBeNull();
  });

  it("pencil drag adds one open line as a single undo step", () => {
    const h = harness();
    h.store.dispatch({
      type: "options",
      options: { ...h.state.options, terrain: { mode: "pencil" } },
    });
    h.tool("terrain");
    h.drag(v(40, 200), v(120, 160));
    expect(h.level.terrain).toHaveLength(1);
    const shape = h.level.terrain[0]!;
    expect(shape.closed).toBe(false);
    expect(shape.points.length).toBeGreaterThanOrEqual(2);
    expect(h.undoDepth).toBe(1);
    h.key("z", { ctrlKey: true });
    expect(h.level.terrain).toHaveLength(0);
  });

  it("erase drag removes vertices under the brush as one undo step", () => {
    const h = harness();
    h.tool("terrain");
    h.click(v(40, 200));
    h.click(v(120, 200));
    h.click(v(80, 120));
    h.click(v(40, 200));
    expect(h.level.terrain[0]!.points).toHaveLength(3);
    h.store.dispatch({
      type: "options",
      options: { ...h.state.options, terrain: { mode: "erase" } },
    });
    const id = h.level.terrain[0]!.id;
    const before = h.undoDepth;
    h.drag(v(80, 120), v(80, 120));
    expect(h.undoDepth).toBe(before + 1);
    expect(h.level.terrain).toHaveLength(1);
    expect(h.level.terrain[0]!.id).toBe(id);
    expect(h.level.terrain[0]!.closed).toBe(true);
    const pts = viewPts(h.level.terrain[0]!.points);
    expect(near(pts, 80, 120)).toBe(false);
    expect(near(pts, 40, 200)).toBe(true);
    expect(near(pts, 120, 200)).toBe(true);
    h.key("z", { ctrlKey: true });
    expect(h.level.terrain[0]!.points).toHaveLength(3);
    expect(h.level.terrain[0]!.closed).toBe(true);
  });

  it("erase bites a semicircle out of a straight edge", () => {
    const wall = line([
      [40, 100],
      [160, 100],
    ]);
    const other = { ...line([[40, 40], [80, 40]]), id: "terrain-2" };
    const next = eraseTerrainShapes("portrait", [wall, other], [v(100, 100)]);
    expect(next.map((s) => s.id)).toEqual(["terrain-1", "terrain-2"]);
    const pts = viewPts(next[0]!.points);
    expect(near(pts, 40, 100)).toBe(true);
    expect(near(pts, 160, 100)).toBe(true);
    expect(pts.some((p) => Math.abs(p.x - 100) < 1.5 && p.y > 104)).toBe(true);
    expect(pts.some((p) => Math.abs(p.x - 100) < 1.5 && p.y < 96)).toBe(false);
    expect(next[1]!.points).toHaveLength(2);
  });

  it("erase cuts a round hole out of rock it sits inside", () => {
    const block = line(
      [
        [40, 40],
        [160, 40],
        [160, 160],
        [40, 160],
      ],
      true,
    );
    const next = eraseTerrainShapes("portrait", [block], [v(100, 100)]);
    expect(next).toHaveLength(1);
    expect(next[0]!.id).toBe(block.id);
    expect(next[0]!.closed).toBe(true);
    const outline = terrainOutline("portrait", next[0]!);
    expect(pointInPolygon(toView("portrait", v(100, 100)), outline)).toBe(false);
    expect(pointInPolygon(toView("portrait", v(50, 50)), outline)).toBe(true);
  });

  it("pencil redraw through the tool replaces the staircase in one undo step", () => {
    const h = harness();
    h.tool("terrain");
    for (const p of [
      [40, 80],
      [80, 80],
      [80, 100],
      [100, 100],
      [100, 120],
      [140, 120],
    ] as const) {
      h.click(v(p[0], p[1]));
    }
    h.key("Enter");
    const id = h.level.terrain[0]!.id;
    h.store.dispatch({
      type: "options",
      options: { ...h.state.options, terrain: { mode: "pencil" } },
    });
    const before = h.undoDepth;
    h.drag(v(80, 80), v(140, 120));
    expect(h.level.terrain).toHaveLength(1);
    expect(h.level.terrain[0]!.id).toBe(id);
    const pts = viewPts(h.level.terrain[0]!.points);
    expect(near(pts, 80, 100)).toBe(false);
    expect(near(pts, 100, 120)).toBe(false);
    expect(h.undoDepth).toBe(before + 1);
    h.key("z", { ctrlKey: true });
    expect(h.level.terrain[0]!.points).toHaveLength(6);
  });

  it("pencil loop drops the loose tails and closes", () => {
    const stroke = [
      v(20, 80),
      v(50, 80),
      v(80, 50),
      v(80, 110),
      v(40, 110),
      v(40, 60),
    ];
    const applied = applyPencilStroke("portrait", [], stroke);
    expect(applied).not.toBeNull();
    const shape = applied!.terrain[0]!;
    expect(shape.closed).toBe(true);
    expect(applied!.terrain).toHaveLength(1);
    const pts = viewPts(shape.points);
    expect(near(pts, 20, 80)).toBe(false);
    expect(near(pts, 40, 60)).toBe(false);
    expect(near(pts, 80, 50)).toBe(true);
    expect(near(pts, 40, 80)).toBe(true);
  });

  it("pencil redraw replaces the staircase between the two ends", () => {
    const shape = line([
      [40, 80],
      [80, 80],
      [80, 100],
      [100, 100],
      [100, 120],
      [140, 120],
    ]);
    const stroke = [v(80, 80), v(112, 100), v(140, 120)];
    const applied = applyPencilStroke("portrait", [shape], stroke);
    expect(applied!.terrain).toHaveLength(1);
    expect(applied!.selectId).toBe(shape.id);
    expect(applied!.terrain[0]!.closed).toBe(false);
    const pts = viewPts(applied!.terrain[0]!.points);
    expect(near(pts, 40, 80)).toBe(true);
    expect(near(pts, 112, 100)).toBe(true);
    expect(near(pts, 80, 100)).toBe(false);
    expect(near(pts, 100, 100)).toBe(false);
    expect(near(pts, 100, 120)).toBe(false);
  });

  it("pencil curve splices in at the crossings and drops the tails", () => {
    const shape = line([
      [40, 80],
      [100, 80],
      [100, 100],
      [120, 100],
      [120, 120],
      [100, 120],
      [100, 140],
      [40, 140],
    ]);
    const stroke = [v(70, 90), v(100, 90), v(130, 90), v(130, 130), v(100, 130), v(70, 130)];
    const applied = applyPencilStroke("portrait", [shape], stroke);
    const pts = viewPts(applied!.terrain[0]!.points);
    expect(near(pts, 70, 90)).toBe(false);
    expect(near(pts, 70, 130)).toBe(false);
    expect(near(pts, 130, 90)).toBe(true);
    expect(near(pts, 130, 130)).toBe(true);
    expect(near(pts, 120, 100)).toBe(false);
    expect(near(pts, 120, 120)).toBe(false);
    expect(near(pts, 40, 80)).toBe(true);
    expect(near(pts, 40, 140)).toBe(true);
    expect(applied!.terrain[0]!.id).toBe(shape.id);
  });

  it("pencil corner cut keeps the rest of a closed ring", () => {
    const shape = line(
      [
        [40, 40],
        [120, 40],
        [120, 120],
        [40, 120],
      ],
      true,
    );
    const stroke = [v(100, 40), v(110, 50), v(120, 60)];
    const applied = applyPencilStroke("portrait", [shape], stroke);
    const pts = viewPts(applied!.terrain[0]!.points);
    expect(applied!.terrain[0]!.closed).toBe(true);
    expect(near(pts, 110, 50)).toBe(true);
    expect(near(pts, 120, 40)).toBe(false);
    expect(near(pts, 40, 40)).toBe(true);
    expect(near(pts, 40, 120)).toBe(true);
    expect(near(pts, 120, 120)).toBe(true);
  });
});

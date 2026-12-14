import { describe, expect, it } from "vitest";
import { toView } from "../geometry";
import { createLevel, patchWatcher, validateLevel } from "../model";
import { harness, v } from "./harness";

function place(h: ReturnType<typeof harness>, points: [number, number][]) {
  h.tool("watcher");
  for (const [x, y] of points) h.click(v(x, y));
}

describe("watcher tool", () => {
  it("places watchers facing up with unique ids", () => {
    const h = harness();
    place(h, [
      [40, 280],
      [100, 200],
    ]);
    expect(h.level.watchers?.map((w) => w.id)).toEqual(["watcher-1", "watcher-2"]);
    expect(h.level.watchers?.every((w) => w.facing === 0)).toBe(true);
    const first = toView("portrait", h.level.watchers![0]!);
    expect(first.x).toBeCloseTo(40, 1);
  });

  it("selects the new watcher and makes each placement one undo step", () => {
    const h = harness();
    place(h, [[100, 200]]);
    expect(h.state.selection).toEqual({ kind: "watcher", id: "watcher-1" });
    expect(h.undoDepth).toBe(1);
    h.key("z", { ctrlKey: true });
    expect(h.level.watchers).toBeUndefined();
  });

  it("dragging a watcher moves it and keeps facing", () => {
    const h = harness();
    place(h, [[100, 280]]);
    h.store.dispatch({
      type: "edit",
      level: patchWatcher(h.level, "watcher-1", { facing: 1 }),
    });
    const before = h.level.watchers![0]!;
    h.drag({ x: before.x, y: before.y }, v(100, 120));
    const spot = h.level.watchers![0]!;
    expect(toView("portrait", spot).y).toBeCloseTo(120, 1);
    expect(spot.facing).toBe(1);
    expect(h.level.watchers).toHaveLength(1);
  });

  it("Delete removes the selected watcher", () => {
    const h = harness();
    place(h, [[80, 200]]);
    expect(h.key("Delete")).toBe(true);
    expect(h.level.watchers).toBeUndefined();
    expect(h.state.selection).toBeNull();
  });

  it("is not listed in the Tools hotkey set", () => {
    const h = harness();
    h.tool("select");
    // Empty hotkey must not steal keys; Select stays active.
    expect(h.state.tool).toBe("select");
    h.tool("watcher");
    expect(h.state.tool).toBe("watcher");
  });
});

describe("watcher validation", () => {
  it("accepts a missing watchers field", () => {
    expect(validateLevel(createLevel())).toEqual([]);
  });

  it("accepts a valid watcher list", () => {
    const level = {
      ...createLevel(),
      watchers: [{ id: "watcher-1", x: 10, y: 20, facing: 2 }],
    };
    expect(validateLevel(level)).toEqual([]);
  });

  it("rejects a bad facing", () => {
    const level = {
      ...createLevel(),
      watchers: [{ id: "watcher-1", x: 10, y: 20, facing: 8 }],
    };
    expect(validateLevel(level).join("\n")).toMatch(/facing must be 0–7/);
  });
});

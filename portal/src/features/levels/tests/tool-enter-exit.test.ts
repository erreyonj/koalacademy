import { describe, expect, it } from "vitest";
import { toView } from "../geometry";
import { originOf } from "../model";
import { WORLD_H, WORLD_W } from "../../notehead/modules/sim";
import { VELOCITY_PER_UNIT } from "../tools/gestures";
import { harness, v } from "./harness";

function exitMode(h: ReturnType<typeof harness>) {
  h.tool("enter-exit");
  h.key("e");
}

describe("enter/exit tool: enter mode", () => {
  it("click places the first entrance at rest, as the origin", () => {
    const h = harness();
    h.tool("enter-exit");
    h.click(v(100, 300));
    expect(h.level.enters).toHaveLength(1);
    const enter = originOf(h.level)!;
    expect(enter.id).toBe("enter");
    const at = toView("portrait", enter);
    expect(at.x).toBeCloseTo(100, 1);
    expect(at.y).toBeCloseTo(300, 1);
    expect(enter.vx).toBe(0);
    expect(enter.vy).toBe(0);
    expect(h.state.selection).toEqual({ kind: "enter", id: "enter" });
  });

  it("dragging out sets the launch velocity so the arrow tip follows the cursor", () => {
    const h = harness();
    h.tool("enter-exit");
    const from = v(100, 300);
    const to = v(140, 240);
    h.drag(from, to);
    const e = originOf(h.level)!;
    expect(e.x).toBeCloseTo(from.x, 1);
    expect(e.vx).toBeCloseTo((to.x - from.x) * VELOCITY_PER_UNIT, 0);
    expect(e.vy).toBeCloseTo((to.y - from.y) * VELOCITY_PER_UNIT, 0);
    expect(e.vy).toBeGreaterThan(0);
  });

  it("a click in empty space adds another entrance and leaves the origin alone", () => {
    const h = harness();
    h.tool("enter-exit");
    h.drag(v(100, 300), v(140, 240));
    const origin = originOf(h.level)!;
    h.click(v(60, 320));
    expect(h.level.enters.map((e) => e.id)).toEqual(["enter", "enter-2"]);
    expect(originOf(h.level)).toEqual(origin);
    const second = h.level.enters[1]!;
    expect(toView("portrait", second).x).toBeCloseTo(60, 1);
    expect(second.vx).toBe(0);
    expect(second.vy).toBe(0);
    expect(h.state.selection).toEqual({ kind: "enter", id: "enter-2" });
    // Each entrance aims on its own.
    h.drag(v(160, 100), v(180, 60));
    expect(h.level.enters).toHaveLength(3);
    expect(h.level.enters[2]!.vx).toBeGreaterThan(0);
    expect(originOf(h.level)).toEqual(origin);
  });

  it("dragging a marker moves that entrance without changing velocity", () => {
    const h = harness();
    h.tool("enter-exit");
    h.drag(v(100, 300), v(140, 240));
    h.click(v(60, 100));
    const { vx, vy } = originOf(h.level)!;
    const marker = { x: originOf(h.level)!.x, y: originOf(h.level)!.y };
    h.drag(marker, v(40, 280));
    const next = originOf(h.level)!;
    expect(toView("portrait", next).x).toBeCloseTo(40, 1);
    expect(next.vx).toBe(vx);
    expect(next.vy).toBe(vy);
    expect(h.level.enters).toHaveLength(2);
    // The other one did not move.
    expect(toView("portrait", h.level.enters[1]!).x).toBeCloseTo(60, 1);
    expect(h.state.selection).toEqual({ kind: "enter", id: "enter" });
  });

  it("Delete removes an extra entrance but never the last one", () => {
    const h = harness();
    h.tool("enter-exit");
    h.click(v(100, 300));
    h.click(v(60, 100));
    expect(h.state.selection).toEqual({ kind: "enter", id: "enter-2" });
    expect(h.key("Delete")).toBe(true);
    expect(h.level.enters.map((e) => e.id)).toEqual(["enter"]);
    h.click({ x: originOf(h.level)!.x, y: originOf(h.level)!.y });
    expect(h.key("Delete")).toBe(false);
    expect(h.level.enters).toHaveLength(1);
  });

  it("deleting the origin makes the next entrance the origin", () => {
    const h = harness();
    h.tool("enter-exit");
    h.click(v(100, 300));
    h.click(v(60, 100));
    h.click({ x: originOf(h.level)!.x, y: originOf(h.level)!.y });
    h.key("Delete");
    expect(originOf(h.level)!.id).toBe("enter-2");
  });

  it("is one undo step per placement", () => {
    const h = harness();
    h.tool("enter-exit");
    h.drag(v(100, 300), v(140, 240));
    expect(h.undoDepth).toBe(1);
    h.key("z", { ctrlKey: true });
    expect(h.level.enters).toHaveLength(0);
  });
});

describe("enter/exit tool: exit mode", () => {
  it("E flips between enter and exit while the tool is active", () => {
    const h = harness();
    h.tool("enter-exit");
    expect(h.state.options.enterExit.mode).toBe("enter");
    h.key("e");
    expect(h.state.options.enterExit.mode).toBe("exit");
    h.key("e");
    expect(h.state.options.enterExit.mode).toBe("enter");
    expect(h.state.tool).toBe("enter-exit");
  });

  it("a click near the top edge opens a default span facing up", () => {
    const h = harness();
    exitMode(h);
    h.click(v(100, 6));
    expect(h.level.exits).toHaveLength(1);
    const e = h.level.exits[0]!;
    expect(e.facing).toBe("up");
    expect(e.y0).toBe(WORLD_H);
    expect(e.y1).toBe(WORLD_H);
    expect(e.x1 - e.x0).toBeGreaterThan(0);
    expect((e.x0 + e.x1) / 2).toBeCloseTo(v(100, 0).x, 0);
  });

  it("dragging along an edge sets the span", () => {
    const h = harness();
    exitMode(h);
    h.drag(v(60, 4), v(140, 4));
    const e = h.level.exits[0]!;
    expect(e.facing).toBe("up");
    expect(e.x0).toBeCloseTo(v(60, 0).x, 0);
    expect(e.x1).toBeCloseTo(v(140, 0).x, 0);
  });

  it("the right edge makes a right-facing opening on y", () => {
    const h = harness();
    exitMode(h);
    h.drag(v(196, 80), v(196, 160));
    const e = h.level.exits[0]!;
    expect(e.facing).toBe("right");
    expect(e.x0).toBe(WORLD_W);
    expect(e.x1).toBe(WORLD_W);
    expect(e.y0).toBeLessThan(e.y1);
    expect(e.y1 - e.y0).toBeGreaterThan(100);
  });

  it("the bottom edge makes a down-facing opening", () => {
    const h = harness();
    exitMode(h);
    h.click(v(100, 356));
    const e = h.level.exits[0]!;
    expect(e.facing).toBe("down");
    expect(e.y0).toBe(0);
    expect(e.y1).toBe(0);
  });

  it("ignores clicks far from every frame edge", () => {
    const h = harness();
    exitMode(h);
    h.click(v(100, 180));
    expect(h.level.exits).toHaveLength(0);
  });

  it("does not offer the left edge (the game has no left exits)", () => {
    const h = harness();
    exitMode(h);
    h.click(v(2, 180));
    expect(h.level.exits).toHaveLength(0);
  });

  it("dragging an existing exit slides it along its edge and clamps to the frame", () => {
    const h = harness();
    exitMode(h);
    h.drag(v(60, 4), v(100, 4));
    const first = h.level.exits[0]!;
    const width = first.x1 - first.x0;
    const mid = { x: (first.x0 + first.x1) / 2, y: WORLD_H };
    h.drag(mid, { x: mid.x + 5000, y: mid.y });
    const moved = h.level.exits[0]!;
    expect(moved.x1 - moved.x0).toBeCloseTo(width, 1);
    expect(moved.x1).toBeLessThanOrEqual(WORLD_W);
    expect(moved.x0).toBeGreaterThan(first.x0);
  });

  it("allows several exits with unique ids", () => {
    const h = harness();
    exitMode(h);
    h.drag(v(40, 4), v(80, 4));
    h.drag(v(196, 80), v(196, 120));
    expect(h.level.exits.map((e) => e.id)).toEqual(["exit-1", "exit-2"]);
  });

  it("the workshop tool keeps a single entrance and a single exit", () => {
    const h = harness();
    h.store.dispatch({
      type: "options",
      options: { ...h.state.options, enterExit: { mode: "enter", simple: true } },
    });
    h.tool("enter-exit");
    h.click(v(100, 300));
    h.click(v(140, 240));
    expect(h.level.enters).toHaveLength(1);
    h.key("e");
    h.click(v(100, 6));
    h.click(v(40, 6));
    expect(h.level.exits).toHaveLength(1);
  });

  it("is one undo step per exit", () => {
    const h = harness();
    exitMode(h);
    h.drag(v(60, 4), v(140, 4));
    expect(h.undoDepth).toBe(1);
  });
});

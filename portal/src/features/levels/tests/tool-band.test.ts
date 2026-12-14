import { describe, expect, it } from "vitest";
import { scaleOf, toView, viewSizeOf, voidInwardView } from "../geometry";
import { asLedge } from "../model";
import { ledgeYAt } from "../../notehead/modules/sim";
import { defaultOptions } from "../store";
import { harness, v } from "./harness";

function setOptions(h: ReturnType<typeof harness>, patch: Partial<ReturnType<typeof defaultOptions>>) {
  h.store.dispatch({ type: "options", options: { ...h.state.options, ...patch } });
}

function made(h: ReturnType<typeof harness>) {
  h.tool("band");
  h.drag(v(40, 200), v(100, 200));
  return h.level.bands[0]!;
}

describe("band tool", () => {
  it("drags out a ledge that snaps to the grid and carries no pitch", () => {
    const h = harness();
    const band = made(h);
    expect(band.id).toBe("band-1");
    expect(band.x0).toBeLessThan(band.x1);
    expect(toView("portrait", { x: band.x0, y: band.y }).y % 4).toBeCloseTo(0, 1);
    expect("pitch" in band).toBe(false);
    expect(band.kind).toBe("band");
    expect(band.slope).toBeUndefined();
    // Dragged from view x 40 to 100.
    expect(toView("portrait", { x: band.x0, y: band.y }).x).toBeCloseTo(40, 1);
    expect(toView("portrait", { x: band.x1, y: band.y }).x).toBeCloseTo(100, 1);
  });

  it("drags right to left into the same span", () => {
    const h = harness();
    h.tool("band");
    h.drag(v(100, 200), v(40, 200));
    const band = h.level.bands[0]!;
    expect(toView("portrait", { x: band.x0, y: band.y }).x).toBeCloseTo(40, 1);
    expect(toView("portrait", { x: band.x1, y: band.y }).x).toBeCloseTo(100, 1);
  });

  it("a plain click drops a default-width ledge centred on the click", () => {
    const h = harness();
    h.tool("band");
    h.click(v(100, 200));
    const band = h.level.bands[0]!;
    const { sx } = scaleOf("portrait");
    expect(band.x1 - band.x0).toBeCloseTo(24 * sx, 0);
    expect((band.x0 + band.x1) / 2).toBeCloseTo(v(100, 200).x, 0);
  });

  it("stands a void along an edge when the drag runs up and down", () => {
    const h = harness();
    setOptions(h, { band: { kind: "void" } });
    h.tool("band");
    h.drag(v(80, 120), v(82, 220));
    const band = h.level.bands[0]!;
    expect(band.kind).toBe("void");
    expect(band.x0).toBeCloseTo(band.x1, 5);
    expect(band.y0).toBeLessThan(band.y1!);
    expect(band.slope).toBeUndefined();
    const top = toView("portrait", { x: band.x0, y: band.y1! });
    const bottom = toView("portrait", { x: band.x0, y: band.y0! });
    expect(top.x).toBeCloseTo(bottom.x, 5);
    expect(bottom.y - top.y).toBeGreaterThan(40);

    const before = band.y1! - band.y0!;
    h.drag(v(top.x, top.y), v(top.x, top.y - 40));
    const taller = h.level.bands[0]!;
    expect(taller.y1! - taller.y0!).toBeGreaterThan(before);
    expect(taller.x0).toBeCloseTo(band.x0, 5);

    const mid = { x: taller.x0, y: (taller.y0! + taller.y1!) / 2 };
    h.drag(mid, { x: mid.x + 90, y: mid.y });
    const moved = h.level.bands[0]!;
    expect(moved.x0).toBeGreaterThan(taller.x0);
    expect(moved.y1! - moved.y0!).toBeCloseTo(taller.y1! - taller.y0!, 1);
  });

  it("points a void's grain from the stroke", () => {
    const h = harness();
    setOptions(h, { band: { kind: "void" } });
    h.tool("band");
    const frame = viewSizeOf("portrait");

    h.drag(v(40, 200), v(100, 200));
    const right = h.level.bands[0]!;
    expect(right.flow).toBe("down");
    const downAim = voidInwardView("portrait", right, frame);
    const downMid = toView("portrait", { x: (right.x0 + right.x1) / 2, y: right.y });
    expect(downAim.y).toBeGreaterThan(downMid.y);
    expect(downAim.x).toBeCloseTo(downMid.x, 5);

    h.drag(v(100, 160), v(40, 160));
    expect(h.level.bands[1]!.flow).toBe("up");

    h.drag(v(80, 220), v(82, 80));
    const upStroke = h.level.bands[2]!;
    expect(upStroke.flow).toBe("right");
    expect(upStroke.y0).toBeLessThan(upStroke.y1!);
    const rightAim = voidInwardView("portrait", upStroke, frame);
    const rightMid = toView("portrait", { x: upStroke.x0, y: upStroke.y });
    expect(rightAim.x).toBeGreaterThan(rightMid.x);

    h.drag(v(140, 80), v(142, 220));
    const downStroke = h.level.bands[3]!;
    expect(downStroke.flow).toBe("left");
    const leftAim = voidInwardView("portrait", downStroke, frame);
    const leftMid = toView("portrait", { x: downStroke.x0, y: downStroke.y });
    expect(leftAim.x).toBeLessThan(leftMid.x);

    const end = toView("portrait", { x: right.x1, y: right.y });
    h.drag(v(end.x, end.y), v(end.x + 20, end.y));
    expect(h.level.bands[0]!.flow).toBe("down");
  });

  it("keeps a sideways void drag horizontal", () => {
    const h = harness();
    setOptions(h, { band: { kind: "void" } });
    h.tool("band");
    h.drag(v(40, 200), v(100, 202));
    const band = h.level.bands[0]!;
    expect(band.y0).toBeUndefined();
    expect(band.y1).toBeUndefined();
    expect(band.x0).toBeLessThan(band.x1);
  });

  it("keeps an ordinary band horizontal when the drag runs up and down", () => {
    const h = harness();
    h.tool("band");
    h.drag(v(80, 120), v(82, 220));
    const band = h.level.bands[0]!;
    expect(band.kind).toBe("band");
    expect(band.y0).toBeUndefined();
    expect(band.x0).toBeLessThan(band.x1);
  });

  it("uses the kind from the tool options", () => {
    const h = harness();
    setOptions(h, { band: { kind: "step" } });
    const band = made(h);
    expect(band.kind).toBe("step");
    expect("pitch" in band).toBe(false);
  });

  it("snaps y to the view-space grid", () => {
    const h = harness();
    h.tool("band");
    h.drag(v(40, 202), v(100, 202));
    const band = h.level.bands[0]!;
    expect(toView("portrait", { x: band.x0, y: band.y }).y).toBeCloseTo(204, 1);
  });

  it("resizes by dragging an end, along the band's own line", () => {
    const h = harness();
    const band = made(h);
    const end = toView("portrait", { x: band.x1, y: band.y });
    h.drag(v(end.x, end.y), v(end.x + 20, end.y + 30));
    const next = h.level.bands[0]!;
    expect(next.x1).toBeGreaterThan(band.x1);
    expect(next.y).toBe(band.y);
    expect(next.slope).toBeUndefined();
    expect(next.x0).toBe(band.x0);
  });

  it("will not collapse a band below the minimum span", () => {
    const h = harness();
    const band = made(h);
    const end = toView("portrait", { x: band.x1, y: band.y });
    h.drag(v(end.x, end.y), v(0, end.y));
    const next = h.level.bands[0]!;
    expect(next.x1 - next.x0).toBeGreaterThanOrEqual(6 * scaleOf("portrait").sx - 0.01);
  });

  it("Shift-drag on an end tilts the band into a slope", () => {
    const h = harness();
    const band = made(h);
    const end = toView("portrait", { x: band.x1, y: band.y });
    // Drag the right end up two rows.
    const target = { x: end.x, y: end.y - 40 };
    h.drag(v(end.x, end.y), v(target.x, target.y), { shift: true });
    const next = h.level.bands[0]!;
    expect(next.slope).toBeGreaterThan(0);
    expect(next.x0).toBe(band.x0);
    // The left end stays where it was.
    expect(ledgeYAt(asLedge(next), next.x0)).toBeCloseTo(band.y, 1);
    expect(ledgeYAt(asLedge(next), next.x1)).toBeGreaterThan(band.y);
  });

  it("moves the whole band by its body and keeps its slope", () => {
    const h = harness();
    const band = made(h);
    const end = toView("portrait", { x: band.x1, y: band.y });
    h.drag(v(end.x, end.y), v(end.x, end.y - 40), { shift: true });
    const tilted = h.level.bands[0]!;

    const mid = { x: (tilted.x0 + tilted.x1) / 2, y: tilted.y };
    h.drag(mid, { x: mid.x + 90, y: mid.y });
    const moved = h.level.bands[0]!;
    expect(moved.x0).toBeGreaterThan(tilted.x0);
    expect(moved.x1 - moved.x0).toBeCloseTo(tilted.x1 - tilted.x0, 1);
    expect(moved.slope).toBe(tilted.slope);
  });

  it("selects the band it creates and each finished gesture is one undo step", () => {
    const h = harness();
    const band = made(h);
    expect(h.state.selection).toEqual({ kind: "band", id: band.id });
    expect(h.undoDepth).toBe(1);
    h.key("z", { ctrlKey: true });
    expect(h.level.bands).toHaveLength(0);
  });

  it("picks an existing band instead of stacking a new one on it", () => {
    const h = harness();
    const band = made(h);
    h.click({ x: (band.x0 + band.x1) / 2, y: band.y });
    expect(h.level.bands).toHaveLength(1);
    expect(h.state.selection).toEqual({ kind: "band", id: band.id });
  });

  it("numbers bands uniquely", () => {
    const h = harness();
    h.tool("band");
    h.drag(v(20, 200), v(60, 200));
    h.drag(v(100, 120), v(140, 120));
    expect(h.level.bands.map((b) => b.id)).toEqual(["band-1", "band-2"]);
  });
});

import { describe, expect, it } from "vitest";
import {
  LANDSCAPE_REGION,
  LANDSCAPE_VIEW,
  SHIP_R,
  WIDE_REGION,
  WIDE_REMAP,
  WIDE_VIEW,
  WORLD_H,
  WORLD_W,
  fromSvgPoint,
  isLandscapeRegion,
  isWideRegion,
  svgViewFor,
  toSvg,
  worldFor,
  worldOfView,
} from "../modules/sim";
import { containAgainstOpenings, leftFrameThroughOpening, OOB_X } from "../modules/exit-zone";

describe("wide world", () => {
  it("is a landscape frame twice the frame each way", () => {
    expect(isWideRegion(WIDE_REGION)).toBe(true);
    expect(isLandscapeRegion(WIDE_REGION)).toBe(true);
    expect(isWideRegion(LANDSCAPE_REGION)).toBe(false);
    expect(svgViewFor(WIDE_REGION)).toEqual({ w: 1108, h: 616 });
    expect(WIDE_VIEW.w / WIDE_VIEW.h).toBeCloseTo(LANDSCAPE_VIEW.w / LANDSCAPE_VIEW.h, 9);
    const world = worldFor(WIDE_REGION);
    expect(world.w / WIDE_VIEW.w).toBeCloseTo(world.h / WIDE_VIEW.h, 8);
    expect(worldOfView("wide")).toEqual(world);
  });

  it("leaves every other region at 900 x 1600", () => {
    expect(worldFor(LANDSCAPE_REGION)).toEqual({ w: WORLD_W, h: WORLD_H });
    expect(worldFor("launch")).toEqual({ w: WORLD_W, h: WORLD_H });
    expect(worldOfView("portrait")).toEqual({ w: WORLD_W, h: WORLD_H });
  });

  it("draws the hull as a circle the size of the enter marker", () => {
    const rx = toSvg(SHIP_R, 0, WIDE_REGION).x - toSvg(0, 0, WIDE_REGION).x;
    const ry = toSvg(0, 0, WIDE_REGION).y - toSvg(0, SHIP_R, WIDE_REGION).y;
    expect(rx).toBeCloseTo(3.4, 8);
    expect(ry).toBeCloseTo(3.4, 8);
  });

  it("keeps a remapped point on the same view coordinate", () => {
    // The scales wide used when it shared the landscape ratio.
    const oldSx = (WORLD_W * 2) / WIDE_VIEW.w;
    const oldSy = (WORLD_H * 2) / WIDE_VIEW.h;
    const logical = { x: 400, y: 900 };
    const viewX = logical.x / oldSx;
    const viewY = WIDE_VIEW.h - logical.y / oldSy;
    const moved = toSvg(logical.x * WIDE_REMAP.x, logical.y * WIDE_REMAP.y, WIDE_REGION);
    expect(moved.x).toBeCloseTo(viewX, 6);
    expect(moved.y).toBeCloseTo(viewY, 6);
  });

  it("round-trips logical and view space across the whole world", () => {
    for (const p of [
      { x: 0, y: 0 },
      { x: 1700, y: 3100 },
      { x: 900.5, y: 1600.25 },
    ]) {
      const back = fromSvgPoint(toSvg(p.x, p.y, WIDE_REGION).x, toSvg(p.x, p.y, WIDE_REGION).y, WIDE_REGION);
      expect(back.x).toBeCloseTo(p.x, 6);
      expect(back.y).toBeCloseTo(p.y, 6);
    }
  });

  it("puts the world edges at the edges of the wide view", () => {
    const world = worldFor(WIDE_REGION);
    expect(toSvg(world.w, 0, WIDE_REGION)).toEqual({ x: WIDE_VIEW.w, y: WIDE_VIEW.h });
    expect(toSvg(0, world.h, WIDE_REGION)).toEqual({ x: 0, y: 0 });
  });

  it("seals and opens the far edges of the bigger world", () => {
    const world = worldFor(WIDE_REGION);
    const right = { facing: "right" as const, x0: world.w, x1: world.w, y0: 2000, y1: 2600 };
    const body = { x: world.w - 2, y: 3000, vx: 900, vy: 0, restingOn: null };
    // Past the plain frame's edge is still inside a wide world.
    expect(containAgainstOpenings({ ...body, x: WORLD_W + 200 }, [right], world).body.x).toBe(
      WORLD_W + 200,
    );
    // Its own right edge seals where there is no gap.
    expect(containAgainstOpenings(body, [right], world).body.x).toBe(world.w - SHIP_R);
    // And the gap lets the ship out past the wide edge, not the plain one.
    const out = { x: world.w + OOB_X * WIDE_REMAP.x + 1, y: 2300 };
    expect(leftFrameThroughOpening(right, out, world)).toBe(true);
    expect(leftFrameThroughOpening(right, { x: WORLD_W + 200, y: 2300 })).toBe(true);
    expect(leftFrameThroughOpening(right, { x: WORLD_W + 200, y: 2300 }, world)).toBe(false);
  });
});

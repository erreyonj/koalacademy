import { describe, expect, it } from "vitest";
import { boxAfterPinch, type ViewBox } from "../geometry";

const home: ViewBox = { x: 0, y: 0, w: 200, h: 400 };
const start: ViewBox = { x: 10, y: 20, w: 200, h: 400 };
const frame = { left: 0, top: 0, width: 200, height: 400 };

describe("boxAfterPinch", () => {
  it("zooms in around the pinch point when the fingers spread", () => {
    const next = boxAfterPinch(start, { x: 110, y: 220 }, 0.5, { x: 100, y: 200 }, frame, home);
    expect(next.w).toBe(100);
    expect(next.h).toBe(200);
    // The view point under the pinch stays under the same screen point.
    expect(next.x + (100 / frame.width) * next.w).toBeCloseTo(110);
    expect(next.y + (200 / frame.height) * next.h).toBeCloseTo(220);
  });

  it("follows the midpoint when the pinch slides", () => {
    const next = boxAfterPinch(start, { x: 110, y: 220 }, 1, { x: 150, y: 200 }, frame, home);
    expect(next.w).toBe(200);
    expect(next.x + (150 / frame.width) * next.w).toBeCloseTo(110);
  });

  it("does not zoom past the frame limits", () => {
    const tight = boxAfterPinch(start, { x: 0, y: 0 }, 0.01, { x: 0, y: 0 }, frame, home);
    const wide = boxAfterPinch(start, { x: 0, y: 0 }, 20, { x: 0, y: 0 }, frame, home);
    expect(tight.w).toBe(home.w / 10);
    expect(wide.w).toBe(home.w * 4);
  });
});

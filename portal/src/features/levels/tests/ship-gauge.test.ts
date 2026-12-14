import { describe, expect, it } from "vitest";
import { SHIP_R, WIDE_HULL_H, WIDE_HULL_W } from "../../notehead/modules/sim";
import { scaleOf, shipGaugeRadii } from "../geometry";

describe("shipGaugeRadii", () => {
  it("maps the logical hull onto portrait view units", () => {
    const { sx, sy } = scaleOf("portrait");
    const { rx, ry } = shipGaugeRadii("portrait");
    expect(rx).toBeCloseTo(SHIP_R / sx, 10);
    expect(ry).toBeCloseTo(SHIP_R / sy, 10);
    expect(rx + ry).toBeCloseTo(14, 0);
  });

  it("is much wider than tall on a landscape frame", () => {
    const { rx, ry } = shipGaugeRadii("landscape");
    expect(rx).toBeGreaterThan(ry * 2);
    expect(ry).toBeCloseTo(SHIP_R / scaleOf("landscape").sy, 10);
  });

  it("is an 11.5 by 9 pill on a wide frame", () => {
    const { rx, ry } = shipGaugeRadii("wide");
    expect(rx * 2).toBe(WIDE_HULL_W);
    expect(ry * 2).toBe(WIDE_HULL_H);
  });
});

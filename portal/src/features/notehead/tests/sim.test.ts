import { describe, expect, it } from "vitest";
import {
  type Aim,
  type Body,
  FIXED_DT,
  LAUNCH_BAND,
  PROFILES,
  chartShot,
  clampAim,
  dockOnBand,
  hitsVoid,
  SHIP_R,
  VOID_HIT_RADIUS,
  VOID_RESCUE_RANGE,
  VOID_WARN_HULLS,
  WIDE_HULL_H,
  WIDE_LOGICAL,
  voidHullGap,
  voidWarnRange,
  isDockableBand,
  pullForLaunchDegree,
  flyShot,
  restBody,
  step,
} from "../modules/sim";
import { getRoute } from "../routes/registry";

const easy = PROFILES.easy;
const medium = PROFILES.medium;

// Registers the tutorial route's levels with the sim.
getRoute();

describe("launch apex", () => {
  it("an overshoot that crosses the guide does not clear", () => {
    const shot = flyShot("launch", easy, 1);
    expect(shot.crossedUp).toContain("G4");
    expect(shot.apexPitch).not.toBe("G4");
    expect(shot.cleared).toBe(false);
  });

  it("easy allows one degree off the goal and medium does not", () => {
    const pull = pullForLaunchDegree(5);
    const easyShot = flyShot("launch", easy, pull);
    const mediumShot = flyShot("launch", medium, pull);
    expect(easyShot.apexPitch).toBe("A4");
    expect(easyShot.cleared).toBe(true);
    expect(mediumShot.cleared).toBe(false);

    const onGoal = flyShot("launch", medium, pullForLaunchDegree(4));
    expect(onGoal.apexPitch).toBe("G4");
    expect(onGoal.cleared).toBe(true);
  });
});

describe("route level shots", () => {
  it("a gentle straight-up pull on landing comes back down to its band", () => {
    const band = getRoute().scenes.get("landing")!.ledges[0]!;
    const shot = flyShot("landing", easy, { power: 0.4, angle: 0 });
    expect(shot.landedOn).toBe(band.id);
    expect(shot.body.restingOn).toBe(band.id);
  });

  it("charts the same landing the flight lands on", () => {
    const aim: Aim = { power: 0.4, angle: 0 };
    const shot = flyShot("landing", easy, aim);
    const chart = chartShot("landing", restBody("landing"), aim, easy.aimInset);
    expect(chart.points.length).toBeGreaterThan(4);
    expect(chart.apex).not.toBeNull();
    expect(chart.landedOn).toBe(shot.landedOn);
  });

  it("a harder pull rises higher", () => {
    const low = chartShot("landing", restBody("landing"), { power: 0.3, angle: 0 }, 0);
    const high = chartShot("landing", restBody("landing"), { power: 0.6, angle: 0 }, 0);
    expect(high.apex!.y).toBeGreaterThan(low.apex!.y);
  });
});

describe("aim cone", () => {
  it("route levels share the editor's cone: wide levels use 1.0, the portrait frame 0.95", () => {
    const wide: Aim = { power: 1, angle: 1.2 };
    expect(clampAim(wide, "stairs-zig", "band-1").angle).toBeCloseTo(1.0);
    expect(clampAim({ power: 1, angle: -1.2 }, "stairs-zig", "band-1").angle).toBeCloseTo(-1.0);
    expect(clampAim(wide, "notch", "band-1").angle).toBeCloseTo(1.0);
    expect(clampAim(wide, "launch", "launch-band", 0, "free").angle).toBeCloseTo(0.95);
  });

  it("hard shaves a wide aim back into the cone", () => {
    const wide: Aim = { power: 1, angle: 0.93 };
    expect(clampAim(wide, "notch", "band-1", PROFILES.easy.aimInset).angle).toBeCloseTo(
      0.93,
    );
    expect(
      clampAim(wide, "notch", "band-1", PROFILES.hard.aimInset).angle,
    ).toBeLessThan(0.9);
  });

  it("launch ignores sideways aim", () => {
    expect(clampAim({ power: 0.5, angle: 0.8 }, "launch", "launch-band").angle).toBe(
      0,
    );
  });
});

describe("Frequency Band dock", () => {
  it("eases a seated ship toward the band center", () => {
    expect(isDockableBand(LAUNCH_BAND)).toBe(true);
    expect(isDockableBand({ ...LAUNCH_BAND, id: "warp-band" })).toBe(false);

    const mid = (LAUNCH_BAND.x0 + LAUNCH_BAND.x1) / 2;
    let body: Body = {
      x: LAUNCH_BAND.x0 + 20,
      y: LAUNCH_BAND.y + 30,
      vx: 0,
      vy: 0,
      restingOn: LAUNCH_BAND.id,
    };
    for (let frame = 0; frame < 180; frame++) {
      body = dockOnBand(body, LAUNCH_BAND, FIXED_DT);
    }
    expect(body.x).toBeCloseTo(mid, 0);
    expect(body.vx).toBeCloseTo(0, 0);

    const seated = step(
      {
        x: LAUNCH_BAND.x0 + 40,
        y: LAUNCH_BAND.y + 30,
        vx: 0,
        vy: 0,
        restingOn: LAUNCH_BAND.id,
      },
      [LAUNCH_BAND],
      FIXED_DT,
    );
    expect(seated.body.x).toBeGreaterThan(LAUNCH_BAND.x0 + 40);
  });
});

describe("void boundary", () => {
  const boundary = {
    id: "void-1",
    x0: 100,
    x1: 800,
    y: 400,
    pitch: "C4" as const,
    kind: "void" as const,
  };

  it("never seats the ship", () => {
    const result = step(
      { x: 450, y: 430, vx: 0, vy: -80, restingOn: null },
      [boundary],
      FIXED_DT,
    );
    expect(result.landedId).toBeNull();
    expect(result.body.restingOn).toBeNull();
  });

  it("is hit when the ship crosses it and missed when the ship passes beside it", () => {
    expect(hitsVoid({ x: 450, y: 460 }, { x: 450, y: 340 }, [boundary])).toBe(true);
    expect(hitsVoid({ x: 20, y: 460 }, { x: 20, y: 340 }, [boundary])).toBe(false);
    expect(hitsVoid({ x: 450, y: 460 }, { x: 450, y: 340 }, [LAUNCH_BAND])).toBe(false);
  });

  it("destroys a ship resting in the near grain, just outside the collision circle", () => {
    const resting = { x: 450, y: 400 + SHIP_R + 1 };
    expect(hitsVoid(resting, resting, [boundary])).toBe(true);
    const clear = { x: 450, y: 400 + VOID_HIT_RADIUS + 2 };
    expect(hitsVoid(clear, clear, [boundary])).toBe(false);
    expect(VOID_HIT_RADIUS).toBeGreaterThan(SHIP_R);
  });

  it("measures the hull gap used to rescue an Easy approach", () => {
    const above = voidHullGap({ x: 450, y: 400 + SHIP_R + 100 }, [boundary]);
    expect(above).toBeCloseTo(100, 4);
    expect(VOID_RESCUE_RANGE).toBeGreaterThan(above!);
    // Beside the span: the nearest point is an end, not the line under the ship.
    const beside = voidHullGap({ x: 100 - SHIP_R - 500, y: 400 }, [boundary]);
    expect(beside!).toBeGreaterThan(VOID_RESCUE_RANGE);
    expect(voidHullGap({ x: 450, y: 400 }, [LAUNCH_BAND])).toBeNull();
  });

  it("opens the void warning four drawn hulls before the rescue warp", () => {
    const extra = VOID_WARN_HULLS * WIDE_HULL_H * WIDE_LOGICAL;
    expect(voidWarnRange() - VOID_RESCUE_RANGE).toBeCloseTo(extra, 4);
    expect(extra).toBeGreaterThan(VOID_RESCUE_RANGE * 0.5);
  });

  it("hits a vertical void when the ship crosses its edge and misses above it", () => {
    const wall = {
      id: "void-v",
      x0: 400,
      x1: 400,
      y: 500,
      y0: 300,
      y1: 700,
      pitch: "C4" as const,
      kind: "void" as const,
    };
    expect(hitsVoid({ x: 320, y: 500 }, { x: 480, y: 500 }, [wall])).toBe(true);
    expect(hitsVoid({ x: 320, y: 120 }, { x: 480, y: 120 }, [wall])).toBe(false);
    expect(hitsVoid({ x: 320, y: 500 }, { x: 340, y: 500 }, [wall])).toBe(false);
  });
});

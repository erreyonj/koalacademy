import { describe, expect, it } from "vitest";
import {
  chartShotSolid,
  previewSubstepSolid,
  resolveMasses,
  resolveMassesAgainst,
  stepSolid,
  surfaceBelow,
} from "../modules/collide";
import {
  FIXED_DT,
  MASS_HIT_SPEED,
  SHIP_R,
  WIDE_LOGICAL,
  motionOf,
  restOn,
  step,
  worldOfView,
} from "../modules/sim";
import { insideMass } from "../modules/terrain";
import { storyZoneAt } from "../../levels/containers";
import { getRoute } from "../routes/registry";

const route = getRoute();

/** A point deep inside a level's rock (logical space), found by scanning. */
function buried(levelId: string, zoneId?: string): { x: number; y: number } {
  const scene = route.scenes.get(levelId)!;
  const world = worldOfView(scene.view);
  for (let y = 40; y < world.h; y += 40) {
    for (let x = 20; x < world.w; x += 40) {
      const point = { x, y };
      if (zoneId && storyZoneAt(scene.level, point)?.id !== zoneId) continue;
      if (scene.logical.some((mass) => insideMass(point, mass))) return point;
    }
  }
  throw new Error(`no rock in ${levelId}${zoneId ? ` zone ${zoneId}` : ""}`);
}

describe("solid terrain", () => {
  it("pushes the ship out of buried rock and then leaves it alone", () => {
    for (const [id, zoneId] of [
      ["notch", undefined],
      ["stairs-zig", "zone-1"],
      ["stairs-zig", "zig-z"],
    ] as const) {
      const spot = buried(id, zoneId);
      const body = { ...spot, vx: 200, vy: -100, restingOn: null as string | null };
      const result = resolveMasses(body, id);
      expect(Math.hypot(result.body.x - body.x, result.body.y - body.y)).toBeGreaterThan(
        SHIP_R * 0.1,
      );
      const again = resolveMasses(result.body, id);
      expect(again.body.x).toBeCloseTo(result.body.x, 0);
      expect(again.body.y).toBeCloseTo(result.body.y, 0);
    }
  });

  it("keeps a floor seat without clearing restingOn", () => {
    const scene = route.scenes.get("landing")!;
    const band = scene.ledges[0]!;
    const result = stepSolid(restOn(band), [band], FIXED_DT, "landing");
    expect(result.body.restingOn).toBe(band.id);
    expect(result.massHit).toBe(false);
  });

  it("stops a drive into a wall; short taps stay below the hard-hit bar, slams cross it", () => {
    const scene = route.scenes.get("landing")!;
    // Drive left along the band's height until rock stops the ship.
    const band = scene.ledges[0]!;
    const start = restOn(band);
    // The face left of the band, in view units, sits well above the band.
    const run = (speed: number) => {
      let body = {
        ...start,
        y: 120 * WIDE_LOGICAL,
        vx: -speed,
        restingOn: null as string | null,
      };
      let hard = false;
      for (let frame = 0; frame < 240; frame++) {
        const result = stepSolid(body, [], FIXED_DT, "landing", 0, {
          breakSpeed: 0,
          catchBands: true,
        });
        body = { ...result.body, vy: 0 };
        if (result.massHit) hard = true;
      }
      return { body, hard };
    };
    const motion = motionOf("landing");
    const slam = run(MASS_HIT_SPEED * 1.8 * motion.x);
    expect(slam.hard).toBe(true);
    expect(slam.body.x).toBeGreaterThan(0);
    const tap = run(MASS_HIT_SPEED * 0.4 * motion.x);
    expect(tap.hard).toBe(false);
  });

  it("finds the rock surface directly below a point", () => {
    const scene = route.scenes.get("stairs-zig")!;
    const top = worldOfView(scene.view).h - 1;
    for (const zoneId of ["zone-1", "zig-z"]) {
      const spot = buried("stairs-zig", zoneId);
      const surface = surfaceBelow(scene.logical, spot.x, top);
      expect(surface, zoneId).not.toBeNull();
      expect(surface!).toBeGreaterThan(spot.y);
      const under = surfaceBelow(scene.logical, spot.x, surface! - 1);
      expect(under === null || under < surface!).toBe(true);
    }
  });

  it("terminates chartShotSolid without rock-stalling across zig aims", () => {
    const scene = route.scenes.get("stairs-zig")!;
    const band = scene.ledges.find((ledge) => ledge.kind === "band")!;
    const start = restOn(band);
    for (const power of [0.25, 0.55, 0.85, 1]) {
      for (let deg = -160; deg <= 160; deg += 20) {
        const angle = (deg * Math.PI) / 180;
        const chart = chartShotSolid(
          "stairs-zig",
          start,
          { power, angle },
          0,
          "free",
          scene.openings,
        );
        // Sampled every 2 frames + start/end: a 600-frame cap keeps points <= 303,
        // and rock-wedged shots cut off much earlier instead of burning 1500 frames.
        expect(chart.points.length).toBeGreaterThan(1);
        expect(chart.points.length).toBeLessThanOrEqual(304);
      }
    }
  });

  it("refuses a gap smaller than the drawn hull", () => {
    const radii = { rx: 30, ry: 20 };
    const crack = [
      {
        id: "top",
        outline: [
          { x: 200, y: 116 },
          { x: 500, y: 116 },
          { x: 500, y: 400 },
          { x: 200, y: 400 },
        ],
      },
      {
        id: "bottom",
        outline: [
          { x: 200, y: 0 },
          { x: 500, y: 0 },
          { x: 500, y: 100 },
          { x: 200, y: 100 },
        ],
      },
    ];
    let body = { x: 120, y: 108, vx: 600, vy: 0, restingOn: null as string | null };
    for (let frame = 0; frame < 40; frame++) {
      const from = { x: body.x, y: body.y };
      const next = { ...body, x: body.x + body.vx * FIXED_DT };
      body = resolveMassesAgainst(next, crack, { x: 1, y: 1 }, radii, from).body;
    }
    expect(body.x).toBeLessThan(210);

    const open = [
      {
        id: "top",
        outline: [
          { x: 200, y: 180 },
          { x: 500, y: 180 },
          { x: 500, y: 400 },
          { x: 200, y: 400 },
        ],
      },
      crack[1]!,
    ];
    let through = { x: 120, y: 140, vx: 600, vy: 0, restingOn: null as string | null };
    for (let frame = 0; frame < 50; frame++) {
      const from = { x: through.x, y: through.y };
      const next = { ...through, x: through.x + through.vx * FIXED_DT };
      through = resolveMassesAgainst(next, open, { x: 1, y: 1 }, radii, from).body;
    }
    expect(through.x).toBeGreaterThan(500);
  });

  it("interpolates fractional sub-steps smoothly up to FIXED_DT", () => {
    const scene = route.scenes.get("notch")!;
    // Open air on the current notch. (450, 700) sits inside terrain-2.
    const fly = {
      x: 2800,
      y: 500,
      vx: 180,
      vy: 420,
      restingOn: null as string | null,
    };
    const zero = previewSubstepSolid(fly, scene.ledges, 0, "notch", scene.openings);
    expect(zero).toEqual(fly);

    const half = previewSubstepSolid(
      fly,
      scene.ledges,
      FIXED_DT * 0.5,
      "notch",
      scene.openings,
    );
    const full = previewSubstepSolid(
      fly,
      scene.ledges,
      FIXED_DT,
      "notch",
      scene.openings,
    );
    // Notch is wide, so the live sub-step uses that motion scale. Unit motion
    // would land the ship short in y.
    const expected = step(fly, scene.ledges, FIXED_DT, undefined, undefined, motionOf("notch")).body;

    expect(half.x).toBeGreaterThan(fly.x);
    expect(half.x).toBeLessThan(full.x);
    expect(half.y).toBeGreaterThan(fly.y);
    expect(half.y).toBeLessThan(full.y);
    expect(full.x).toBeCloseTo(expected.x, 5);
    expect(full.y).toBeCloseTo(expected.y, 5);
  });
});

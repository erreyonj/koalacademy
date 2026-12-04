import { describe, expect, it } from "vitest";
import { resolveMassesAgainst } from "../modules/collide";
import { containAgainstOpenings } from "../modules/exit-zone";
import {
  FIXED_DT,
  FRICTION_MU,
  GRAVITY,
  SHIP_R,
  WORLD_W,
  applyTraction,
  type Body,
} from "../modules/sim";

/** Gravity + floor contact, the way a terrain-less level runs each frame. */
function floorFrame(body: Body): Body {
  const vy = body.vy - GRAVITY * FIXED_DT;
  const moved = { ...body, x: body.x + body.vx * FIXED_DT, y: body.y + vy * FIXED_DT, vy };
  return containAgainstOpenings(moved, []).body;
}

function skid(vx: number, vy: number): { distance: number; frames: number } {
  let body: Body = { x: 100, y: SHIP_R + vy * 0, vx, vy, restingOn: null };
  const start = body.x;
  let frames = 0;
  for (; frames < 2000; frames++) {
    body = floorFrame({ ...body, y: Math.max(body.y, SHIP_R) });
    if (Math.abs(body.vx) < 1e-6) break;
  }
  return { distance: body.x - start, frames };
}

describe("traction", () => {
  it("brakes by μ × the normal impulse and never reverses", () => {
    const out = applyTraction(500, 0, 0, 1, 400);
    expect(out.vx).toBeCloseTo(500 - FRICTION_MU * 400, 6);
    expect(applyTraction(100, 0, 0, 1, 1000).vx).toBe(0);
    expect(applyTraction(-500, 0, 0, 1, 400).vx).toBeCloseTo(-(500 - FRICTION_MU * 400), 6);
  });

  it("gives walls and ceilings no traction", () => {
    expect(applyTraction(0, 500, 1, 0, 400)).toEqual({ vx: 0, vy: 500 });
    expect(applyTraction(0, 500, 0, -1, 400)).toEqual({ vx: 0, vy: 500 });
  });

  it("stops a ship sliding on the frame floor, and a harder push goes farther", () => {
    const slow = skid(300, 0);
    const fast = skid(900, 0);
    expect(slow.frames).toBeLessThan(2000);
    expect(fast.frames).toBeLessThan(2000);
    // Resting decel is μ·g, so stopping distance is v² / (2·μ·g).
    const decel = FRICTION_MU * GRAVITY;
    expect(fast.distance / ((900 * 900) / (2 * decel))).toBeCloseTo(1, 1);
    expect(fast.distance).toBeGreaterThan(slow.distance * 4);
    // A short hop no longer crosses the level.
    expect(skid(400, 0).distance).toBeLessThan(WORLD_W / 2);
  });

  it("a hard landing sheds more speed than a soft one", () => {
    const soft = containAgainstOpenings(
      { x: 300, y: 5, vx: 800, vy: -100, restingOn: null },
      [],
    ).body;
    const hard = containAgainstOpenings(
      { x: 300, y: 5, vx: 800, vy: -1200, restingOn: null },
      [],
    ).body;
    expect(hard.vx).toBeLessThan(soft.vx);
    expect(soft.vx).toBeCloseTo(800 - FRICTION_MU * 100, 6);
  });

  it("slides down a slope steeper than atan(μ) but rests on a gentler one", () => {
    const run = (slope: number): number => {
      // Rock top: a long ramp rising toward +x with the given rise/run.
      const mass = {
        id: "ramp",
        outline: [
          { x: -2000, y: -2000 - 2000 * slope },
          { x: 2000, y: -2000 + 2000 * slope },
          { x: 2000, y: -3000 },
          { x: -2000, y: -3000 },
        ],
      };
      const surfaceAt = (x: number) => -2000 + slope * x;
      const n = Math.hypot(slope, 1);
      let body: Body = {
        x: 0,
        y: surfaceAt(0) + SHIP_R * n,
        vx: 0,
        vy: 0,
        restingOn: null,
      };
      for (let f = 0; f < 240; f++) {
        const vy = body.vy - GRAVITY * FIXED_DT;
        body = resolveMassesAgainst(
          { ...body, x: body.x + body.vx * FIXED_DT, y: body.y + vy * FIXED_DT, vy },
          [mass],
        ).body;
      }
      return Math.abs(body.x);
    };
    expect(run(Math.tan(Math.atan(FRICTION_MU) * 0.5))).toBeLessThan(5);
    expect(run(Math.tan(Math.atan(FRICTION_MU) * 1.6))).toBeGreaterThan(100);
  });
});

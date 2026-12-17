import { describe, expect, it } from "vitest";
import {
  FRAME_SPAN,
  IDLE_OVERVIEW_S,
  cameraStart,
  cameraZoomedOut,
  clampCamera,
  recallCamera,
  stepCamera,
  windowOf,
  type CameraState,
} from "../modules/camera";
import { LANDSCAPE_VIEW, WIDE_VIEW } from "../modules/sim";

const world = WIDE_VIEW;
const DT = 1 / 60;

function run(
  start: CameraState,
  ship: { x: number; y: number },
  calm: boolean,
  seconds: number,
): CameraState {
  let camera = start;
  for (let i = 0; i < Math.round(seconds / DT); i++) {
    camera = stepCamera(camera, { world, ship, calm, dt: DT });
  }
  return camera;
}

describe("viewfinder camera", () => {
  it("shows one landscape frame while following", () => {
    const win = windowOf(cameraStart(world, { x: 500, y: 300 }), world);
    expect(win.w).toBe(LANDSCAPE_VIEW.w);
    expect(win.h).toBe(LANDSCAPE_VIEW.h);
    expect(win.x).toBeCloseTo(500 - LANDSCAPE_VIEW.w / 2, 6);
  });

  it("stays inside the world at every corner", () => {
    for (const ship of [
      { x: 0, y: 0 },
      { x: world.w, y: 0 },
      { x: 0, y: world.h },
      { x: world.w, y: world.h },
    ]) {
      const win = windowOf(cameraStart(world, ship), world);
      expect(win.x).toBeGreaterThanOrEqual(0);
      expect(win.y).toBeGreaterThanOrEqual(0);
      expect(win.x + win.w).toBeLessThanOrEqual(world.w + 1e-9);
      expect(win.y + win.h).toBeLessThanOrEqual(world.h + 1e-9);
    }
  });

  it("clamps an out-of-range span", () => {
    const base = cameraStart(world, { x: 500, y: 300 });
    expect(clampCamera({ ...base, span: 10 }, world).span).toBe(FRAME_SPAN);
    expect(clampCamera({ ...base, span: 99999 }, world).span).toBe(world.w);
  });

  it("follows a ship that moves, easing rather than jumping", () => {
    const start = cameraStart(world, { x: 300, y: 300 });
    const ship = { x: 400, y: 300 };
    const one = stepCamera(start, { world, ship, calm: false, dt: DT });
    expect(one.cx).toBeGreaterThan(start.cx);
    expect(one.cx).toBeLessThan(ship.x);
    const later = run({ ...one, sx: ship.x, sy: ship.y }, ship, false, 3);
    expect(later.cx).toBeCloseTo(ship.x, 1);
  });

  it("holds the frame while the ship is calm for less than the idle beat", () => {
    const ship = { x: 500, y: 300 };
    const camera = run(cameraStart(world, ship), ship, true, IDLE_OVERVIEW_S - 0.3);
    expect(camera.span).toBe(FRAME_SPAN);
  });

  it("eases out to the whole world after the idle beat", () => {
    const ship = { x: 500, y: 300 };
    const camera = run(cameraStart(world, ship), ship, true, IDLE_OVERVIEW_S + 6);
    const win = windowOf(camera, world);
    expect(win.w).toBeCloseTo(world.w, 0);
    expect(win.x).toBeCloseTo(0, 0);
    expect(win.y).toBeCloseTo(0, 0);
  });

  it("a recall from the overview eases back in while the ship stays seated", () => {
    const ship = { x: 500, y: 300 };
    const out = run(cameraStart(world, ship), ship, true, IDLE_OVERVIEW_S + 6);
    expect(cameraZoomedOut(out)).toBe(true);
    const recalled = recallCamera(out);
    expect(recalled.idle).toBe(0);
    const back = run(recalled, ship, true, 1.6);
    expect(back.span).toBeLessThan(out.span);
    expect(back.idle).toBeLessThan(IDLE_OVERVIEW_S);
    expect(cameraZoomedOut(back)).toBe(false);
  });

  it("eases back in the moment the ship is no longer calm", () => {
    const ship = { x: 500, y: 300 };
    const out = run(cameraStart(world, ship), ship, true, IDLE_OVERVIEW_S + 6);
    expect(out.span).toBeGreaterThan(FRAME_SPAN * 1.9);
    const back = run(out, ship, false, 4);
    expect(back.span).toBeCloseTo(FRAME_SPAN, 0);
    expect(back.idle).toBe(0);
  });

  it("snaps to a ship that was teleported", () => {
    const start = cameraStart(world, { x: 100, y: 100 });
    const ship = { x: 1000, y: 500 };
    const next = stepCamera(start, { world, ship, calm: false, dt: DT });
    const win = windowOf(next, world);
    expect(win.x + win.w / 2).toBeCloseTo(Math.min(ship.x, world.w - FRAME_SPAN / 2), 6);
  });

  it("goes straight to the target under reduced motion", () => {
    const ship = { x: 500, y: 300 };
    const start = cameraStart(world, ship);
    const idle = { ...start, idle: IDLE_OVERVIEW_S };
    const next = stepCamera(idle, { world, ship, calm: true, dt: DT, still: true });
    expect(next.span).toBe(world.w);
  });

  it("pins the whole level while the ship is still moving, then eases back in", () => {
    const start = cameraStart(world, { x: 500, y: 300 });
    const moving = { x: 900, y: 400 };
    let camera = start;
    for (let i = 0; i < Math.round(3 / DT); i++) {
      camera = stepCamera(camera, {
        world,
        ship: moving,
        calm: false,
        dt: DT,
        pinned: true,
      });
    }
    expect(camera.span).toBeCloseTo(world.w, 0);
    expect(camera.idle).toBe(0);
    expect(windowOf(camera, world).x).toBeCloseTo(0, 0);
    const released = stepCamera(camera, {
      world,
      ship: moving,
      calm: false,
      dt: DT,
      pinned: false,
    });
    expect(released.span).toBeLessThan(camera.span);
    expect(released.idle).toBe(0);
  });
});

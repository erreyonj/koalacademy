/**
 * Level exits. A level's exits come from its route file (see
 * `routes/scene.ts`); sealed frame edges block every other escape so the ship
 * must leave through an open gap (forward exit and/or reverse travel).
 */
import {
  MASS_HIT_SPEED,
  SHIP_R,
  FRAME_WORLD,
  WIDE_REMAP,
  applyTraction,
  worldOfView,
  type Body,
  type MotionScale,
  type RegionId,
  type WorldSize,
} from "./sim";

/** Wide levels stretch logical speeds. Thresholds follow, so a bump feels the same. */
function motionForWorld(world: WorldSize): MotionScale {
  const wide = worldOfView("wide");
  if (world.w === wide.w && world.h === wide.h) return WIDE_REMAP;
  return { x: 1, y: 1 };
}

export type ExitFacing = "up" | "right" | "down" | "left";

/** Barrier + arrow in the level's SVG view space (+y down). */
export interface ExitZone {
  regionId: RegionId;
  facing: ExitFacing;
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  /** Chevron / arrow anchor (center). */
  ax: number;
  ay: number;
}

/**
 * Soft frame openings the ship may leave through.
 * World space: origin bottom-left, +y up.
 */
export type OpeningFacing = "up" | "right" | "down" | "left";

export interface FrameOpening {
  facing: OpeningFacing;
  /** Inclusive world-space gap. Up/down use x0..x1; right/left uses y0..y1. */
  x0: number;
  x1: number;
  y0: number;
  y1: number;
}

/** Match NoteheadApp / sim out-of-bounds margins. */
export const OOB_Y = 240;
export const OOB_X = 120;

/** Bottom-edge gap over world x in [x0, x1]. Fires on touch (see touchedOpening). */
export function bottomOpening(x0: number, x1: number): FrameOpening {
  return { facing: "down", x0, x1, y0: 0, y1: 0 };
}

type OpeningBody = {
  x: number;
  y: number;
  vx?: number;
  vy?: number;
};

/**
 * True when the hull first touches a frame opening, traveling out through it.
 * Arrivals traveling in (rise-in, fall-in, slide-in) do not fire.
 */
export function touchedOpening(
  opening: FrameOpening,
  body: OpeningBody,
  world: WorldSize = FRAME_WORLD,
): boolean {
  const vx = body.vx ?? 0;
  const vy = body.vy ?? 0;
  if (opening.facing === "down") {
    return (
      vy <= 0 &&
      body.y - SHIP_R <= 0 &&
      body.x >= opening.x0 &&
      body.x <= opening.x1
    );
  }
  if (opening.facing === "up") {
    return (
      vy >= 0 &&
      body.y + SHIP_R >= world.h &&
      body.x >= opening.x0 &&
      body.x <= opening.x1
    );
  }
  if (opening.facing === "right") {
    return (
    vx >= 0 &&
    body.x + SHIP_R >= world.w &&
    body.y >= opening.y0 &&
    body.y <= opening.y1
    );
  }
  if (opening.facing === "left") {
    return (
      vx <= 0 &&
      body.x - SHIP_R <= 0 &&
      body.y >= opening.y0 &&
      body.y <= opening.y1
    );
  }
  return false; // should never happen
}

/** True when the ship is leaving through an opening: hull touch, or a skipped frame past the edge. */
export function throughOpening(
  opening: FrameOpening,
  body: OpeningBody,
  world: WorldSize = FRAME_WORLD,
): boolean {
  return (
    touchedOpening(opening, body, world) ||
    leftFrameThroughOpening(opening, body, world)
  );
}

/** True when the ship has left the frame through a frame opening. */
export function leftFrameThroughOpening(
  opening: FrameOpening,
  body: { x: number; y: number },
  world: WorldSize = FRAME_WORLD,
): boolean {
  const { facing, x0, x1, y0, y1 } = opening;
  const motion = motionForWorld(world);
  const oobX = OOB_X * motion.x;
  const oobY = OOB_Y * motion.y;
  if (facing === "up") {
    return body.y > world.h + oobY && body.x >= x0 && body.x <= x1;
  }
  if (facing === "down") {
    return body.y < -oobY && body.x >= x0 && body.x <= x1;
  }
  if (facing === "right") {
    return body.x > world.w + oobX && body.y >= y0 && body.y <= y1;
  }
  if (facing === "left") {
    return body.x < -oobX && body.y >= y0 && body.y <= y1;
  }
  return false; // should never happen
}

/**
 * Soft frame walls: every edge seals except the listed openings.
 * `hit` is true only on a hard impact into a sealed edge (speed gate).
 */
export function containAgainstOpenings(
  body: Body,
  openings: readonly FrameOpening[],
  world: WorldSize = FRAME_WORLD,
): { body: Body; hit: boolean } {
  let { x, y, vx, vy, restingOn } = body;
  let hit = false;
  const motion = motionForWorld(world);

  if (x < SHIP_R) {
    const into = Math.max(0, -vx);
    x = SHIP_R;
    if (vx < 0) vx = 0;
    if (into >= MASS_HIT_SPEED * motion.x) hit = true;
  }

  const inRightGap = openings.some(
    (o) => o.facing === "right" && y >= o.y0 && y <= o.y1,
  );
  if (!inRightGap && x > world.w - SHIP_R) {
    const into = Math.max(0, vx);
    x = world.w - SHIP_R;
    if (vx > 0) vx = 0;
    if (into >= MASS_HIT_SPEED * motion.x) hit = true;
  }
  
  const inLeftGap = openings.some(
    (o) => o.facing === "left" && y >= o.y0 && y <= o.y1,
  );
  if (!inLeftGap && x < SHIP_R) {
    const into = Math.max(0, vx);
    x = SHIP_R;
    if (vx < 0) vx = 0;
    if (into >= MASS_HIT_SPEED * motion.x) hit = true;
  }

  const inDownGap = openings.some(
    (o) => o.facing === "down" && x >= o.x0 && x <= o.x1,
  );
  if (!inDownGap && y < SHIP_R) {
    const into = Math.max(0, -vy);
    y = SHIP_R;
    if (vy < 0) {
      vy = 0;
      // The floor grips: brake the slide by the speed it just took out.
      vx = applyTraction(vx, 0, 0, 1, into).vx;
    }
    if (into >= MASS_HIT_SPEED * motion.y) hit = true;
  }

  const inTopGap = openings.some(
    (o) => o.facing === "up" && x >= o.x0 && x <= o.x1,
  );
  if (!inTopGap && y > world.h - SHIP_R) {
    const into = Math.max(0, vy);
    y = world.h - SHIP_R;
    if (vy > 0) vy = 0;
    if (into >= MASS_HIT_SPEED * motion.y) hit = true;
  }

  return { body: { x, y, vx, vy, restingOn }, hit };
}

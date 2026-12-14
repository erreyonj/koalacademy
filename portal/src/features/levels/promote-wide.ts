/**
 * Wide levels authored before the isotropic world still store the old
 * 1800×3200 coordinates. In the new world those sit in the lower-left.
 * Scaling by {@link WIDE_REMAP} puts each point back on the view coordinate
 * it was drawn at. A level already in the new world is left alone.
 */
import {
  WIDE_REMAP,
  WIDE_SCALE,
  WORLD_H,
  WORLD_W,
  worldOfView,
} from "../notehead/modules/sim";
import type { BandSpot, EnterPoint, ExitOpening, LevelFile, Pt } from "./types";

const OLD_W = WORLD_W * WIDE_SCALE;
const OLD_H = WORLD_H * WIDE_SCALE;

/** Authored wide levels overhang the old frame by a few hundred units. */
const OLD_X = { min: -400, max: OLD_W + 600 };
const OLD_Y = { min: -500, max: OLD_H + 1000 };

function inOldWorld(x: number, y: number): boolean {
  return x >= OLD_X.min && x <= OLD_X.max && y >= OLD_Y.min && y <= OLD_Y.max;
}

function snap(n: number, edge: number): number {
  if (Math.abs(n) < 0.05) return 0;
  if (Math.abs(n - edge) < 0.05) return edge;
  return n;
}

/** A wide level whose geometry still fits the pre-isotropic world, and is big enough to be one of those levels. */
export function needsWidePromote(level: LevelFile): boolean {
  if (level.view !== "wide") return false;
  const pts: Pt[] = [];
  for (const shape of level.terrain) pts.push(...shape.points);
  for (const band of level.bands) {
    pts.push({ x: band.x0, y: band.y }, { x: band.x1, y: band.y });
    if (band.y0 !== undefined && band.y1 !== undefined) {
      pts.push({ x: band.x0, y: band.y0 }, { x: band.x0, y: band.y1 });
    }
  }
  for (const gem of level.borealis) pts.push(gem);
  for (const enter of level.enters) pts.push(enter);
  for (const exit of level.exits) {
    pts.push({ x: exit.x0, y: exit.y0 }, { x: exit.x1, y: exit.y1 });
  }
  for (const zone of level.containers ?? []) pts.push(...zone.points);
  for (const zone of level.zones ?? []) pts.push(...zone.points);
  for (const w of level.watchers ?? []) pts.push(w);
  if (pts.length === 0) return false;
  if (!pts.every((p) => inOldWorld(p.x, p.y))) return false;
  const xs = pts.map((p) => p.x);
  const ys = pts.map((p) => p.y);
  const spanX = Math.max(...xs) - Math.min(...xs);
  const spanY = Math.max(...ys) - Math.min(...ys);
  return spanX > OLD_W * 0.6 || spanY > OLD_H * 0.6;
}

function point(p: Pt, worldW: number, worldH: number): Pt {
  return { x: snap(p.x * WIDE_REMAP.x, worldW), y: snap(p.y * WIDE_REMAP.y, worldH) };
}

function band(spot: BandSpot, worldW: number, worldH: number): BandSpot {
  const next: BandSpot = {
    ...spot,
    x0: snap(spot.x0 * WIDE_REMAP.x, worldW),
    x1: snap(spot.x1 * WIDE_REMAP.x, worldW),
    y: snap(spot.y * WIDE_REMAP.y, worldH),
  };
  if (spot.y0 !== undefined) next.y0 = snap(spot.y0 * WIDE_REMAP.y, worldH);
  if (spot.y1 !== undefined) next.y1 = snap(spot.y1 * WIDE_REMAP.y, worldH);
  if (spot.slope !== undefined) next.slope = spot.slope * (WIDE_REMAP.y / WIDE_REMAP.x);
  return next;
}

function enter(spot: EnterPoint, worldW: number, worldH: number): EnterPoint {
  return {
    ...spot,
    x: snap(spot.x * WIDE_REMAP.x, worldW),
    y: snap(spot.y * WIDE_REMAP.y, worldH),
    vx: spot.vx * WIDE_REMAP.x,
    vy: spot.vy * WIDE_REMAP.y,
  };
}

function exit(spot: ExitOpening, worldW: number, worldH: number): ExitOpening {
  return {
    ...spot,
    x0: snap(spot.x0 * WIDE_REMAP.x, worldW),
    x1: snap(spot.x1 * WIDE_REMAP.x, worldW),
    y0: snap(spot.y0 * WIDE_REMAP.y, worldH),
    y1: snap(spot.y1 * WIDE_REMAP.y, worldH),
  };
}

/** Move one old wide level onto the isotropic world. Other levels pass through. */
export function promoteWideLevel(level: LevelFile): LevelFile {
  if (!needsWidePromote(level)) return level;
  const world = worldOfView("wide");
  return {
    ...level,
    terrain: level.terrain.map((shape) => ({
      ...shape,
      points: shape.points.map((p) => point(p, world.w, world.h)),
    })),
    bands: level.bands.map((spot) => band(spot, world.w, world.h)),
    borealis: level.borealis.map((gem) => ({
      ...gem,
      ...point(gem, world.w, world.h),
    })),
    enters: level.enters.map((spot) => enter(spot, world.w, world.h)),
    exits: level.exits.map((spot) => exit(spot, world.w, world.h)),
    ...(level.containers
      ? {
          containers: level.containers.map((zone) => ({
            ...zone,
            points: zone.points.map((p) => point(p, world.w, world.h)),
          })),
        }
      : {}),
    ...(level.zones
      ? {
          zones: level.zones.map((zone) => ({
            ...zone,
            points: zone.points.map((p) => point(p, world.w, world.h)),
          })),
        }
      : {}),
    ...(level.watchers
      ? {
          watchers: level.watchers.map((w) => ({
            ...w,
            ...point(w, world.w, world.h),
          })),
        }
      : {}),
  };
}

export function promoteWideLevels(levels: readonly LevelFile[]): LevelFile[] {
  return levels.map(promoteWideLevel);
}

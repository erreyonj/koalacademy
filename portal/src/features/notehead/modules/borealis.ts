/**
 * Borealis: magnetic mid-air energy orbs.
 * Physical collect is any-order and never locks; Tonation awards come only
 * from interval order (see modules/tonation.ts). Orbs regen on level re-entry.
 */
import { surfaceBelow, type LogicalMass } from "./collide";
import {
  SHIP_R,
  ledgeYAt,
  svgViewFor,
  worldFor,
  type Body,
  type Ledge,
  type PitchName,
  type RegionId,
} from "./sim";

export const EXIT_BAND_ID = "exit-band";
/** Half-width of the exit Frequency Band planted after a successful interval. */
export const EXIT_BAND_HALF = 72;

export interface Borealis {
  /** The level's Borealis id (`gem-1`…). */
  id: string;
  x: number;
  y: number;
  pitch: PitchName;
  collected: boolean;
  /** Logical x of the home platform under this gem (stable while gem drifts). */
  homeX: number;
}

/** Portrait logical points per view unit. Wide levels are about twice that. */
const PORTRAIT_LOGICAL = SHIP_R / 7;
/**
 * On-screen distance where a Borealis starts drifting toward the ship.
 * A wide-level pass about one ship-height under the orb is ~26 view units
 * center to center; 32 catches that pass with a margin. Logical range and
 * speed scale with the region so portrait and wide feel the same on screen.
 */
export const MAGNET_REACH = 32;
/** Portrait logical range. Wide play uses {@link magnetFor}. */
export const MAGNET_RANGE = MAGNET_REACH * PORTRAIT_LOGICAL;
/** Gather distance. */
export const COLLECT_RADIUS = SHIP_R * 1.3;
/**
 * View-unit width of the Borealis plate. The level map draws it at
 * {@link MAP_BOREALIS_SCALE} so the orbs stay obvious on the wide camera.
 */
export const BOREALIS_VIEW_SIZE = (56 * 640) / 1920;
export const MAP_BOREALIS_SCALE = 2;
/**
 * Map tap radius, in drawn-orb radii. Wider than the plate, so a tap beside
 * an orb still plays its note.
 */
export const MAP_TAP_RADII = 2;

/** Logical radius of a Borealis tap while the level map is open. */
export function mapBorealisTapRadius(regionId: RegionId): number {
  const view = svgViewFor(regionId);
  const world = worldFor(regionId);
  const perView = world.w / view.w;
  const drawnRadius = (BOREALIS_VIEW_SIZE * MAP_BOREALIS_SCALE) / 2;
  return drawnRadius * perView * MAP_TAP_RADII;
}

/** How fast Borealis closes on the ship once magnetized (portrait logical / s). */
export const MAGNET_SPEED = 720 * 1.12;

/** Logical pull radius and speed for a region, matched on screen. */
export function magnetFor(regionId: RegionId): { range: number; speed: number } {
  const view = svgViewFor(regionId);
  const perView = worldFor(regionId).h / view.h;
  const vsPortrait = perView / PORTRAIT_LOGICAL;
  return { range: MAGNET_REACH * perView, speed: MAGNET_SPEED * vsPortrait };
}

/** A level's authored Borealis spot as a live, uncollected orb. */
export function borealisFromSpot(spot: {
  id: string;
  x: number;
  y: number;
  pitch: PitchName;
}): Borealis {
  return {
    id: spot.id,
    x: spot.x,
    y: spot.y,
    pitch: spot.pitch,
    collected: false,
    homeX: spot.x,
  };
}

/** Spawn the orbs for a level. Empty when the level has none. */
export function spawnBorealis(
  spots: readonly { id: string; x: number; y: number; pitch: PitchName }[],
): Borealis[] {
  return spots.map(borealisFromSpot);
}

/**
 * Soft Frequency Band under a gem (successful interval only), sitting on the
 * highest rock or ledge directly below it. Null over open sky.
 */
export function exitBandFor(
  gem: Borealis,
  masses: readonly LogicalMass[],
  ledges: readonly Ledge[] = [],
): Ledge | null {
  const x = gem.homeX;
  let surface = surfaceBelow(masses, x, gem.y);
  for (const ledge of ledges) {
    if (x < ledge.x0 || x > ledge.x1) continue;
    const y = ledgeYAt(ledge, x);
    if (y > gem.y) continue;
    if (surface === null || y > surface) surface = y;
  }
  if (surface === null) return null;
  return {
    id: EXIT_BAND_ID,
    x0: x - EXIT_BAND_HALF,
    x1: x + EXIT_BAND_HALF,
    y: surface + SHIP_R * 0.35,
    pitch: gem.pitch,
    kind: "band",
  };
}

export function activeBorealis(list: readonly Borealis[]): Borealis[] {
  return list.filter((entry) => !entry.collected);
}

export function allBorealisCollected(list: readonly Borealis[]): boolean {
  return list.length > 0 && list.every((entry) => entry.collected);
}

/** Any uncollected Borealis may magnetize / gather, in any order. */
export function stepBorealis(
  list: readonly Borealis[],
  body: Body,
  dt: number,
  range = MAGNET_RANGE,
  speed = MAGNET_SPEED,
): { list: Borealis[]; collected: readonly Borealis[] } {
  if (dt <= 0 || list.length === 0) {
    return { list: [...list], collected: [] };
  }

  const collected: Borealis[] = [];
  const next = list.map((entry) => {
    if (entry.collected) return entry;
    const dx = body.x - entry.x;
    const dy = body.y - entry.y;
    const dist = Math.hypot(dx, dy);
    if (dist <= COLLECT_RADIUS) {
      // Only one gem per step — first in list order that reaches radius.
      if (collected.length > 0) return entry;
      const taken = { ...entry, collected: true, x: body.x, y: body.y };
      collected.push(taken);
      return taken;
    }
    if (dist >= range || dist < 1e-6) return entry;
    const step = Math.min(dist, speed * dt);
    const ux = dx / dist;
    const uy = dy / dist;
    return {
      ...entry,
      x: entry.x + ux * step,
      y: entry.y + uy * step,
    };
  });
  return { list: next, collected };
}

/**
 * Watcher beat clock. Each sentry steps one enabled heading per attack of a
 * one-beat rhythm, then holds for one beat and repeats. That clock ignores
 * the Anachrometer: a warp slows the ship only. Slot 0 fires at the start of
 * the rhythm beat, so the authored facing is the editor pose and the wrap
 * target — play leaves it on the first attack. A cone lights while the ship
 * center is inside the same wedge the mark draws. Nothing here spends hull.
 */
import type {
  LevelView,
  WatcherFacing,
  WatcherRhythmSlot,
  WatcherSpot,
} from "../../levels/types";
import { WATCHER_FACINGS } from "../../levels/types";
import {
  LANDSCAPE_VIEW,
  PORTRAIT_VIEW,
  WIDE_VIEW,
  worldOfView,
} from "./sim";

/** Body radius in view units. Shared with the drawn mark. */
export const WATCHER_R = 7;
/** Cone length past the tip, in view units. */
export const WATCHER_CONE_LEN = 70;
/** Half-angle of the vision cone, in radians. */
export const WATCHER_CONE_HALF = (18 * Math.PI) / 180;

export const DEFAULT_TEMPO = 74;

/** Default leash radius in view units. */
export const DEFAULT_CHASE_BOUNDARY = 80;

/** Editor presets for the chase leash (view units). */
export const CHASE_BOUNDARY_PRESETS = [80, 100, 120, 140, 160] as const;

/** Default one-beat rhythm: a single quarter-note attack on the downbeat. */
export const DEFAULT_RHYTHM: readonly WatcherRhythmSlot[] = [0];

/** Parts of a beat used to spell sixteenths (6) and eighth-note triplets (8). */
const RHYTHM_GRID = 24;

function isLegacySlot(n: number): boolean {
  return n === 0 || n === 1 || n === 2 || n === 3;
}

/** View-space forward (+y down): 0 N … 7 NW, in 45° steps. */
const FORWARD: Record<WatcherFacing, { x: number; y: number }> = {
  0: { x: 0, y: -1 },
  1: { x: Math.SQRT1_2, y: -Math.SQRT1_2 },
  2: { x: 1, y: 0 },
  3: { x: Math.SQRT1_2, y: Math.SQRT1_2 },
  4: { x: 0, y: 1 },
  5: { x: -Math.SQRT1_2, y: Math.SQRT1_2 },
  6: { x: -1, y: 0 },
  7: { x: -Math.SQRT1_2, y: -Math.SQRT1_2 },
};

const VIEW_SIZE = {
  portrait: PORTRAIT_VIEW,
  landscape: LANDSCAPE_VIEW,
  wide: WIDE_VIEW,
} as const;

function toViewPoint(x: number, y: number, view: LevelView): { x: number; y: number } {
  const size = VIEW_SIZE[view];
  const world = worldOfView(view);
  return { x: x / (world.w / size.w), y: size.h - y / (world.h / size.h) };
}

/** Seconds for one beat at the level tempo. Missing or non-positive → 74 BPM. */
export function secondsPerBeat(tempo: number | undefined): number {
  const bpm = tempo !== undefined && tempo > 0 ? tempo : DEFAULT_TEMPO;
  return 60 / bpm;
}

/**
 * Attack onsets as fractions of a beat. Integers 0–3 are sixteenth indices.
 * Empty or missing → a quarter note on the downbeat.
 */
export function beatOnsets(rhythm: readonly number[] | undefined): number[] {
  if (!rhythm || rhythm.length === 0) return [0];
  const values = [
    ...new Set(rhythm.filter((n) => typeof n === "number" && Number.isFinite(n))),
  ].sort((a, b) => a - b);
  if (values.length === 0) return [0];
  if (values.every(isLegacySlot)) return values.map((n) => n / 4);
  const fractions = values.filter((n) => n >= 0 && n < 1);
  return fractions.length > 0 ? fractions : [0];
}

/** Onsets snapped to the 24-part grid, so sixteenths and triplets share one clock. */
export function rhythmTicks(rhythm: readonly number[] | undefined): number[] {
  const ticks = beatOnsets(rhythm).map((beat) =>
    Math.min(RHYTHM_GRID - 1, Math.max(0, Math.round(beat * RHYTHM_GRID))),
  );
  return [...new Set(ticks)].sort((a, b) => a - b);
}

/**
 * File form of a rhythm. Sixteenth-grid patterns stay as indices 0–3.
 * Triplets and dotted values off that grid stay as beat fractions.
 * A lone downbeat is omitted (`undefined`).
 */
export function canonicalRhythm(
  rhythm: readonly number[] | undefined,
): number[] | undefined {
  const ticks = rhythmTicks(rhythm);
  if (ticks.length === 1 && ticks[0] === 0) return undefined;
  const sixteenth = RHYTHM_GRID / 4;
  if (ticks.every((tick) => tick % sixteenth === 0)) {
    return ticks.map((tick) => tick / sixteenth);
  }
  return ticks.map((tick) => tick / RHYTHM_GRID);
}

/** True for a sixteenth-index list or a list of beat fractions in [0, 1). */
export function isWatcherRhythm(rhythm: readonly unknown[]): boolean {
  if (rhythm.length === 0) return false;
  const nums: number[] = [];
  for (const value of rhythm) {
    if (typeof value !== "number" || !Number.isFinite(value)) return false;
    nums.push(value);
  }
  if (nums.every(isLegacySlot)) return true;
  return nums.every((n) => n >= 0 && n < 1);
}

/** Attack onsets for one beat. Empty or missing → quarter note on the downbeat. */
export function rhythmOf(spot: Pick<WatcherSpot, "rhythm">): number[] {
  return beatOnsets(spot.rhythm);
}

/**
 * Clockwise walk from `facing` through enabled headings. Omitted `positions`
 * means all eight. A stored list that somehow drops `facing` still starts there.
 */
export function positionsOf(
  spot: Pick<WatcherSpot, "facing" | "positions">,
): WatcherFacing[] {
  const enabled = new Set<WatcherFacing>(
    spot.positions && spot.positions.length > 0 ? spot.positions : WATCHER_FACINGS,
  );
  enabled.add(spot.facing);
  const out: WatcherFacing[] = [];
  for (let i = 0; i < 8; i++) {
    const h = ((spot.facing + i) % 8) as WatcherFacing;
    if (enabled.has(h)) out.push(h);
  }
  return out;
}

/** Leash radius in view units. */
export function chaseBoundaryOf(spot: Pick<WatcherSpot, "chaseBoundary">): number {
  const r = spot.chaseBoundary;
  return r !== undefined && r > 0 ? r : DEFAULT_CHASE_BOUNDARY;
}

/**
 * How many attacks have fired by `elapsedSeconds` on the shared level clock.
 * Pattern: one rhythm beat (attacks at the listed onsets), then one rest beat
 * with no attacks, then repeat.
 */
export function attackCount(
  elapsedSeconds: number,
  tempo: number | undefined,
  rhythm: readonly number[],
): number {
  if (!(elapsedSeconds >= 0)) return 0;
  const onsets = beatOnsets(rhythm);
  const beat = secondsPerBeat(tempo);
  const cycle = beat * 2;
  const eps = 1e-9;
  const cycles = Math.floor(elapsedSeconds / cycle + eps);
  let attacks = cycles * onsets.length;
  const into = elapsedSeconds - cycles * cycle;
  if (into + eps < beat) {
    for (const onset of onsets) {
      if (onset * beat <= into + eps) attacks += 1;
    }
  } else {
    attacks += onsets.length;
  }
  return attacks;
}

/** Facing after `elapsedSeconds` on the shared level clock. */
export function facingAt(
  spot: Pick<WatcherSpot, "facing" | "positions" | "rhythm">,
  elapsedSeconds: number,
  tempo?: number,
): WatcherFacing {
  const cycle = positionsOf(spot);
  const rhythm = rhythmOf(spot);
  const attacks = attackCount(elapsedSeconds, tempo, rhythm);
  return cycle[attacks % cycle.length]!;
}

/**
 * Signed degrees from `from` to `to`. Positive is clockwise.
 * A return to the start unwinds backward, unless that step is a single
 * eighth-turn (the headings are neighbors, so clockwise stays in the open).
 */
export function spinDegrees(from: WatcherFacing, to: WatcherFacing, unwind: boolean): number {
  const clockwise = ((to - from + 8) % 8) * 45;
  if (unwind && clockwise > 45) return clockwise - 360;
  return clockwise;
}

/** True on the attack that lands back on the start heading. */
export function isReturn(cycleLength: number, attacks: number): boolean {
  return cycleLength > 1 && attacks > 0 && attacks % cycleLength === 0;
}

/**
 * True when `ship` sits in the vision wedge. The wedge matches the drawn
 * cone: it starts just past the body and runs `WATCHER_CONE_LEN` view units,
 * with sides through the center at `WATCHER_CONE_HALF`.
 */
export function shipInCone(
  spot: { x: number; y: number },
  facing: WatcherFacing,
  ship: { x: number; y: number },
  view: LevelView,
): boolean {
  const origin = toViewPoint(spot.x, spot.y, view);
  const body = toViewPoint(ship.x, ship.y, view);
  const dir = FORWARD[facing];
  const dx = body.x - origin.x;
  const dy = body.y - origin.y;
  const forward = dx * dir.x + dy * dir.y;
  const tip = WATCHER_R * 1.05;
  const end = tip + WATCHER_CONE_LEN;
  if (forward < tip || forward > end) return false;
  const across = dx * -dir.y + dy * dir.x;
  return Math.abs(across) <= forward * Math.tan(WATCHER_CONE_HALF);
}

/**
 * True when `point` (world) lies outside the leash circle around the watcher
 * origin. Chase ends here and the sentry resyncs to `facingAt`.
 */
export function outsideLeash(
  spot: Pick<WatcherSpot, "x" | "y" | "chaseBoundary">,
  point: { x: number; y: number },
  view: LevelView,
): boolean {
  const origin = toViewPoint(spot.x, spot.y, view);
  const at = toViewPoint(point.x, point.y, view);
  const dx = at.x - origin.x;
  const dy = at.y - origin.y;
  const r = chaseBoundaryOf(spot);
  return dx * dx + dy * dy > r * r;
}

export interface LiveWatcher {
  id: string;
  x: number;
  y: number;
  facing: WatcherFacing;
  /** This pose is the wrap back to the start. The mark spins backward. */
  unwind: boolean;
  alert: boolean;
}

/** Poses for one paint: facing from the clock, cone lit while the ship is inside. */
export function liveWatchers(
  spots: readonly WatcherSpot[],
  tempo: number | undefined,
  view: LevelView,
  elapsedSeconds: number,
  ship: { x: number; y: number },
): LiveWatcher[] {
  return spots.map((spot) => {
    const cycle = positionsOf(spot);
    const attacks = attackCount(elapsedSeconds, tempo, rhythmOf(spot));
    const facing = cycle[attacks % cycle.length]!;
    return {
      id: spot.id,
      x: spot.x,
      y: spot.y,
      facing,
      unwind: isReturn(cycle.length, attacks),
      alert: shipInCone(spot, facing, ship, view),
    };
  });
}

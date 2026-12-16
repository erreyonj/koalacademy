/**
 * Watcher beat clock and pursuit. Each sentry steps one enabled heading per
 * attack of a one-beat rhythm, then holds for one beat and repeats. That clock
 * ignores the Anachrometer: a warp slows the ship only. Slot 0 fires at the
 * start of the rhythm beat, so the authored facing is the editor pose and the
 * wrap target — play leaves it on the first attack.
 *
 * A cone lights while the ship center is inside the same wedge the mark draws.
 * The eye is the body's forward (local north). A ship in that wedge starts a
 * chase: the eye turns toward the notehead and the body walks that way until
 * its center crosses the leash, then it walks home and resumes the scan.
 * A cloaked ship is not in the cone and cancels a chase already under way.
 * Inside `inRange` the body holds and a shot leaves on each rhythm attack.
 * Callers spend hull when a body circle or a shot meets the ship.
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

/** Slowest level tempo, in beats per minute. Also the tempo when none is stored. */
export const MIN_TEMPO = 115;
export const DEFAULT_TEMPO = MIN_TEMPO;

/** A stored tempo, or {@link DEFAULT_TEMPO} when it is missing or below the floor. */
export function resolveTempo(tempo: number | undefined): number {
  return tempo !== undefined && tempo >= MIN_TEMPO ? tempo : DEFAULT_TEMPO;
}

/** Default leash radius in view units. The body center may not cross it. */
export const DEFAULT_CHASE_BOUNDARY = 80;
/**
 * Default hold radius in view units. Pursuit stops here so the body does
 * not walk onto the ship. Wider than the touch circle, inside a default leash.
 */
export const DEFAULT_IN_RANGE = 36;
/** View units per second while closing on a ship or walking home. */
export const WATCHER_PURSUE_SPEED = 40;
/** View units per second for a shot along the eye. Faster than the walk. */
export const WATCHER_SHOT_SPEED = 160;
/** How long a miss stipple or a hull absorption stays on screen. */
export const WATCHER_SHOT_TAIL = 0.2;
/** Seconds before another body overlap can spend hull. Shots ignore this. */
export const WATCHER_TOUCH_GRACE = 0.6;
/** Extra view units around a shot so the rectangle meets the hull, not only its center. */
const SHOT_PAD = 1.2;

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

function fromViewPoint(x: number, y: number, view: LevelView): { x: number; y: number } {
  const size = VIEW_SIZE[view];
  const world = worldOfView(view);
  return { x: x * (world.w / size.w), y: (size.h - y) * (world.h / size.h) };
}

/** Seconds for one beat at the level tempo. Missing or below {@link MIN_TEMPO} → 115 BPM. */
export function secondsPerBeat(tempo: number | undefined): number {
  return 60 / resolveTempo(tempo);
}

/**
 * World-clock time of the downbeat the 8th Tail track should start on.
 * A clock already within 30ms of a beat stays there. Otherwise the next one.
 */
export function nextDownbeat(clock: number, tempo: number | undefined): number {
  const beat = secondsPerBeat(tempo);
  const t = Number.isFinite(clock) && clock > 0 ? clock : 0;
  const into = t % beat;
  if (into < 0.03) return t;
  return t + (beat - into);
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

/** Hold radius in view units. Pursuit stops when the ship is inside it. */
export function inRangeOf(spot: Pick<WatcherSpot, "inRange">): number {
  const r = spot.inRange;
  return r !== undefined && r > 0 ? r : DEFAULT_IN_RANGE;
}

/**
 * Attack onsets with `from < t <= to`. The rest beat has none. A step that
 * does not move forward in time crosses nothing, including a rewind.
 */
export function onsetsBetween(
  from: number,
  to: number,
  tempo: number | undefined,
  rhythm: readonly number[],
): number {
  if (!(to > from)) return 0;
  return Math.max(0, attackCount(to, tempo, rhythm) - attackCount(from, tempo, rhythm));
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
 * The long way around crosses the headings that were left out of the scan,
 * so a step wider than half a turn goes back the short way.
 */
export function spinDegrees(from: WatcherFacing, to: WatcherFacing): number {
  const clockwise = ((to - from + 8) % 8) * 45;
  return clockwise > 180 ? clockwise - 360 : clockwise;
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
 * Eight-way heading whose forward (the eye) is closest to `to` from `from`.
 * Both points are view space. A zero vector keeps `fallback`.
 */
export function facingToward(
  from: { x: number; y: number },
  to: { x: number; y: number },
  fallback: WatcherFacing = 0,
): WatcherFacing {
  const dx = to.x - from.x;
  const dy = to.y - from.y;
  if (dx * dx + dy * dy < 1e-8) return fallback;
  // 0 is north (−y). Clockwise is positive, matching facing 1 = NE.
  const step = Math.round(Math.atan2(dx, -dy) / (Math.PI / 4));
  return (((step % 8) + 8) % 8) as WatcherFacing;
}

/**
 * True when `point` (world) lies outside the leash circle around the watcher
 * origin. A chase ends when the body center crosses this edge.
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
  alert: boolean;
}

/** Where a sentry is between scans. `scan` is the beat clock at the post. */
export type WatcherMode = "scan" | "pursue" | "return";

export interface WatcherMotion {
  id: string;
  /** World position. The post, unless a chase has walked it out. */
  x: number;
  y: number;
  mode: WatcherMode;
  /** Eye heading while pursuing or walking home. Scan uses the beat clock. */
  aim: WatcherFacing;
}

function homeMotion(spot: WatcherSpot): WatcherMotion {
  return { id: spot.id, x: spot.x, y: spot.y, mode: "scan", aim: spot.facing };
}

/**
 * Walk along the eye by at most `step` view units, and not past `limit`.
 * Both points are view space.
 */
function stepAlongEye(
  from: { x: number; y: number },
  facing: WatcherFacing,
  step: number,
  limit: { x: number; y: number },
): { x: number; y: number } {
  const dir = FORWARD[facing];
  const ahead = (limit.x - from.x) * dir.x + (limit.y - from.y) * dir.y;
  const travel = Math.min(step, Math.max(0, ahead));
  return { x: from.x + dir.x * travel, y: from.y + dir.y * travel };
}

/**
 * Keep a view point inside the leash. `hit` means the step wanted to cross,
 * so the body center is now on the edge.
 */
function clampToLeash(
  home: { x: number; y: number },
  point: { x: number; y: number },
  radius: number,
): { at: { x: number; y: number }; hit: boolean } {
  const dx = point.x - home.x;
  const dy = point.y - home.y;
  const dist = Math.hypot(dx, dy);
  if (dist <= radius || dist === 0) return { at: point, hit: false };
  return {
    at: { x: home.x + (dx / dist) * radius, y: home.y + (dy / dist) * radius },
    hit: true,
  };
}

/**
 * One watcher frame. Scanning uses the beat clock. A ship in the cone starts
 * a chase along the eye. Inside `inRange` the body holds and keeps the eye
 * on the ship. The chase ends when a step would cross the leash while the
 * ship is still out of range, or when the ship cloaks. Either way the sentry
 * walks back to the post before it will look again.
 */
export function stepWatchers(
  spots: readonly WatcherSpot[],
  prev: readonly WatcherMotion[],
  dt: number,
  tempo: number | undefined,
  view: LevelView,
  elapsedSeconds: number,
  ship: { x: number; y: number },
  cloaked: boolean,
): WatcherMotion[] {
  const step = WATCHER_PURSUE_SPEED * Math.max(0, dt);
  const shipView = toViewPoint(ship.x, ship.y, view);
  return spots.map((spot) => {
    const prior = prev.find((item) => item.id === spot.id) ?? homeMotion(spot);
    const home = toViewPoint(spot.x, spot.y, view);
    let mode = prior.mode;
    let aim = prior.aim;
    let at = toViewPoint(prior.x, prior.y, view);
    if (mode === "scan") at = home;

    if (mode === "pursue" && cloaked) mode = "return";
    if (mode === "scan" && !cloaked) {
      const facing = facingAt(spot, elapsedSeconds, tempo);
      if (shipInCone(spot, facing, ship, view)) {
        mode = "pursue";
        aim = facing;
      }
    }

    if (mode === "pursue") {
      aim = facingToward(at, shipView, aim);
      const gapX = shipView.x - at.x;
      const gapY = shipView.y - at.y;
      const dist = Math.hypot(gapX, gapY);
      const hold = inRangeOf(spot);
      if (dist > hold) {
        const moved = stepAlongEye(at, aim, Math.min(step, dist - hold), shipView);
        const clamped = clampToLeash(home, moved, chaseBoundaryOf(spot));
        at = clamped.at;
        if (clamped.hit) mode = "return";
      }
    } else if (mode === "return") {
      aim = facingToward(at, home, aim);
      at = stepAlongEye(at, aim, step, home);
      if (Math.hypot(at.x - home.x, at.y - home.y) < 0.35) {
        at = home;
        mode = "scan";
      }
    }

    const world = fromViewPoint(at.x, at.y, view);
    return { id: spot.id, x: world.x, y: world.y, mode, aim };
  });
}

/** Poses for one paint. A cloaked ship never lights the cone. */
export function liveWatchers(
  spots: readonly WatcherSpot[],
  tempo: number | undefined,
  view: LevelView,
  elapsedSeconds: number,
  ship: { x: number; y: number },
  motion: readonly WatcherMotion[] = [],
  cloaked = false,
): LiveWatcher[] {
  const shipView = toViewPoint(ship.x, ship.y, view);
  return spots.map((spot) => {
    const run = motion.find((item) => item.id === spot.id);
    const x = run?.x ?? spot.x;
    const y = run?.y ?? spot.y;
    const at = toViewPoint(x, y, view);
    const home = toViewPoint(spot.x, spot.y, view);
    let facing = facingAt(spot, elapsedSeconds, tempo);
    if (run?.mode === "pursue") facing = facingToward(at, shipView, run.aim);
    else if (run?.mode === "return") facing = facingToward(at, home, run.aim);
    return {
      id: spot.id,
      x,
      y,
      facing,
      alert: !cloaked && shipInCone({ x, y }, facing, ship, view),
    };
  });
}

/**
 * True when the watcher body circle meets the ship hull circle. Both radii
 * are view units. Paint order does not matter: this is the logical overlap.
 */
export function watcherTouchesShip(
  watcher: { x: number; y: number },
  ship: { x: number; y: number },
  view: LevelView,
  hullRadius: number,
): boolean {
  const at = toViewPoint(watcher.x, watcher.y, view);
  const body = toViewPoint(ship.x, ship.y, view);
  const reach = WATCHER_R + Math.max(0, hullRadius);
  const dx = at.x - body.x;
  const dy = at.y - body.y;
  return dx * dx + dy * dy <= reach * reach;
}

export type WatcherShotPhase = "fly" | "dissolve" | "absorb";

/** A rectangle along a watcher's eye. `dissolve` is a miss. `absorb` hit the hull. */
export interface WatcherShot {
  id: string;
  watcherId: string;
  /** World position of the rectangle. */
  x: number;
  y: number;
  facing: WatcherFacing;
  phase: WatcherShotPhase;
  /** Seconds into dissolve or absorb. */
  age: number;
  /** View units already flown from the muzzle. */
  traveled: number;
  /** View units from the muzzle before a miss breaks apart. The hold radius. */
  range: number;
}

function shotHitsHull(
  from: { x: number; y: number },
  to: { x: number; y: number },
  ship: { x: number; y: number },
  hullRadius: number,
): boolean {
  const vx = to.x - from.x;
  const vy = to.y - from.y;
  const wx = ship.x - from.x;
  const wy = ship.y - from.y;
  const len2 = vx * vx + vy * vy;
  const t = len2 === 0 ? 0 : Math.max(0, Math.min(1, (wx * vx + wy * vy) / len2));
  const dx = from.x + vx * t - ship.x;
  const dy = from.y + vy * t - ship.y;
  const reach = Math.max(0, hullRadius) + SHOT_PAD;
  return dx * dx + dy * dy <= reach * reach;
}

/**
 * Advance shots and fire one rectangle per rhythm attack while a chase is
 * holding inside `inRange`. A miss breaks apart at that range. A hull touch
 * becomes an absorption and counts in `hits`. Shots already flying keep
 * going after the chase ends.
 */
export function stepWatcherShots(
  spots: readonly WatcherSpot[],
  motion: readonly WatcherMotion[],
  prev: readonly WatcherShot[],
  dt: number,
  tempo: number | undefined,
  view: LevelView,
  elapsedSeconds: number,
  prevElapsed: number,
  ship: { x: number; y: number },
  hullRadius: number,
): { shots: WatcherShot[]; hits: number } {
  const dtSafe = Math.max(0, dt);
  const shipView = toViewPoint(ship.x, ship.y, view);
  const next: WatcherShot[] = [];
  let hits = 0;

  for (const shot of prev) {
    if (shot.phase !== "fly") {
      const age = shot.age + dtSafe;
      if (age < WATCHER_SHOT_TAIL) next.push({ ...shot, age });
      continue;
    }
    const dir = FORWARD[shot.facing];
    const at = toViewPoint(shot.x, shot.y, view);
    const room = Math.max(0, shot.range - shot.traveled);
    const travel = Math.min(WATCHER_SHOT_SPEED * dtSafe, room);
    const moved = { x: at.x + dir.x * travel, y: at.y + dir.y * travel };
    const traveled = shot.traveled + travel;
    const world = fromViewPoint(moved.x, moved.y, view);
    if (shotHitsHull(at, moved, shipView, hullRadius)) {
      hits += 1;
      const atShip = fromViewPoint(shipView.x, shipView.y, view);
      next.push({
        ...shot,
        x: atShip.x,
        y: atShip.y,
        traveled,
        phase: "absorb",
        age: 0,
      });
    } else if (traveled >= shot.range - 1e-4) {
      next.push({
        ...shot,
        x: world.x,
        y: world.y,
        traveled: shot.range,
        phase: "dissolve",
        age: 0,
      });
    } else {
      next.push({ ...shot, x: world.x, y: world.y, traveled });
    }
  }

  for (const spot of spots) {
    const run = motion.find((item) => item.id === spot.id);
    if (!run || run.mode !== "pursue") continue;
    const at = toViewPoint(run.x, run.y, view);
    const dx = shipView.x - at.x;
    const dy = shipView.y - at.y;
    const hold = inRangeOf(spot);
    if (dx * dx + dy * dy > hold * hold) continue;
    const rhythm = rhythmOf(spot);
    const born = onsetsBetween(prevElapsed, elapsedSeconds, tempo, rhythm);
    if (born <= 0) continue;
    const dir = FORWARD[run.aim];
    const muzzle = WATCHER_R * 1.05;
    const from = { x: at.x + dir.x * muzzle, y: at.y + dir.y * muzzle };
    const world = fromViewPoint(from.x, from.y, view);
    const stamp = attackCount(elapsedSeconds, tempo, rhythm);
    for (let k = 0; k < born; k++) {
      const id = `${spot.id}#${stamp}#${k}`;
      if (shotHitsHull(from, from, shipView, hullRadius)) {
        hits += 1;
        const atShip = fromViewPoint(shipView.x, shipView.y, view);
        next.push({
          id,
          watcherId: spot.id,
          x: atShip.x,
          y: atShip.y,
          facing: run.aim,
          phase: "absorb",
          age: 0,
          traveled: 0,
          range: hold,
        });
      } else {
        next.push({
          id,
          watcherId: spot.id,
          x: world.x,
          y: world.y,
          facing: run.aim,
          phase: "fly",
          age: 0,
          traveled: 0,
          range: hold,
        });
      }
    }
  }

  return { shots: next, hits };
}

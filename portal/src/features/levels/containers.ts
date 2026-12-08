/**
 * Borealis containers: the drawn zones a level's Borealis are grouped by.
 *
 * Pure. Everything here works in logical space (+y up) and reads only level
 * data, so the editor, the playtest and the game all answer the same way:
 * - a gem belongs to a container when it sits inside one of its zones;
 * - zones that share an `id`, on any level of the route, are one quest;
 * - a quest's pitch sequence is every member gem, in route level order and
 *   then `borealis` array order;
 * - zones never overlap (a level that has overlapping zones is invalid), so
 *   a point is in at most one container.
 */
import type { IntervalChallenge } from "../notehead/modules/tonation";
import type { ContainerZone, LevelFile, PitchName, Pt, StoryZone } from "./types";

/** Seconds after a failed attempt before a container's Borealis come back. */
export const CONTAINER_REGEN_S = 19;

const EPS = 1e-6;

/** Even-odd test: is `p` inside the closed outline? */
export function pointInZone(p: Pt, points: readonly Pt[]): boolean {
  let inside = false;
  for (let i = 0, j = points.length - 1; i < points.length; j = i++) {
    const a = points[i]!;
    const b = points[j]!;
    if (a.y > p.y !== b.y > p.y && p.x < ((b.x - a.x) * (p.y - a.y)) / (b.y - a.y) + a.x) {
      inside = !inside;
    }
  }
  return inside;
}

function cross(a: Pt, b: Pt, c: Pt): number {
  return (b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x);
}

/** True when the two segments cross at a single interior point of both. */
function segmentsCross(a: Pt, b: Pt, c: Pt, d: Pt): boolean {
  const d1 = cross(c, d, a);
  const d2 = cross(c, d, b);
  const d3 = cross(a, b, c);
  const d4 = cross(a, b, d);
  return (
    ((d1 > EPS && d2 < -EPS) || (d1 < -EPS && d2 > EPS)) &&
    ((d3 > EPS && d4 < -EPS) || (d3 < -EPS && d4 > EPS))
  );
}

function distToSegment(p: Pt, a: Pt, b: Pt): number {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const len = dx * dx + dy * dy;
  const t = len === 0 ? 0 : Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / len));
  return Math.hypot(p.x - (a.x + dx * t), p.y - (a.y + dy * t));
}

/** Inside the outline and not on its border. */
function strictlyInside(p: Pt, points: readonly Pt[]): boolean {
  if (!pointInZone(p, points)) return false;
  for (let i = 0; i < points.length; i++) {
    if (distToSegment(p, points[i]!, points[(i + 1) % points.length]!) <= 1e-3) return false;
  }
  return true;
}

/** True when two edges of the outline that do not share a corner cross. */
export function outlineCrossesItself(points: readonly Pt[]): boolean {
  const n = points.length;
  for (let i = 0; i < n; i++) {
    for (let j = i + 1; j < n; j++) {
      // Neighbours share a corner and cannot properly cross.
      if (j === i + 1 || (i === 0 && j === n - 1)) continue;
      if (segmentsCross(points[i]!, points[(i + 1) % n]!, points[j]!, points[(j + 1) % n]!)) {
        return true;
      }
    }
  }
  return false;
}

function sameOutline(a: readonly Pt[], b: readonly Pt[]): boolean {
  if (a.length !== b.length) return false;
  return a.every((p) => b.some((q) => Math.abs(p.x - q.x) <= 1e-3 && Math.abs(p.y - q.y) <= 1e-3));
}

/** Corners and edge midpoints: enough samples to catch one outline inside another. */
function samples(points: readonly Pt[]): Pt[] {
  const out: Pt[] = [];
  for (let i = 0; i < points.length; i++) {
    const a = points[i]!;
    const b = points[(i + 1) % points.length]!;
    out.push(a, { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 });
  }
  return out;
}

/**
 * True when two zones share any area. Zones that only touch along a border or
 * at a corner do not overlap.
 */
export function zonesOverlap(a: readonly Pt[], b: readonly Pt[]): boolean {
  if (a.length < 3 || b.length < 3) return false;
  for (let i = 0; i < a.length; i++) {
    for (let j = 0; j < b.length; j++) {
      if (segmentsCross(a[i]!, a[(i + 1) % a.length]!, b[j]!, b[(j + 1) % b.length]!)) return true;
    }
  }
  if (samples(a).some((p) => strictlyInside(p, b))) return true;
  if (samples(b).some((p) => strictlyInside(p, a))) return true;
  return sameOutline(a, b);
}

/** The container zone a logical point is in, or null. */
export function zoneAt(
  level: Pick<LevelFile, "containers">,
  p: Pt,
): ContainerZone | null {
  for (const zone of level.containers ?? []) {
    if (pointInZone(p, zone.points)) return zone;
  }
  return null;
}

/** The story zone a logical point is in, or null. */
export function storyZoneAt(
  level: Pick<LevelFile, "zones">,
  p: Pt,
): StoryZone | null {
  for (const zone of level.zones ?? []) {
    if (pointInZone(p, zone.points)) return zone;
  }
  return null;
}

/** `storySeen` key for a story zone, so entering it plays once per run. */
export function zoneStoryKey(zoneId: string): string {
  return `zone:${zoneId}`;
}

/**
 * When a story zone's enter stories open.
 * `"enter"` is the moment the ship is inside the zone.
 * `"seat"` waits until the ship sits down inside it.
 */
export type ZoneEnterWhen = "enter" | "seat";

/**
 * The `storySeen` key to mark when a ship inside a story zone should play its
 * enter stories. Null when nothing should play. The default opens on entry.
 * `"seat"` waits for the ship to sit down, except a must-catch arrival already
 * inside the zone, which still opens in flight.
 */
export function pendingZoneEnter(opts: {
  zoneId: string | null;
  hasEvents: boolean;
  seen: readonly string[];
  /** Idle and resting on something. */
  seated: boolean;
  /** A must-catch arrival, still in flight, already inside the zone. */
  mustCatchFlight: boolean;
  /** Default `"enter"`. */
  when?: ZoneEnterWhen;
}): string | null {
  if (!opts.zoneId || !opts.hasEvents) return null;
  const waits = (opts.when ?? "enter") === "seat";
  if (waits && !opts.seated && !opts.mustCatchFlight) return null;
  const key = zoneStoryKey(opts.zoneId);
  if (opts.seen.includes(key)) return null;
  return key;
}

/** Keys of the zones in a level that share area with another zone. */
export function overlappingZoneKeys(level: Pick<LevelFile, "containers">): Set<string> {
  const zones = level.containers ?? [];
  const keys = new Set<string>();
  for (let a = 0; a < zones.length; a++) {
    for (let b = a + 1; b < zones.length; b++) {
      if (zonesOverlap(zones[a]!.points, zones[b]!.points)) {
        keys.add(zones[a]!.key);
        keys.add(zones[b]!.key);
      }
    }
  }
  return keys;
}

/** Keys of the story zones in a level that share area with another story zone. */
export function overlappingStoryKeys(level: Pick<LevelFile, "zones">): Set<string> {
  const zones = level.zones ?? [];
  const keys = new Set<string>();
  for (let a = 0; a < zones.length; a++) {
    for (let b = a + 1; b < zones.length; b++) {
      if (zonesOverlap(zones[a]!.points, zones[b]!.points)) {
        keys.add(zones[a]!.key);
        keys.add(zones[b]!.key);
      }
    }
  }
  return keys;
}

export interface QuestGem {
  levelId: string;
  gemId: string;
  pitch: PitchName;
}

/** One container id across the whole route. */
export interface ContainerQuest {
  id: string;
  /** HUD label: the first zone label in route order, else a zone name, else the id. */
  label: string;
  /** Tonation banked once. The first zone payout in route order, else 0. */
  payout: number;
  /** Required collect order. */
  pitches: PitchName[];
  /** Member gems, in the same order as `pitches`. */
  gems: QuestGem[];
  /** How many zones carry this id. */
  zones: number;
}

/**
 * Every container quest of a route, by container id. Levels are read in route
 * order, and gems within a level in `borealis` order.
 */
export function questsOf(levels: readonly LevelFile[]): Map<string, ContainerQuest> {
  const quests = new Map<string, ContainerQuest>();
  const labelled = new Set<string>();
  const paid = new Set<string>();
  const named = new Set<string>();
  for (const level of levels) {
    for (const zone of level.containers ?? []) {
      let quest = quests.get(zone.id);
      if (!quest) {
        quest = { id: zone.id, label: zone.id, payout: 0, pitches: [], gems: [], zones: 0 };
        quests.set(zone.id, quest);
      }
      quest.zones += 1;
      if (zone.label && !labelled.has(zone.id)) {
        quest.label = zone.label;
        labelled.add(zone.id);
      } else if (!labelled.has(zone.id) && !named.has(zone.id) && zone.name.trim()) {
        quest.label = zone.name.trim();
        named.add(zone.id);
      }
      if (zone.payout !== undefined && !paid.has(zone.id)) {
        quest.payout = zone.payout;
        paid.add(zone.id);
      }
    }
    for (const gem of level.borealis) {
      const zone = zoneAt(level, gem);
      if (!zone) continue;
      const quest = quests.get(zone.id)!;
      quest.pitches.push(gem.pitch);
      quest.gems.push({ levelId: level.id, gemId: gem.id, pitch: gem.pitch });
    }
  }
  return quests;
}

/** The quest as the interval it asks for. */
export function questChallenge(quest: ContainerQuest): IntervalChallenge {
  return { pitches: quest.pitches, label: quest.label, payout: quest.payout };
}

/** Stable key for a gem across the route. */
export function gemKey(levelId: string, gemId: string): string {
  return `${levelId}/${gemId}`;
}

/**
 * Pure level operations: create, edit helpers, validation, JSON round trip.
 * Nothing here touches React or the DOM.
 */
import {
  canonicalRhythm,
  DEFAULT_CHASE_BOUNDARY,
  DEFAULT_IN_RANGE,
  DEFAULT_TEMPO,
  MIN_TEMPO,
  isWatcherRhythm,
} from "../notehead/modules/watchers";
import { VOID_FLOWS } from "../notehead/modules/sim";
import { DEFAULT_SKY_ID, isLegacySkyId, isSkyBgId, SKY_BGS } from "../notehead/modules/sky-bgs";
import {
  DEFAULT_TERRAIN_STYLE_ID,
  isTerrainStyleId,
  TERRAIN_STYLES,
} from "../notehead/modules/terrain-styles";
import { outlineCrossesItself, zonesOverlap } from "./containers";
import { WATCHER_FACINGS } from "./types";
import type {
  BorealisSpot,
  ContainerZone,
  EnterPoint,
  ExitFacing,
  ExitOpening,
  BandSpot,
  Ledge,
  LevelFile,
  LevelView,
  PitchName,
  Pt,
  Selection,
  StoryZone,
  TerrainShape,
  WatcherFacing,
  WatcherSpot,
} from "./types";

const VIEWS: readonly LevelView[] = ["portrait", "landscape", "wide"];
const FACINGS: readonly ExitFacing[] = ["up", "right", "down"];
const KINDS = ["band", "step", "block", "void"] as const;
/** Pitches a Borealis can be assigned, low to high. Height means nothing. */
export const BOREALIS_PITCHES: readonly PitchName[] = [
  "A3",
  "B3",
  "C4",
  "D4",
  "E4",
  "F4",
  "G4",
  "A4",
  "B4",
  "C5",
  "D5",
  "E5",
];
/**
 * The game's `Ledge` requires a pitch and authored bands have none. Nothing in
 * the physics reads it, so every band carries this one fixed value.
 */
const BAND_PITCH: PitchName = "C4";

/** An authored band as the game's ledge. */
export function asLedge(band: BandSpot): Ledge {
  return { ...band, pitch: BAND_PITCH };
}

export const DEFAULT_BOREALIS_PITCH: PitchName = "C4";
/** Sanity bound; the logical world is 900×1600 with a little bleed. */
const LIMIT = 100_000;

export function createLevel(
  id = "level-1",
  view: LevelView = "portrait",
): LevelFile {
  return {
    version: 1,
    id,
    view,
    terrain: [],
    bands: [],
    borealis: [],
    enters: [],
    exits: [],
  };
}

export function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

export function roundPt(p: Pt): Pt {
  return { x: round2(p.x), y: round2(p.y) };
}

/** Next `prefix-N` id that no item in `items` uses. */
export function nextId(
  prefix: string,
  items: readonly { id: string }[],
): string {
  let max = 0;
  const lead = `${prefix}-`;
  for (const item of items) {
    if (!item.id.startsWith(lead)) continue;
    const n = Number(item.id.slice(lead.length));
    if (Number.isInteger(n) && n > max) max = n;
  }
  return `${lead}${max + 1}`;
}

/** Stable 32-bit seed from an id (FNV-1a). Same id, same rock marks. */
export function hashSeed(text: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return h >>> 0;
}

function mapById<T extends { id: string }>(
  items: readonly T[],
  id: string,
  fn: (item: T) => T,
): T[] {
  return items.map((item) => (item.id === id ? fn(item) : item));
}

// Terrain

export function addTerrain(level: LevelFile, shape: TerrainShape): LevelFile {
  return { ...level, terrain: [...level.terrain, shape] };
}

export function patchTerrain(
  level: LevelFile,
  id: string,
  patch: Partial<Omit<TerrainShape, "id">>,
): LevelFile {
  return {
    ...level,
    terrain: mapById(level.terrain, id, (s) => ({ ...s, ...patch })),
  };
}

export function removeTerrain(level: LevelFile, id: string): LevelFile {
  return { ...level, terrain: level.terrain.filter((s) => s.id !== id) };
}

/** Reverse the drawing direction. Rock sits to the right of travel, so this swaps sides. */
export function flipTerrain(level: LevelFile, id: string): LevelFile {
  return patchTerrain(level, id, {
    points: [...(terrainById(level, id)?.points ?? [])].reverse(),
  });
}

export function terrainById(
  level: LevelFile,
  id: string,
): TerrainShape | undefined {
  return level.terrain.find((s) => s.id === id);
}

/**
 * How far (logical px, +y up) each paste sits from the shape it was copied
 * from, so a duplicate never lands exactly on the original.
 */
export const TERRAIN_PASTE_NUDGE: Pt = { x: 40, y: 40 };

/** A copied terrain shape: geometry only. The paste mints a fresh id and seed. */
export interface TerrainClip {
  points: Pt[];
  closed: boolean;
}

export function terrainClipOf(shape: TerrainShape): TerrainClip {
  return {
    points: shape.points.map((p) => ({ x: p.x, y: p.y })),
    closed: shape.closed,
  };
}

/**
 * Add a copy of `clip`, nudged so it does not sit on the source. The returned
 * clip is that copy, so the next paste steps further along.
 */
export function pasteTerrain(
  level: LevelFile,
  clip: TerrainClip,
  nudge: Pt = TERRAIN_PASTE_NUDGE,
): { level: LevelFile; id: string; clip: TerrainClip } | null {
  if (clip.points.length < 2) return null;
  const id = nextId("terrain", level.terrain);
  const points = clip.points.map((p) => roundPt({ x: p.x + nudge.x, y: p.y + nudge.y }));
  const next = addTerrain(level, { id, points, closed: clip.closed, tickSeed: hashSeed(id) });
  return { level: next, id, clip: { points, closed: clip.closed } };
}

// Bands

export function addBand(level: LevelFile, band: BandSpot): LevelFile {
  return { ...level, bands: [...level.bands, band] };
}

export function patchBand(
  level: LevelFile,
  id: string,
  patch: Partial<Omit<BandSpot, "id">>,
): LevelFile {
  return {
    ...level,
    bands: mapById(level.bands, id, (b) => ({ ...b, ...patch })),
  };
}

export function removeBand(level: LevelFile, id: string): LevelFile {
  return { ...level, bands: level.bands.filter((b) => b.id !== id) };
}

export function bandById(level: LevelFile, id: string): BandSpot | undefined {
  return level.bands.find((b) => b.id === id);
}

// Borealis

export function addBorealis(level: LevelFile, spot: BorealisSpot): LevelFile {
  return { ...level, borealis: [...level.borealis, spot] };
}

export function patchBorealis(
  level: LevelFile,
  id: string,
  patch: Partial<Omit<BorealisSpot, "id">>,
): LevelFile {
  return {
    ...level,
    borealis: mapById(level.borealis, id, (g) => ({ ...g, ...patch })),
  };
}

export function removeBorealis(level: LevelFile, id: string): LevelFile {
  return { ...level, borealis: level.borealis.filter((g) => g.id !== id) };
}

export function borealisById(
  level: LevelFile,
  id: string,
): BorealisSpot | undefined {
  return level.borealis.find((g) => g.id === id);
}

/** Move a gem to `toIndex` in goal order. */
export function reorderBorealis(
  level: LevelFile,
  id: string,
  toIndex: number,
): LevelFile {
  const from = level.borealis.findIndex((g) => g.id === id);
  if (from < 0) return level;
  const to = Math.max(0, Math.min(level.borealis.length - 1, toIndex));
  if (to === from) return level;
  const next = [...level.borealis];
  const [gem] = next.splice(from, 1);
  next.splice(to, 0, gem!);
  return { ...level, borealis: next };
}

// Watchers

export function addWatcher(level: LevelFile, spot: WatcherSpot): LevelFile {
  return { ...level, watchers: [...(level.watchers ?? []), spot] };
}

export function patchWatcher(
  level: LevelFile,
  id: string,
  patch: Partial<Omit<WatcherSpot, "id">>,
): LevelFile {
  const list = level.watchers ?? [];
  if (!list.some((w) => w.id === id)) return level;
  return {
    ...level,
    watchers: mapById(list, id, (w) => ({ ...w, ...patch })),
  };
}

export function removeWatcher(level: LevelFile, id: string): LevelFile {
  const list = level.watchers ?? [];
  const next = list.filter((w) => w.id !== id);
  if (next.length === list.length) return level;
  return next.length > 0 ? { ...level, watchers: next } : { ...level, watchers: undefined };
}

export function watcherById(
  level: LevelFile,
  id: string,
): WatcherSpot | undefined {
  return level.watchers?.find((w) => w.id === id);
}

// Enter / exit

/** Id of the entrance a single-`enter` file carries. */
export const ORIGIN_ENTER_ID = "enter";

/**
 * The origin entrance: the pose Play uses, and the pose an exit uses when it
 * names no entrance. It is the first in `enters`.
 */
export function originOf(level: Pick<LevelFile, "enters">): EnterPoint | null {
  return level.enters[0] ?? null;
}

export function enterById(
  level: Pick<LevelFile, "enters">,
  id: string,
): EnterPoint | undefined {
  return level.enters.find((e) => e.id === id);
}

/** Next free entrance id: `enter` first, then `enter-2`, `enter-3`. */
export function nextEnterId(enters: readonly { id: string }[]): string {
  if (!enters.some((e) => e.id === ORIGIN_ENTER_ID)) return ORIGIN_ENTER_ID;
  let n = 2;
  while (enters.some((e) => e.id === `${ORIGIN_ENTER_ID}-${n}`)) n++;
  return `${ORIGIN_ENTER_ID}-${n}`;
}

/** What the canvas and the "Arrives at" list call an entrance. */
export function enterLabel(enter: Pick<EnterPoint, "id" | "name">): string {
  return enter.name?.trim() || enter.id;
}

/** An entrance pose. Without an id it takes the origin's. */
export type EnterPose = Omit<EnterPoint, "id"> & { id?: string };

/**
 * Set the origin entrance, keeping its id and name unless the pose brings its
 * own. Other entrances are left alone. Null removes every entrance.
 */
export function setEnter(level: LevelFile, enter: EnterPose | null): LevelFile {
  if (!enter) return { ...level, enters: [] };
  const [origin, ...rest] = level.enters;
  const name = enter.name ?? origin?.name;
  const next: EnterPoint = {
    id: enter.id ?? origin?.id ?? ORIGIN_ENTER_ID,
    ...(name ? { name } : {}),
    x: enter.x,
    y: enter.y,
    vx: enter.vx,
    vy: enter.vy,
    ...(enter.mustCatch ? { mustCatch: true } : {}),
  };
  return { ...level, enters: [next, ...rest] };
}

export function addEnter(level: LevelFile, enter: EnterPoint): LevelFile {
  return { ...level, enters: [...level.enters, enter] };
}

export function patchEnter(
  level: LevelFile,
  id: string,
  patch: Partial<Omit<EnterPoint, "id">>,
): LevelFile {
  return {
    ...level,
    enters: mapById(level.enters, id, (e) => {
      const { name, mustCatch, ...rest } = { ...e, ...patch };
      return {
        ...rest,
        ...(name?.trim() ? { name: name.trim() } : {}),
        ...(mustCatch ? { mustCatch: true } : {}),
      };
    }),
  };
}

/** Make an entrance the origin (first in the list). */
export function setOriginEnter(level: LevelFile, id: string): LevelFile {
  const at = level.enters.findIndex((e) => e.id === id);
  if (at <= 0) return level;
  const enters = [...level.enters];
  const [picked] = enters.splice(at, 1);
  return { ...level, enters: [picked!, ...enters] };
}

/**
 * Remove an entrance, but never the last one. This level's own exits that
 * arrived at it fall back to the origin.
 */
export function removeEnter(level: LevelFile, id: string): LevelFile {
  if (level.enters.length <= 1 || !level.enters.some((e) => e.id === id)) return level;
  return {
    ...level,
    enters: level.enters.filter((e) => e.id !== id),
    exits: level.exits.map((exit) => {
      if (exit.to !== level.id || exit.enter !== id) return exit;
      const { enter: _drop, ...rest } = exit;
      void _drop;
      return rest;
    }),
  };
}

export function addExit(level: LevelFile, exit: ExitOpening): LevelFile {
  return { ...level, exits: [...level.exits, exit] };
}

export function patchExit(
  level: LevelFile,
  id: string,
  patch: Partial<Omit<ExitOpening, "id">>,
): LevelFile {
  return {
    ...level,
    exits: mapById(level.exits, id, (e) => {
      const to = "to" in patch ? patch.to : e.to;
      const route = "route" in patch ? patch.route : e.route;
      // An arrival entrance belongs to one target level: a new target (or none) drops it.
      const retargeted = "to" in patch && patch.to !== e.to && !("enter" in patch);
      const enter = retargeted ? undefined : "enter" in patch ? patch.enter : e.enter;
      const { to: _to, enter: _enter, route: _route, ...rest } = { ...e, ...patch };
      return {
        ...rest,
        ...(to !== undefined ? { to } : {}),
        ...(to !== undefined && enter !== undefined ? { enter } : {}),
        ...(route !== undefined ? { route } : {}),
      };
    }),
  };
}

export function removeExit(level: LevelFile, id: string): LevelFile {
  return { ...level, exits: level.exits.filter((e) => e.id !== id) };
}

export function exitById(
  level: LevelFile,
  id: string,
): ExitOpening | undefined {
  return level.exits.find((e) => e.id === id);
}

// Borealis containers

/** Fewest points a container outline keeps. */
export const CONTAINER_MIN_POINTS = 3;

function withContainers(level: LevelFile, containers: ContainerZone[]): LevelFile {
  const { containers: _drop, ...rest } = level;
  void _drop;
  return containers.length > 0 ? { ...rest, containers } : rest;
}

export function containersOf(level: Pick<LevelFile, "containers">): readonly ContainerZone[] {
  return level.containers ?? [];
}

export function containerByKey(
  level: Pick<LevelFile, "containers">,
  key: string,
): ContainerZone | undefined {
  return level.containers?.find((c) => c.key === key);
}

/** Next `zone-N` key no container in the level uses. */
export function nextContainerKey(level: Pick<LevelFile, "containers">): string {
  return nextId(
    "zone",
    containersOf(level).map((c) => ({ id: c.key })),
  );
}

export function addContainer(level: LevelFile, zone: ContainerZone): LevelFile {
  return withContainers(level, [...containersOf(level), zone]);
}

export function patchContainer(
  level: LevelFile,
  key: string,
  patch: Partial<Omit<ContainerZone, "key">>,
): LevelFile {
  return withContainers(
    level,
    containersOf(level).map((c) => {
      if (c.key !== key) return c;
      const { label, payout, ...rest } = { ...c, ...patch };
      return {
        ...rest,
        ...(label?.trim() ? { label: label.trim() } : {}),
        ...(payout !== undefined && payout > 0 ? { payout } : {}),
      };
    }),
  );
}

export function removeContainer(level: LevelFile, key: string): LevelFile {
  if (!containerByKey(level, key)) return level;
  return withContainers(
    level,
    containersOf(level).filter((c) => c.key !== key),
  );
}

function withZones(level: LevelFile, zones: StoryZone[]): LevelFile {
  const { zones: _drop, ...rest } = level;
  void _drop;
  return zones.length > 0 ? { ...rest, zones } : rest;
}

export function zonesOf(level: Pick<LevelFile, "zones">): readonly StoryZone[] {
  return level.zones ?? [];
}

export function storyZoneByKey(
  level: Pick<LevelFile, "zones">,
  key: string,
): StoryZone | undefined {
  return level.zones?.find((z) => z.key === key);
}

/** Next `story-N` key no story zone in the level uses. */
export function nextStoryKey(level: Pick<LevelFile, "zones">): string {
  return nextId(
    "story",
    zonesOf(level).map((z) => ({ id: z.key })),
  );
}

export function addStoryZone(level: LevelFile, zone: StoryZone): LevelFile {
  return withZones(level, [...zonesOf(level), zone]);
}

export function patchStoryZone(
  level: LevelFile,
  key: string,
  patch: Partial<Omit<StoryZone, "key">>,
): LevelFile {
  return withZones(
    level,
    zonesOf(level).map((z) => {
      if (z.key !== key) return z;
      const next = { ...z, ...patch };
      return {
        key: z.key,
        id: next.id.trim(),
        name: next.name,
        points: next.points,
      };
    }),
  );
}

export function removeStoryZone(level: LevelFile, key: string): LevelFile {
  if (!storyZoneByKey(level, key)) return level;
  return withZones(
    level,
    zonesOf(level).filter((z) => z.key !== key),
  );
}

/** Fewest points a shape keeps. */
export function minPoints(shape: Pick<TerrainShape, "closed">): number {
  return shape.closed ? 3 : 2;
}

/**
 * Delete whatever the selection points at. A selected terrain vertex goes
 * alone while the shape stays valid; otherwise the whole item goes.
 */
export function removeSelection(
  level: LevelFile,
  selection: Selection,
): LevelFile {
  switch (selection.kind) {
    case "terrain": {
      const shape = terrainById(level, selection.id);
      if (!shape) return level;
      const { vertex } = selection;
      if (vertex !== undefined && shape.points.length > minPoints(shape)) {
        return patchTerrain(level, shape.id, {
          points: shape.points.filter((_, i) => i !== vertex),
        });
      }
      return removeTerrain(level, selection.id);
    }
    case "band":
      return removeBand(level, selection.id);
    case "borealis":
      return removeBorealis(level, selection.id);
    case "exit":
      return removeExit(level, selection.id);
    case "enter":
      return removeEnter(level, selection.id);
    case "container": {
      const zone = containerByKey(level, selection.id);
      if (!zone) return level;
      const { vertex } = selection;
      if (vertex !== undefined && zone.points.length > CONTAINER_MIN_POINTS) {
        return patchContainer(level, zone.key, {
          points: zone.points.filter((_, i) => i !== vertex),
        });
      }
      return removeContainer(level, selection.id);
    }
    case "zone": {
      const zone = storyZoneByKey(level, selection.id);
      if (!zone) return level;
      const { vertex } = selection;
      if (vertex !== undefined && zone.points.length > CONTAINER_MIN_POINTS) {
        return patchStoryZone(level, zone.key, {
          points: zone.points.filter((_, i) => i !== vertex),
        });
      }
      return removeStoryZone(level, selection.id);
    }
    case "watcher":
      return removeWatcher(level, selection.id);
  }
}

// Validation + JSON

function finite(n: unknown): n is number {
  return typeof n === "number" && Number.isFinite(n) && Math.abs(n) <= LIMIT;
}

function isObject(v: unknown): v is Record<string, unknown> {
  return typeof v === "object" && v !== null && !Array.isArray(v);
}

function checkPt(v: unknown): v is Pt {
  return isObject(v) && finite(v.x) && finite(v.y);
}

function checkIds(
  label: string,
  items: readonly unknown[],
  errors: string[],
): void {
  const seen = new Set<string>();
  items.forEach((item, i) => {
    if (!isObject(item)) return;
    if (typeof item.id !== "string" || item.id === "") {
      errors.push(`${label}[${i}]: id must be a non-empty string`);
      return;
    }
    if (seen.has(item.id)) errors.push(`${label}: duplicate id "${item.id}"`);
    seen.add(item.id);
  });
}

function checkEnter(label: string, en: unknown, errors: string[], shape: string): void {
  if (!isObject(en) || ![en.x, en.y, en.vx, en.vy].every(finite)) {
    errors.push(`${label} must be ${shape}`);
    return;
  }
  if (en.mustCatch !== undefined && typeof en.mustCatch !== "boolean") {
    errors.push(`${label}.mustCatch must be a boolean`);
  }
  if (en.name !== undefined && typeof en.name !== "string") {
    errors.push(`${label}.name must be a string`);
  }
}

/** What an error calls a container: its name, else its key. */
export interface ParseOptions {
  /** Read an editor autosave: container and story-zone layout problems are not errors. */
  draft?: boolean;
}

function zoneTitle(zone: Record<string, unknown>, index: number, list = "containers"): string {
  if (typeof zone.name === "string" && zone.name.trim() !== "") return `"${zone.name}"`;
  if (typeof zone.key === "string" && zone.key !== "") return `"${zone.key}"`;
  return `${list}[${index}]`;
}

function checkContainers(raw: unknown, errors: string[], layout: boolean): void {
  if (raw === undefined) return;
  if (!Array.isArray(raw)) return void errors.push("containers must be an array");
  const seen = new Set<string>();
  const outlines: { title: string; points: Pt[] }[] = [];
  raw.forEach((zone: unknown, i) => {
    if (!isObject(zone)) return void errors.push(`containers[${i}]: must be an object`);
    if (typeof zone.key !== "string" || zone.key === "") {
      errors.push(`containers[${i}]: key must be a non-empty string`);
    } else {
      if (seen.has(zone.key)) errors.push(`containers: duplicate key "${zone.key}"`);
      seen.add(zone.key);
    }
    if (typeof zone.id !== "string" || zone.id.trim() === "") {
      errors.push(`containers[${i}]: id must be a non-empty string`);
    }
    if (typeof zone.name !== "string") {
      errors.push(`containers[${i}]: name must be a string`);
    }
    if (zone.label !== undefined && typeof zone.label !== "string") {
      errors.push(`containers[${i}]: label must be a string`);
    }
    if (zone.payout !== undefined && (!finite(zone.payout) || zone.payout < 0)) {
      errors.push(`containers[${i}]: payout must be a number, 0 or more`);
    }
    if (!Array.isArray(zone.points) || !zone.points.every(checkPt)) {
      errors.push(`containers[${i}]: points must be {x,y} numbers`);
      return;
    }
    if (zone.points.length < CONTAINER_MIN_POINTS) {
      errors.push(`containers[${i}]: needs at least ${CONTAINER_MIN_POINTS} points`);
      return;
    }
    const title = zoneTitle(zone, i);
    const points = zone.points as Pt[];
    if (outlineCrossesItself(points)) {
      if (layout) errors.push(`container ${title}: the outline crosses itself`);
      return;
    }
    outlines.push({ title, points });
  });
  if (!layout) return;
  // A point is only ever in one container, so entering a zone is unambiguous.
  for (let a = 0; a < outlines.length; a++) {
    for (let b = a + 1; b < outlines.length; b++) {
      if (zonesOverlap(outlines[a]!.points, outlines[b]!.points)) {
        errors.push(
          `containers ${outlines[a]!.title} and ${outlines[b]!.title} overlap. Containers must not overlap.`,
        );
      }
    }
  }
}

function checkZones(raw: unknown, errors: string[], layout: boolean): void {
  if (raw === undefined) return;
  if (!Array.isArray(raw)) return void errors.push("zones must be an array");
  const seen = new Set<string>();
  const outlines: { title: string; points: Pt[] }[] = [];
  raw.forEach((zone: unknown, i) => {
    if (!isObject(zone)) return void errors.push(`zones[${i}]: must be an object`);
    if (typeof zone.key !== "string" || zone.key === "") {
      errors.push(`zones[${i}]: key must be a non-empty string`);
    } else {
      if (seen.has(zone.key)) errors.push(`zones: duplicate key "${zone.key}"`);
      seen.add(zone.key);
    }
    if (typeof zone.id !== "string" || zone.id.trim() === "") {
      errors.push(`zones[${i}]: id must be a non-empty string`);
    }
    if (typeof zone.name !== "string") {
      errors.push(`zones[${i}]: name must be a string`);
    }
    if (!Array.isArray(zone.points) || !zone.points.every(checkPt)) {
      errors.push(`zones[${i}]: points must be {x,y} numbers`);
      return;
    }
    if (zone.points.length < CONTAINER_MIN_POINTS) {
      errors.push(`zones[${i}]: needs at least ${CONTAINER_MIN_POINTS} points`);
      return;
    }
    const title = zoneTitle(zone, i, "zones");
    const points = zone.points as Pt[];
    if (outlineCrossesItself(points)) {
      if (layout) errors.push(`zone ${title}: the outline crosses itself`);
      return;
    }
    outlines.push({ title, points });
  });
  if (!layout) return;
  for (let a = 0; a < outlines.length; a++) {
    for (let b = a + 1; b < outlines.length; b++) {
      if (zonesOverlap(outlines[a]!.points, outlines[b]!.points)) {
        errors.push(
          `zones ${outlines[a]!.title} and ${outlines[b]!.title} overlap. Zones must not overlap.`,
        );
      }
    }
  }
}

/**
 * Human-readable problems with a candidate level. Empty means valid. Takes a
 * level as the editor holds it (`enters`) or as a file stores it (`enter`,
 * plus `enters` when there are several).
 *
 * `draft` checks the shape only and lets container and story-zone layout
 * problems through (overlapping outlines, an outline that crosses itself).
 * The editor can hold those while they are being fixed, so its autosave must
 * load them back.
 */
export function validateLevel(input: unknown, opts: ParseOptions = {}): string[] {
  const errors: string[] = [];
  if (!isObject(input)) return ["level must be an object"];
  const lv = input;

  if (lv.version !== 1) errors.push("version must be 1");
  if (typeof lv.id !== "string" || lv.id.trim() === "") {
    errors.push("id must be a non-empty string");
  }
  if (lv.hidden !== undefined && lv.hidden !== true) {
    errors.push("hidden must be true");
  }
  if (
    lv.author !== undefined &&
    lv.author !== "developer" &&
    lv.author !== "user"
  ) {
    errors.push('author must be "developer" or "user"');
  }
  if (!VIEWS.includes(lv.view as LevelView)) {
    errors.push('view must be "portrait", "landscape" or "wide"');
  }
  if (lv.sky !== undefined && (typeof lv.sky !== "string" || !isSkyBgId(lv.sky))) {
    errors.push(`sky must be one of ${SKY_BGS.map((bg) => bg.id).join(", ")}`);
  }
  if (
    lv.terrainStyle !== undefined &&
    (typeof lv.terrainStyle !== "string" || !isTerrainStyleId(lv.terrainStyle))
  ) {
    errors.push(`terrainStyle must be one of ${TERRAIN_STYLES.map((s) => s.id).join(", ")}`);
  }

  const arrays = ["terrain", "bands", "borealis", "exits"] as const;
  for (const key of arrays) {
    if (!Array.isArray(lv[key])) errors.push(`${key} must be an array`);
  }
  if (arrays.some((key) => !Array.isArray(lv[key]))) return errors;

  const terrain = lv.terrain as Record<string, unknown>[];
  checkIds("terrain", terrain, errors);
  terrain.forEach((s, i) => {
    if (!isObject(s)) return void errors.push(`terrain[${i}]: must be an object`);
    if (!Array.isArray(s.points) || !s.points.every(checkPt)) {
      errors.push(`terrain[${i}]: points must be {x,y} numbers`);
    } else {
      const need = s.closed === true ? 3 : 2;
      if (s.points.length < need) {
        errors.push(`terrain[${i}]: needs at least ${need} points`);
      }
    }
    if (typeof s.closed !== "boolean") {
      errors.push(`terrain[${i}]: closed must be a boolean`);
    }
    if (!Number.isInteger(s.tickSeed) || (s.tickSeed as number) < 0) {
      errors.push(`terrain[${i}]: tickSeed must be a non-negative integer`);
    }
  });

  const bands = lv.bands as Record<string, unknown>[];
  checkIds("bands", bands, errors);
  bands.forEach((b, i) => {
    if (!isObject(b)) return void errors.push(`bands[${i}]: must be an object`);
    const vertical = b.kind === "void" && (b.y0 !== undefined || b.y1 !== undefined);
    if (vertical) {
      if (!finite(b.x0) || !finite(b.y) || !finite(b.y0) || !finite(b.y1)) {
        errors.push(`bands[${i}]: a vertical void needs numeric x0, y, y0, and y1`);
      } else if (b.y0 === b.y1) {
        errors.push(`bands[${i}]: y0 and y1 must differ`);
      }
      if (b.slope !== undefined) {
        errors.push(`bands[${i}]: a vertical void has no slope`);
      }
    } else {
      if (!finite(b.x0) || !finite(b.x1) || !finite(b.y)) {
        errors.push(`bands[${i}]: x0, x1, y must be numbers`);
      } else if ((b.x0 as number) >= (b.x1 as number)) {
        errors.push(`bands[${i}]: x0 must be less than x1`);
      }
      if (b.y0 !== undefined || b.y1 !== undefined) {
        errors.push(`bands[${i}]: y0 and y1 are only for a vertical void`);
      }
      if (b.slope !== undefined && !finite(b.slope)) {
        errors.push(`bands[${i}]: slope must be a number`);
      }
    }
    if (!KINDS.includes(b.kind as (typeof KINDS)[number])) {
      errors.push(`bands[${i}]: kind must be band, step, block, or void`);
    }
    if (b.flow !== undefined && !(VOID_FLOWS as readonly unknown[]).includes(b.flow)) {
      errors.push(`bands[${i}]: flow must be down, up, right, or left`);
    } else if (b.flow !== undefined && b.kind !== "void") {
      errors.push(`bands[${i}]: flow is only for a void`);
    }
  });

  const gems = lv.borealis as Record<string, unknown>[];
  checkIds("borealis", gems, errors);
  gems.forEach((g, i) => {
    if (!isObject(g)) return void errors.push(`borealis[${i}]: must be an object`);
    if (!finite(g.x) || !finite(g.y)) {
      errors.push(`borealis[${i}]: x and y must be numbers`);
    }
    if (!BOREALIS_PITCHES.includes(g.pitch as PitchName)) {
      errors.push(
        `borealis[${i}]: pitch must be one of ${BOREALIS_PITCHES[0]} to ${BOREALIS_PITCHES[BOREALIS_PITCHES.length - 1]}`,
      );
    }
  });

  const exits = lv.exits as Record<string, unknown>[];
  checkIds("exits", exits, errors);
  exits.forEach((e, i) => {
    if (!isObject(e)) return void errors.push(`exits[${i}]: must be an object`);
    if (!FACINGS.includes(e.facing as ExitFacing)) {
      errors.push(`exits[${i}]: facing must be up, right, or down`);
    }
    if (![e.x0, e.x1, e.y0, e.y1].every(finite)) {
      errors.push(`exits[${i}]: x0, x1, y0, y1 must be numbers`);
    } else if ((e.x0 as number) > (e.x1 as number) || (e.y0 as number) > (e.y1 as number)) {
      errors.push(`exits[${i}]: x0/y0 must not exceed x1/y1`);
    }
    if (e.to !== undefined && (typeof e.to !== "string" || e.to.trim() === "")) {
      errors.push(`exits[${i}]: to must be a non-empty level id`);
    }
    if (e.route !== undefined && typeof e.route !== "string") {
      errors.push(`exits[${i}]: route must be a string`);
    }
    if (e.enter !== undefined && (typeof e.enter !== "string" || e.enter.trim() === "")) {
      errors.push(`exits[${i}]: enter must be a non-empty entrance id`);
    }
    if (e.loop !== undefined && (typeof e.loop !== "string" || e.loop.trim() === "")) {
      errors.push(`exits[${i}]: loop must be a non-empty entrance id`);
    }
  });

  if (lv.enters !== undefined) {
    if (!Array.isArray(lv.enters)) {
      errors.push("enters must be an array");
    } else {
      checkIds("enters", lv.enters, errors);
      lv.enters.forEach((en: unknown, i) =>
        checkEnter(`enters[${i}]`, en, errors, "{id,x,y,vx,vy}"),
      );
    }
    if (lv.enter !== undefined && lv.enter !== null) {
      checkEnter("enter", lv.enter, errors, "null or {x,y,vx,vy} numbers");
    }
  } else if (lv.enter !== null) {
    checkEnter("enter", lv.enter, errors, "null or {x,y,vx,vy} numbers");
  }
  if (isObject(lv.enter) && lv.enter.id !== undefined) {
    if (typeof lv.enter.id !== "string" || lv.enter.id === "") {
      errors.push("enter.id must be a non-empty string");
    }
  }

  checkContainers(lv.containers, errors, !opts.draft);
  checkZones(lv.zones, errors, !opts.draft);

  if (lv.tempo !== undefined && (!finite(lv.tempo) || lv.tempo < MIN_TEMPO)) {
    errors.push(`tempo must be at least ${MIN_TEMPO}`);
  }

  if (lv.watchers !== undefined) {
    if (!Array.isArray(lv.watchers)) {
      errors.push("watchers must be an array");
    } else {
      checkIds("watchers", lv.watchers, errors);
      lv.watchers.forEach((w: unknown, i: number) => {
        if (!isObject(w)) return void errors.push(`watchers[${i}]: must be an object`);
        if (!finite(w.x) || !finite(w.y)) {
          errors.push(`watchers[${i}]: x and y must be numbers`);
        }
        if (!(WATCHER_FACINGS as readonly unknown[]).includes(w.facing)) {
          errors.push(`watchers[${i}]: facing must be 0–7`);
        }
        if (w.positions !== undefined) {
          if (!Array.isArray(w.positions) || w.positions.length === 0) {
            errors.push(`watchers[${i}]: positions must be a non-empty array`);
          } else {
            const bad = w.positions.some(
              (p) => !(WATCHER_FACINGS as readonly unknown[]).includes(p),
            );
            if (bad) {
              errors.push(`watchers[${i}]: positions must be 0–7`);
            } else if (!(w.positions as WatcherFacing[]).includes(w.facing as WatcherFacing)) {
              errors.push(`watchers[${i}]: positions must include facing`);
            }
          }
        }
        if (w.rhythm !== undefined) {
          if (!Array.isArray(w.rhythm) || !isWatcherRhythm(w.rhythm)) {
            errors.push(
              `watchers[${i}]: rhythm slots must be sixteenth indices 0–3 or beat fractions`,
            );
          }
        }
        if (
          w.chaseBoundary !== undefined &&
          (!finite(w.chaseBoundary) || (w.chaseBoundary as number) <= 0)
        ) {
          errors.push(`watchers[${i}]: chaseBoundary must be a positive number`);
        }
        if (
          w.inRange !== undefined &&
          (!finite(w.inRange) || (w.inRange as number) <= 0)
        ) {
          errors.push(`watchers[${i}]: inRange must be a positive number`);
        }
      });
    }
  }

  return errors;
}

/** A level as its file stores it: the origin as `enter`, the rest in `enters`. */
export type LevelFileJson = Omit<LevelFile, "enters"> & {
  enter: (Omit<EnterPoint, "id"> & { id?: string }) | null;
  enters?: EnterPoint[];
};

/** A validated level in either shape: as the editor holds it, or as a file stores it. */
type LevelSource = Omit<LevelFile, "enters"> & {
  enter?: (Omit<EnterPoint, "id"> & { id?: string }) | null;
  enters?: EnterPoint[];
};

function cleanEnter(en: Omit<EnterPoint, "id"> & { id?: string }): EnterPoint {
  return {
    id: en.id ?? ORIGIN_ENTER_ID,
    ...(en.name?.trim() ? { name: en.name.trim() } : {}),
    x: en.x,
    y: en.y,
    vx: en.vx,
    vy: en.vy,
    ...(en.mustCatch ? { mustCatch: true } : {}),
  };
}

/**
 * Every entrance, origin first. A file with a lone `enter` becomes a one-item
 * list; with `enters` too, `enter` says which of them is the origin.
 */
function cleanEnters(lv: LevelSource): EnterPoint[] {
  const origin = lv.enter ? cleanEnter(lv.enter) : null;
  if (!lv.enters || lv.enters.length === 0) return origin ? [origin] : [];
  const list = lv.enters.map(cleanEnter);
  const at = origin ? list.findIndex((e) => e.id === origin.id) : -1;
  if (at > 0) list.unshift(...list.splice(at, 1));
  return list;
}

/** Copy only the known fields, so stray keys never leak into saved files. */
function clean(lv: LevelSource): LevelFile {
  return {
    version: 1,
    id: lv.id,
    view: lv.view,
    ...(lv.sky && lv.sky !== DEFAULT_SKY_ID && !isLegacySkyId(lv.sky) ? { sky: lv.sky } : {}),
    ...(lv.terrainStyle && lv.terrainStyle !== DEFAULT_TERRAIN_STYLE_ID
      ? { terrainStyle: lv.terrainStyle }
      : {}),
    terrain: lv.terrain.map((s) => ({
      id: s.id,
      points: s.points.map((p) => ({ x: p.x, y: p.y })),
      closed: s.closed,
      tickSeed: s.tickSeed,
    })),
    bands: lv.bands.map((b) => {
      if (b.kind === "void" && b.y0 !== undefined && b.y1 !== undefined) {
        const y0 = Math.min(b.y0, b.y1);
        const y1 = Math.max(b.y0, b.y1);
        return {
          id: b.id,
          x0: b.x0,
          x1: b.x0,
          y: b.y,
          y0,
          y1,
          kind: "void" as const,
          ...(b.flow ? { flow: b.flow } : {}),
        };
      }
      return {
        id: b.id,
        x0: b.x0,
        x1: b.x1,
        y: b.y,
        kind: b.kind,
        ...(b.slope !== undefined ? { slope: b.slope } : {}),
        ...(b.kind === "void" && b.flow ? { flow: b.flow } : {}),
      };
    }),
    borealis: lv.borealis.map((g) => ({
      id: g.id,
      x: g.x,
      y: g.y,
      pitch: g.pitch,
    })),
    enters: cleanEnters(lv),
    exits: lv.exits.map((e) => ({
      id: e.id,
      facing: e.facing,
      x0: e.x0,
      x1: e.x1,
      y0: e.y0,
      y1: e.y1,
      ...(e.to !== undefined ? { to: e.to } : {}),
      ...(e.route ? { route: e.route } : {}),
      ...(e.to !== undefined && e.enter !== undefined ? { enter: e.enter } : {}),
      ...(e.loop?.trim() ? { loop: e.loop.trim() } : {}),
    })),
    ...(lv.containers && lv.containers.length > 0
      ? {
          containers: lv.containers.map((c) => ({
            key: c.key,
            id: c.id.trim(),
            name: c.name,
            points: c.points.map((p) => ({ x: p.x, y: p.y })),
            ...(c.label?.trim() ? { label: c.label.trim() } : {}),
            ...(c.payout !== undefined && c.payout > 0 ? { payout: c.payout } : {}),
          })),
        }
      : {}),
    ...(lv.zones && lv.zones.length > 0
      ? {
          zones: lv.zones.map((z) => ({
            key: z.key,
            id: z.id.trim(),
            name: z.name,
            points: z.points.map((p) => ({ x: p.x, y: p.y })),
          })),
        }
      : {}),
    ...(lv.watchers && lv.watchers.length > 0
      ? {
          watchers: lv.watchers.map((w) => {
            const allEight =
              !w.positions ||
              (w.positions.length === 8 &&
                WATCHER_FACINGS.every((h) => w.positions!.includes(h)));
            const rhythm = canonicalRhythm(w.rhythm);
            return {
              id: w.id,
              x: w.x,
              y: w.y,
              facing: w.facing,
              ...(!allEight && w.positions
                ? {
                    positions: [...new Set(w.positions)].sort(
                      (a, b) => a - b,
                    ) as WatcherFacing[],
                  }
                : {}),
              ...(rhythm ? { rhythm } : {}),
              ...(w.chaseBoundary !== undefined &&
              w.chaseBoundary !== DEFAULT_CHASE_BOUNDARY
                ? { chaseBoundary: w.chaseBoundary }
                : {}),
              ...(w.inRange !== undefined && w.inRange !== DEFAULT_IN_RANGE
                ? { inRange: w.inRange }
                : {}),
            };
          }),
        }
      : {}),
    ...(lv.hidden ? { hidden: true } : {}),
    ...(lv.author === "user" ? { author: "user" as const } : {}),
    ...(lv.tempo && lv.tempo !== DEFAULT_TEMPO ? { tempo: lv.tempo } : {}),
  };
}

/**
 * The level as its file stores it. The origin entrance is written as `enter`
 * (with no id when it is the plain `enter`), so a one-entrance level reads the
 * way it always did; `enters` appears only when there is more than one.
 */
export function toFile(level: LevelFile): LevelFileJson {
  const { enters, exits, containers, ...head } = clean(level);
  const origin = enters[0] ?? null;
  let enter: LevelFileJson["enter"] = null;
  if (origin) {
    const { id, ...pose } = origin;
    enter = id === ORIGIN_ENTER_ID ? pose : { id, ...pose };
  }
  return {
    ...head,
    enter,
    ...(enters.length > 1 ? { enters } : {}),
    exits,
    ...(containers ? { containers } : {}),
  };
}

export type ParseResult =
  | { ok: true; level: LevelFile }
  | { ok: false; errors: string[] };

export function parseLevel(text: string, opts: ParseOptions = {}): ParseResult {
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    return { ok: false, errors: ["file is not valid JSON"] };
  }
  const errors = validateLevel(raw, opts);
  if (errors.length > 0) return { ok: false, errors };
  return { ok: true, level: clean(raw as LevelSource) };
}

export type ParseSetResult =
  | {
      ok: true;
      levels: LevelFile[];
      /** Route id, when the file is a route file. */
      routeId?: string;
      /** The level the route begins on, when the file names one. */
      origin?: string;
    }
  | { ok: false; errors: string[] };

/**
 * One level file, an array of levels, or a route file
 * (`{version, id, origin, levels}`). Every level must be valid.
 */
export function parseLevelSet(text: string, opts: ParseOptions = {}): ParseSetResult {
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    return { ok: false, errors: ["file is not valid JSON"] };
  }
  let items: unknown = raw;
  let routeId: string | undefined;
  let origin: string | undefined;
  if (isObject(raw) && Array.isArray(raw.levels)) {
    items = raw.levels;
    if (raw.id !== undefined && (typeof raw.id !== "string" || raw.id.trim() === "")) {
      return { ok: false, errors: ["route id must be a non-empty string"] };
    }
    if (raw.origin !== undefined && (typeof raw.origin !== "string" || raw.origin.trim() === "")) {
      return { ok: false, errors: ["origin must be a non-empty level id"] };
    }
    routeId = raw.id as string | undefined;
    origin = raw.origin as string | undefined;
  }
  if (!Array.isArray(items)) {
    const errors = validateLevel(items, opts);
    return errors.length > 0
      ? { ok: false, errors }
      : { ok: true, levels: [clean(items as LevelSource)] };
  }
  if (items.length === 0) return { ok: false, errors: ["the array has no levels"] };
  const errors = items.flatMap((item, i) =>
    validateLevel(item, opts).map((message) => `levels[${i}]: ${message}`),
  );
  if (errors.length > 0) return { ok: false, errors };
  const levels = (items as LevelSource[]).map(clean);
  if (origin !== undefined && !levels.some((l) => l.id === origin)) {
    return { ok: false, errors: [`origin "${origin}" is not a level in the route`] };
  }
  return {
    ok: true,
    levels,
    ...(routeId !== undefined ? { routeId } : {}),
    ...(origin !== undefined ? { origin } : {}),
  };
}

export interface RouteCheck {
  /** Problems that make a route unusable (duplicate ids). */
  errors: string[];
  /** Exits whose target level, or arrival entrance, is not in the route. */
  warnings: string[];
}

export function validateRoute(levels: readonly LevelFile[], origin?: string): RouteCheck {
  const errors: string[] = [];
  const warnings: string[] = [];
  const seen = new Set<string>();
  for (const level of levels) {
    if (seen.has(level.id)) errors.push(`duplicate level id "${level.id}"`);
    seen.add(level.id);
  }
  if (origin !== undefined && !seen.has(origin)) {
    errors.push(`origin "${origin}" is not a level in the route`);
  }
  for (const level of levels) {
    for (const exit of level.exits) {
      const loop = exit.loop?.trim() ?? "";
      if (loop && !level.enters.some((enter) => enter.id === loop)) {
        warnings.push(
          `${level.id} ${exit.id}: loops through entrance "${loop}", which this level does not have`,
        );
      }
      const routeId = exit.route?.trim() ?? "";
      if (routeId) {
        if (!exit.to?.trim()) {
          errors.push(
            `${level.id} ${exit.id}: external route "${routeId}" needs a level id`,
          );
        }
        continue;
      }
      if (exit.to === undefined) continue;
      if (!seen.has(exit.to)) {
        warnings.push(`${level.id} ${exit.id}: goes to "${exit.to}", which is not in the route`);
        continue;
      }
      if (exit.enter === undefined) continue;
      const target = levels.find((l) => l.id === exit.to);
      if (target && !target.enters.some((e) => e.id === exit.enter)) {
        warnings.push(
          `${level.id} ${exit.id}: arrives at entrance "${exit.enter}", which "${exit.to}" does not have`,
        );
      }
    }
  }
  return { errors, warnings };
}

/**
 * Everything that would make the game, or an import, refuse this route as a
 * file: a level that fails `validateLevel` (overlapping containers, say), a
 * route error, or a dangling door or arrival entrance. Empty means it loads.
 */
export function routeProblems(levels: readonly LevelFile[], origin?: string): string[] {
  const check = validateRoute(levels, origin);
  return [
    ...levels.flatMap((level) => validateLevel(level).map((message) => `${level.id}: ${message}`)),
    ...check.errors,
    ...check.warnings,
  ];
}

export function serializeLevel(level: LevelFile): string {
  return `${JSON.stringify(toFile(level), null, 2)}\n`;
}

function slugOf(id: string): string {
  return (
    id
      .trim()
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "") || "level"
  );
}

/** File name convention for `portal/src/features/notehead/levels/`. */
export function levelFileName(level: LevelFile): string {
  return `${slugOf(level.id)}.level.json`;
}

export type ImageFormat = "png" | "svg";

/** File name for a level's reference image: `<id>.png` or `<id>.svg`. */
export function imageFileName(level: LevelFile, format: ImageFormat): string {
  return `${slugOf(level.id)}.${format}`;
}

/** PNG pixels per view unit, so the longer side of the frame lands near `target` pixels. */
export function imageScale(size: { w: number; h: number }, target = 2400): number {
  return Math.max(1, Math.round(target / Math.max(size.w, size.h, 1)));
}

/**
 * A route name as the route file's `id`: letters, digits, `_` and `-`, with
 * whitespace turned into `-`. Empty means unnamed (null).
 */
export function cleanRouteName(raw: string): string | null {
  const name = raw.trim().replace(/\s+/g, "-").replace(/[^A-Za-z0-9_-]/g, "");
  return name === "" ? null : name;
}

/**
 * A route exports as one route file, named after the route (its name when it
 * has one, else its first level).
 */
export function routeFileName(levels: readonly LevelFile[], name?: string | null): string {
  return `${slugOf(name || (levels[0]?.id ?? "route"))}.route.json`;
}

/**
 * The text of a route file: `{version, id, origin, levels}` with the levels in
 * route order. The origin is the level the game starts the route on; it
 * defaults to the first level. `id` is the route's name; an unnamed route
 * falls back to its first level's id.
 */
export function serializeRoute(
  levels: readonly LevelFile[],
  origin?: string | null,
  id?: string,
): string {
  const first = levels[0]?.id ?? "route";
  const start = origin && levels.some((l) => l.id === origin) ? origin : first;
  const file = { version: 1, id: id ?? first, origin: start, levels: levels.map(toFile) };
  return `${JSON.stringify(file, null, 2)}\n`;
}

/**
 * Editor state, undo history, and a tiny external store.
 *
 * Tools never mutate the level. They dispatch actions. A drag streams `live`
 * edits and ends with `endEdit`, so each finished gesture is one undo step.
 */
import {
  DEFAULT_BOREALIS_PITCH,
  cleanRouteName,
  createLevel,
  nextId,
  originOf,
  pasteTerrain,
  round2,
  validateRoute,
  type TerrainClip,
} from "./model";
import { defaultLayers, editable } from "./geometry";
import { worldOfView } from "../notehead/modules/sim";
import { maxHp } from "../notehead/modules/health";
import { TONATION_CAP, clampTonation } from "../notehead/modules/tonation";
import { PLAY_GEM_ID, playBlocker } from "./playtest/runtime";
import type {
  EnterPoint,
  ExitFacing,
  ExitOpening,
  LayerId,
  LayerState,
  Layers,
  BandSpot,
  BorealisSpot,
  Ledge,
  LevelFile,
  LevelView,
  PitchName,
  Pt,
  Selection,
  TerrainShape,
} from "./types";

export type ToolId =
  | "select"
  | "terrain"
  | "band"
  | "borealis"
  | "zones"
  | "enter-exit"
  | "watcher";

/**
 * A terrain line or a container outline in progress (whichever tool is
 * active owns it). Lives outside the level until it is finished.
 */
export interface TerrainDraft {
  points: Pt[];
  /** Which outline tool owns the draft, so a zone corner never closes a container. */
  kind?: "container" | "zone";
}

/** Transient pointer gesture. Each kind is owned by the tool that starts it. */
export type Gesture =
  | { kind: "terrain-vertex"; id: string; index: number }
  | { kind: "terrain-move"; id: string; grab: Pt; origin: Pt[] }
  | { kind: "terrain-pencil"; points: Pt[] }
  | { kind: "terrain-erase"; samples: Pt[]; origin: TerrainShape[] }
  | { kind: "band-create"; id: string; anchor: Pt }
  | { kind: "band-end"; id: string; end: 0 | 1; slope: boolean; origin: BandSpot }
  | { kind: "band-move"; id: string; grab: Pt; origin: BandSpot }
  | { kind: "borealis-move"; id: string; reorder: boolean; origin: Pt }
  | { kind: "watcher-move"; id: string; origin: Pt }
  | { kind: "enter-aim"; id: string; anchor: Pt; keep: { vx: number; vy: number } }
  | { kind: "enter-move"; id: string; grab: Pt; origin: EnterPoint }
  | { kind: "container-vertex"; id: string; index: number }
  | { kind: "container-move"; id: string; grab: Pt; origin: Pt[] }
  | { kind: "story-vertex"; id: string; index: number }
  | { kind: "story-move"; id: string; grab: Pt; origin: Pt[] }
  | { kind: "exit-create"; id: string; facing: ExitFacing; anchor: number }
  | { kind: "exit-move"; id: string; grab: number; origin: ExitOpening };

export type TerrainMode = "points" | "pencil" | "erase";

export interface EditorOptions {
  /** Grid in view units. 0 is off. */
  grid: number;
  band: { kind: Ledge["kind"] };
  /**
   * Pitch the next placed Borealis gets, and whether the tool places gems or
   * draws containers. `sequence`, when set, places only those pitches in
   * order and turns container drawing off.
   */
  borealis: { pitch: PitchName; mode: "place" | "draw"; sequence?: readonly PitchName[] };
  /**
   * `simple` is the workshop tool: one entrance and one exit. A second click
   * does not add another.
   */
  enterExit: { mode: "enter" | "exit"; simple?: boolean };
  /** How the Terrain tool draws: click vertices, freehand stroke, or erase. */
  terrain: { mode: TerrainMode };
}

export function defaultOptions(): EditorOptions {
  return {
    grid: 4,
    band: { kind: "band" },
    borealis: { pitch: DEFAULT_BOREALIS_PITCH, mode: "place" },
    enterExit: { mode: "enter" },
    terrain: { mode: "points" },
  };
}

/** Hull the playtest starts with: the game's roomiest profile (Easy). */
export const HULL_MAX = maxHp("easy");
export { TONATION_CAP };

/**
 * Playtest controls that live outside the playtest view (toolbar, sidebar).
 * Session-only: reset on every Play, never written to the level file.
 */
export interface PlaySession {
  /** Press-to-warp is available in flight. */
  anachrometer: boolean;
  /** Display only: nothing in the flight costs hull. */
  hull: number;
  /**
   * Banked by collecting intervals, 0..TONATION_CAP, with the game's rules.
   * The toolbar field can still set the number directly.
   */
  tonation: number;
  /** The Borealis cursor owns the scene instead of aiming. */
  borealisTool: boolean;
  /** Pitch the Borealis cursor gives a new gem. */
  gemPitch: PitchName;
  /** Borealis added during play, on top of the level's own. */
  extraBorealis: BorealisSpot[];
  selectedGem: string | null;
}

export function defaultSession(): PlaySession {
  return {
    anachrometer: false,
    hull: HULL_MAX,
    tonation: 0,
    borealisTool: false,
    gemPitch: DEFAULT_BOREALIS_PITCH,
    extraBorealis: [],
    selectedGem: null,
  };
}

export type GemAction =
  | { op: "add"; x: number; y: number; pitch?: PitchName }
  | { op: "patch"; id: string; patch: Partial<Omit<BorealisSpot, "id">> }
  | { op: "remove"; id: string }
  | { op: "clear" };

export interface EditorState {
  /** The level on the canvas. Always the same object as `library[activeIndex]`. */
  level: LevelFile;
  /** Every level in the route, in order. */
  library: LevelFile[];
  activeIndex: number;
  /**
   * Id of the level the route begins on, even when it is not first in the
   * list. Shift+P plays from it. Null means the first level in the list.
   */
  originId: string | null;
  /**
   * The route's own name: the `id` and file name it exports under. Null is
   * unnamed (the export falls back to the first level's id).
   */
  routeName: string | null;
  past: LevelFile[];
  future: LevelFile[];
  /** Level before the current live gesture began. Null when idle. */
  base: LevelFile | null;
  tool: ToolId;
  selection: Selection | null;
  draft: TerrainDraft | null;
  gesture: Gesture | null;
  /** Pointer in logical space, for ghosts. */
  hover: Pt | null;
  layers: Layers;
  options: EditorOptions;
  /**
   * The terrain shape last copied. Survives switching levels, so a shape can
   * be pasted into another level of the route. Not part of undo.
   */
  terrainClip: TerrainClip | null;
  /**
   * The full editor refuses Play until the level has an exit. The workshop
   * clears by collecting Borealis, so it turns this off.
   */
  requireExit: boolean;
  /**
   * Play starts with the Anachrometer armed. The workshop needs the warp to
   * traverse; the full editor leaves it off until the player turns it on.
   */
  startWithAnachrometer: boolean;
  /** Playtest is running. The level is read-only until it stops. */
  playing: boolean;
  /** Library index of the level the running playtest began on. */
  playFrom: number;
  play: PlaySession;
}

export type Action =
  | { type: "edit"; level: LevelFile; live?: boolean }
  | { type: "endEdit" }
  | { type: "cancelEdit" }
  | { type: "undo" }
  | { type: "redo" }
  | { type: "load"; level: LevelFile }
  | { type: "loadRoute"; levels: LevelFile[]; origin?: string; name?: string }
  | { type: "selectLevel"; index: number }
  | { type: "moveLevel"; from: number; to: number }
  | { type: "addLevel" }
  | { type: "removeLevel"; index: number }
  | { type: "hideLevel"; index: number }
  | { type: "setOrigin"; id: string | null }
  | { type: "setRouteName"; name: string | null }
  | { type: "applyTerrain"; style: string | undefined }
  | { type: "setTool"; tool: ToolId }
  | { type: "select"; selection: Selection | null }
  | { type: "copyTerrain"; clip: TerrainClip }
  | { type: "pasteTerrain" }
  | { type: "draft"; draft: TerrainDraft | null }
  | { type: "gesture"; gesture: Gesture | null }
  | { type: "hover"; p: Pt | null }
  | { type: "layer"; layer: LayerId; patch: Partial<LayerState> }
  | { type: "options"; options: EditorOptions }
  | { type: "play"; on: boolean; from?: "origin" }
  | { type: "session"; patch: Partial<Omit<PlaySession, "extraBorealis">> }
  | ({ type: "gem" } & GemAction);

export const HISTORY_LIMIT = 200;

/**
 * Index in the library of the origin level: the one set, else the first.
 * A hidden origin is skipped; the route starts on the first level that can
 * be traveled to.
 */
export function originIndexOf(state: Pick<EditorState, "library" | "originId">): number {
  const origin = state.originId === null ? -1 : state.library.findIndex((l) => l.id === state.originId);
  const index = Math.max(0, origin);
  if (!state.library[index]?.hidden) return index;
  const open = state.library.findIndex((level) => !level.hidden);
  return open < 0 ? index : open;
}

export type ExitDirection = "up" | "right" | "down" | "left";

/**
 * Where an exit of the open level leads, for jumping there from the keyboard.
 * The direction must match an exit's facing; an exit with no usable target
 * says why. When several exits face the same way, the first usable one wins.
 */
export function exitDestination(
  state: Pick<EditorState, "level" | "library">,
  direction: ExitDirection,
): { index: number } | { error: string } {
  const facing = state.level.exits.filter((exit) => exit.facing === direction);
  if (facing.length === 0) return { error: `No ${direction} exit` };
  for (const exit of facing) {
    const hand = exit.route?.trim();
    if (hand && exit.to) return { error: `Leaves to ${hand} / ${exit.to}` };
    const index = state.library.findIndex((l) => l.id === exit.to);
    if (exit.to !== undefined && index >= 0 && !state.library[index]?.hidden) return { index };
  }
  const first = facing[0]!;
  const hidden = first.to !== undefined && state.library.some((level) => level.id === first.to && level.hidden);
  return {
    error:
      first.to === undefined
        ? `The ${direction} exit has no target level`
        : hidden
          ? `"${first.to}" is hidden.`
          : `The ${direction} exit leads to "${first.to}", which is not in the route`,
  };
}

export function createState(level: LevelFile = createLevel()): EditorState {
  return {
    level,
    library: [level],
    activeIndex: 0,
    originId: null,
    routeName: null,
    past: [],
    future: [],
    base: null,
    tool: "select",
    selection: null,
    terrainClip: null,
    draft: null,
    gesture: null,
    hover: null,
    layers: defaultLayers(),
    options: defaultOptions(),
    requireExit: true,
    startWithAnachrometer: false,
    playing: false,
    playFrom: 0,
    play: defaultSession(),
  };
}

function pushPast(past: LevelFile[], entry: LevelFile): LevelFile[] {
  const next = [...past, entry];
  return next.length > HISTORY_LIMIT ? next.slice(-HISTORY_LIMIT) : next;
}

/** Drop a selection whose item no longer exists. */
function pruneSelection(
  selection: Selection | null,
  level: LevelFile,
): Selection | null {
  if (!selection) return null;
  switch (selection.kind) {
    case "terrain": {
      const shape = level.terrain.find((s) => s.id === selection.id);
      if (!shape) return null;
      if (selection.vertex !== undefined && selection.vertex >= shape.points.length) {
        return { kind: "terrain", id: shape.id };
      }
      return selection;
    }
    case "band":
      return level.bands.some((b) => b.id === selection.id) ? selection : null;
    case "borealis":
      return level.borealis.some((g) => g.id === selection.id) ? selection : null;
    case "exit":
      return level.exits.some((e) => e.id === selection.id) ? selection : null;
    case "enter":
      return level.enters.some((e) => e.id === selection.id) ? selection : null;
    case "container": {
      const zone = level.containers?.find((c) => c.key === selection.id);
      if (!zone) return null;
      if (selection.vertex !== undefined && selection.vertex >= zone.points.length) {
        return { kind: "container", id: zone.key };
      }
      return selection;
    }
    case "zone": {
      const zone = level.zones?.find((z) => z.key === selection.id);
      if (!zone) return null;
      if (selection.vertex !== undefined && selection.vertex >= zone.points.length) {
        return { kind: "zone", id: zone.key };
      }
      return selection;
    }
    case "watcher":
      return level.watchers?.some((w) => w.id === selection.id) ? selection : null;
  }
}

function clampTo(n: number, max: number): number {
  return Math.max(0, Math.min(max, n));
}

function reduceGems(
  play: PlaySession,
  action: { type: "gem" } & GemAction,
  view: LevelView,
): PlaySession {
  const world = worldOfView(view);
  switch (action.op) {
    case "add": {
      const spot: BorealisSpot = {
        id: nextId(PLAY_GEM_ID, play.extraBorealis),
        x: round2(action.x),
        y: round2(action.y),
        pitch: action.pitch ?? play.gemPitch,
      };
      return { ...play, extraBorealis: [...play.extraBorealis, spot], selectedGem: spot.id };
    }
    case "patch":
      return {
        ...play,
        extraBorealis: play.extraBorealis.map((gem) =>
          gem.id === action.id
            ? {
                ...gem,
                ...action.patch,
                x: clampTo(action.patch.x ?? gem.x, world.w),
                y: clampTo(action.patch.y ?? gem.y, world.h),
              }
            : gem,
        ),
      };
    case "remove":
      return {
        ...play,
        extraBorealis: play.extraBorealis.filter((gem) => gem.id !== action.id),
        selectedGem: play.selectedGem === action.id ? null : play.selectedGem,
      };
    case "clear":
      return { ...play, extraBorealis: [], selectedGem: null };
  }
}

/** The editing context a different level starts from: no history, no selection. */
function openLevel(
  state: EditorState,
  library: LevelFile[],
  activeIndex: number,
): EditorState {
  return {
    ...state,
    level: library[activeIndex]!,
    library,
    activeIndex,
    past: [],
    future: [],
    base: null,
    selection: null,
    draft: null,
    gesture: null,
    hover: null,
    playing: false,
    play: defaultSession(),
  };
}

/** Point every exit that led to `from` at `to` instead. */
export function retarget(level: LevelFile, from: string, to: string): LevelFile {
  if (!level.exits.some((exit) => exit.to === from)) return level;
  return {
    ...level,
    exits: level.exits.map((exit) => (exit.to === from ? { ...exit, to } : exit)),
  };
}

/**
 * Keep the library in step with the level on the canvas. Runs after every
 * action, so edit, undo and redo all land in the route. A renamed level drags
 * the exits that pointed at it along (and undo drags them back).
 */
function syncLibrary(prev: EditorState, next: EditorState): EditorState {
  if (
    next.level === prev.level ||
    next.library !== prev.library ||
    next.activeIndex !== prev.activeIndex
  ) {
    return next;
  }
  const renamed = prev.level.id !== next.level.id;
  const originId =
    renamed && next.originId === prev.level.id ? next.level.id : next.originId;
  const level = renamed ? retarget(next.level, prev.level.id, next.level.id) : next.level;
  const library = next.library.map((entry, i) => {
    if (i === next.activeIndex) return level;
    return renamed ? retarget(entry, prev.level.id, next.level.id) : entry;
  });
  return { ...next, level, library, originId };
}

export function reduce(state: EditorState, action: Action): EditorState {
  const next = reduceEditor(state, action);
  return next === state ? state : syncLibrary(state, next);
}

function reduceEditor(state: EditorState, action: Action): EditorState {
  // The level is read-only while a playtest runs. Only stopping, loading and
  // the play-session controls get through.
  if (
    state.playing &&
    action.type !== "play" &&
    action.type !== "load" &&
    action.type !== "loadRoute" &&
    action.type !== "session" &&
    action.type !== "gem"
  ) {
    return state;
  }
  switch (action.type) {
    case "edit": {
      if (action.live) {
        return {
          ...state,
          level: action.level,
          base: state.base ?? state.level,
        };
      }
      const before = state.base ?? state.level;
      if (action.level === before) return { ...state, base: null };
      return {
        ...state,
        level: action.level,
        past: pushPast(state.past, before),
        future: [],
        base: null,
        selection: pruneSelection(state.selection, action.level),
      };
    }
    case "endEdit": {
      if (!state.base) return state;
      if (state.base === state.level) return { ...state, base: null };
      return {
        ...state,
        past: pushPast(state.past, state.base),
        future: [],
        base: null,
        selection: pruneSelection(state.selection, state.level),
      };
    }
    case "cancelEdit": {
      if (!state.base) return state;
      return {
        ...state,
        level: state.base,
        base: null,
        selection: pruneSelection(state.selection, state.base),
      };
    }
    case "undo": {
      if (state.base) {
        return {
          ...state,
          level: state.base,
          base: null,
          gesture: null,
          selection: pruneSelection(state.selection, state.base),
        };
      }
      const previous = state.past[state.past.length - 1];
      if (!previous) return state;
      return {
        ...state,
        level: previous,
        past: state.past.slice(0, -1),
        future: [state.level, ...state.future],
        gesture: null,
        selection: pruneSelection(state.selection, previous),
      };
    }
    case "redo": {
      const next = state.future[0];
      if (!next || state.base) return state;
      return {
        ...state,
        level: next,
        past: pushPast(state.past, state.level),
        future: state.future.slice(1),
        gesture: null,
        selection: pruneSelection(state.selection, next),
      };
    }
    case "load":
      return { ...openLevel(state, [action.level], 0), originId: null, routeName: null };
    case "loadRoute": {
      if (action.levels.length === 0) return state;
      if (validateRoute(action.levels, action.origin).errors.length > 0) return state;
      return {
        ...openLevel(state, action.levels, 0),
        originId: action.origin ?? null,
        routeName: cleanRouteName(action.name ?? ""),
      };
    }
    case "selectLevel": {
      if (state.base || state.gesture) return state;
      if (action.index === state.activeIndex) return state;
      if (action.index < 0 || action.index >= state.library.length) return state;
      return openLevel(state, state.library, action.index);
    }
    case "moveLevel": {
      const { from, to } = action;
      const last = state.library.length - 1;
      if (from === to || from < 0 || to < 0 || from > last || to > last) return state;
      const active = state.library[state.activeIndex]!;
      const library = [...state.library];
      const [moved] = library.splice(from, 1);
      library.splice(to, 0, moved!);
      return { ...state, library, activeIndex: library.indexOf(active) };
    }
    case "addLevel": {
      if (state.base || state.gesture) return state;
      const fresh = createLevel(nextId("level", state.library), state.level.view);
      return openLevel(state, [...state.library, fresh], state.library.length);
    }
    case "hideLevel": {
      const current = state.library[action.index];
      if (!current) return state;
      const { hidden: _hidden, ...shown } = current;
      const nextLevel = current.hidden ? shown : { ...current, hidden: true };
      const library = state.library.map((entry, i) => (i === action.index ? nextLevel : entry));
      if (action.index !== state.activeIndex) return { ...state, library };
      return { ...state, library, level: nextLevel };
    }
    case "removeLevel": {
      const { index } = action;
      if (state.library.length <= 1 || index < 0 || index >= state.library.length) return state;
      if ((state.base || state.gesture) && index === state.activeIndex) return state;
      const library = state.library.filter((_, i) => i !== index);
      const originId = state.originId === state.library[index]!.id ? null : state.originId;
      if (index === state.activeIndex) {
        return { ...openLevel(state, library, Math.min(index, library.length - 1)), originId };
      }
      const activeIndex = index < state.activeIndex ? state.activeIndex - 1 : state.activeIndex;
      return { ...state, library, activeIndex, originId };
    }
    case "setOrigin": {
      if (action.id !== null && !state.library.some((l) => l.id === action.id)) return state;
      if (action.id === state.originId) return state;
      return { ...state, originId: action.id };
    }
    case "setRouteName": {
      const routeName = cleanRouteName(action.name ?? "");
      return routeName === state.routeName ? state : { ...state, routeName };
    }
    case "applyTerrain": {
      const style = action.style;
      const stamp = (level: LevelFile) =>
        level.terrainStyle === style ? level : { ...level, terrainStyle: style };
      const library = state.library.map(stamp);
      const past = state.past.map(stamp);
      const future = state.future.map(stamp);
      const base = state.base ? stamp(state.base) : state.base;
      if (
        library.every((level, index) => level === state.library[index]) &&
        past.every((level, index) => level === state.past[index]) &&
        future.every((level, index) => level === state.future[index]) &&
        base === state.base
      ) {
        return state;
      }
      return { ...state, library, level: library[state.activeIndex]!, past, future, base };
    }
    case "setTool":
      return { ...state, tool: action.tool };
    case "select":
      return { ...state, selection: action.selection };
    case "copyTerrain":
      return { ...state, terrainClip: action.clip };
    case "pasteTerrain": {
      if (!state.terrainClip || state.base || state.gesture) return state;
      if (!editable(state.layers, "terrain")) return state;
      const pasted = pasteTerrain(state.level, state.terrainClip);
      if (!pasted) return state;
      return {
        ...state,
        level: pasted.level,
        terrainClip: pasted.clip,
        past: pushPast(state.past, state.level),
        future: [],
        base: null,
        selection: { kind: "terrain", id: pasted.id },
      };
    }
    case "draft":
      return { ...state, draft: action.draft };
    case "gesture":
      return { ...state, gesture: action.gesture };
    case "hover":
      return { ...state, hover: action.p };
    case "layer":
      return {
        ...state,
        layers: {
          ...state.layers,
          [action.layer]: { ...state.layers[action.layer], ...action.patch },
        },
      };
    case "options":
      return { ...state, options: action.options };
    case "play": {
      if (action.on === state.playing) return state;
      if (!action.on) return { ...state, playing: false, play: defaultSession() };
      // Only a settled, playable level can run.
      const from = action.from === "origin" ? originIndexOf(state) : state.activeIndex;
      if (
        state.base ||
        state.gesture ||
        playBlocker(state.library[from]!, { requireExit: state.requireExit })
      ) {
        return state;
      }
      // A level whose Enter point must be caught is unplayable without the warp.
      const play = defaultSession();
      if (state.startWithAnachrometer || originOf(state.library[from]!)?.mustCatch) {
        play.anachrometer = true;
      }
      return { ...state, playing: true, playFrom: from, hover: null, play };
    }
    case "session": {
      if (!state.playing) return state;
      const merged = { ...state.play, ...action.patch };
      return {
        ...state,
        play: {
          ...merged,
          hull: Math.max(0, Math.min(HULL_MAX, Math.round(merged.hull))),
          tonation: clampTonation(merged.tonation),
        },
      };
    }
    case "gem": {
      if (!state.playing) return state;
      return { ...state, play: reduceGems(state.play, action, state.level.view) };
    }
  }
}

export interface EditorStore {
  getState(): EditorState;
  dispatch(action: Action): void;
  subscribe(listener: () => void): () => void;
}

export function createEditorStore(
  level: LevelFile = createLevel(),
  patch?: Partial<EditorState>,
): EditorStore {
  let state: EditorState = { ...createState(level), ...patch };
  const listeners = new Set<() => void>();
  return {
    getState: () => state,
    dispatch(action) {
      const next = reduce(state, action);
      if (next === state) return;
      state = next;
      listeners.forEach((listener) => listener());
    },
    subscribe(listener) {
      listeners.add(listener);
      return () => void listeners.delete(listener);
    },
  };
}

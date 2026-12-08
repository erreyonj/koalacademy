/**
 * Level file: everything the editor authors, in the game's own coordinate
 * space. Logical space is portrait 900×1600, origin bottom-left, +y up (see
 * `notehead/modules/sim.ts`). Nothing here is an image or an asset.
 */
import type { Ledge, PitchName } from "../notehead/modules/sim";

export type { Ledge, PitchName };

/** A point in logical space (+y up). */
export interface Pt {
  x: number;
  y: number;
}

/** Portrait mirrors launch / stairs / notch (200×360); landscape mirrors zig (554×308). */
export type LevelView = "portrait" | "landscape" | "wide";

/** One rock mass. Open lines are closed off-frame by the adapter. */
export interface TerrainShape {
  id: string;
  points: Pt[];
  /** True when the player closed the ring themselves. */
  closed: boolean;
  /** Seed for the rock score marks, so a level renders identically every load. */
  tickSeed: number;
}

/**
 * A landable surface the player authors. It has no pitch: how high a band sits
 * means nothing, and the game's own `Ledge` pitch is filled in by the adapter.
 */
export type BandSpot = Omit<Ledge, "pitch">;

export interface BorealisSpot {
  id: string;
  x: number;
  y: number;
  pitch: PitchName;
}

/**
 * A Borealis container: a drawn zone the interval HUD and Tonation credit
 * follow. A gem belongs to a container when it sits inside one of its zones.
 * Zones that share an `id`, in this level or any other level of the route,
 * are one quest: its pitch sequence is every member gem, in route level
 * order and then `borealis` array order. Zones never overlap.
 */
export interface ContainerZone {
  /** Unique within the level. What the editor selects. */
  key: string;
  /** The quest this zone belongs to. Shared ids make one quest. */
  id: string;
  /** Editor name, shown on the canvas. */
  name: string;
  /** Closed outline in logical space, at least three points. */
  points: Pt[];
  /** HUD label ("Arpeggio", "Contour"). Absent falls back to the name. */
  label?: string;
  /** Tonation banked once when the quest is completed in order. Absent means none. */
  payout?: number;
}

/**
 * A story zone: a drawn area whose `id` names the enter stories in the route's
 * events table (`zoneEnter`). No label or payout — those belong to Borealis
 * containers. Zones of this kind never overlap each other. They may overlap a
 * Borealis container, which answers a different question.
 */
export interface StoryZone {
  /** Unique within the level. What the editor selects. */
  key: string;
  /** The id the events table keys `zoneEnter` by. */
  id: string;
  /** Editor name, shown on the canvas. */
  name: string;
  /** Closed outline in logical space, at least three points. */
  points: Pt[];
}

/**
 * Ship entry: position plus launch velocity (logical px / s). A level can
 * hold several; the first in `LevelFile.enters` is the origin.
 */
export interface EnterPoint {
  /** Unique within the level. An exit names it to arrive here. */
  id: string;
  /** Editor name, shown in the exit's "Arrives at" list. */
  name?: string;
  x: number;
  y: number;
  vx: number;
  vy: number;
  /**
   * The ship leaves an exit (or loops back through a portal) before it lands,
   * so the player must catch it with an Anachrometer warp to play the level.
   * Absent means false.
   */
  mustCatch?: boolean;
}

export type ExitFacing = "up" | "right" | "down";

/**
 * A gap in the sealed frame. Mirrors the game's `FrameOpening`: up / down use
 * `x0..x1`, right uses `y0..y1`. The unused axis holds the frame edge.
 */
export interface ExitOpening {
  id: string;
  facing: ExitFacing;
  x0: number;
  x1: number;
  y0: number;
  y1: number;
  /**
   * Id of the level this exit leads to when levels are played as a route.
   * Absent means a dead end: leaving here clears (or resets) the level alone.
   */
  to?: string;
  /**
   * Id of the entrance, in the level `to` names, where the ship arrives.
   * Absent means the default arrival (that level's origin entrance going
   * forward, its matching door going back).
   */
  enter?: string;
}

export interface LevelFile {
  version: 1;
  id: string;
  view: LevelView;
  /**
   * Sky catalog id (`notehead/modules/sky-bgs`). Absent means the default.
   * A path never goes in the file: the catalog owns the asset.
   */
  sky?: string;
  /**
   * Terrain style id (`notehead/modules/terrain-styles`). Absent means ink.
   * Styles are drawn as vector art, so the file never names an image.
   */
  terrainStyle?: string;
  terrain: TerrainShape[];
  /** Landable surfaces (`kind`: band | step | block). Never inferred from terrain. */
  bands: BandSpot[];
  /** Array order is goal order. */
  borealis: BorealisSpot[];
  /**
   * Every entrance. The first is the origin: the pose Play uses, and the pose
   * an exit uses when it names no entrance. In the file the origin is also
   * written as `enter`, so a one-entrance level reads the way it always did.
   */
  enters: EnterPoint[];
  exits: ExitOpening[];
  /** Borealis containers. Absent when the level has none. */
  containers?: ContainerZone[];
  /** Story zones. Absent when the level has none. */
  zones?: StoryZone[];
}

/** Item kinds a selection can point at. */
export type ItemKind = "terrain" | "band" | "borealis" | "enter" | "exit" | "container" | "zone";

export interface Selection {
  kind: ItemKind;
  /** Item id. A container uses its zone `key`. */
  id: string;
  /** Selected terrain or container vertex, when one is picked. */
  vertex?: number;
}

/** Layers map one-to-one onto tools (Enter/Exit share one layer). */
export type LayerId = "terrain" | "band" | "borealis" | "zones" | "enterExit";

export interface LayerState {
  visible: boolean;
  locked: boolean;
}

export type Layers = Record<LayerId, LayerState>;

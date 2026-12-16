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
 * Eight-way heading for a Watcher: 0 N, 1 NE, 2 E, 3 SE, 4 S, 5 SW, 6 W, 7 NW.
 * The mark rotates by `facing * 45` degrees.
 */
export type WatcherFacing = 0 | 1 | 2 | 3 | 4 | 5 | 6 | 7;

export const WATCHER_FACINGS: readonly WatcherFacing[] = [0, 1, 2, 3, 4, 5, 6, 7];

/** Labels for the eight headings, in facing order. */
export const WATCHER_FACING_LABELS: readonly string[] = [
  "N",
  "NE",
  "E",
  "SE",
  "S",
  "SW",
  "W",
  "NW",
];

/**
 * Attack onset inside one beat. Integers 0–3 are sixteenth indices
 * (0 = downbeat). Any other value is a fraction of the beat in [0, 1),
 * so a triplet can land at 1/3. Absent rhythm means `[0]` — a quarter note.
 */
export type WatcherRhythmSlot = number;

/** A stationary Watcher sentry. Vision cone faces `facing`. */
export interface WatcherSpot {
  id: string;
  x: number;
  y: number;
  /** Authored start heading. Play steps from here on each attack. */
  facing: WatcherFacing;
  /**
   * Enabled headings. Absent means all eight. A stored list must include
   * `facing`. Play walks clockwise from `facing` through this set.
   */
  positions?: readonly WatcherFacing[];
  /**
   * Attack onsets in one beat. Integers 0–3 are sixteenth indices; other
   * values are fractions of the beat. Absent means `[0]`. After the beat,
   * the watcher holds for one beat, then repeats.
   */
  rhythm?: readonly WatcherRhythmSlot[];
  /**
   * Leash radius in view units around the origin. Absent means the default
   * (see `DEFAULT_CHASE_BOUNDARY`). Leaving it ends a chase and resyncs.
   */
  chaseBoundary?: number;
  /**
   * Hold radius in view units. Absent means the default (see
   * `DEFAULT_IN_RANGE`). A chase stops here and fires instead of walking
   * onto the ship. The leash still ends a chase that cannot close.
   */
  inRange?: number;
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
   * When `route` is set, this is a level in that other route.
   */
  to?: string;
  /**
   * Another route's id. When set, `to` is a level in that route, and the game
   * loads it at that level's entrance. There is no door back.
   */
  route?: string;
  /**
   * Id of the entrance, in the level `to` names, where the ship arrives.
   * Absent means that level's start entrance (the first one), including when
   * `route` loads another route. A same-route exit with no entrance still
   * uses the forward/back default.
   */
  enter?: string;
  /**
   * Entrance on this same level. Until the tutorial is finished, the ship
   * comes back in through it instead of leaving. After that, `route` / `to`
   * apply.
   */
  loop?: string;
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
  /** Watcher sentries. Absent when the level has none. */
  watchers?: WatcherSpot[];
  /**
   * Area tempo in beats per minute. Watchers turn on this clock.
   * Absent means 115, which is also the slowest tempo.
   */
  tempo?: number;
  /**
   * Stays in the route file, but nothing can travel to it: doors that name it
   * are sealed, and the route will not start here.
   */
  hidden?: boolean;
  /**
   * Who built the level. Absent means the developers. User levels (Advanced
   * Tools, later) are the ones that show a level-complete card.
   */
  author?: "developer" | "user";
}

/** Item kinds a selection can point at. */
export type ItemKind =
  | "terrain"
  | "band"
  | "borealis"
  | "enter"
  | "exit"
  | "container"
  | "zone"
  | "watcher";

export interface Selection {
  kind: ItemKind;
  /** Item id. A container uses its zone `key`. */
  id: string;
  /** Selected terrain or container vertex, when one is picked. */
  vertex?: number;
}

/** Layers map one-to-one onto tools (Enter/Exit share one layer). Enemies is placeables. */
export type LayerId = "terrain" | "band" | "borealis" | "zones" | "enterExit" | "enemies";

export interface LayerState {
  visible: boolean;
  locked: boolean;
}

export type Layers = Record<LayerId, LayerState>;

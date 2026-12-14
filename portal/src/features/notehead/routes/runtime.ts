/**
 * Route play for the game: where a ship that leaves a level lands next.
 *
 * Pure. It carries the semantics of the editor's `playtest/route.ts` into the
 * game:
 * - an exit with a `to` target is always open (never Borealis-locked);
 * - an exit that names an entrance (`exit.enter`) arrives at that entrance of
 *   the target, with the entrance's own launch velocity;
 * - up / right exits are forward travel: the target's origin entrance;
 * - a down exit is a way back: the ship falls (or flies) in through the
 *   target's own door that leads here, and the arrival is flagged `fallIn`
 *   so the game plays its short slow-motion;
 * - an exit that leads back to the same level is a soft re-entry: the level
 *   keeps its Borealis and Tonation attempt and the ship just re-enters;
 * - an exit with no target ends the route.
 */
import { throughOpening } from "../modules/exit-zone";
import { entranceOf } from "../../levels/playtest/runtime";
import { SHIP_R, worldOfView, type Body } from "../modules/sim";
import type { GameRoute } from "./registry";
import type { LevelScene } from "./scene";

/** The exit a ship left through. */
export interface Departure {
  /** Index into the level's exits (and the scene's openings). */
  exit: number;
  /** Target level id, or null when the exit ends the route. */
  to: string | null;
}

export type Arrival =
  | {
      kind: "enter";
      levelId: string;
      body: Body;
      /** Falling in from a door above: play the short slow-motion. */
      fallIn: boolean;
      /** Same level: keep Borealis and the Tonation attempt. */
      soft: boolean;
      /** The arrival continues a forward exit (up / right). */
      forward: boolean;
      /** The entrance the exit named, when it named one the target has. */
      entrance: string | null;
    }
  | { kind: "end" }
  | { kind: "error"; message: string };

const FALL_MIN = 60;
const FALL_MAX = 400;
const PUSH_IN = SHIP_R * 2;

const clamp = (n: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, n));

/** `n` kept inside [lo, hi] with a margin, or the middle when the gap is too narrow. */
function within(n: number, lo: number, hi: number): number {
  const margin = SHIP_R * 2;
  if (hi - lo <= margin * 2) return (lo + hi) / 2;
  return clamp(n, lo + margin, hi - margin);
}

/**
 * The exit the ship is leaving through this frame, if any: hull touching
 * the opening, or a skipped frame past the edge.
 */
export function matchDeparture(
  scene: LevelScene,
  body: { x: number; y: number; vx?: number; vy: number },
): Departure | null {
  const index = scene.openings.findIndex((opening) =>
    throughOpening(opening, body, worldOfView(scene.view)),
  );
  if (index < 0) return null;
  return { exit: index, to: scene.doors[index]?.to ?? null };
}

/** Where the ship lands after `departure` out of `from`. */
export function arrive(
  route: GameRoute,
  from: LevelScene,
  departure: Departure,
  ship: Body,
): Arrival {
  if (departure.to === null) return { kind: "end" };
  const target = route.scenes.get(departure.to);
  if (!target) {
    return {
      kind: "error",
      message: `The exit leads to "${departure.to}", which is not in the route.`,
    };
  }
  if (target.level.hidden) {
    return { kind: "error", message: `"${target.id}" is hidden.` };
  }
  const leaving = from.level.exits[departure.exit];
  const soft = target.id === from.id;
  const forward = leaving?.facing !== "down";
  const enter = (body: Body, fallIn = false, entrance: string | null = null): Arrival => ({
    kind: "enter",
    levelId: target.id,
    body,
    fallIn,
    soft,
    forward,
    entrance,
  });

  // An exit that names an entrance arrives exactly there, whichever way it faces.
  const named = entranceOf(target, leaving?.enter);
  if (named) return enter({ ...named.body }, false, named.id);

  if (forward || soft) return enter({ ...target.start });

  // Going back: come in through the door of the target that leads here.
  const door = target.level.exits.find(
    (exit) => exit.to === from.id && exit.facing !== "down",
  );
  if (!door) return enter({ ...target.start });

  if (door.facing === "up") {
    return enter(
      {
        x: within(ship.x, door.x0, door.x1),
        y: worldOfView(target.view).h + PUSH_IN,
        vx: clamp(ship.vx, -FALL_MAX, FALL_MAX),
        vy: clamp(ship.vy, -FALL_MAX, -FALL_MIN),
        restingOn: null,
      },
      true,
    );
  }
  return enter(
    {
      x: worldOfView(target.view).w + PUSH_IN,
      y: within(ship.y, door.y0, door.y1),
      vx: -clamp(Math.abs(ship.vx), 150, 600),
      vy: 0,
      restingOn: null,
    },
    true,
  );
}

/** Come back into this same level through one of its entrances. */
export function loopBack(scene: LevelScene, enterId: string): Arrival {
  const named = entranceOf(scene, enterId);
  if (!named) {
    return { kind: "error", message: `"${scene.id}" has no entrance "${enterId}".` };
  }
  return {
    kind: "enter",
    levelId: scene.id,
    body: { ...named.body },
    fallIn: false,
    soft: true,
    forward: false,
    entrance: named.id,
  };
}

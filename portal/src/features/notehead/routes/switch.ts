/**
 * One-way handoff into another route. The destination has no receiving door:
 * the game loads that route and starts the named level at the named entrance,
 * or at its start entrance when the exit names none.
 */
import type { ExitOpening } from "../../levels/types";
import { getRoute, type GameRoute } from "./registry";
import type { Arrival } from "./runtime";

export interface RouteHandoff {
  routeId: string;
  levelId: string;
  /** Named entrance on the target. Null means that level's start entrance. */
  entranceId: string | null;
}

/** The other route this exit loads, when it names one and a level. */
export function handoffOf(
  exit: Pick<ExitOpening, "route" | "to" | "enter"> | undefined,
): RouteHandoff | null {
  const routeId = exit?.route?.trim() ?? "";
  const levelId = exit?.to?.trim() ?? "";
  if (!routeId || !levelId) return null;
  const entranceId = exit?.enter?.trim() || null;
  return { routeId, levelId, entranceId };
}

export type ExitLeave =
  | { kind: "loop"; enter: string }
  | { kind: "handoff"; routeId: string; levelId: string; entranceId: string | null }
  | { kind: "route" };

/**
 * Where this exit sends the ship. A `loop` entrance brings the ship back into
 * the same level until the tutorial is finished; after that, an external
 * route wins. Otherwise the exit stays in this route.
 */
export function exitLeaves(
  exit: Pick<ExitOpening, "route" | "to" | "enter" | "loop"> | undefined,
  tutorialDone: boolean,
): ExitLeave {
  const loop = exit?.loop?.trim() ?? "";
  if (loop && !tutorialDone) return { kind: "loop", enter: loop };
  const hand = handoffOf(exit);
  if (hand) return { kind: "handoff", ...hand };
  return { kind: "route" };
}

/** Hint shown when play stops at an external door (the editor does not load it). */
export function handoffNotice(routeId: string, levelId: string): string {
  return `Leaves to ${routeId} / ${levelId}`;
}

export type SwitchResult =
  | { route: GameRoute; arrival: Extract<Arrival, { kind: "enter" }> }
  | { error: string };

/**
 * Load `routeId` and arrive at `levelId`. `entranceId` picks an entrance;
 * absent means that level's start entrance (the first one). A missing route,
 * level, or entrance is an error string. Hull and banked Tonation are the
 * caller's.
 */
export function switchRoute(
  routeId: string,
  levelId: string,
  entranceId?: string,
): SwitchResult {
  let route: GameRoute;
  try {
    route = getRoute(routeId);
  } catch (err) {
    const message = err instanceof Error ? err.message : `Unknown route "${routeId}".`;
    return { error: message };
  }
  const target = route.scenes.get(levelId);
  if (!target) {
    return { error: `Route "${routeId}" has no level "${levelId}".` };
  }
  if (target.level.hidden) {
    return { error: `Level "${levelId}" is hidden.` };
  }
  const named = entranceId?.trim()
    ? target.entrances.find((entrance) => entrance.id === entranceId.trim())
    : target.entrances[0];
  if (!named) {
    const which = entranceId?.trim();
    return {
      error: which
        ? `Level "${levelId}" has no entrance "${which}".`
        : `Level "${levelId}" has no entrance.`,
    };
  }
  return {
    route,
    arrival: {
      kind: "enter",
      levelId: target.id,
      body: { ...named.body },
      fallIn: false,
      soft: false,
      forward: true,
      entrance: named.id,
    },
  };
}

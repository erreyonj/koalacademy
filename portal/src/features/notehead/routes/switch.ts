/**
 * One-way handoff into another route. The destination has no receiving door:
 * the game loads that route and starts the named level at its origin entrance.
 */
import type { ExitOpening } from "../../levels/types";
import { getRoute, type GameRoute } from "./registry";
import type { Arrival } from "./runtime";

export interface RouteHandoff {
  routeId: string;
  levelId: string;
}

/** The other route this exit loads, when it names one and a level. */
export function handoffOf(exit: Pick<ExitOpening, "route" | "to"> | undefined): RouteHandoff | null {
  const routeId = exit?.route?.trim() ?? "";
  const levelId = exit?.to?.trim() ?? "";
  if (!routeId || !levelId) return null;
  return { routeId, levelId };
}

/** Hint shown when play stops at an external door (the editor does not load it). */
export function handoffNotice(routeId: string, levelId: string): string {
  return `Leaves to ${routeId} / ${levelId}`;
}

export type SwitchResult =
  | { route: GameRoute; arrival: Extract<Arrival, { kind: "enter" }> }
  | { error: string };

/**
 * Load `routeId` and arrive at `levelId`'s origin entrance. A missing route
 * or level is an error string. Hull and banked Tonation are the caller's.
 */
export function switchRoute(routeId: string, levelId: string): SwitchResult {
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
  return {
    route,
    arrival: {
      kind: "enter",
      levelId: target.id,
      body: { ...target.start },
      fallIn: false,
      soft: false,
      forward: true,
      entrance: null,
    },
  };
}

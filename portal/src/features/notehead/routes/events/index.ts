import type { ZoneEnterWhen } from "../../../levels/containers";
import type { LevelEvents, RouteEvents } from "./types";
import { TUTORIAL_EVENTS } from "./tutorial";
import { WATCHERS_EVENTS } from "./watchers";
import type { StoryEventId } from "../../modules/story";

export type { LevelEvents, RouteEvents, Slingshot, ZoneEnter } from "./types";

const BY_ROUTE: Record<string, RouteEvents> = {
  [TUTORIAL_EVENTS.routeId]: TUTORIAL_EVENTS,
  [WATCHERS_EVENTS.routeId]: WATCHERS_EVENTS,
};

const NONE: LevelEvents = {};

/** The special events for one level of a route. Empty when it has none. */
export function eventsFor(routeId: string, levelId: string): LevelEvents {
  return BY_ROUTE[routeId]?.levels[levelId] ?? NONE;
}

/** Enter stories for one story zone, keyed by the zone's id. Empty when it has none. */
export function zoneEnterFor(routeId: string, zoneId: string): readonly StoryEventId[] {
  return BY_ROUTE[routeId]?.zoneEnter?.[zoneId]?.events ?? [];
}

/** When that zone's stories open. Zones with no entry still report `"enter"`. */
export function zoneEnterWhen(routeId: string, zoneId: string): ZoneEnterWhen {
  return BY_ROUTE[routeId]?.zoneEnter?.[zoneId]?.when ?? "enter";
}

/** Every level id a route's events table mentions (for consistency checks). */
export function eventLevelIds(routeId: string): string[] {
  return Object.keys(BY_ROUTE[routeId]?.levels ?? {});
}

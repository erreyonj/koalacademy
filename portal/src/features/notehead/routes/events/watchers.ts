/**
 * The watchers route (`../watchers.route.json`, id `watchers`, origin
 * `watchers_1`). Arrival stories are not on the level: the 8th Tail lesson
 * plays from `zoneEnter` the first time the ship is inside story zone
 * `zone-2`, which covers the entrance. The stealth lesson is separate. It
 * plays once, the first time any Watcher on `watchers_1` sees the ship.
 */
import type { RouteEvents } from "./types";

/** `storySeen` key for the first cone alert on watchers_1. */
export const WATCHERS_SPOTTED = "watchers-spotted";

export const WATCHERS_EVENTS: RouteEvents = {
  routeId: "watchers",
  levels: {},
  zoneEnter: {
    "zone-2": { events: ["watchers-enter"] },
  },
};

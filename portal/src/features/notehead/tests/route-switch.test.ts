import { describe, expect, it } from "vitest";
import { getRoute } from "../routes/registry";
import { handoffOf, switchRoute } from "../routes/switch";

const tutorial = getRoute();

describe("route switcher", () => {
  it("reads a handoff only when the exit names a route and a level", () => {
    expect(handoffOf(undefined)).toBeNull();
    expect(handoffOf({ route: "other" })).toBeNull();
    expect(handoffOf({ to: "landing" })).toBeNull();
    expect(handoffOf({ route: " keno-tutorial ", to: " landing " })).toEqual({
      routeId: "keno-tutorial",
      levelId: "landing",
    });
  });

  it("arrives at the other route's origin entrance", () => {
    const origin = tutorial.origin;
    const result = switchRoute(tutorial.id, origin);
    expect("error" in result).toBe(false);
    if ("error" in result) return;
    expect(result.route.id).toBe(tutorial.id);
    expect(result.arrival).toMatchObject({
      kind: "enter",
      levelId: origin,
      fallIn: false,
      soft: false,
      forward: true,
      entrance: null,
    });
    expect(result.arrival.body).toEqual(tutorial.scenes.get(origin)!.start);
  });

  it("errors when the route or the level is missing", () => {
    const unknown = switchRoute("nope", "landing");
    expect("error" in unknown && unknown.error).toMatch(/Unknown route "nope"/);
    const missing = switchRoute(tutorial.id, "ghost");
    expect("error" in missing && missing.error).toMatch(/has no level "ghost"/);
  });
});

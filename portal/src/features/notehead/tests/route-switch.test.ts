import { describe, expect, it } from "vitest";
import { getRoute } from "../routes/registry";
import { exitLeaves, handoffOf, switchRoute } from "../routes/switch";

const tutorial = getRoute();

describe("route switcher", () => {
  it("reads a handoff only when the exit names a route and a level", () => {
    expect(handoffOf(undefined)).toBeNull();
    expect(handoffOf({ route: "other" })).toBeNull();
    expect(handoffOf({ to: "landing" })).toBeNull();
    expect(handoffOf({ route: " keno-tutorial ", to: " landing " })).toEqual({
      routeId: "keno-tutorial",
      levelId: "landing",
      entranceId: null,
    });
    expect(handoffOf({ route: "watchers", to: "watchers_1", enter: " side " })).toEqual({
      routeId: "watchers",
      levelId: "watchers_1",
      entranceId: "side",
    });
  });

  it("loops back until the gate opens, then leaves", () => {
    const exit = { to: "watchers_1", route: "watchers", enter: "enter", loop: "enter-2" };
    expect(exitLeaves(exit, false)).toEqual({ kind: "loop", enter: "enter-2" });
    expect(exitLeaves(exit, true)).toEqual({
      kind: "handoff",
      routeId: "watchers",
      levelId: "watchers_1",
      entranceId: "enter",
    });
    expect(exitLeaves({ to: "landing" }, false)).toEqual({ kind: "route" });
  });

  it("holds stairs-zig exit-4 in zig until the 8th Tail is gathered", () => {
    const exit = tutorial.scenes
      .get("stairs-zig")!
      .level.exits.find((door) => door.id === "exit-4");
    expect(exitLeaves(exit, false)).toEqual({ kind: "loop", enter: "enter-2" });
    expect(exitLeaves(exit, true)).toMatchObject({
      kind: "handoff",
      routeId: "watchers",
      levelId: "watchers_1",
    });
  });

  it("arrives at the other route's start entrance when none is named", () => {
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
    });
    const scene = tutorial.scenes.get(origin)!;
    expect(result.arrival.entrance).toBe(scene.entrances[0]!.id);
    expect(result.arrival.body).toEqual(scene.start);
  });

  it("errors when the route, the level, or the entrance is missing", () => {
    const unknown = switchRoute("nope", "landing");
    expect("error" in unknown && unknown.error).toMatch(/Unknown route "nope"/);
    const missing = switchRoute(tutorial.id, "ghost");
    expect("error" in missing && missing.error).toMatch(/has no level "ghost"/);
    const door = switchRoute(tutorial.id, "stairs-zig", "nope");
    expect("error" in door && door.error).toMatch(/no entrance "nope"/);
  });

  it("arrives at the entrance the exit names", () => {
    const result = switchRoute(tutorial.id, "stairs-zig", "enter-2");
    expect("error" in result).toBe(false);
    if ("error" in result) return;
    const scene = tutorial.scenes.get("stairs-zig")!;
    const door = scene.entrances.find((entrance) => entrance.id === "enter-2")!;
    expect(result.arrival.entrance).toBe("enter-2");
    expect(result.arrival.body).toEqual(door.body);
    expect(result.arrival.body).not.toEqual(scene.start);
  });
});

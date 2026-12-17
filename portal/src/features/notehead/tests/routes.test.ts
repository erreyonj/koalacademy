import { describe, expect, it } from "vitest";
import { questsOf, storyZoneAt } from "../../levels/containers";
import { parseLevelSet, serializeRoute } from "../../levels/model";
import { guideY } from "../modules/progress";
import { TONATION_CAP } from "../modules/tonation";
import { eventLevelIds, eventsFor, zoneEnterFor, zoneEnterWhen } from "../routes/events";
import {
  DEFAULT_ROUTE_ID,
  ROUTE_IDS,
  getRoute,
  loadRouteText,
} from "../routes/registry";
import { buildLevelScene, registerScene } from "../routes/scene";
import { regionData } from "../modules/regions";
import { massesFor } from "../modules/terrain";
import { ledgesFor, regionById, svgViewFor, worldFor } from "../modules/sim";
import { playBlocker } from "../../levels/playtest/runtime";

describe("route registry", () => {
  it("ships the tutorial route with its origin", () => {
    expect(ROUTE_IDS).toContain(DEFAULT_ROUTE_ID);
    const route = getRoute();
    expect(route.id).toBe(DEFAULT_ROUTE_ID);
    expect(route.origin).toBe("landing");
    expect(route.levels.map((level) => level.id)).toEqual([
      "notch",
      "landing",
      "stairs-zig",
      "8thTail",
      "level-1",
    ]);
    expect(route.levels.find((level) => level.id === "level-1")?.hidden).toBe(true);
    expect(getRoute()).toBe(route);
  });

  it("rejects an unknown route id", () => {
    expect(() => getRoute("nope")).toThrow(/Unknown route/);
  });

  it("builds a scene for every level, registered under the level id", () => {
    const route = getRoute();
    for (const level of route.levels) {
      const scene = route.scenes.get(level.id)!;
      expect(scene.level).toBe(level);
      expect(ledgesFor(level.id)).toBe(scene.ledges);
      expect(massesFor(level.id)).toBe(scene.masses);
      expect(svgViewFor(level.id)).toEqual(scene.size);
      expect(regionById(level.id).id).toBe(level.id);
      expect(scene.openings).toHaveLength(level.exits.length);
    }
  });

  it("plays wide levels in the wide frame", () => {
    const route = getRoute();
    for (const level of route.levels) {
      const scene = route.scenes.get(level.id)!;
      expect(scene.view, level.id).toBe("wide");
      expect(scene.size.w, level.id).toBeGreaterThan(scene.size.h);
    }
  });

  it("only ships levels the editor playtest also accepts", () => {
    for (const level of getRoute().levels) {
      expect(playBlocker(level), level.id).toBeNull();
    }
  });

  it("resolves every door to a level in the route", () => {
    const route = getRoute();
    const ids = new Set(route.levels.map((level) => level.id));
    expect(ids.has(route.origin)).toBe(true);
    for (const level of route.levels) {
      expect(level.exits.length, level.id).toBeGreaterThan(0);
      for (const exit of level.exits) {
        if (exit.loop) {
          expect(
            level.enters.some((enter) => enter.id === exit.loop),
            `${level.id} ${exit.id} loops to ${exit.loop}`,
          ).toBe(true);
        }
        // A named route is a handoff. The loop brings the ship back into
        // this level until that door opens.
        if (exit.route) {
          expect(exit.to, `${level.id} ${exit.id}`).toBeTruthy();
          continue;
        }
        if (exit.to) expect(ids.has(exit.to), `${level.id} -> ${exit.to}`).toBe(true);
      }
    }
    const gate = route.levels
      .find((level) => level.id === "stairs-zig")!
      .exits.find((exit) => exit.id === "exit-4");
    expect(gate).toMatchObject({
      to: "watchers_1",
      route: "watchers",
      loop: "enter-2",
    });
  });

  it("rejects a route whose door leads nowhere", () => {
    const broken = getRoute().levels.map((level, index) =>
      index === 0
        ? { ...level, exits: level.exits.map((exit) => ({ ...exit, to: "missing" })) }
        : level,
    );
    expect(() => loadRouteText(serializeRoute(broken, "notch", "x"))).toThrow(/missing/);
  });

  it("rejects a route whose origin is not a level", () => {
    const file = { version: 1, id: "x", origin: "ghost", levels: getRoute().levels };
    expect(() => loadRouteText(JSON.stringify(file))).toThrow(/ghost/);
  });

  it("round-trips the origin through the route file", () => {
    const route = getRoute();
    const text = serializeRoute([...route.levels], "stairs-zig", "copy");
    const parsed = parseLevelSet(text);
    expect(parsed.ok && parsed.origin).toBe("stairs-zig");
    expect(parsed.ok && parsed.routeId).toBe("copy");
    const copy = loadRouteText(text);
    expect(copy.origin).toBe("stairs-zig");
    expect(copy.id).toBe("copy");
    // Put the shipped levels back under the default route.
    getRoute();
  });

  it("falls back to the first level when a bare level list has no origin", () => {
    const route = getRoute();
    const bare = loadRouteText(JSON.stringify(route.levels), "bare");
    expect(bare.origin).toBe(route.levels[0]!.id);
    expect(bare.id).toBe("bare");
  });

  it("buildLevelScene explains a level it cannot play", () => {
    const level = getRoute().levels[0]!;
    // An exit is not required to build a scene. A missing Enter point is.
    expect(buildLevelScene({ ...level, exits: [] }).openings).toEqual([]);
    expect(() => buildLevelScene({ ...level, enters: [] })).toThrow(/no enter/);
  });
});

describe("events table", () => {
  const route = getRoute();
  const levelIds = new Set(route.levels.map((level) => level.id));

  it("only mentions levels that are in the route", () => {
    for (const id of eventLevelIds(route.id)) expect(levelIds.has(id), id).toBe(true);
  });

  it("returns an empty set for unknown routes and levels", () => {
    expect(eventsFor(route.id, "nowhere")).toEqual({});
    expect(eventsFor("other", "notch")).toEqual({});
  });

  it("matches every container interval to the gems in its story zone", () => {
    const quests = questsOf(route.levels);
    const zones = [
      ["notch", "notch-z", "notch-b"],
      ["stairs-zig", "zone-1", "stairs-b"],
      ["stairs-zig", "zig-z", "zig-b"],
    ] as const;
    let payout = 0;
    for (const [levelId, zoneId, questId] of zones) {
      const level = route.levels.find((item) => item.id === levelId)!;
      const gems = level.borealis
        .filter((gem) => storyZoneAt(level, gem)?.id === zoneId)
        .map((gem) => gem.pitch);
      const quest = quests.get(questId)!;
      expect(quest.pitches, questId).toEqual(gems);
      payout += quest.payout;
    }
    expect(payout).toBe(TONATION_CAP);
    expect(eventsFor(route.id, "stairs-zig").tonation).toBeUndefined();
    expect(eventsFor(route.id, "notch").tonation?.pitches).toEqual(quests.get("notch-b")!.pitches);
  });

  it("places the Note-Tail in the frame, on the last level only", () => {
    const withTail = route.levels.filter((level) => eventsFor(route.id, level.id).noteTail);
    expect(withTail.map((level) => level.id)).toEqual(["8thTail"]);
    const tail = eventsFor(route.id, "8thTail").noteTail!;
    const world = worldFor("8thTail");
    expect(tail.x).toBeGreaterThan(0);
    expect(tail.x).toBeLessThan(world.w);
    expect(tail.y).toBeGreaterThan(0);
    expect(tail.y).toBeLessThan(world.h);
  });

  it("opens on landing with the slingshot lesson", () => {
    expect(route.origin).toBe("landing");
    const events = eventsFor(route.id, route.origin);
    expect(zoneEnterFor(route.id, "landing-z")).toEqual(["launch-enter"]);
    for (const id of ["landing-z", "zone-1", "zig-z", "eighthTail-z"]) {
      expect(zoneEnterWhen(route.id, id), id).toBe("enter");
    }
    expect(events.enter).toBeUndefined();
    expect(events.slingshot).toMatchObject({ goal: "G4", miss: "launch-guide-miss" });
    // No other level runs the lesson, and the origin has no Borealis to gather.
    for (const level of route.levels) {
      if (level.id !== route.origin) expect(eventsFor(route.id, level.id).slingshot).toBeUndefined();
    }
    expect(route.scenes.get(route.origin)!.borealis).toEqual([]);
  });

  it("breaks the band out the floor gap into the crash level", () => {
    const scene = route.scenes.get(route.origin)!;
    const down = scene.level.exits.filter((exit) => exit.facing === "down");
    expect(down.map((exit) => exit.to)).toContain("notch");
    const band = scene.ledges.find((ledge) => ledge.kind === "band")!;
    // The lesson's band sits over the gap that leads to the crash level.
    const gap = down.find((exit) => exit.to === "notch")!;
    expect((band.x0 + band.x1) / 2).toBeGreaterThan(gap.x0);
    expect((band.x0 + band.x1) / 2).toBeLessThan(gap.x1);
    // The guide fits inside the frame.
    expect(guideY(band, eventsFor(route.id, route.origin).slingshot!.goal)).toBeLessThan(1600);
  });

  it("teaches the Anachrometer on the crash level", () => {
    const events = eventsFor(route.id, "notch");
    expect(events.grant?.anachrometer).toBe(true);
    expect(events.riseGate?.y).toBeGreaterThan(0);
    expect(zoneEnterFor(route.id, "notch-z")).toEqual(["notch-calibrate-enter"]);
    expect(zoneEnterWhen(route.id, "notch-z")).toBe("seat");
    expect(events.enter).toBeUndefined();
  });
});

describe("level design fields", () => {
  it("registers a level's sky and terrain style with its region", () => {
    const base = getRoute().levels[0]!;
    const level = { ...base, id: "design-fields", sky: "ion", terrainStyle: "flash" };
    registerScene(buildLevelScene(level));
    expect(regionData("design-fields")?.sky).toBe("ion");
    expect(regionData("design-fields")?.terrainStyle).toBe("flash");

    // The route's own levels may set a design; strip it for the "absent" case.
    const { sky: _sky, terrainStyle: _terrain, ...bare } = base;
    const plain = { ...bare, id: "design-plain" };
    registerScene(buildLevelScene(plain));
    expect(regionData("design-plain")?.sky).toBeUndefined();
    expect(regionData("design-plain")?.terrainStyle).toBeUndefined();
  });
});

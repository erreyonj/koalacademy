import { describe, expect, it } from "vitest";
import { storyZoneAt } from "../../levels/containers";
import { SHIP_R, worldOfView, type Body } from "../modules/sim";
import { getRoute } from "../routes/registry";
import { arrive, loopBack, matchDeparture } from "../routes/runtime";

const route = getRoute();
const scene = (id: string) => route.scenes.get(id)!;
const ship = (patch: Partial<Body> = {}): Body => ({
  x: 450,
  y: 800,
  vx: 0,
  vy: 0,
  restingOn: null,
  ...patch,
});
const exitIndex = (levelId: string, exitId: string) =>
  scene(levelId).level.exits.findIndex((exit) => exit.id === exitId);

function departVia(levelId: string, exitId: string, body: Body = ship()) {
  const index = exitIndex(levelId, exitId);
  const exit = scene(levelId).level.exits[index]!;
  return arrive(route, scene(levelId), { exit: index, to: exit.to ?? null }, body);
}

describe("matchDeparture", () => {
  it("fires through an upward exit when the hull touches the top in the gap", () => {
    const s = scene("notch");
    const door = s.level.exits[0]!;
    const x = (door.x0 + door.x1) / 2;
    const top = worldOfView(s.view).h;
    expect(matchDeparture(s, { x, y: top - SHIP_R - 5, vy: 400 })).toBeNull();
    const out = matchDeparture(s, { x, y: top - SHIP_R, vy: 400 });
    expect(out).toEqual({ exit: 0, to: "landing" });
  });

  it("fires through a down exit the moment a falling hull touches the floor in the gap", () => {
    const s = scene("landing");
    const index = exitIndex("landing", "exit-2");
    const door = s.level.exits[index]!;
    const x = (door.x0 + door.x1) / 2;
    expect(matchDeparture(s, { x, y: 0, vy: -200 })).toEqual({ exit: index, to: "notch" });
    // Rising into the floor (an arrival) never departs.
    expect(matchDeparture(s, { x, y: 5, vy: 900 })).toBeNull();
    // Mid-air above the gap does not either.
    expect(matchDeparture(s, { x, y: 500, vy: -200 })).toBeNull();
  });

  it("leaves a ship that rests on its start alone", () => {
    for (const level of route.levels) {
      const s = scene(level.id);
      const world = worldOfView(s.view);
      if (s.start.y > 0 && s.start.y < world.h) {
        const departure = matchDeparture(s, { x: s.start.x, y: s.start.y, vy: 0 });
        expect(departure, level.id).toBeNull();
      }
    }
  });
});

describe("arrive", () => {
  it("goes forward through an up exit to the target's Enter pose", () => {
    const result = departVia("notch", "exit-1");
    expect(result).toMatchObject({
      kind: "enter",
      levelId: "landing",
      fallIn: false,
      soft: false,
      forward: true,
    });
    if (result.kind !== "enter") return;
    expect(result.body).toEqual(scene("landing").start);
  });

  it("comes back down to notch at the entrance that door names", () => {
    const result = departVia("landing", "exit-2", ship({ x: 300, vx: 900, vy: -700 }));
    expect(result).toMatchObject({
      kind: "enter",
      levelId: "notch",
      fallIn: false,
      soft: false,
      forward: false,
      entrance: "enter",
    });
    if (result.kind !== "enter") return;
    expect(result.body).toEqual(scene("notch").start);
  });

  it("goes back through a down exit, falling in through the target's up door", () => {
    const landing = scene("landing");
    const door = landing.level.exits.find((exit) => exit.facing === "up")!;
    const x = (door.x0 + door.x1) / 2;
    const result = departVia("stairs-zig", "exit-2", ship({ x, vx: 0, vy: -400 }));
    expect(result.kind).toBe("enter");
    if (result.kind !== "enter") return;
    expect(result).toMatchObject({ levelId: "landing", fallIn: true, soft: false, forward: false });
    expect(result.body.y).toBeGreaterThan(worldOfView(landing.view).h);
    expect(result.body.vy).toBeLessThan(0);
    expect(Math.abs(result.body.vx)).toBeLessThanOrEqual(400);
    expect(result.body.x).toBeGreaterThanOrEqual(door.x0);
    expect(result.body.x).toBeLessThanOrEqual(door.x1);
  });

  it("re-enters the same level softly through the tutorial loop", () => {
    const result = loopBack(scene("stairs-zig"), "enter-2");
    expect(result).toMatchObject({
      kind: "enter",
      levelId: "stairs-zig",
      soft: true,
      fallIn: false,
      entrance: "enter-2",
    });
    if (result.kind !== "enter") return;
    const level = scene("stairs-zig").level;
    expect(storyZoneAt(level, result.body)?.id).toBe("zig-z");
    expect(result.body).not.toEqual(scene("stairs-zig").start);
  });

  it("returns to stairs-zig at the entrance the tail door names", () => {
    const result = departVia("8thTail", "exit-1");
    expect(result).toMatchObject({
      kind: "enter",
      levelId: "stairs-zig",
      fallIn: false,
      entrance: "enter-3",
    });
    if (result.kind !== "enter") return;
    expect(storyZoneAt(scene("stairs-zig").level, result.body)?.id).toBe("zig-z");
  });

  it("ends the route when an exit has no target", () => {
    const from = scene("notch");
    expect(arrive(route, from, { exit: 0, to: null }, ship())).toEqual({ kind: "end" });
  });

  it("reports a target that is not in the route", () => {
    const from = scene("notch");
    const result = arrive(route, from, { exit: 0, to: "ghost" }, ship());
    expect(result.kind).toBe("error");
    if (result.kind === "error") expect(result.message).toMatch(/ghost/);
  });
});

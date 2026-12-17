import { describe, expect, it } from "vitest";
import {
  addBand,
  addEnter,
  addExit,
  createLevel,
  originOf,
  parseLevel,
  parseLevelSet,
  patchEnter,
  patchExit,
  removeEnter,
  serializeLevel,
  serializeRoute,
  setEnter,
  setOriginEnter,
  validateLevel,
  validateRoute,
} from "../model";
import { arrive, buildRouteScenes, enterLevel, reenterLevel } from "../playtest/route";
import { advance, buildScene, createState } from "../playtest/runtime";
import { createEditorStore } from "../store";
import type { ExitOpening, LevelFile } from "../types";
import { loadRouteText } from "../../notehead/routes/registry";
import { DEFAULT_TEMPO } from "../../notehead/modules/watchers";
import { arrive as gameArrive } from "../../notehead/routes/runtime";
import kenoTutorial from "../../notehead/routes/keno-tutorial.route.json";
import watchers from "../../notehead/routes/watchers.route.json";

const up = (id: string, to?: string, enter?: string): ExitOpening => ({
  id,
  facing: "up",
  x0: 300,
  x1: 600,
  y0: 1600,
  y1: 1600,
  ...(to ? { to } : {}),
  ...(enter ? { enter } : {}),
});
const down = (id: string, to?: string, enter?: string): ExitOpening => ({
  id,
  facing: "down",
  x0: 100,
  x1: 800,
  y0: 0,
  y1: 0,
  ...(to ? { to } : {}),
  ...(enter ? { enter } : {}),
});

/** A level with a catching band, an origin entrance over it, and the given exits. */
function make(id: string, exits: ExitOpening[]): LevelFile {
  let lv = createLevel(id, "portrait");
  lv = addBand(lv, { id: "band-1", x0: 300, x1: 600, y: 500, kind: "band" });
  lv = setEnter(lv, { x: 450, y: 800, vx: 0, vy: 0 });
  for (const exit of exits) lv = addExit(lv, exit);
  return lv;
}

/** `make`, plus a second entrance flying in from the left. */
function twoDoors(id: string, exits: ExitOpening[]): LevelFile {
  return addEnter(make(id, exits), {
    id: "enter-2",
    name: "Zig",
    x: 160,
    y: 900,
    vx: 400,
    vy: 1500,
  });
}

const ship = { x: 450, y: 1700, vx: 30, vy: 900, restingOn: null };

/** The writer drops a tempo that equals the default, so an authored 115 matches an omission. */
function withoutDefaultTempo(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(withoutDefaultTempo);
  if (!value || typeof value !== "object") return value;
  const out: Record<string, unknown> = {};
  for (const [key, item] of Object.entries(value)) {
    if (key === "tempo" && item === DEFAULT_TEMPO) continue;
    out[key] = withoutDefaultTempo(item);
  }
  return out;
}

describe("entrances in the level file", () => {
  it("reads a lone `enter` as a one-entrance list", () => {
    const text = JSON.stringify({
      version: 1,
      id: "old",
      view: "portrait",
      terrain: [],
      bands: [],
      borealis: [],
      enter: { x: 450, y: 800, vx: 0, vy: 120, mustCatch: true },
      exits: [],
    });
    const parsed = parseLevel(text);
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;
    expect(parsed.level.enters).toEqual([
      { id: "enter", x: 450, y: 800, vx: 0, vy: 120, mustCatch: true },
    ]);
    expect(parsed.level).not.toHaveProperty("enter");
  });

  it("reads `enter: null` as no entrance", () => {
    const parsed = parseLevel(serializeLevel(createLevel("empty")));
    expect(parsed.ok && parsed.level.enters).toEqual([]);
    expect(JSON.parse(serializeLevel(createLevel("empty"))).enter).toBeNull();
  });

  it("writes a one-entrance level the way it always was", () => {
    const file = JSON.parse(serializeLevel(make("a", [])));
    expect(file.enter).toEqual({ x: 450, y: 800, vx: 0, vy: 0 });
    expect(file).not.toHaveProperty("enters");
  });

  it("writes the origin as `enter` plus every entrance in `enters`", () => {
    const lv = twoDoors("a", []);
    const file = JSON.parse(serializeLevel(lv));
    expect(file.enter).toEqual({ x: 450, y: 800, vx: 0, vy: 0 });
    expect(file.enters).toEqual([
      { id: "enter", x: 450, y: 800, vx: 0, vy: 0 },
      { id: "enter-2", name: "Zig", x: 160, y: 900, vx: 400, vy: 1500 },
    ]);
    const parsed = parseLevel(serializeLevel(lv));
    expect(parsed.ok && parsed.level).toEqual(lv);
  });

  it("keeps the origin through a round trip when it is not the first placed", () => {
    const lv = setOriginEnter(twoDoors("a", []), "enter-2");
    expect(originOf(lv)!.id).toBe("enter-2");
    const file = JSON.parse(serializeLevel(lv));
    expect(file.enter.id).toBe("enter-2");
    const parsed = parseLevel(serializeLevel(lv));
    expect(parsed.ok && parsed.level.enters.map((e) => e.id)).toEqual(["enter-2", "enter"]);
    // A hand-edited file may list them in any order: `enter` names the origin.
    const shuffled = { ...file, enters: [...file.enters].reverse() };
    const again = parseLevel(JSON.stringify(shuffled));
    expect(again.ok && originOf(again.level)!.id).toBe("enter-2");
  });

  it("rejects bad entrances", () => {
    const lv = twoDoors("a", []);
    expect(validateLevel({ ...lv, enters: [lv.enters[0], lv.enters[0]] }).join("\n")).toMatch(
      /enters: duplicate id "enter"/,
    );
    expect(
      validateLevel({ ...lv, enters: [{ x: 1, y: 2, vx: 0, vy: 0 }] }).join("\n"),
    ).toMatch(/enters\[0\]: id must be a non-empty string/);
    expect(validateLevel({ ...lv, enters: [{ id: "e", x: "left" }] }).join("\n")).toMatch(
      /enters\[0\] must be \{id,x,y,vx,vy\}/,
    );
    const file = JSON.parse(serializeLevel(make("a", [])));
    expect(validateLevel({ ...file, enter: 4 })).toContain(
      "enter must be null or {x,y,vx,vy} numbers",
    );
  });

  it("leaves every shipped route file exactly as it was after a round trip", () => {
    for (const source of [kenoTutorial, watchers]) {
      const parsed = parseLevelSet(JSON.stringify(source));
      expect(parsed.ok).toBe(true);
      if (!parsed.ok) continue;
      const text = serializeRoute(parsed.levels, parsed.origin, parsed.routeId);
      // A tempo of the default is omitted on write. An authored 115 is the same clock.
      expect(JSON.parse(text)).toEqual(withoutDefaultTempo(source));
    }
  });
});

describe("entrance operations", () => {
  it("never removes the last entrance", () => {
    const lv = make("a", []);
    expect(removeEnter(lv, "enter")).toBe(lv);
    const two = twoDoors("a", []);
    expect(removeEnter(two, "enter").enters.map((e) => e.id)).toEqual(["enter-2"]);
    expect(removeEnter(two, "nope")).toBe(two);
  });

  it("removing an entrance clears this level's exits that arrived at it", () => {
    const lv = twoDoors("a", [up("exit-1", "a", "enter-2"), down("exit-2", "b", "enter-2")]);
    const next = removeEnter(lv, "enter-2");
    expect(next.exits[0]).not.toHaveProperty("enter");
    // An exit into another level names that level's entrance: left alone.
    expect(next.exits[1]!.enter).toBe("enter-2");
  });

  it("patches name and mustCatch without leaving empty keys behind", () => {
    let lv = twoDoors("a", []);
    lv = patchEnter(lv, "enter-2", { name: "  ", mustCatch: true });
    expect(lv.enters[1]).toEqual({ id: "enter-2", x: 160, y: 900, vx: 400, vy: 1500, mustCatch: true });
    lv = patchEnter(lv, "enter-2", { name: "Loop", mustCatch: false });
    expect(lv.enters[1]).toEqual({ id: "enter-2", name: "Loop", x: 160, y: 900, vx: 400, vy: 1500 });
  });

  it("Play starts from the origin, and turns the warp on when it must be caught", () => {
    let lv = twoDoors("a", [up("exit-1")]);
    lv = patchEnter(lv, "enter-2", { mustCatch: true });
    const store = createEditorStore(lv);
    store.dispatch({ type: "play", on: true });
    expect(store.getState().play.anachrometer).toBe(false);
    store.dispatch({ type: "play", on: false });
    store.dispatch({ type: "edit", level: setOriginEnter(lv, "enter-2") });
    expect(buildScene(store.getState().level)!.start).toMatchObject({ x: 160, vx: 400 });
  });
});

describe("an exit's arrival entrance", () => {
  it("round-trips, and is dropped when the exit has no target", () => {
    const lv = twoDoors("a", [up("exit-1", "a", "enter-2")]);
    expect(validateLevel(lv)).toEqual([]);
    expect(JSON.parse(serializeLevel(lv)).exits[0].enter).toBe("enter-2");
    const cleared = patchExit(lv, "exit-1", { to: undefined });
    expect(cleared.exits[0]).not.toHaveProperty("enter");
    // A new target level drops it too: the id belonged to the old target.
    expect(patchExit(lv, "exit-1", { to: "b" }).exits[0]).not.toHaveProperty("enter");
    expect(patchExit(lv, "exit-1", { to: "a" }).exits[0]!.enter).toBe("enter-2");
  });

  it("rejects an empty arrival entrance", () => {
    const lv = make("a", [{ ...up("exit-1", "a"), enter: " " }]);
    expect(validateLevel(lv).join("\n")).toMatch(/enter must be a non-empty entrance id/);
  });

  it("warns when the target level has no such entrance", () => {
    const a = make("a", [up("exit-1", "b", "enter-2")]);
    const plain = make("b", []);
    expect(validateRoute([a, plain]).warnings).toEqual([
      'a exit-1: arrives at entrance "enter-2", which "b" does not have',
    ]);
    expect(validateRoute([a, twoDoors("b", [])]).warnings).toEqual([]);
    // The game refuses a route with a warning, like any dangling door.
    expect(() => loadRouteText(serializeRoute([a, plain]), "ent-bad")).toThrow(/does not have/);
  });
});

describe("playtest arrival", () => {
  const a = make("a", [up("exit-1", "b", "enter-2"), down("exit-2", "b", "enter-2")]);
  const b = twoDoors("b", [up("exit-1", "b", "enter-2"), down("exit-2", "a")]);
  const levels = [a, b];
  const scenes = buildRouteScenes(levels);

  it("arrives at the named entrance with its own launch velocity", () => {
    const arrival = arrive(levels, scenes, a, { exit: 0, to: "b" }, ship);
    if ("error" in arrival) throw new Error(arrival.error);
    expect(arrival.index).toBe(1);
    expect(arrival.body).toEqual({ x: 160, y: 900, vx: 400, vy: 1500, restingOn: null });
  });

  it("uses the named entrance through a down exit too", () => {
    const arrival = arrive(levels, scenes, a, { exit: 1, to: "b" }, ship);
    if ("error" in arrival) throw new Error(arrival.error);
    expect(arrival.body).toMatchObject({ x: 160, vx: 400, vy: 1500 });
  });

  it("without a named entrance behaves as before: origin forward, door going back", () => {
    const forward = arrive([make("x", [up("exit-1", "b")]), b], scenes, make("x", [up("exit-1", "b")]), { exit: 0, to: "b" }, ship);
    if ("error" in forward) throw new Error(forward.error);
    expect(forward.body).toEqual(scenes.get("b")!.start);
    // b's down exit leads to a, and a's up exit leads to b: fall in through it.
    const back = arrive(levels, scenes, b, { exit: 1, to: "a" }, { ...ship, vy: -300 });
    if ("error" in back) throw new Error(back.error);
    expect(back.body.y).toBeGreaterThan(1600);
    expect(back.body.vy).toBeLessThan(0);
  });

  it("falls back to the default arrival when the entrance is gone", () => {
    const lost = make("x", [up("exit-1", "b", "ghost")]);
    const arrival = arrive([lost, b], buildRouteScenes([lost, b]), lost, { exit: 0, to: "b" }, ship);
    if ("error" in arrival) throw new Error(arrival.error);
    expect(arrival.body).toEqual(scenes.get("b")!.start);
  });

  it("loops back into the same level at the named entrance", () => {
    const arrival = arrive(levels, scenes, b, { exit: 0, to: "b" }, ship);
    if ("error" in arrival) throw new Error(arrival.error);
    expect(arrival.index).toBe(1);
    expect(arrival.body).toMatchObject({ x: 160, y: 900, vx: 400, vy: 1500 });
  });

  it("says when the arrival entrance must be caught", () => {
    const caught = patchEnter(b, "enter-2", { mustCatch: true });
    const arrival = arrive([a, caught], buildRouteScenes([a, caught]), a, { exit: 0, to: "b" }, ship);
    if ("error" in arrival) throw new Error(arrival.error);
    expect(arrival.mustCatch).toBe(true);
    const plain = arrive(levels, scenes, a, { exit: 0, to: "b" }, ship);
    expect("error" in plain ? null : plain.mustCatch).toBe(false);
  });

  it("a same-level re-entry is soft: the run keeps its Borealis and counters", () => {
    const scene = scenes.get("b")!;
    const before = {
      ...createState({ ...scene, borealis: [{ id: "gem-1", x: 1, y: 1, pitch: "E4" as const, collected: true, homeX: 1 }] }),
      collected: 1,
      shots: 3,
      hardHits: 2,
      departed: { exit: 0, to: "b" },
    };
    const after = reenterLevel(before, { x: 160, y: 900, vx: 400, vy: 1500, restingOn: null }, "Looped back in");
    expect(after.departed).toBeNull();
    expect(after.collected).toBe(1);
    expect(after.borealis[0]!.collected).toBe(true);
    expect(after.shots).toBe(3);
    expect(after.body).toMatchObject({ x: 160, vx: 400 });
    // The run goes on from there.
    expect(advance(scene, after).body.x).toBeGreaterThan(160);
    // Travel to another level, by contrast, starts that level fresh.
    expect(enterLevel(scene, before, scene.start).collected).toBe(0);
  });
});

describe("game arrival", () => {
  const a = make("ent-a", [up("exit-1", "ent-b", "enter-2"), down("exit-2", "ent-b", "enter-2")]);
  const b = twoDoors("ent-b", [up("exit-1", "ent-b", "enter-2"), up("exit-2", "ent-a")]);
  const route = loadRouteText(serializeRoute([a, b]), "ent-route");
  const sceneOf = (id: string) => route.scenes.get(id)!;

  it("builds every entrance into the scene, origin first", () => {
    expect(sceneOf("ent-b").entrances.map((e) => e.id)).toEqual(["enter", "enter-2"]);
    expect(sceneOf("ent-b").start).toEqual(sceneOf("ent-b").entrances[0]!.body);
  });

  it("arrives at the named entrance, forward", () => {
    const result = gameArrive(route, sceneOf("ent-a"), { exit: 0, to: "ent-b" }, ship);
    expect(result).toMatchObject({
      kind: "enter",
      levelId: "ent-b",
      soft: false,
      forward: true,
      fallIn: false,
      entrance: "enter-2",
    });
    if (result.kind !== "enter") return;
    expect(result.body).toEqual({ x: 160, y: 900, vx: 400, vy: 1500, restingOn: null });
  });

  it("a down exit that names an entrance arrives there instead of falling in a door", () => {
    const result = gameArrive(route, sceneOf("ent-a"), { exit: 1, to: "ent-b" }, ship);
    expect(result).toMatchObject({ kind: "enter", forward: false, fallIn: false, entrance: "enter-2" });
    if (result.kind !== "enter") return;
    expect(result.body).toMatchObject({ x: 160, vx: 400 });
  });

  it("loops into the same level softly, at the named entrance instead of the start", () => {
    const result = gameArrive(route, sceneOf("ent-b"), { exit: 0, to: "ent-b" }, ship);
    expect(result).toMatchObject({ kind: "enter", levelId: "ent-b", soft: true, entrance: "enter-2" });
    if (result.kind !== "enter") return;
    expect(result.body).toMatchObject({ x: 160, y: 900, vx: 400, vy: 1500 });
    expect(result.body).not.toEqual(sceneOf("ent-b").start);
  });

  it("an exit that names no entrance arrives at the origin as before", () => {
    const result = gameArrive(route, sceneOf("ent-b"), { exit: 1, to: "ent-a" }, ship);
    expect(result).toMatchObject({ kind: "enter", levelId: "ent-a", entrance: null });
    if (result.kind !== "enter") return;
    expect(result.body).toEqual(sceneOf("ent-a").start);
  });
});

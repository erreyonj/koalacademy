import { describe, expect, it } from "vitest";
import { addBorealis, addExit, setEnter } from "../model";
import { playBlocker } from "../playtest/runtime";
import { createEditorStore } from "../store";
import {
  WORKSHOP_PITCHES,
  workshopChecks,
  workshopLayers,
  workshopLevel,
  workshopOptions,
  workshopProblems,
} from "../workshop";

function readyLevel() {
  let level = setEnter(workshopLevel(), { x: 10, y: 20, vx: 0, vy: 0 });
  level = addExit(level, {
    id: "exit-1",
    facing: "up",
    x0: 0,
    x1: 40,
    y0: 100,
    y1: 100,
  });
  for (const [index, pitch] of WORKSHOP_PITCHES.entries()) {
    level = addBorealis(level, { id: `gem-${index + 1}`, x: index, y: 1, pitch });
  }
  return level;
}

describe("workshop starter", () => {
  it("is a wide level waiting for an entrance and Borealis", () => {
    const level = workshopLevel();
    expect(level.view).toBe("wide");
    expect(level.enters).toHaveLength(0);
    expect(level.exits).toHaveLength(0);
    expect(level.borealis).toHaveLength(0);
    expect(playBlocker(level)).toBe("Place an enter point first.");
    expect(playBlocker(level, { requireExit: false })).toBe("Place an enter point first.");
    expect(workshopProblems(level)).toEqual([
      "Place an entrance.",
      "Place three Borealis: C, then E, then G.",
    ]);
  });

  it("offers the enter/exit tool and locks Borealis to C, E, G", () => {
    const store = createEditorStore(workshopLevel(), {
      requireExit: false,
      options: workshopOptions(),
      layers: workshopLayers(),
    });
    const state = store.getState();
    expect(state.requireExit).toBe(false);
    expect(state.options.borealis.sequence).toEqual(WORKSHOP_PITCHES);
    expect(state.options.terrain.mode).toBe("pencil");
    expect(state.options.enterExit).toEqual({ mode: "enter", simple: true });
    expect(state.layers.enterExit).toEqual({ visible: true, locked: false });
    store.dispatch({ type: "play", on: true });
    expect(store.getState().playing).toBe(false);
  });

  it("starts play with the Anachrometer armed", () => {
    const store = createEditorStore(
      setEnter(workshopLevel(), { x: 10, y: 20, vx: 0, vy: 0 }),
      {
        requireExit: false,
        startWithAnachrometer: true,
        options: workshopOptions(),
        layers: workshopLayers(),
      },
    );
    store.dispatch({ type: "play", on: true });
    expect(store.getState().playing).toBe(true);
    expect(store.getState().play.anachrometer).toBe(true);
  });
});

describe("workshop save checks", () => {
  it("accepts one entrance, one exit, and C, E, G in any order", () => {
    const level = readyLevel();
    expect(workshopChecks(level).every((check) => check.ok)).toBe(true);
    expect(workshopProblems(level)).toEqual([]);
  });

  it("refuses a set that is not C, E, and G", () => {
    let level = readyLevel();
    level = {
      ...level,
      borealis: level.borealis.map((gem, index) =>
        index === 1 ? { ...gem, pitch: "D4" } : gem,
      ),
    };
    expect(workshopProblems(level)).toEqual(["Place three Borealis: C, then E, then G."]);
  });

  it("lets a single level save without an exit", () => {
    const level = { ...readyLevel(), exits: [] };
    expect(workshopProblems(level)).toEqual([]);
    expect(workshopChecks(level).some((check) => check.id === "exit")).toBe(false);
  });

  it("requires an exit once the route has another level", () => {
    const level = { ...readyLevel(), exits: [] };
    expect(workshopProblems(level, { requireExit: true })).toEqual(["Place an exit."]);
  });
});

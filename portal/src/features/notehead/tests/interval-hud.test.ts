import { describe, expect, it } from "vitest";
import {
  emptyIntervalHud,
  INTERVAL_HUD_HOLD_S,
  intervalHudView,
  stepIntervalHud,
} from "../modules/interval-hud";
import type { PitchName } from "../modules/sim";

const notch: readonly PitchName[] = ["E4", "A4"];
const stairs: readonly PitchName[] = ["C4", "E4", "G4"];

describe("interval HUD persistence", () => {
  it("stays hidden until an interval is shown", () => {
    const mem = stepIntervalHud(emptyIntervalHud(), null, null, 1);
    expect(intervalHudView(mem).visible).toBe(false);
  });

  it("unlocks on a level fallback and keeps that order until a container", () => {
    let mem = stepIntervalHud(emptyIntervalHud(), null, notch, 1);
    expect(intervalHudView(mem)).toEqual({ visible: true, pitches: notch });
    mem = stepIntervalHud(mem, null, notch, INTERVAL_HUD_HOLD_S + 1);
    expect(intervalHudView(mem).pitches).toEqual(notch);
  });

  it("shows a container order, holds it after leaving, then empties", () => {
    let mem = stepIntervalHud(emptyIntervalHud(), notch, null, 0);
    expect(intervalHudView(mem).pitches).toEqual(notch);
    mem = stepIntervalHud(mem, null, null, 4);
    expect(intervalHudView(mem).pitches).toEqual(notch);
    mem = stepIntervalHud(mem, null, null, INTERVAL_HUD_HOLD_S);
    expect(intervalHudView(mem)).toEqual({ visible: true, pitches: [] });
  });

  it("decodes the next container after sitting empty", () => {
    let mem = stepIntervalHud(emptyIntervalHud(), notch, null, 0);
    mem = stepIntervalHud(mem, null, null, INTERVAL_HUD_HOLD_S);
    mem = stepIntervalHud(mem, stairs, null, 0);
    expect(intervalHudView(mem).pitches).toEqual(stairs);
  });
});

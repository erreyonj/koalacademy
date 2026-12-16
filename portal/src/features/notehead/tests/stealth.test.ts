import { describe, expect, it } from "vitest";
import {
  STEALTH_CAP,
  disengageStealth,
  engageStealth,
  idleStealth,
  stealthHud,
  stealthOpacity,
  stepStealth,
  toggleStealth,
} from "../modules/stealth";

describe("stealth", () => {
  it("engages full and clears on toggle off", () => {
    const on = engageStealth();
    expect(on).toEqual({ engaged: true, gauge: STEALTH_CAP });
    expect(toggleStealth(on)).toEqual(disengageStealth());
    expect(toggleStealth(idleStealth())).toEqual(on);
  });

  it("drains one point per second and stops at empty", () => {
    let state = engageStealth();
    state = stepStealth(state, 1);
    expect(state).toEqual({ engaged: true, gauge: STEALTH_CAP - 1 });
    state = stepStealth(state, 0.5);
    expect(state.gauge).toBeCloseTo(STEALTH_CAP - 1.5, 5);
    state = stepStealth({ engaged: true, gauge: 0.25 }, 1);
    expect(state).toEqual(disengageStealth());
  });

  it("shows a full meter once the 8th Tail is armed, before it is engaged", () => {
    expect(stealthHud(null, idleStealth())).toBeNull();
    expect(stealthHud("none", idleStealth())).toBeNull();
    expect(stealthHud("eighth", idleStealth())).toBe(STEALTH_CAP);
    expect(stealthHud("eighth", { engaged: true, gauge: 12 })).toBe(12);
  });

  it("does not drain while disengaged", () => {
    expect(stepStealth(idleStealth(), 10)).toEqual(idleStealth());
  });

  it("pulses opacity from a played-time clock", () => {
    expect(stealthOpacity(0, false)).toBeCloseTo(0.45, 5);
    expect(stealthOpacity(0.25, false)).toBeCloseTo(1, 5);
    expect(stealthOpacity(0.5, false)).toBeCloseTo(0.45, 5);
    expect(stealthOpacity(0, true)).toBe(0.7);
  });
});

import { describe, expect, it } from "vitest";
import {
  STEALTH_CAP,
  STEALTH_DECAY_PER_SEC,
  disengageStealth,
  engageStealth,
  idleStealth,
  stealthHud,
  stealthOpacity,
  stepStealth,
  toggleStealth,
} from "../modules/stealth";

describe("stealth", () => {
  it("engages full and keeps the leftover gauge when toggled off", () => {
    const on = engageStealth();
    expect(on).toEqual({ engaged: true, gauge: STEALTH_CAP });
    expect(toggleStealth(on)).toEqual({ engaged: false, gauge: STEALTH_CAP });
    expect(toggleStealth(idleStealth())).toEqual(on);
    const partial = { engaged: true, gauge: 32 };
    expect(toggleStealth(partial)).toEqual(disengageStealth(partial));
  });

  it("drains 8 per second and stops at empty", () => {
    let state = engageStealth();
    state = stepStealth(state, 1);
    expect(state).toEqual({ engaged: true, gauge: STEALTH_CAP - STEALTH_DECAY_PER_SEC });
    state = stepStealth(state, 0.5);
    expect(state.gauge).toBeCloseTo(STEALTH_CAP - STEALTH_DECAY_PER_SEC * 1.5, 5);
    state = stepStealth({ engaged: true, gauge: 0.25 }, 1);
    expect(state).toEqual({ engaged: false, gauge: 0 });
  });

  it("refills an empty bar and a partial bar at the same 8 per second", () => {
    const fromEmpty = stepStealth({ engaged: false, gauge: 0 }, 1);
    expect(fromEmpty).toEqual({ engaged: false, gauge: STEALTH_DECAY_PER_SEC });
    const fromPartial = stepStealth({ engaged: false, gauge: 32 }, 1);
    expect(fromPartial.gauge).toBeCloseTo(32 + STEALTH_DECAY_PER_SEC, 5);
    const fullAgain = stepStealth({ engaged: false, gauge: 0 }, STEALTH_CAP / STEALTH_DECAY_PER_SEC);
    expect(fullAgain).toEqual(idleStealth());
    expect(toggleStealth({ engaged: false, gauge: 32 })).toEqual({
      engaged: false,
      gauge: 32,
    });
    expect(toggleStealth(fullAgain)).toEqual(engageStealth());
  });

  it("shows a full meter once the 8th Tail is armed, before it is engaged", () => {
    expect(stealthHud(null, idleStealth())).toBeNull();
    expect(stealthHud("none", idleStealth())).toBeNull();
    expect(stealthHud("eighth", idleStealth())).toBe(STEALTH_CAP);
    expect(stealthHud("eighth", { engaged: true, gauge: 12 })).toBe(12);
    expect(stealthHud("eighth", { engaged: false, gauge: 32 })).toBe(32);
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

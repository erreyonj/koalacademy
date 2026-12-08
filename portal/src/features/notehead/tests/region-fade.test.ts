import { afterEach, describe, expect, it, vi } from "vitest";
import {
  REGION_FADE_HOLD_MS,
  REGION_FADE_IN_MS,
  REGION_FADE_OUT_MS,
  createRegionFade,
  regionVeilClass,
} from "../modules/region-fade";

describe("region fade", () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it("names the veil phase so the stylesheet can fade it", () => {
    expect(regionVeilClass("out")).toBe("notehead-region-veil is-out");
    expect(regionVeilClass("in")).toBe("notehead-region-veil is-in");
    expect(regionVeilClass("hold")).toBe("notehead-region-veil is-hold");
  });

  it("swaps only once the veil is opaque, then releases the hold", () => {
    vi.useFakeTimers();
    const phases: string[] = [];
    let swapped = 0;
    const fade = createRegionFade();
    fade.play({
      reduce: false,
      swap: () => {
        swapped += 1;
      },
      onPhase: (phase) => phases.push(phase),
    });
    expect(phases).toEqual(["out"]);
    expect(swapped).toBe(0);
    expect(fade.holding()).toBe(true);

    vi.advanceTimersByTime(REGION_FADE_OUT_MS);
    expect(swapped).toBe(1);
    expect(fade.phase()).toBe("hold");
    expect(fade.holding()).toBe(true);

    vi.advanceTimersByTime(REGION_FADE_HOLD_MS);
    expect(fade.phase()).toBe("in");
    expect(fade.holding()).toBe(false);

    vi.advanceTimersByTime(REGION_FADE_IN_MS);
    expect(fade.phase()).toBe("idle");
  });

  it("swaps immediately when motion is reduced", () => {
    const phases: string[] = [];
    let swapped = 0;
    const fade = createRegionFade();
    fade.play({
      reduce: false,
      swap: () => {
        swapped += 1;
      },
      onPhase: (phase) => phases.push(phase),
    });
    fade.play({
      reduce: true,
      swap: () => {
        swapped += 1;
      },
      onPhase: (phase) => phases.push(phase),
    });
    expect(swapped).toBe(1);
    expect(fade.phase()).toBe("idle");
    expect(fade.holding()).toBe(false);
    expect(phases.at(-1)).toBe("idle");
  });

  it("keeps the latest destination when another region is requested while fading out", () => {
    vi.useFakeTimers();
    const landed: string[] = [];
    const fade = createRegionFade();
    fade.play({
      reduce: false,
      swap: () => landed.push("stairs"),
      onPhase: () => {},
    });
    fade.play({
      reduce: false,
      swap: () => landed.push("zig"),
      onPhase: () => {},
    });
    vi.advanceTimersByTime(REGION_FADE_OUT_MS);
    expect(landed).toEqual(["zig"]);
  });

  it("lands a region requested while the veil is already black", () => {
    vi.useFakeTimers();
    const landed: string[] = [];
    const fade = createRegionFade();
    fade.play({
      reduce: false,
      swap: () => landed.push("stairs"),
      onPhase: () => {},
    });
    vi.advanceTimersByTime(REGION_FADE_OUT_MS);
    fade.play({
      reduce: false,
      swap: () => landed.push("zig"),
      onPhase: () => {},
    });
    expect(landed).toEqual(["stairs", "zig"]);
    expect(fade.holding()).toBe(true);
  });
});

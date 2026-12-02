import { describe, expect, it } from "vitest";
import { BOOT_GROUPS, noteheadBootItems } from "../modules/boot";

describe("notehead boot manifest", () => {
  const landscape = noteheadBootItems(false);
  const portrait = noteheadBootItems(true);

  it("covers video, theme, atmosphere and effects, each under a listed group", () => {
    for (const group of BOOT_GROUPS) {
      expect(landscape.some((item) => item.group === group)).toBe(true);
    }
    for (const item of landscape) {
      expect(BOOT_GROUPS as readonly string[]).toContain(item.group);
    }
  });

  it("lists the big files first so they start first", () => {
    expect(landscape[0]!.kind).toBe("video");
    const firstEffect = landscape.findIndex((i) => i.group === "Sound effects");
    const lastBig = Math.max(
      ...landscape.map((item, i) => (item.group === "Sound effects" ? -1 : i)),
    );
    expect(lastBig).toBeLessThan(firstEffect);
  });

  it("never lists a file twice", () => {
    const srcs = landscape.map((item) => item.src);
    expect(new Set(srcs).size).toBe(srcs.length);
  });

  it("loads the sky file for this orientation", () => {
    const skyLandscape = landscape.filter((i) => i.kind === "video");
    const skyPortrait = portrait.filter((i) => i.kind === "video");
    expect(skyLandscape.length).toBeGreaterThan(0);
    expect(skyPortrait.length).toBe(skyLandscape.length);
    expect(skyPortrait.map((i) => i.src)).not.toEqual(
      skyLandscape.map((i) => i.src),
    );
  });
});

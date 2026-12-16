import { describe, expect, it } from "vitest";
import { BOOT_GROUPS, noteheadBootItems } from "../modules/boot";

describe("notehead boot manifest", () => {
  const items = noteheadBootItems();

  it("covers theme, atmosphere and effects, each under a listed group", () => {
    for (const group of BOOT_GROUPS) {
      expect(items.some((item) => item.group === group)).toBe(true);
    }
    for (const item of items) {
      expect(BOOT_GROUPS as readonly string[]).toContain(item.group);
    }
  });

  it("lists the big files first so they start first", () => {
    expect(items[0]!.kind).toBe("audio");
    expect(items.some((item) => item.kind === "video")).toBe(false);
    const firstEffect = items.findIndex((i) => i.group === "Sound effects");
    const lastBig = Math.max(
      ...items.map((item, i) => (item.group === "Sound effects" ? -1 : i)),
    );
    expect(lastBig).toBeLessThan(firstEffect);
  });

  it("never lists a file twice", () => {
    const srcs = items.map((item) => item.src);
    expect(new Set(srcs).size).toBe(srcs.length);
  });
});

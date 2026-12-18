import { describe, expect, it } from "vitest";
import {
  FLASH_CELL,
  flashFor,
  flashPatternOf,
  patternSeed,
} from "../modules/terrain-pattern";
import {
  DEFAULT_TERRAIN_STYLE_ID,
  TERRAIN_STYLES,
  isTerrainStyleId,
  resolveTerrainStyleId,
} from "../modules/terrain-styles";
import { TERRAIN_TEXTURES, terrainTextureFor } from "../modules/terrain-textures";
import type { Mass } from "../modules/terrain";

const BOX = { minX: 20, maxX: 140, minY: 40, maxY: 160 };

function mass(id: string): Mass {
  return {
    id,
    outline: [
      { x: 20, y: 40 },
      { x: 140, y: 40 },
      { x: 140, y: 160 },
      { x: 20, y: 160 },
    ],
    ticks: [],
  };
}

describe("terrain styles", () => {
  it("lists ink first and resolves unknown ids to it", () => {
    expect(TERRAIN_STYLES[0]!.id).toBe("ink");
    expect(DEFAULT_TERRAIN_STYLE_ID).toBe("ink");
    for (const id of ["flash", "flash-invert", "ember", "veil", "pulse", "sand"]) {
      expect(isTerrainStyleId(id)).toBe(true);
      expect(resolveTerrainStyleId(id)).toBe(id);
    }
    expect(isTerrainStyleId("nope")).toBe(false);
    expect(resolveTerrainStyleId(undefined)).toBe("ink");
    expect(resolveTerrainStyleId("nope")).toBe("ink");
  });

  it("maps each textured style to a tile and returns null for vector styles", () => {
    expect(terrainTextureFor(undefined)).toBeNull();
    expect(terrainTextureFor("ink")).toBeNull();
    expect(terrainTextureFor("flash")).toBeNull();
    expect(terrainTextureFor("flash-invert")).toBeNull();
    for (const id of ["ember", "veil", "pulse", "sand"]) {
      const tex = terrainTextureFor(id);
      expect(tex).toBe(TERRAIN_TEXTURES[id]);
      expect(tex?.src).toBeTruthy();
      expect(tex?.tile).toBeGreaterThan(0);
      expect(tex?.rim).toMatch(/^#/);
    }
  });
});

describe("flash pattern", () => {
  it("is the same for the same seed and differs between seeds", () => {
    const a = flashFor(BOX, 7);
    expect(flashFor(BOX, 7)).toEqual(a);
    expect(flashFor(BOX, 8).cracks).not.toEqual(a.cracks);
  });

  it("makes straight two-point cracks and triangular wedges", () => {
    const { cracks, wedges } = flashFor(BOX, 3);
    expect(cracks.length).toBeGreaterThan(10);
    expect(wedges.length).toBeGreaterThan(0);
    for (const crack of cracks) expect(crack).toHaveLength(2);
    for (const wedge of wedges) expect(wedge).toHaveLength(3);
  });

  it("stays within a cell or two of the box and has no repeated cracks", () => {
    const { cracks } = flashFor(BOX, 5);
    const slack = FLASH_CELL * 3;
    const keys = new Set<string>();
    for (const [a, b] of cracks) {
      for (const p of [a!, b!]) {
        expect(p.x).toBeGreaterThan(BOX.minX - slack);
        expect(p.x).toBeLessThan(BOX.maxX + slack);
        expect(p.y).toBeGreaterThan(BOX.minY - slack);
        expect(p.y).toBeLessThan(BOX.maxY + slack);
      }
      const key = [a!, b!]
        .map((p) => `${p.x.toFixed(1)},${p.y.toFixed(1)}`)
        .sort()
        .join("|");
      expect(keys.has(key)).toBe(false);
      keys.add(key);
    }
  });

  it("keeps its cracks where they were when the box grows", () => {
    const small = flashFor(BOX, 9).cracks;
    const wide = flashFor({ ...BOX, maxX: 260 }, 9).cracks;
    const wideKeys = new Set(wide.map(([a, b]) => `${a!.x},${a!.y}|${b!.x},${b!.y}`));
    const kept = small.filter(([a, b]) => wideKeys.has(`${a!.x},${a!.y}|${b!.x},${b!.y}`));
    expect(kept.length).toBeGreaterThan(small.length * 0.7);
  });

  it("caches per mass and seeds from the id", () => {
    const rock = mass("rock-a");
    expect(flashPatternOf(rock)).toBe(flashPatternOf(rock));
    expect(patternSeed("rock-a")).toBe(patternSeed("rock-a"));
    expect(patternSeed("rock-a")).not.toBe(patternSeed("rock-b"));
  });
});

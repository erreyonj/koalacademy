/**
 * Seamless tile images for textured terrain styles (`terrain-styles.ts`).
 * Kept separate from the style catalog so pure model/validation code does not
 * pull in asset URLs.
 */
import { resolveTerrainStyleId } from "./terrain-styles";

export interface TerrainTexture {
  /** Tile asset URL (`new URL(..., import.meta.url).href`). */
  src: string;
  /** Tile width and height in SVG view units (shared world grid via userSpaceOnUse). */
  tile: number;
  /** Solid backing fill painted under the pattern so rocks never flash clear before decode. */
  base: string;
  /** Outline rim color drawn on top of the rock edge. */
  rim: string;
}

export const TERRAIN_TEXTURES: Readonly<Record<string, TerrainTexture>> = {
  ember: {
    src: new URL("../assets/terrain/ember-topo.jpg", import.meta.url).href,
    tile: 160,
    base: "#130c08",
    rim: "#d96a1c",
  },
  veil: {
    src: new URL("../assets/terrain/iridescent-veil.jpg", import.meta.url).href,
    tile: 180,
    base: "#1f283b",
    rim: "#7fa4be",
  },
  pulse: {
    src: new URL("../assets/terrain/pulse-waves.jpg", import.meta.url).href,
    tile: 160,
    base: "#2b0c21",
    rim: "#6fd4f2",
  },
  sand: {
    src: new URL("../assets/terrain/sand.jpg", import.meta.url).href,
    tile: 160,
    base: "#b69362",
    rim: "#9c7344",
  },
};

/** The tile descriptor for a style id, or null for vector-only styles (ink, flash, flash-invert). */
export function terrainTextureFor(
  styleId: string | undefined,
): TerrainTexture | null {
  return TERRAIN_TEXTURES[resolveTerrainStyleId(styleId)] ?? null;
}

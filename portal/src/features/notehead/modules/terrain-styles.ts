/**
 * Looks a level's rock can wear. Drawn by `TerrainMass` as either vector art
 * (`ink`, `flash`, `flash-invert`) or a seamless world-space tile (`terrain-textures.ts`).
 * The id is what a level file stores. Add an entry here, then teach
 * `TerrainMass` (or `terrain-textures.ts`) to draw it.
 */
export interface TerrainStyle {
  id: string;
  label: string;
  hint: string;
}

export const TERRAIN_STYLES: readonly TerrainStyle[] = [
  { id: "ink", label: "Ink", hint: "Solid dark rock, score marks along the faces" },
  { id: "flash", label: "Flash", hint: "Cracked facets with tapered gaps and score marks" },
  {
    id: "flash-invert",
    label: "Flash invert",
    hint: "The same cracks as Flash, on a light rock that holds against a light sky",
  },
  { id: "ember", label: "Ember", hint: "Obsidian crust with glowing orange topographic contours" },
  { id: "veil", label: "Veil", hint: "Flowing indigo, peach, and ice-blue silk filaments" },
  { id: "pulse", label: "Pulse", hint: "Luminous crimson and electric cyan flowing waves" },
  { id: "sand", label: "Sand", hint: "Sunlit wind-rippled desert sand" },
];

export const DEFAULT_TERRAIN_STYLE_ID = TERRAIN_STYLES[0]!.id;

export function isTerrainStyleId(id: string): boolean {
  return TERRAIN_STYLES.some((style) => style.id === id);
}

/** Unknown or missing ids fall back to ink, so an old level still plays. */
export function resolveTerrainStyleId(id: string | undefined): string {
  return id && isTerrainStyleId(id) ? id : DEFAULT_TERRAIN_STYLE_ID;
}

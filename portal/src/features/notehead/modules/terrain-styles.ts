/**
 * Looks a level's rock can wear. Both are vector art drawn by `TerrainMass`:
 * no image files, so a style scales and recolors like the ink does.
 * The id is what a level file stores. Add an entry here, then teach
 * `TerrainMass` to draw it.
 */
export interface TerrainStyle {
  id: string;
  label: string;
  hint: string;
}

export const TERRAIN_STYLES: readonly TerrainStyle[] = [
  { id: "ink", label: "Ink", hint: "Solid dark rock, score marks along the faces" },
  { id: "flash", label: "Flash", hint: "Cracked facets with tapered gaps and score marks" },
];

export const DEFAULT_TERRAIN_STYLE_ID = TERRAIN_STYLES[0]!.id;

export function isTerrainStyleId(id: string): boolean {
  return TERRAIN_STYLES.some((style) => style.id === id);
}

/** Unknown or missing ids fall back to ink, so an old level still plays. */
export function resolveTerrainStyleId(id: string | undefined): string {
  return id && isTerrainStyleId(id) ? id : DEFAULT_TERRAIN_STYLE_ID;
}

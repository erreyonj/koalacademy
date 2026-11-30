/**
 * Backgrounds a level can show. Add an entry here, then give it a file in
 * `VideoSky`. A background can ship a portrait file; otherwise portrait
 * turns the landscape master 90° clockwise.
 * The id is what a level file stores, so a builder can swap backgrounds
 * without the file pointing at an asset path.
 */
export interface SkyBg {
  id: string;
  label: string;
}

export const SKY_BGS: readonly SkyBg[] = [
  { id: "motion-1", label: "Motion 1" },
  { id: "motion-2", label: "Motion 2" },
  { id: "motion-3", label: "Motion 3" },
];

export const DEFAULT_SKY_ID = SKY_BGS[0]!.id;

export function isSkyBgId(id: string): boolean {
  return SKY_BGS.some((bg) => bg.id === id);
}

/** Unknown or missing ids fall back to the default, so an old level still plays. */
export function resolveSkyId(id: string | undefined): string {
  return id && isSkyBgId(id) ? id : DEFAULT_SKY_ID;
}

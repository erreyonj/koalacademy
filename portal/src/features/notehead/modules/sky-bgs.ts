/**
 * Parallax skies a level can show. The id is what a level file stores.
 * Night is the default and is left out of the file.
 * Older files named motion-1, motion-2, or motion-3 still load, as Night.
 */
export interface SkyNebula {
  core: string;
  halo: string;
}

export interface SkyTheme {
  id: string;
  label: string;
  top: string;
  bottom: string;
  stars: readonly [string, string, string];
  nebulas: readonly [SkyNebula, SkyNebula, SkyNebula];
  /** Dark cores and bright halos on a light field. */
  invert?: boolean;
}

export const SKY_THEMES: readonly SkyTheme[] = [
  {
    id: "night",
    label: "Night",
    top: "#060a13",
    bottom: "#0b111d",
    stars: ["#ffffff", "#d6e6ff", "#a9c9f5"],
    nebulas: [
      { core: "#6e7f93", halo: "#6e7f93" },
      { core: "#c9743a", halo: "#c9743a" },
      { core: "#4d6280", halo: "#8aa0b8" },
    ],
  },
  {
    id: "ion",
    label: "Ion",
    top: "#100818",
    bottom: "#1a1030",
    stars: ["#f4f0ff", "#c9b6ff", "#9ad7ff"],
    nebulas: [
      { core: "#3a1d6e", halo: "#7c5cff" },
      { core: "#123a4a", halo: "#5ee7ff" },
      { core: "#4a1868", halo: "#d08cff" },
    ],
  },
  {
    id: "ember",
    label: "Ember",
    top: "#140a08",
    bottom: "#24120c",
    stars: ["#fff4e8", "#ffd0a8", "#ffb0c0"],
    nebulas: [
      { core: "#6a2410", halo: "#e07040" },
      { core: "#4a1020", halo: "#d4546a" },
      { core: "#3a2010", halo: "#f0a060" },
    ],
  },
  {
    id: "hard-invert",
    label: "Hard invert",
    top: "#fbfaf7",
    bottom: "#fffdf8",
    stars: ["#1a2348", "#6a1844", "#0c4a5c"],
    invert: true,
    nebulas: [
      { core: "#1b1464", halo: "#5aa7ff" },
      { core: "#9d1248", halo: "#ffb14a" },
      { core: "#3b146e", halo: "#6ee7a8" },
    ],
  },
];

/** Menu rows. Same order as the themes. */
export const SKY_BGS: readonly { id: string; label: string }[] = SKY_THEMES.map(({ id, label }) => ({
  id,
  label,
}));

export const DEFAULT_SKY_ID = "night";

const LEGACY_SKY_IDS = new Set(["motion-1", "motion-2", "motion-3"]);

export function isLegacySkyId(id: string): boolean {
  return LEGACY_SKY_IDS.has(id);
}

export function isSkyBgId(id: string): boolean {
  return isLegacySkyId(id) || SKY_THEMES.some((theme) => theme.id === id);
}

export function skyTheme(id: string | undefined): SkyTheme {
  const resolved = resolveSkyId(id);
  return SKY_THEMES.find((theme) => theme.id === resolved) ?? SKY_THEMES[0]!;
}

/** Unknown or retired ids fall back to Night, so an old level still plays. */
export function resolveSkyId(id: string | undefined): string {
  if (!id || isLegacySkyId(id)) return DEFAULT_SKY_ID;
  return isSkyBgId(id) ? id : DEFAULT_SKY_ID;
}

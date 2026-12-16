/**
 * What Notehead needs on disk before the first frame: the theme, the space
 * atmosphere and every sound effect. The sky is drawn, so nothing is downloaded
 * for it. The boot screen fetches these so the run starts with audio already
 * playing.
 */
import {
  preloadAssets,
  type PreloadItem,
  type PreloadSnapshot,
} from "../../games/asset-preload";
import { AUDIO_PRELOAD, THEME_SRC } from "./audio";

export const BOOT_GROUPS = [
  "Music",
  "Atmosphere",
  "Sound effects",
] as const;

/** Music and atmosphere first, small effects after. A file is listed once. */
export function noteheadBootItems(): PreloadItem[] {
  const [ambience, ...effects] = AUDIO_PRELOAD;
  const items: PreloadItem[] = [
    {
      id: "theme",
      label: "Theme music",
      group: "Music",
      src: THEME_SRC,
      kind: "audio",
    },
    { ...ambience!, kind: "audio" },
    ...effects.map<PreloadItem>((item) => ({ ...item, kind: "audio" })),
  ];
  const seen = new Set<string>();
  return items.filter((item) => {
    if (seen.has(item.src)) return false;
    seen.add(item.src);
    return true;
  });
}

export function preloadNotehead(
  onUpdate: (snapshot: PreloadSnapshot) => void,
): Promise<PreloadSnapshot> {
  return preloadAssets(noteheadBootItems(), onUpdate);
}

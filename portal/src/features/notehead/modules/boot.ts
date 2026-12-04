/**
 * What Notehead needs on disk before the first frame: the sky video for the
 * route's levels (in this device's orientation), the theme, the space
 * atmosphere and every sound effect. The boot screen downloads these so the
 * run starts with video and audio already playing.
 */
import {
  preloadAssets,
  type PreloadItem,
  type PreloadSnapshot,
} from "../../games/asset-preload";
import { getRoute } from "../routes/registry";
import { AUDIO_PRELOAD, THEME_SRC } from "./audio";
import { resolveSkyId, SKY_BGS } from "./sky-bgs";
import { skySource } from "./sky-clips";

/** The route the game plays. */
export const BOOT_ROUTE_ID = "tutorial-world";

export const BOOT_GROUPS = [
  "Sky video",
  "Music",
  "Atmosphere",
  "Sound effects",
] as const;

function isPortrait(): boolean {
  return typeof window !== "undefined" && window.innerHeight > window.innerWidth;
}

/** Big files first (video, music, atmosphere), small effects after. */
export function noteheadBootItems(portrait = isPortrait()): PreloadItem[] {
  const skyIds = [
    ...new Set(getRoute(BOOT_ROUTE_ID).levels.map((level) => resolveSkyId(level.sky))),
  ];
  const sky = skyIds.map<PreloadItem>((id) => ({
    id: `sky-${id}`,
    label: SKY_BGS.find((bg) => bg.id === id)?.label ?? id,
    group: "Sky video",
    src: skySource(id, portrait).src,
    kind: "video",
  }));
  const [ambience, ...effects] = AUDIO_PRELOAD;
  return [
    ...sky,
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
}

export function preloadNotehead(
  onUpdate: (snapshot: PreloadSnapshot) => void,
): Promise<PreloadSnapshot> {
  return preloadAssets(noteheadBootItems(), onUpdate);
}

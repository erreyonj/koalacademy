import { resolveSkyId } from "./sky-bgs";

export interface SkyClip {
  landscape: string;
  /** Already framed for portrait. Absent means rotate the landscape master. */
  portrait?: string;
}

/** The video file behind each sky id in `sky-bgs`. */
export const SKY_CLIPS: Record<string, SkyClip> = {
  "motion-1": {
    landscape: new URL("../assets/sky/motion-1.mp4", import.meta.url).href,
    portrait: new URL("../assets/sky/motion-1-portrait.mp4", import.meta.url)
      .href,
  },
  "motion-2": {
    landscape: new URL("../assets/sky/motion-2.mp4", import.meta.url).href,
    portrait: new URL("../assets/sky/motion-2-portrait.mp4", import.meta.url)
      .href,
  },
  "motion-3": {
    landscape: new URL(
      "../assets/sky/Notehead v.05-motion-bg-3.mp4",
      import.meta.url,
    ).href,
    portrait: new URL(
      "../assets/sky/Notehead v.05-motion-bg90dcw-3.mp4",
      import.meta.url,
    ).href,
  },
};

/**
 * The file a sky plays in the given orientation. `turn` is true when portrait
 * has no file of its own, so the landscape master is turned 90° instead.
 */
export function skySource(
  skyId: string | undefined,
  portrait: boolean,
): { src: string; turn: boolean } {
  const clip = SKY_CLIPS[resolveSkyId(skyId)] ?? SKY_CLIPS[resolveSkyId(undefined)]!;
  return {
    src: portrait ? (clip.portrait ?? clip.landscape) : clip.landscape,
    turn: portrait && !clip.portrait,
  };
}

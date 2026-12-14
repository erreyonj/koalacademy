import { BIG_KID_AGAIN } from "./big-kid-again";
import { HELLO } from "./hello";
import type { SongScore } from "./score";

export const SONG_SCORES: SongScore[] = [HELLO, BIG_KID_AGAIN];

export function songById(id: string): SongScore | undefined {
  return SONG_SCORES.find((song) => song.id === id);
}

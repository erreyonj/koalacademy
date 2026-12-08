import { splitPitch } from "./key";
import type { ScoreExcerpt } from "./types";

/**
 * Notes whose letter, in note order (rests skipped), matches that index of
 * the Solve target. Octave does not matter. Keys are `measureIndex:eventIndex`.
 */
export function lockedEventKeys(score: ScoreExcerpt, target: string): Set<string> {
  const targetLetters = target.toUpperCase().replace(/[^A-G]/g, "").split("");
  const keys = new Set<string>();
  let noteIndex = 0;
  score.measures.forEach((measure, measureIndex) => {
    measure.events.forEach((event, eventIndex) => {
      if (event.kind !== "note") return;
      const letter = splitPitch(event.pitch).letter.toUpperCase();
      if (targetLetters[noteIndex] === letter) {
        keys.add(`${measureIndex}:${eventIndex}`);
      }
      noteIndex += 1;
    });
  });
  return keys;
}

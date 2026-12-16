/**
 * Whether this browser has finished the tutorial once. The stairs exit that
 * leads to Watchers does not read this: it stays a loop until this run has
 * the 8th Tail.
 */
const KEY = "notehead.tutorial-complete";

let done = false;

export function tutorialComplete(): boolean {
  if (done) return true;
  if (typeof window === "undefined") return false;
  try {
    done = window.localStorage.getItem(KEY) === "1";
  } catch {
    done = false;
  }
  return done;
}

export function markTutorialComplete(): void {
  done = true;
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(KEY, "1");
  } catch {
    // Private mode can refuse storage. This session still counts as done.
  }
}

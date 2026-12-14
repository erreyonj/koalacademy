/**
 * Whether this browser has finished the tutorial once. Exit 4 on the stairs
 * loops back into the level until then, and leaves for Watchers after.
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

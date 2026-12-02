"use client";

import { useSyncExternalStore } from "react";
import {
  DEFAULT_SETTINGS,
  settingsStore,
  type NoteheadSettings,
} from "../modules/settings";

/**
 * The player's settings. The server render and first client render use the
 * defaults, so what was saved on this device never causes a hydration mismatch.
 */
export function useSettings(): NoteheadSettings {
  return useSyncExternalStore(
    settingsStore.subscribe,
    settingsStore.get,
    () => DEFAULT_SETTINGS,
  );
}

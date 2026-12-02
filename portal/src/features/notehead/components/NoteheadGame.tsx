"use client";

import { GameFullscreenShell } from "@/features/games/GameFullscreenShell";
import { BOOT_GROUPS, preloadNotehead } from "../modules/boot";
import { NoteheadApp } from "./NoteheadApp";

/**
 * Notehead behind its boot screen. The shell holds the game back until every
 * sky video, the theme, the atmosphere and the sound effects are on this device.
 */
export function NoteheadGame() {
  return (
    <GameFullscreenShell
      title="Notehead"
      bootLabel="Warming the launch band"
      theme="notehead"
      exitNote="This sandbox keeps the ship at the launch site. You can return anytime from Games."
      preload={{ groups: BOOT_GROUPS, run: preloadNotehead }}
    >
      <NoteheadApp />
    </GameFullscreenShell>
  );
}

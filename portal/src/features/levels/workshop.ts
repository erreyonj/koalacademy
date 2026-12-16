/**
 * The student workshop: one wide level, and Borealis locked to C, E, G.
 * The full editor stays on its own route.
 */
import { COHORTS, type Cohort } from "../behavior/types";
import { defaultLayers } from "./geometry";
import { createLevel, validateLevel } from "./model";
import { defaultOptions, type EditorOptions, type ToolId } from "./store";
import type { Layers, LevelFile, PitchName } from "./types";

/** Place order. The octave is the game's pitch name; the menu says C, E, G. */
export const WORKSHOP_PITCHES: readonly PitchName[] = ["C4", "E4", "G4"];

export const WORKSHOP_TOOLS: readonly ToolId[] = [
  "select",
  "terrain",
  "band",
  "borealis",
  "enter-exit",
];

export const WORKSHOP_CLASSES: readonly Cohort[] = COHORTS;

/** This browser's copy of one student's level. Never the teacher editor key. */
export function workshopDraftKey(studentId: string): string {
  const id = studentId.replace(/[^a-zA-Z0-9-]/g, "") || "local";
  return `koalacademy.notehead.workshop.v1.${id}`;
}

export const WORKSHOP_WHO_KEY = "koalacademy.notehead.workshop.who";

export interface WorkshopWho {
  pin: string;
  classId: string;
  studentId: string;
  name: string;
}

export function loadWorkshopWho(): WorkshopWho | null {
  try {
    const raw = localStorage.getItem(WORKSHOP_WHO_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<WorkshopWho>;
    if (!parsed.pin || !parsed.classId || !parsed.studentId || !parsed.name) return null;
    return {
      pin: parsed.pin,
      classId: parsed.classId,
      studentId: parsed.studentId,
      name: parsed.name,
    };
  } catch {
    return null;
  }
}

export function saveWorkshopWho(who: WorkshopWho | null): void {
  try {
    if (!who) localStorage.removeItem(WORKSHOP_WHO_KEY);
    else localStorage.setItem(WORKSHOP_WHO_KEY, JSON.stringify(who));
  } catch {
    // Private mode: they sign in again next time.
  }
}

/** A wide level with no entrance, exit, or Borealis yet. */
export function workshopLevel(): LevelFile {
  return createLevel("workshop", "wide");
}

export function workshopOptions(): EditorOptions {
  return {
    ...defaultOptions(),
    terrain: { mode: "pencil" },
    borealis: { pitch: "C4", mode: "place", sequence: WORKSHOP_PITCHES },
    enterExit: { mode: "enter", simple: true },
  };
}

/** Zones and enemies stay off the student desk. Enter and exit are on it. */
export function workshopLayers(): Layers {
  const layers = defaultLayers();
  return {
    ...layers,
    zones: { visible: false, locked: true },
    enterExit: { visible: true, locked: false },
    enemies: { visible: false, locked: true },
  };
}

export interface WorkshopCheck {
  id: "enter" | "exit" | "borealis";
  ok: boolean;
  /** What Save asks for while this is still open. */
  need: string;
}

function borealisReady(level: LevelFile): boolean {
  if (level.borealis.length !== WORKSHOP_PITCHES.length) return false;
  const have = level.borealis.map((gem) => gem.pitch).sort();
  const want = [...WORKSHOP_PITCHES].sort();
  return have.every((pitch, index) => pitch === want[index]);
}

/**
 * The student level is ready to save when every check is met. An exit is
 * required only once the route has more than one level.
 */
export function workshopChecks(
  level: LevelFile,
  opts?: { requireExit?: boolean },
): WorkshopCheck[] {
  const checks: WorkshopCheck[] = [
    { id: "enter", ok: level.enters.length > 0, need: "Place an entrance." },
  ];
  if (opts?.requireExit) {
    checks.push({ id: "exit", ok: level.exits.length > 0, need: "Place an exit." });
  }
  checks.push({
    id: "borealis",
    ok: borealisReady(level),
    need: "Place three Borealis: C, then E, then G.",
  });
  return checks;
}

/**
 * Reasons Save must refuse. The checklist sentences come first; structural
 * file errors follow so a broken level cannot be stored either.
 */
export function workshopProblems(
  level: LevelFile,
  opts?: { requireExit?: boolean },
): string[] {
  const missing = workshopChecks(level, opts)
    .filter((check) => !check.ok)
    .map((check) => check.need);
  return [...missing, ...validateLevel(level)];
}

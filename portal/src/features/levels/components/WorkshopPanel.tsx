"use client";

import { useState } from "react";
import { clsx } from "clsx";
import type { LedgeKind } from "../../notehead/modules/sim";
import { DEFAULT_SKELETON, type SkeletonOptions } from "../skeleton";
import type { EditorState, EditorStore } from "../store";
import { workshopChecks } from "../workshop";
import { EditorExit } from "./EditorExit";
import { generatedTerrain, TerrainGenerate } from "./TerrainGenerate";
import { Section, button } from "./fields";

const KINDS: LedgeKind[] = ["band", "step", "block", "void"];

const TERRAIN_MODES = [
  ["points", "Points"],
  ["pencil", "Pencil"],
  ["erase", "Erase"],
] as const;

/** The student desk: save, terrain style lives in the other sidebar, generate here. */
export function WorkshopPanel({
  store,
  state,
  remote,
  studentName,
  saving,
  saveNote,
  onSave,
  onSignOut,
}: {
  store: EditorStore;
  state: EditorState;
  remote: boolean;
  studentName: string;
  saving: boolean;
  saveNote: string | null;
  onSave: () => void;
  onSignOut: () => void;
}) {
  const { level, options } = state;
  const edit = (next: typeof level) => store.dispatch({ type: "edit", level: next });
  const setOptions = (next: typeof options) => store.dispatch({ type: "options", options: next });
  const [skeleton, setSkeleton] = useState<SkeletonOptions>(DEFAULT_SKELETON);
  const terrainLocked = state.layers.terrain.locked;
  const placed = level.borealis.length;
  const checks = workshopChecks(level, { requireExit: state.library.length > 1 });

  return (
    <div
      className="flex h-full w-72 shrink-0 flex-col border-l border-zinc-800 bg-zinc-950 text-zinc-100"
      data-testid="workshop-panel"
    >
      <div className="flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto p-3">
      <Section title={remote ? studentName || "Your level" : "This computer"}>
        <p className="text-[10px] leading-snug text-zinc-500">
          {remote
            ? "Save stores this level under your name. A refresh on this computer also keeps the latest drawing."
            : "This draft stays on this computer."}
        </p>
        <p className="text-xs text-zinc-400">
          Borealis {placed}/3 · C, E, G
        </p>
        <ul className="flex flex-col gap-0.5 text-[10px] leading-snug" data-testid="workshop-requirements">
          {checks.map((check) => (
            <li key={check.id} data-ok={check.ok ? "yes" : "no"} className={check.ok ? "text-emerald-300" : "text-amber-200"}>
              {check.ok ? "Ready" : "Needed"} · {check.need}
            </li>
          ))}
        </ul>
        {remote && (
          <button type="button" className={button} disabled={saving} onClick={onSave} data-testid="workshop-save">
            {saving ? "Saving…" : "Save"}
          </button>
        )}
        {remote && (
          <button type="button" className={button} onClick={onSignOut}>
            Not me
          </button>
        )}
        {saveNote && <p className="text-xs text-amber-300">{saveNote}</p>}
      </Section>

      <Section title="Generate">
        <TerrainGenerate
          skeleton={skeleton}
          onSkeleton={setSkeleton}
          terrainLocked={terrainLocked}
          onGenerate={() => {
            if (terrainLocked) return;
            const next = generatedTerrain(level, skeleton);
            if (next) edit(next);
          }}
        />
      </Section>

      {state.tool === "enter-exit" && (
        <Section title="Enter / Exit">
          <p className="text-[10px] leading-snug text-zinc-500">
            One entrance, then one exit. Click to place. Drag the entrance to move it. Press E to switch.
          </p>
          <div className="flex gap-1">
            {(["enter", "exit"] as const).map((mode) => (
              <button
                key={mode}
                type="button"
                aria-pressed={options.enterExit.mode === mode}
                className={clsx(button, options.enterExit.mode === mode && "border-sky-400 bg-sky-500/20")}
                onClick={() => setOptions({ ...options, enterExit: { ...options.enterExit, mode } })}
                data-testid={`workshop-enter-exit-${mode}`}
              >
                {mode === "enter" ? "Entrance" : "Exit"}
              </button>
            ))}
          </div>
        </Section>
      )}

      {state.tool === "terrain" && (
        <Section title="Terrain">
          <div className="flex gap-1">
            {TERRAIN_MODES.map(([mode, text]) => (
              <button
                key={mode}
                type="button"
                data-testid={`terrain-mode-${mode}`}
                aria-pressed={(options.terrain?.mode ?? "points") === mode}
                className={clsx(
                  button,
                  (options.terrain?.mode ?? "points") === mode && "border-sky-400 bg-sky-500/20",
                )}
                onClick={() => {
                  if (state.draft && state.draft.kind !== "container" && state.draft.kind !== "zone") {
                    store.dispatch({ type: "draft", draft: null });
                  }
                  setOptions({ ...options, terrain: { mode } });
                }}
              >
                {text}
              </button>
            ))}
          </div>
        </Section>
      )}

      {state.tool === "band" && (
        <Section title="Band">
          <select
            className="w-full rounded border border-zinc-700 bg-zinc-900 px-1.5 py-1 text-xs text-zinc-100"
            aria-label="Band kind"
            value={options.band.kind}
            onChange={(e) =>
              setOptions({ ...options, band: { ...options.band, kind: e.target.value as LedgeKind } })
            }
          >
            {KINDS.map((kind) => (
              <option key={kind}>{kind}</option>
            ))}
          </select>
        </Section>
      )}
      </div>
      <EditorExit live onLeave={onSignOut} />
    </div>
  );
}

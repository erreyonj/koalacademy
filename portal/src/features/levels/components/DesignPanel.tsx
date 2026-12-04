"use client";

import { useState } from "react";
import { ChevronDown, ChevronRight } from "lucide-react";
import { clsx } from "clsx";
import "../../notehead/notehead.css";
import { TerrainMass } from "../../notehead/components/TerrainMass";
import { DEFAULT_SKY_ID, SKY_BGS } from "../../notehead/modules/sky-bgs";
import {
  DEFAULT_TERRAIN_STYLE_ID,
  TERRAIN_STYLES,
  resolveTerrainStyleId,
} from "../../notehead/modules/terrain-styles";
import type { Mass } from "../../notehead/modules/terrain";
import type { LevelFile } from "../types";

type SectionId = "background" | "terrain" | "sfx";

/** A small rock for the swatch, drawn by the same code as the level's rock. */
const SWATCH: Mass = {
  id: "swatch",
  outline: [
    { x: 14, y: 70 },
    { x: 20, y: 34 },
    { x: 44, y: 12 },
    { x: 78, y: 28 },
    { x: 92, y: 52 },
    { x: 106, y: 70 },
  ],
  ticks: [
    [
      { x: 38, y: 40 },
      { x: 50, y: 33 },
      { x: 55, y: 38 },
    ],
    [
      { x: 70, y: 58 },
      { x: 84, y: 61 },
    ],
    [
      { x: 30, y: 60 },
      { x: 36, y: 52 },
    ],
  ],
};

function Swatch({ style }: { style: string }) {
  return (
    <svg
      viewBox="0 0 120 80"
      className="h-20 w-full rounded border border-zinc-800 bg-[#0b111d]"
      // The rock classes read these from `.notehead-page`, which the sidebar is not inside.
      style={{ ["--nh-rock" as string]: "#0a0a0c", ["--nh-rock-edge" as string]: "#3b4c66" }}
      role="img"
      aria-label={`${style} terrain preview`}
      data-testid="design-terrain-preview"
    >
      <TerrainMass mass={SWATCH} style={style} scope={`swatch-${style}`} testId="swatch" />
    </svg>
  );
}

function Header({
  open,
  label,
  testId,
  onToggle,
}: {
  open: boolean;
  label: string;
  testId: string;
  onToggle: () => void;
}) {
  const Chevron = open ? ChevronDown : ChevronRight;
  return (
    <button
      type="button"
      aria-expanded={open}
      data-testid={testId}
      onClick={onToggle}
      className="flex w-full items-center gap-1 rounded px-1 py-1 text-left text-xs font-medium text-zinc-300 hover:bg-zinc-900"
    >
      <Chevron className="size-3.5 text-zinc-500" />
      {label}
    </button>
  );
}

function Option({
  selected,
  label,
  hint,
  testId,
  onClick,
}: {
  selected: boolean;
  label: string;
  hint?: string;
  testId: string;
  onClick: () => void;
}) {
  return (
    <li>
      <button
        type="button"
        role="option"
        aria-selected={selected}
        data-testid={testId}
        title={hint}
        onClick={onClick}
        className={clsx(
          "w-full rounded border px-2 py-1 text-left text-xs",
          selected
            ? "border-sky-400 bg-sky-500/20 text-sky-100"
            : "border-zinc-800 bg-zinc-900 text-zinc-200 hover:bg-zinc-800",
        )}
      >
        {label}
      </button>
    </li>
  );
}

const LIST = "flex max-h-48 flex-col gap-1 overflow-y-auto pr-0.5";

/**
 * Design menus for the level: background video, terrain style, SFX (not built
 * yet). Choices are stored on the level file by catalog id.
 */
export function DesignPanel({
  level,
  onEdit,
  onApplyTerrain,
  applyTerrainDisabled,
  applyTerrainTitle,
}: {
  level: LevelFile;
  onEdit: (next: LevelFile) => void;
  /** Write the open level's terrain style onto every level in the route. */
  onApplyTerrain: () => void;
  applyTerrainDisabled: boolean;
  applyTerrainTitle: string;
}) {
  const [open, setOpen] = useState<ReadonlySet<SectionId>>(new Set(["background"]));
  const skyId = level.sky ?? DEFAULT_SKY_ID;
  const styleId = resolveTerrainStyleId(level.terrainStyle);
  const [preview, setPreview] = useState<string | null>(null);

  const toggle = (id: SectionId) =>
    setOpen((now) => {
      const next = new Set(now);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });

  return (
    <section data-testid="design-panel">
      <h2 className="mb-1.5 text-[10px] font-semibold uppercase tracking-wider text-zinc-500">Design</h2>
      <div className="flex flex-col gap-1">
        <div>
          <Header
            open={open.has("background")}
            label="Background"
            testId="design-background-toggle"
            onToggle={() => toggle("background")}
          />
          {open.has("background") && (
            <ul role="listbox" aria-label="Background videos" className={clsx(LIST, "mt-1")}>
              {SKY_BGS.map((bg) => (
                <Option
                  key={bg.id}
                  selected={skyId === bg.id}
                  label={bg.label}
                  testId={`design-sky-${bg.id}`}
                  onClick={() => onEdit({ ...level, sky: bg.id === DEFAULT_SKY_ID ? undefined : bg.id })}
                />
              ))}
            </ul>
          )}
        </div>

        <div>
          <Header
            open={open.has("terrain")}
            label="Terrain"
            testId="design-terrain-toggle"
            onToggle={() => toggle("terrain")}
          />
          {open.has("terrain") && (
            <div className="mt-1 flex flex-col gap-1.5">
              <ul role="listbox" aria-label="Terrain styles" className={LIST}>
                {TERRAIN_STYLES.map((style) => (
                  <Option
                    key={style.id}
                    selected={styleId === style.id}
                    label={style.label}
                    hint={style.hint}
                    testId={`design-terrain-${style.id}`}
                    onClick={() => {
                      setPreview(style.id);
                      onEdit({
                        ...level,
                        terrainStyle: style.id === DEFAULT_TERRAIN_STYLE_ID ? undefined : style.id,
                      });
                    }}
                  />
                ))}
              </ul>
              <Swatch style={preview ?? styleId} />
              <button
                type="button"
                data-testid="design-terrain-apply-all"
                disabled={applyTerrainDisabled}
                title={applyTerrainTitle}
                onClick={onApplyTerrain}
                className="w-full rounded border border-zinc-700 bg-zinc-800 px-2 py-1 text-xs text-zinc-100 hover:bg-zinc-700 disabled:cursor-default disabled:opacity-40 disabled:hover:bg-zinc-800"
              >
                Apply to all
              </button>
            </div>
          )}
        </div>

        <div>
          <Header
            open={open.has("sfx")}
            label="SFX"
            testId="design-sfx-toggle"
            onToggle={() => toggle("sfx")}
          />
          {open.has("sfx") && (
            <ul className={clsx(LIST, "mt-1")}>
              <li className="rounded border border-dashed border-zinc-800 px-2 py-1 text-xs text-zinc-500">
                Sound kits: coming soon
              </li>
            </ul>
          )}
        </div>
      </div>
    </section>
  );
}

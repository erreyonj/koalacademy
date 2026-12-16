"use client";

import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { clsx } from "clsx";
import { AppWindow } from "lucide-react";
import { C_MAJOR, isVerticalVoid, worldOfView, type LedgeKind } from "../../notehead/modules/sim";
import { questsOf, zoneAt } from "../containers";
import { scaleOf } from "../geometry";
import {
  bandById,
  borealisById,
  containerByKey,
  enterById,
  enterLabel,
  exitById,
  flipTerrain,
  hashSeed,
  type ImageFormat,
  patchBand,
  patchBorealis,
  patchContainer,
  patchEnter,
  patchExit,
  patchStoryZone,
  patchTerrain,
  patchWatcher,
  reorderBorealis,
  round2,
  setOriginEnter,
  storyZoneByKey,
  terrainById,
  validateLevel,
  validateRoute,
  watcherById,
} from "../model";
import type { EditorState, EditorStore } from "../store";
import { applySkeleton, CELL_MAX, CELL_MIN, DEFAULT_SKELETON, type SkeletonAlgorithm, type SkeletonOptions } from "../skeleton";
import { copyTerrainSelection, deleteSelection, pasteTerrainClip } from "../tools";
import { axisOf, DEFAULT_SPAN_VIEW, exitRange, openingFor } from "../tools/gestures";
import {
  CHASE_BOUNDARY_PRESETS,
  DEFAULT_CHASE_BOUNDARY,
  DEFAULT_IN_RANGE,
  DEFAULT_TEMPO,
  MIN_TEMPO,
} from "../../notehead/modules/watchers";
import {
  WATCHER_FACING_LABELS,
  WATCHER_FACINGS,
  type LevelFile,
  type PitchName,
  type WatcherFacing,
} from "../types";

import { eventsFromSlots, rhythmLabel, slotsFromEvents } from "../rhythm-edit";
import { PlayGems } from "./PlayGems";
import { RhythmModal } from "./RhythmModal";
import { RouteConfig, ExitEnterSelect, ExitTargetSelect } from "./RouteConfig";
import { RouteList } from "./RouteList";
import {
  BorealisPitchSelect,
  NumberField,
  Row,
  Section,
  TextField,
  ToolRow,
  button,
  field,
  select,
} from "./fields";

const KINDS: LedgeKind[] = ["band", "step", "block", "void"];

export function Inspector({
  store,
  state,
  notice,
  onExport,
  onImport,
  onExportRoute,
  onCopy,
  onCopyRoute,
  onFit,
  onExportImage,
  transparent,
  onTransparent,
}: {
  store: EditorStore;
  state: EditorState;
  notice: string | null;
  onExport: () => void;
  onImport: (files: File[]) => void;
  onExportRoute: () => void;
  onCopy: () => void;
  onCopyRoute: () => void;
  onFit: () => void;
  onExportImage: (format: ImageFormat) => void;
  transparent: boolean;
  onTransparent: (on: boolean) => void;
}) {
  const { level, selection, options } = state;
  const fileRef = useRef<HTMLInputElement>(null);
  const errors = useMemo(() => validateLevel(level), [level]);
  const routeWarnings = useMemo(
    () => validateRoute(state.library).warnings.filter((w) => w.startsWith(`${level.id} `)),
    [state.library, level.id],
  );
  const quests = useMemo(() => questsOf(state.library), [state.library]);
  const edit = (next: LevelFile) => store.dispatch({ type: "edit", level: next });
  const setOptions = (next: typeof options) => store.dispatch({ type: "options", options: next });
  const [skeleton, setSkeleton] = useState<SkeletonOptions>(DEFAULT_SKELETON);
  const terrainLocked = state.layers.terrain.locked;
  const generate = () => {
    if (terrainLocked) return;
    if (
      level.terrain.length > 0 &&
      !window.confirm(`Replace the ${level.terrain.length} terrain shape(s) with a generated skeleton?`)
    ) {
      return;
    }
    edit(applySkeleton(level, skeleton));
  };
  const [idText, setIdText] = useState(level.id);
  useEffect(() => setIdText(level.id), [level.id]);
  const [idError, setIdError] = useState<string | null>(null);
  useEffect(() => setIdError(null), [level.id]);
  useEffect(() => setRhythmOpen(false), [selection?.kind, selection?.id]);
  const [rhythmOpen, setRhythmOpen] = useState(false);
  const [tempoText, setTempoText] = useState(level.tempo === undefined ? "" : String(level.tempo));
  useEffect(() => {
    setTempoText(level.tempo === undefined ? "" : String(level.tempo));
  }, [level.id, level.tempo]);

  const sel = (() => {
    if (!selection) return null;
    switch (selection.kind) {
      case "terrain": {
        const shape = terrainById(level, selection.id);
        if (!shape) return null;
        const v = selection.vertex !== undefined ? shape.points[selection.vertex] : undefined;
        return (
          <Section title={`Terrain ${shape.id}`}>
            <p className="text-xs text-zinc-400">
              {shape.points.length} points, {shape.closed ? "closed ring" : "open line"}.
              {!shape.closed && " The rock fills to the right of the drawing direction."}
            </p>
            <Row label="Closed ring">
              <input
                type="checkbox"
                checked={shape.closed}
                disabled={!shape.closed && shape.points.length < 3}
                onChange={(e) => edit(patchTerrain(level, shape.id, { closed: e.target.checked }))}
              />
            </Row>
            <div className="flex flex-wrap gap-1">
              <button type="button" className={button} onClick={() => edit(flipTerrain(level, shape.id))}>
                Flip side (F)
              </button>
              <button
                type="button"
                className={button}
                onClick={() =>
                  edit(patchTerrain(level, shape.id, { tickSeed: hashSeed(`${shape.id}:${shape.tickSeed}`) }))
                }
              >
                Reseed marks
              </button>
            </div>
            <NumberField
              label="Seed"
              value={shape.tickSeed}
              onCommit={(n) => edit(patchTerrain(level, shape.id, { tickSeed: Math.max(0, Math.floor(n)) }))}
            />
            {v && selection.vertex !== undefined && (
              <>
                <p className="text-xs text-zinc-400">Vertex {selection.vertex + 1}</p>
                <NumberField
                  label="x"
                  value={v.x}
                  onCommit={(n) =>
                    edit(
                      patchTerrain(level, shape.id, {
                        points: shape.points.map((p, i) => (i === selection.vertex ? { ...p, x: n } : p)),
                      }),
                    )
                  }
                />
                <NumberField
                  label="y"
                  value={v.y}
                  onCommit={(n) =>
                    edit(
                      patchTerrain(level, shape.id, {
                        points: shape.points.map((p, i) => (i === selection.vertex ? { ...p, y: n } : p)),
                      }),
                    )
                  }
                />
              </>
            )}
          </Section>
        );
      }
      case "band": {
        const band = bandById(level, selection.id);
        if (!band) return null;
        return (
          <Section title={`Band ${band.id}`}>
            <Row label="Kind">
              <select
                className={select}
                value={band.kind}
                onChange={(e) => {
                  const kind = e.target.value as LedgeKind;
                  if (isVerticalVoid(band) && kind !== "void") {
                    const { y0: _y0, y1: _y1, slope: _slope, flow: _flow, ...rest } = band;
                    const half = (DEFAULT_SPAN_VIEW * scaleOf(level.view).sx) / 2;
                    edit({
                      ...level,
                      bands: level.bands.map((b) =>
                        b.id === band.id
                          ? {
                              ...rest,
                              kind,
                              x0: round2(band.x0 - half),
                              x1: round2(band.x0 + half),
                              y: band.y,
                            }
                          : b,
                      ),
                    });
                    return;
                  }
                  edit(
                    patchBand(
                      level,
                      band.id,
                      kind === "void" ? { kind } : { kind, flow: undefined },
                    ),
                  );
                }}
              >
                {KINDS.map((k) => (
                  <option key={k}>{k}</option>
                ))}
              </select>
            </Row>
            {isVerticalVoid(band) ? (
              <>
                <NumberField
                  label="x"
                  value={band.x0}
                  onCommit={(n) => edit(patchBand(level, band.id, { x0: n, x1: n }))}
                />
                <NumberField
                  label="y0"
                  value={band.y0}
                  onCommit={(n) => {
                    if (n === band.y1) return;
                    const y0 = Math.min(n, band.y1);
                    const y1 = Math.max(n, band.y1);
                    edit(patchBand(level, band.id, { y0, y1, y: round2((y0 + y1) / 2) }));
                  }}
                />
                <NumberField
                  label="y1"
                  value={band.y1}
                  onCommit={(n) => {
                    if (n === band.y0) return;
                    const y0 = Math.min(band.y0, n);
                    const y1 = Math.max(band.y0, n);
                    edit(patchBand(level, band.id, { y0, y1, y: round2((y0 + y1) / 2) }));
                  }}
                />
              </>
            ) : (
              <>
                <NumberField label="x0" value={band.x0} onCommit={(n) => n < band.x1 && edit(patchBand(level, band.id, { x0: n }))} />
                <NumberField label="x1" value={band.x1} onCommit={(n) => n > band.x0 && edit(patchBand(level, band.id, { x1: n }))} />
                <NumberField label="y (mid)" value={band.y} onCommit={(n) => edit(patchBand(level, band.id, { y: n }))} />
                <NumberField
                  label="slope"
                  value={band.slope ?? 0}
                  onCommit={(n) => {
                    const { slope: _drop, ...rest } = band;
                    void _drop;
                    edit({
                      ...level,
                      bands: level.bands.map((b) => (b.id === band.id ? { ...rest, ...(n === 0 ? {} : { slope: n }) } : b)),
                    });
                  }}
                />
              </>
            )}
          </Section>
        );
      }
      case "borealis": {
        const gem = borealisById(level, selection.id);
        if (!gem) return null;
        const index = level.borealis.findIndex((g) => g.id === gem.id);
        return (
          <Section title={`Borealis ${gem.id}`}>
            <Row label="Pitch">
              <BorealisPitchSelect value={gem.pitch} onChange={(p) => edit(patchBorealis(level, gem.id, { pitch: p }))} />
            </Row>
            <NumberField label="x" value={gem.x} onCommit={(n) => edit(patchBorealis(level, gem.id, { x: n }))} />
            <NumberField label="y" value={gem.y} onCommit={(n) => edit(patchBorealis(level, gem.id, { y: n }))} />
            {(() => {
              const zone = zoneAt(level, gem);
              return zone ? (
                <p className="text-xs text-zinc-400" data-testid="borealis-container">
                  In container {zone.name || zone.key} (id {zone.id}).
                </p>
              ) : (level.containers?.length ?? 0) > 0 ? (
                <p className="text-xs text-zinc-500" data-testid="borealis-container">
                  Outside every container: it counts toward the level&apos;s own interval.
                </p>
              ) : null;
            })()}
            <Row label={`Order ${index + 1} of ${level.borealis.length}`}>
              <span className="flex gap-1">
                <button type="button" className={button} disabled={index === 0} onClick={() => edit(reorderBorealis(level, gem.id, index - 1))}>
                  Earlier
                </button>
                <button
                  type="button"
                  className={button}
                  disabled={index === level.borealis.length - 1}
                  onClick={() => edit(reorderBorealis(level, gem.id, index + 1))}
                >
                  Later
                </button>
              </span>
            </Row>
          </Section>
        );
      }
      case "exit": {
        const exit = exitById(level, selection.id);
        if (!exit) return null;
        const { lo, hi } = exitRange(exit);
        const axis = axisOf(exit.facing);
        return (
          <Section title={`Exit ${exit.id} (${exit.facing})`}>
            <NumberField
              label={`${axis} from`}
              value={lo}
              onCommit={(n) => n < hi && edit(patchExit(level, exit.id, openingFor(exit.facing, n, hi, worldOfView(level.view))))}
            />
            <NumberField
              label={`${axis} to`}
              value={hi}
              onCommit={(n) => n > lo && edit(patchExit(level, exit.id, openingFor(exit.facing, lo, n, worldOfView(level.view))))}
            />
            <Row label="Goes to">
              <ExitTargetSelect
                exit={exit}
                library={state.library}
                self={level.id}
                testId="exit-target"
                onChange={(patch) => edit(patchExit(level, exit.id, patch))}
              />
            </Row>
            {exit.to !== undefined && exit.route === undefined && (
              <>
                <Row label="Arrives at">
                  <ExitEnterSelect
                    exit={exit}
                    library={state.library}
                    testId="exit-enter"
                    onChange={(enter) => edit(patchExit(level, exit.id, { enter }))}
                  />
                </Row>
                <p className="text-[10px] leading-snug text-zinc-500">
                  Default is that level&apos;s start going forward, or its matching door going back. Pick an entrance to
                  arrive there with its own launch velocity. An exit into this same level loops the ship back in and
                  keeps its Borealis.
                </p>
              </>
            )}
          </Section>
        );
      }
      case "enter": {
        const en = enterById(level, selection.id);
        if (!en) return null;
        const origin = level.enters[0]?.id === en.id;
        return (
          <Section title={`Entrance ${en.id}${origin ? " (start)" : ""}`}>
            <TextField
              label="Name"
              value={en.name ?? ""}
              placeholder={en.id}
              testId="enter-name"
              onCommit={(name) => edit(patchEnter(level, en.id, { name }))}
            />
            <Row label="Start here">
              <input
                type="checkbox"
                data-testid="enter-origin"
                title="The entrance Play starts from, and where an exit arrives when it names no entrance."
                checked={origin}
                disabled={origin}
                onChange={(e) => e.target.checked && edit(setOriginEnter(level, en.id))}
              />
            </Row>
            <NumberField label="x" value={en.x} onCommit={(n) => edit(patchEnter(level, en.id, { x: n }))} />
            <NumberField label="y" value={en.y} onCommit={(n) => edit(patchEnter(level, en.id, { y: n }))} />
            <NumberField label="vx" value={en.vx} onCommit={(n) => edit(patchEnter(level, en.id, { vx: n }))} />
            <NumberField label="vy" value={en.vy} onCommit={(n) => edit(patchEnter(level, en.id, { vy: n }))} />
            <Row label="Must catch">
              <input
                type="checkbox"
                data-testid="enter-must-catch"
                title="The ship leaves an exit before landing; the player must catch it with an Anachrometer warp."
                checked={Boolean(en.mustCatch)}
                onChange={(e) => edit(patchEnter(level, en.id, { mustCatch: e.target.checked }))}
              />
            </Row>
            <p className="text-[10px] leading-snug text-zinc-500">
              {level.enters.length} entrance{level.enters.length === 1 ? "" : "s"} in this level.
              {level.enters.length === 1
                ? " The last one cannot be deleted."
                : " An exit names one under Arrives at."}
            </p>
          </Section>
        );
      }
      case "container": {
        const zone = containerByKey(level, selection.id);
        if (!zone) return null;
        const quest = quests.get(zone.id);
        const inside = level.borealis.filter((gem) => zoneAt(level, gem)?.key === zone.key);
        const v = selection.vertex !== undefined ? zone.points[selection.vertex] : undefined;
        const movePoint = (patch: { x?: number; y?: number }) =>
          edit(
            patchContainer(level, zone.key, {
              points: zone.points.map((p, i) => (i === selection.vertex ? { ...p, ...patch } : p)),
            }),
          );
        return (
          <Section title={`Container ${zone.key}`}>
            <TextField
              label="Name"
              value={zone.name}
              testId="container-name"
              onCommit={(name) => edit(patchContainer(level, zone.key, { name }))}
            />
            <TextField
              label="Id"
              value={zone.id}
              testId="container-id"
              onCommit={(id) => id !== "" && edit(patchContainer(level, zone.key, { id }))}
            />
            <TextField
              label="HUD label"
              value={zone.label ?? ""}
              placeholder={quest?.label ?? "Arpeggio"}
              testId="container-label"
              onCommit={(label) => edit(patchContainer(level, zone.key, { label }))}
            />
            <NumberField
              label="Payout"
              value={zone.payout ?? 0}
              onCommit={(n) => edit(patchContainer(level, zone.key, { payout: Math.max(0, Math.round(n)) }))}
            />
            <p className="text-xs text-zinc-400" data-testid="container-quest">
              {inside.length} Borealis in this zone.{" "}
              {quest && quest.pitches.length > 0
                ? `Quest "${zone.id}": ${quest.pitches.join(" → ")} (${quest.label}, pays ${quest.payout}).`
                : `Quest "${zone.id}" has no Borealis yet.`}
            </p>
            <p className="text-[10px] leading-snug text-zinc-500">
              {quest && quest.zones > 1
                ? `${quest.zones} zones in the route share this id and make one quest. `
                : "Give another zone the same id, in this level or another, to make one quest across them. "}
              Order is route level order, then each level&apos;s Borealis order. The first label and payout set in that
              order are the quest&apos;s. A wrong pitch fails the attempt; the quest&apos;s Borealis come back after 19 s.
            </p>
            {v && selection.vertex !== undefined && (
              <>
                <p className="text-xs text-zinc-400">Corner {selection.vertex + 1} of {zone.points.length}</p>
                <NumberField label="x" value={v.x} onCommit={(n) => movePoint({ x: n })} />
                <NumberField label="y" value={v.y} onCommit={(n) => movePoint({ y: n })} />
              </>
            )}
          </Section>
        );
      }
      case "zone": {
        const zone = storyZoneByKey(level, selection.id);
        if (!zone) return null;
        const v = selection.vertex !== undefined ? zone.points[selection.vertex] : undefined;
        const movePoint = (patch: { x?: number; y?: number }) =>
          edit(
            patchStoryZone(level, zone.key, {
              points: zone.points.map((p, i) => (i === selection.vertex ? { ...p, ...patch } : p)),
            }),
          );
        return (
          <Section title={`Zone ${zone.key}`}>
            <TextField
              label="Name"
              value={zone.name}
              testId="zone-name"
              onCommit={(name) => edit(patchStoryZone(level, zone.key, { name }))}
            />
            <TextField
              label="Id"
              value={zone.id}
              testId="zone-id"
              onCommit={(id) => id !== "" && edit(patchStoryZone(level, zone.key, { id }))}
            />
            <p className="text-[10px] leading-snug text-zinc-500">
              Enter stories for this zone are keyed by this id in the route&apos;s zoneEnter table.
              They play once, when the ship sits down inside the outline.
            </p>
            {v && selection.vertex !== undefined && (
              <>
                <p className="text-xs text-zinc-400">Corner {selection.vertex + 1} of {zone.points.length}</p>
                <NumberField label="x" value={v.x} onCommit={(n) => movePoint({ x: n })} />
                <NumberField label="y" value={v.y} onCommit={(n) => movePoint({ y: n })} />
              </>
            )}
          </Section>
        );
      }
      case "watcher": {
        const spot = watcherById(level, selection.id);
        if (!spot) return null;
        const enabled = new Set<WatcherFacing>(
          spot.positions && spot.positions.length > 0 ? spot.positions : WATCHER_FACINGS,
        );
        enabled.add(spot.facing);
        const patchPositions = (next: Set<WatcherFacing>) => {
          next.add(spot.facing);
          const all =
            next.size === 8 && WATCHER_FACINGS.every((h) => next.has(h));
          edit(
            patchWatcher(level, spot.id, {
              positions: all ? undefined : ([...next].sort((a, b) => a - b) as WatcherFacing[]),
            }),
          );
        };
        const rhythmEvents = eventsFromSlots(spot.rhythm);
        return (
          <Section title={`Watcher ${spot.id}`}>
            <NumberField
              label="x"
              value={spot.x}
              onCommit={(n) => edit(patchWatcher(level, spot.id, { x: n }))}
            />
            <NumberField
              label="y"
              value={spot.y}
              onCommit={(n) => edit(patchWatcher(level, spot.id, { y: n }))}
            />
            <ToolRow label="Start">
              <span className="flex flex-wrap justify-end gap-1" role="group" aria-label="Watcher facing">
                {WATCHER_FACINGS.map((facing) => (
                  <button
                    key={facing}
                    type="button"
                    data-testid={`watcher-facing-${facing}`}
                    aria-pressed={spot.facing === facing}
                    className={clsx(
                      button,
                      spot.facing === facing
                        ? "border-sky-400 bg-sky-500/30 text-sky-100"
                        : "text-zinc-400",
                    )}
                    onClick={() => {
                      const next = new Set(enabled);
                      next.add(facing);
                      const all =
                        next.size === 8 && WATCHER_FACINGS.every((h) => next.has(h));
                      edit(
                        patchWatcher(level, spot.id, {
                          facing,
                          positions: all
                            ? undefined
                            : ([...next].sort((a, b) => a - b) as WatcherFacing[]),
                        }),
                      );
                    }}
                  >
                    {WATCHER_FACING_LABELS[facing]}
                  </button>
                ))}
              </span>
            </ToolRow>
            <ToolRow label="Scan">
              <span className="flex flex-wrap justify-end gap-1" role="group" aria-label="Watcher positions">
                {WATCHER_FACINGS.map((facing) => {
                  const on = enabled.has(facing);
                  const locked = facing === spot.facing;
                  return (
                    <button
                      key={facing}
                      type="button"
                      data-testid={`watcher-position-${facing}`}
                      aria-pressed={on}
                      disabled={locked}
                      title={
                        locked
                          ? "Start heading stays in the scan"
                          : on
                            ? "In the scan — click to skip"
                            : "Skipped — click to include"
                      }
                      className={clsx(
                        button,
                        on
                          ? "border-sky-400 bg-sky-500/30 text-sky-100"
                          : "border-zinc-800 bg-zinc-950 text-zinc-600",
                        locked && "cursor-default opacity-70",
                      )}
                      onClick={() => {
                        if (locked) return;
                        const next = new Set(enabled);
                        if (on) next.delete(facing);
                        else next.add(facing);
                        patchPositions(next);
                      }}
                    >
                      {WATCHER_FACING_LABELS[facing]}
                    </button>
                  );
                })}
              </span>
            </ToolRow>
            <ToolRow label="Rhythm">
              <button
                type="button"
                data-testid="watcher-rhythm-open"
                title="Open the rhythm staff"
                className={clsx(button, "max-w-[11rem] gap-1.5")}
                onClick={() => setRhythmOpen(true)}
              >
                <span className="truncate">{rhythmLabel(rhythmEvents)}</span>
                <AppWindow size={14} strokeWidth={2} aria-hidden="true" />
              </button>
            </ToolRow>
            {rhythmOpen && (
              <RhythmModal
                slots={slotsFromEvents(rhythmEvents)}
                onClose={() => setRhythmOpen(false)}
                onSet={(slots) => {
                  const isDefault = slots.length === 1 && slots[0] === 0;
                  edit(
                    patchWatcher(level, spot.id, {
                      rhythm: isDefault ? undefined : slots,
                    }),
                  );
                  setRhythmOpen(false);
                }}
              />
            )}
            <NumberField
              label="Leash"
              value={spot.chaseBoundary ?? DEFAULT_CHASE_BOUNDARY}
              onCommit={(n) =>
                edit(
                  patchWatcher(level, spot.id, {
                    chaseBoundary:
                      n === DEFAULT_CHASE_BOUNDARY || !(n > 0) ? undefined : n,
                  }),
                )
              }
            />
            <div className="flex flex-wrap justify-end gap-1" role="group" aria-label="Watcher leash presets">
              {CHASE_BOUNDARY_PRESETS.map((r) => {
                const current = spot.chaseBoundary ?? DEFAULT_CHASE_BOUNDARY;
                return (
                  <button
                    key={r}
                    type="button"
                    data-testid={`watcher-leash-${r}`}
                    aria-pressed={current === r}
                    className={clsx(
                      button,
                      current === r && "border-sky-400 bg-sky-500/20 text-sky-100",
                    )}
                    onClick={() =>
                      edit(
                        patchWatcher(level, spot.id, {
                          chaseBoundary: r === DEFAULT_CHASE_BOUNDARY ? undefined : r,
                        }),
                      )
                    }
                  >
                    {r}
                  </button>
                );
              })}
            </div>
            <NumberField
              label="Range"
              value={spot.inRange ?? DEFAULT_IN_RANGE}
              onCommit={(n) =>
                edit(
                  patchWatcher(level, spot.id, {
                    inRange: n === DEFAULT_IN_RANGE || !(n > 0) ? undefined : n,
                  }),
                )
              }
            />
            <p className="text-[10px] leading-snug text-zinc-500">
              Steps one scan heading per rhythm attack, then holds one beat. The
              cone lights while the ship is inside it. A chase walks that way
              until the ship is inside Range, then holds and fires. The leash
              still ends a chase that cannot close. A cloaked ship is invisible.
              Leash and Range are view units.
            </p>
          </Section>
        );
      }
    }
  })();

  return (
    <div className="flex h-full w-72 shrink-0 flex-col gap-3 overflow-y-auto border-l border-zinc-800 bg-zinc-950 p-3 text-zinc-100">
      {state.playing && <PlayGems store={store} state={state} />}
      {/* Level editing is frozen while playing; the section above is not. */}
      <div className={clsx("flex flex-col gap-3", state.playing && "opacity-40")} inert={state.playing}>
      <Section title="Level">
        <Row label="Id">
          <input
            className={clsx(field, "w-36 text-left")}
            value={idText}
            onChange={(e) => setIdText(e.target.value)}
            onBlur={() => {
              const next = idText.trim();
              if (next && next !== level.id) {
                if (state.library.some((l) => l.id === next)) {
                  setIdError(`Another level already uses "${next}".`);
                  setIdText(level.id);
                } else {
                  setIdError(null);
                  edit({ ...level, id: next });
                }
              } else setIdText(level.id);
            }}
            onKeyDown={(e) => e.key === "Enter" && e.currentTarget.blur()}
          />
        </Row>
        {idError && <p className="text-[10px] text-amber-300">{idError}</p>}
        <Row label="View">
          <select
            className={select}
            value={level.view}
            onChange={(e) => edit({ ...level, view: e.target.value as LevelFile["view"] })}
          >
            <option value="portrait">portrait 200x360</option>
            <option value="landscape">landscape 554x308</option>
            <option value="wide">wide 1108x616 (viewfinder)</option>
          </select>
        </Row>
        <Row label="Tempo">
          <input
            className={field}
            value={tempoText}
            placeholder={String(DEFAULT_TEMPO)}
            inputMode="decimal"
            aria-label="Level tempo"
            data-testid="level-tempo"
            onChange={(e) => setTempoText(e.target.value)}
            onBlur={() => {
              const text = tempoText.trim();
              if (text === "") {
                if (level.tempo !== undefined) edit({ ...level, tempo: undefined });
                return;
              }
              const n = Number(text);
              if (!Number.isFinite(n)) {
                setTempoText(level.tempo === undefined ? "" : String(level.tempo));
                return;
              }
              const next = round2(Math.max(n, MIN_TEMPO));
              const tempo = next === DEFAULT_TEMPO ? undefined : next;
              if (tempo !== level.tempo) edit({ ...level, tempo });
              else setTempoText(level.tempo === undefined ? "" : String(level.tempo));
            }}
            onKeyDown={(e) => {
              if (e.key === "Enter") e.currentTarget.blur();
              if (e.key === "Escape") {
                setTempoText(level.tempo === undefined ? "" : String(level.tempo));
                e.currentTarget.blur();
              }
            }}
          />
        </Row>
        <p className="text-[10px] leading-snug text-zinc-500">
          Changing the view keeps logical coordinates, so shapes re-project. A wide level uses a larger world with one scale on both axes, so a portrait or landscape shape sits in its lower-left. Wide plays through a camera that follows the ship. Portrait plays that background's portrait video. Pick the background and terrain style under Design. Tempo is beats per minute for Watchers. Blank is {DEFAULT_TEMPO}, and {MIN_TEMPO} is the slowest.
        </p>
        <p className="text-xs text-zinc-400">
          {level.terrain.length} terrain, {level.bands.length} bands, {level.borealis.length} Borealis,{" "}
          {level.containers?.length ?? 0} containers, {level.zones?.length ?? 0}{" "}
          {(level.zones?.length ?? 0) === 1 ? "zone" : "zones"}, {level.exits.length} exits,{" "}
          {level.enters.length === 0
            ? "enter missing"
            : level.enters.length === 1
              ? "enter set"
              : `${level.enters.length} entrances`}
          .
        </p>
      </Section>

      <Section title="Generate">
        <Row label="Algorithm">
          <select
            className={select}
            value={skeleton.algorithm}
            aria-label="Skeleton algorithm"
            onChange={(e) => setSkeleton({ ...skeleton, algorithm: e.target.value as SkeletonAlgorithm })}
          >
            <option value="cave">cave</option>
            <option value="rooms">rooms</option>
          </select>
        </Row>
        <NumberField
          label="Seed"
          value={skeleton.seed}
          onCommit={(n) => setSkeleton({ ...skeleton, seed: Math.trunc(n) })}
        />
        <button
          type="button"
          className={button}
          title="Pick a new seed"
          onClick={() => setSkeleton({ ...skeleton, seed: Math.floor(Math.random() * 100000) })}
        >
          Random seed
        </button>
        <NumberField
          label="Cell size"
          value={skeleton.cell}
          onCommit={(n) => setSkeleton({ ...skeleton, cell: Math.min(CELL_MAX, Math.max(CELL_MIN, n)) })}
        />
        <button
          type="button"
          className={button}
          disabled={terrainLocked}
          title={
            terrainLocked
              ? "Unlock the terrain layer to generate"
              : "Replace the terrain with a generated skeleton (one undo step)"
          }
          onClick={generate}
        >
          Generate terrain
        </button>
      </Section>

      <Section title="Route">
        <RouteConfig store={store} state={state} />
      </Section>

      {state.tool === "terrain" && (
        <Section title="Terrain tool options">
          <div className="flex gap-1">
            {(
              [
                ["points", "Points"],
                ["pencil", "Pencil"],
                ["erase", "Erase"],
              ] as const
            ).map(([mode, text]) => (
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
          <p className="text-[10px] leading-snug text-zinc-500">
            Points click vertices. Pencil draws rock: a loop closes without its loose ends, and a stroke that crosses an edge replaces the stretch between the crossings. Erase cuts the brush out of the rock: a circle inside, a semicircle on an edge.
          </p>
        </Section>
      )}
      {state.tool === "band" && (
        <Section title="Band tool options">
          <Row label="Kind">
            <select
              className={select}
              value={options.band.kind}
              onChange={(e) => setOptions({ ...options, band: { ...options.band, kind: e.target.value as LedgeKind } })}
            >
              {KINDS.map((k) => (
                <option key={k}>{k}</option>
              ))}
            </select>
          </Row>
        </Section>
      )}
      {state.tool === "borealis" && (
        <Section title="Borealis tool options">
          <div className="flex gap-1">
            {(
              [
                ["place", "Place gems"],
                ["draw", "Draw container"],
              ] as const
            ).map(([mode, text]) => (
              <button
                key={mode}
                type="button"
                data-testid={`borealis-mode-${mode}`}
                aria-pressed={(options.borealis.mode ?? "place") === mode}
                className={clsx(button, (options.borealis.mode ?? "place") === mode && "border-sky-400 bg-sky-500/20")}
                onClick={() => {
                  if (state.draft?.kind === "container") store.dispatch({ type: "draft", draft: null });
                  setOptions({ ...options, borealis: { ...options.borealis, mode } });
                }}
              >
                {text}
              </button>
            ))}
          </div>
          <Row label="Pitch">
            <BorealisPitchSelect
              value={options.borealis.pitch}
              onChange={(p) => setOptions({ ...options, borealis: { ...options.borealis, pitch: p } })}
            />
          </Row>
          <p className="text-[10px] leading-snug text-zinc-500">
            A container is a zone the interval HUD follows: inside it, the HUD asks for the pitches of the Borealis it
            holds. Press R to flip between placing gems and drawing containers.
          </p>
        </Section>
      )}
      {state.tool === "enter-exit" && (
        <Section title="Enter / Exit mode">
          <div className="flex gap-1">
            {(["enter", "exit"] as const).map((mode) => (
              <button
                key={mode}
                type="button"
                aria-pressed={options.enterExit.mode === mode}
                className={clsx(button, options.enterExit.mode === mode && "border-sky-400 bg-sky-500/20")}
                onClick={() => setOptions({ ...options, enterExit: { mode } })}
              >
                {mode}
              </button>
            ))}
          </div>
        </Section>
      )}

      {sel ?? (
        <p className="text-xs text-zinc-500">Nothing selected. Use Select (V) and click an item.</p>
      )}
      {selection && sel && (
        <button type="button" className={button} onClick={() => deleteSelection(store, { tolerance: 3 })}>
          Delete selection
        </button>
      )}
      <div className="flex flex-wrap gap-1">
        <button
          type="button"
          className={button}
          disabled={selection?.kind !== "terrain"}
          title="Copy the selected terrain shape (Command-C)"
          onClick={() => copyTerrainSelection(store)}
        >
          Copy terrain
        </button>
        <button
          type="button"
          className={button}
          disabled={
            !state.terrainClip || !state.layers.terrain.visible || state.layers.terrain.locked
          }
          title="Paste the copied terrain shape (Command-V)"
          onClick={() => pasteTerrainClip(store)}
        >
          Paste terrain
        </button>
      </div>

      <Section title="File">
        <RouteList store={store} state={state} />
        <div className="flex flex-wrap gap-1">
          <button type="button" className={button} onClick={() => store.dispatch({ type: "addLevel" })}>
            Add level
          </button>
          <button type="button" className={button} onClick={() => fileRef.current?.click()}>
            Import
          </button>
          <button type="button" className={button} onClick={onExport}>
            Export JSON
          </button>
          <button
            type="button"
            className={button}
            disabled={state.library.length < 2}
            onClick={onExportRoute}
          >
            Export route
          </button>
          <button type="button" className={button} onClick={onCopy}>
            Copy JSON
          </button>
          <button
            type="button"
            className={button}
            data-testid="copy-route"
            title="Copy the whole route as JSON, the same text Export route writes, so you can paste over the existing .route.json"
            onClick={onCopyRoute}
          >
            Copy route
          </button>
          <button type="button" className={button} onClick={onFit}>
            Fit view
          </button>
        </div>
        <div className="flex flex-wrap items-center gap-1">
          <button
            type="button"
            className={button}
            data-testid="export-png"
            onClick={() => onExportImage("png")}
          >
            Export PNG
          </button>
          <button
            type="button"
            className={button}
            data-testid="export-svg"
            onClick={() => onExportImage("svg")}
          >
            Export SVG
          </button>
          <label className="flex items-center gap-1 text-xs text-zinc-400">
            <input
              type="checkbox"
              checked={transparent}
              data-testid="export-transparent"
              onChange={(e) => onTransparent(e.target.checked)}
            />
            Transparent
          </label>
        </div>
        <input
          ref={fileRef}
          type="file"
          accept="application/json,.json"
          multiple
          className="hidden"
          data-testid="import-input"
          onChange={(e) => {
            const files = Array.from(e.target.files ?? []);
            if (files.length > 0) onImport(files);
            e.target.value = "";
          }}
        />
        <p className="text-[10px] leading-snug text-zinc-500">
          Import takes level files or array files and replaces the route. Autosaves in this browser. Copy JSON is the open level; Copy route is the whole route file, ready to paste over the existing one. Commit exported files to portal/src/features/notehead/levels/.
        </p>
        {notice && <p className="text-xs text-amber-300">{notice}</p>}
      </Section>

      <Section title={errors.length === 0 ? "Checks" : `Problems (${errors.length})`}>
        {errors.length === 0 ? (
          <p className="text-xs text-emerald-300">Level file is valid.</p>
        ) : (
          <ul className="list-disc pl-4 text-xs text-red-300">
            {errors.map((err) => (
              <li key={err}>{err}</li>
            ))}
          </ul>
        )}
        {routeWarnings.length > 0 && (
          <ul className="list-disc pl-4 text-xs text-amber-300" data-testid="route-warnings">
            {routeWarnings.map((warning) => (
              <li key={warning}>{warning}</li>
            ))}
          </ul>
        )}
        {level.enters.length === 0 && <p className="text-xs text-zinc-400">No enter point yet.</p>}
        {level.exits.length === 0 && <p className="text-xs text-zinc-400">No exit yet.</p>}
      </Section>
      </div>
    </div>
  );
}

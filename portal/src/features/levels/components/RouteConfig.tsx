"use client";

import { button, select } from "./fields";
import { routeFileName } from "../model";
import { enterLabel, patchExit } from "../model";
import type { EditorState, EditorStore } from "../store";
import type { ExitOpening, LevelFile } from "../types";

const NONE = "";
const EXTERNAL = "__external__";

/** Dropdown of the level ids an exit can lead to. Empty means a dead end. */
export function ExitTargetSelect({
  exit,
  library,
  self,
  onChange,
  testId,
}: {
  exit: ExitOpening;
  library: readonly LevelFile[];
  self: string;
  onChange: (patch: { to?: string; route?: string; enter?: string }) => void;
  testId?: string;
}) {
  const external = exit.route !== undefined;
  const known = external || exit.to === undefined || library.some((l) => l.id === exit.to);
  return (
    <div className="flex w-36 flex-col gap-1">
      <select
        className={select}
        value={external ? EXTERNAL : (exit.to ?? NONE)}
        data-testid={testId}
        aria-label={`Level exit ${exit.id} goes to`}
        onChange={(e) => {
          const value = e.target.value;
          if (value === NONE) onChange({ to: undefined, route: undefined });
          else if (value === EXTERNAL) onChange({ route: exit.route ?? "", to: undefined });
          else onChange({ to: value, route: undefined });
        }}
      >
        <option value={NONE}>dead end</option>
        <option value={EXTERNAL}>External route</option>
        {!known && <option value={exit.to}>{exit.to} (missing)</option>}
        {library.map((l) => (
          <option key={l.id} value={l.id}>
            {l.id}
            {l.id === self ? " (this level)" : ""}
            {l.hidden ? " (hidden)" : ""}
          </option>
        ))}
      </select>
      {external && (
        <>
          <span className="flex flex-col gap-0.5 text-[10px] text-zinc-500">
            Route
            <input
              type="text"
              className={`${select} font-mono`}
              value={exit.route ?? ""}
              spellCheck={false}
              data-testid={testId ? `${testId}-route` : undefined}
              aria-label={`Route exit ${exit.id} loads`}
              onChange={(e) => onChange({ route: e.target.value, to: exit.to })}
            />
          </span>
          <span className="flex flex-col gap-0.5 text-[10px] text-zinc-500">
            Level
            <input
              type="text"
              className={`${select} font-mono`}
              value={exit.to ?? ""}
              spellCheck={false}
              data-testid={testId ? `${testId}-level` : undefined}
              aria-label={`Level exit ${exit.id} loads in that route`}
              onChange={(e) =>
                onChange({
                  route: exit.route ?? "",
                  to: e.target.value === "" ? undefined : e.target.value,
                })
              }
            />
          </span>
          <span className="flex flex-col gap-0.5 text-[10px] text-zinc-500">
            Entrance
            <input
              type="text"
              className={`${select} font-mono`}
              value={exit.enter ?? ""}
              placeholder="start"
              spellCheck={false}
              data-testid={testId ? `${testId}-enter` : undefined}
              aria-label={`Entrance exit ${exit.id} arrives at`}
              onChange={(e) =>
                onChange({
                  route: exit.route ?? "",
                  to: exit.to,
                  enter: e.target.value.trim() === "" ? undefined : e.target.value.trim(),
                })
              }
            />
          </span>
          <p className="text-[10px] leading-snug text-zinc-500">
            Blank uses that level&apos;s start entrance.
          </p>
        </>
      )}
    </div>
  );
}

/**
 * Dropdown of the entrances of the level an exit leads to. Empty means the
 * default arrival: that level's origin going forward, its matching door going
 * back.
 */
export function ExitEnterSelect({
  exit,
  library,
  onChange,
  testId,
}: {
  exit: ExitOpening;
  library: readonly LevelFile[];
  onChange: (enter: string | undefined) => void;
  testId?: string;
}) {
  const target = library.find((l) => l.id === exit.to);
  const enters = target?.enters ?? [];
  const known = exit.enter === undefined || enters.some((e) => e.id === exit.enter);
  return (
    <select
      className={select}
      value={exit.enter ?? NONE}
      disabled={!target}
      data-testid={testId}
      aria-label={`Entrance exit ${exit.id} arrives at`}
      onChange={(e) => onChange(e.target.value === NONE ? undefined : e.target.value)}
    >
      <option value={NONE}>default</option>
      {!known && <option value={exit.enter}>{exit.enter} (missing)</option>}
      {enters.map((enter, index) => (
        <option key={enter.id} value={enter.id}>
          {enterLabel(enter)}
          {index === 0 ? " (start)" : ""}
        </option>
      ))}
    </select>
  );
}

/** Where each exit of the open level leads, plus a one click link by order. */
export function RouteConfig({ store, state }: { store: EditorStore; state: EditorState }) {
  const { level, library, activeIndex } = state;

  const link = () => {
    const next = library.slice(activeIndex + 1).find((level) => !level.hidden);
    const prev = [...library.slice(0, activeIndex)].reverse().find((level) => !level.hidden);
    let out = level;
    for (const exit of level.exits) {
      if (exit.to !== undefined) continue;
      const target = exit.facing === "down" ? prev : next;
      if (target) out = patchExit(out, exit.id, { to: target.id });
    }
    if (out !== level) store.dispatch({ type: "edit", level: out });
  };

  return (
    <div className="flex flex-col gap-2" data-testid="route-config">
      <label className="flex items-center justify-between gap-2 text-xs">
        <span className="text-zinc-400">Route name</span>
        <input
          type="text"
          className={`${select} w-36 font-mono`}
          value={state.routeName ?? ""}
          placeholder={library[0]?.id ?? "route"}
          data-testid="route-name"
          aria-label="Route name"
          spellCheck={false}
          onChange={(e) => store.dispatch({ type: "setRouteName", name: e.target.value })}
        />
      </label>
      <p className="text-[10px] leading-snug text-zinc-500" data-testid="route-name-file">
        Exports as {routeFileName(library, state.routeName)} with this as the route id. Separate from level ids.
        {state.routeName === null && " Unnamed, so it uses the first level's id."}
      </p>
      <label className="flex items-center justify-between gap-2 text-xs">
        <span className="text-zinc-400">Set Origin</span>
        <select
          className={select}
          value={state.originId ?? NONE}
          data-testid="route-origin"
          aria-label="Level the route begins on"
          onChange={(e) =>
            store.dispatch({ type: "setOrigin", id: e.target.value === NONE ? null : e.target.value })
          }
        >
          <option value={NONE}>first level</option>
          {library.map((l) => (
            <option key={l.id} value={l.id}>
              {l.id}
              {l.id === level.id ? " (this level)" : ""}
              {l.hidden ? " (hidden)" : ""}
            </option>
          ))}
        </select>
      </label>
      <p className="text-[10px] leading-snug text-zinc-500">
        The level the route begins on, even out of order. Shift+P plays from here; P plays the open level.
      </p>
      <p className="text-xs text-zinc-400">
        Level {activeIndex + 1} of {library.length}
      </p>
      {level.exits.length === 0 ? (
        <p className="text-[10px] leading-snug text-zinc-500">No exits yet, so nothing to link.</p>
      ) : (
        level.exits.map((exit) => {
          const external = Boolean(exit.route?.trim());
          const dangling =
            !external && exit.to !== undefined && !library.some((l) => l.id === exit.to);
          const target = external ? undefined : library.find((l) => l.id === exit.to);
          const lostEnter =
            exit.enter !== undefined && target && !target.enters.some((e) => e.id === exit.enter);
          return (
            <div key={exit.id} className="flex flex-col gap-0.5">
              <label className="flex items-center justify-between gap-2 text-xs">
                <span className="text-zinc-400">
                  {exit.id} ({exit.facing}) goes to
                </span>
                <ExitTargetSelect
                  exit={exit}
                  library={library}
                  self={level.id}
                  onChange={(patch) => store.dispatch({ type: "edit", level: patchExit(level, exit.id, patch) })}
                />
              </label>
              {dangling && (
                <p className="text-[10px] text-amber-300">
                  No level named &quot;{exit.to}&quot; in this route. Playing it resets the level.
                </p>
              )}
              {target && (target.enters.length > 1 || exit.enter !== undefined) && (
                <label className="flex items-center justify-between gap-2 text-xs">
                  <span className="text-zinc-500">arrives at</span>
                  <ExitEnterSelect
                    exit={exit}
                    library={library}
                    onChange={(enter) =>
                      store.dispatch({ type: "edit", level: patchExit(level, exit.id, { enter }) })
                    }
                  />
                </label>
              )}
              {lostEnter && (
                <p className="text-[10px] text-amber-300">
                  &quot;{exit.to}&quot; has no entrance &quot;{exit.enter}&quot;. The ship arrives the default way.
                </p>
              )}
            </div>
          );
        })
      )}
      {level.exits.some((e) => e.to === undefined) && library.length > 1 && (
        <button type="button" className={button} onClick={link}>
          Auto-link by order
        </button>
      )}
      <p className="text-[10px] leading-snug text-zinc-500">
        An exit with a target is always open. An exit with no target clears the level once every Borealis is collected.
        Shift+Command+arrow opens the level that exit leads to.
      </p>
    </div>
  );
}

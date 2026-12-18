"use client";

import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react";
import { serializeRoute } from "../model";
import { loadDraft, saveDraft } from "../persist";
import { createEditorStore } from "../store";
import { handleKey } from "../tools";
import { PlaytestView } from "../playtest/PlaytestView";
import {
  workshopDraftKey,
  workshopLayers,
  workshopLevel,
  workshopOptions,
  workshopProblems,
  WORKSHOP_TOOLS,
  type WorkshopWho,
} from "../workshop";
import { saveWorkshopRoute, fetchWorkshopRoute } from "../workshop-api";
import { EditorCanvas } from "./EditorCanvas";
import { Toolbar } from "./Toolbar";
import { WorkshopPanel } from "./WorkshopPanel";

const AUTOSAVE_MS = 400;

function typing(target: EventTarget | null): boolean {
  const el = target as HTMLElement | null;
  if (!el) return false;
  return /^(input|textarea|select)$/i.test(el.tagName) || el.isContentEditable;
}

/** One-level editor. Play clears when the three Borealis are collected. */
export function StudentEditor({
  who,
  remote,
  onSignOut,
}: {
  who: WorkshopWho;
  remote: boolean;
  onSignOut: () => void;
}) {
  const [store] = useState(() =>
    createEditorStore(workshopLevel(), {
      requireExit: false,
      startWithAnachrometer: true,
      routeName: "workshop",
      options: workshopOptions(),
      layers: workshopLayers(),
    }),
  );
  const state = useSyncExternalStore(store.subscribe, store.getState, store.getState);
  const [zoomKey, setZoomKey] = useState(0);
  const [saving, setSaving] = useState(false);
  const [saveNote, setSaveNote] = useState<string | null>(null);
  const restored = useRef(false);
  const env = { tolerance: 3, tools: WORKSHOP_TOOLS };

  useEffect(() => {
    let cancel = false;
    const key = workshopDraftKey(who.studentId);
    const local = loadDraft(key);
    if (local) {
      store.dispatch({
        type: "loadRoute",
        levels: local.levels,
        origin: local.origin,
        name: local.name ?? "workshop",
      });
      restored.current = true;
      return;
    }
    if (!remote || !who.pin) {
      restored.current = true;
      return;
    }
    void fetchWorkshopRoute(who.pin, who.classId, who.studentId)
      .then((draft) => {
        if (cancel) return;
        if (draft) {
          store.dispatch({
            type: "loadRoute",
            levels: draft.levels,
            origin: draft.origin,
            name: draft.name ?? "workshop",
          });
        }
      })
      .catch((error: unknown) => {
        if (!cancel) {
          setSaveNote(error instanceof Error ? error.message : "Could not open the saved level.");
        }
      })
      .finally(() => {
        if (!cancel) restored.current = true;
      });
    return () => {
      cancel = true;
    };
  }, [store, who, remote]);

  useEffect(() => {
    if (!restored.current || state.base) return;
    const timer = window.setTimeout(
      () =>
        saveDraft(
          state.library,
          state.activeIndex,
          state.originId,
          state.routeName,
          workshopDraftKey(who.studentId),
        ),
      AUTOSAVE_MS,
    );
    return () => window.clearTimeout(timer);
  }, [state.library, state.activeIndex, state.originId, state.routeName, state.base, who.studentId]);

  useEffect(() => {
    setZoomKey((n) => n + 1);
  }, [state.activeIndex, state.library.length]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (typing(e.target)) return;
      if (e.code === "Space") return;
      if (handleKey(store, env, e)) e.preventDefault();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [store]);

  const onSave = useCallback(async () => {
    if (!remote) return;
    const { library, originId, routeName } = store.getState();
    const requireExit = library.length > 1;
    const problems = library.flatMap((level) => workshopProblems(level, { requireExit }));
    if (problems.length > 0) {
      setSaveNote(problems.join(" "));
      return;
    }
    setSaving(true);
    setSaveNote(null);
    try {
      await saveWorkshopRoute(
        who.pin,
        who.classId,
        who.studentId,
        serializeRoute(library, originId, routeName ?? "workshop"),
      );
      setSaveNote("Saved.");
    } catch (error) {
      setSaveNote(error instanceof Error ? error.message : "Could not save.");
    } finally {
      setSaving(false);
    }
  }, [remote, store, who]);

  return (
    <div className="fixed inset-0 z-50 flex bg-zinc-950" data-testid="workshop-editor">
      <Toolbar store={store} state={state} variant="workshop" />
      <div className="relative min-w-0 flex-1">
        <EditorCanvas store={store} state={state} zoomKey={zoomKey} />
        {state.playing && (
          <div className="absolute inset-0 z-[2] bg-zinc-950">
            <PlaytestView
              levels={state.library}
              startIndex={state.playFrom}
              session={state.play}
              routeId={null}
              completeOnCollect
              dispatch={store.dispatch}
              onExit={() => store.dispatch({ type: "play", on: false })}
            />
          </div>
        )}
      </div>
      <WorkshopPanel
        store={store}
        state={state}
        remote={remote}
        studentName={who.name}
        saving={saving}
        saveNote={saveNote}
        onSave={() => void onSave()}
        onSignOut={onSignOut}
      />
    </div>
  );
}

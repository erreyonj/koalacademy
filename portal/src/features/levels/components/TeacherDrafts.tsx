"use client";

import { useState } from "react";
import { isSupabaseConfigured } from "@/lib/supabase/client";
import { COHORT_NAME } from "../../behavior/types";
import type { EditorStore } from "../store";
import { WORKSHOP_CLASSES } from "../workshop";
import { fetchTeacherDrafts, fetchTeacherRoute, type TeacherDraftRow } from "../workshop-api";
import { Section, button, field, select } from "./fields";

/** Teacher-code list of workshop drafts. Loads one into this editor. */
export function TeacherDrafts({ store }: { store: EditorStore }) {
  const [code, setCode] = useState("");
  const [classId, setClassId] = useState<string>(WORKSHOP_CLASSES[0] ?? "6b");
  const [rows, setRows] = useState<TeacherDraftRow[]>([]);
  const [notice, setNotice] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  if (!isSupabaseConfigured()) {
    return (
      <Section title="Student drafts">
        <p className="text-[10px] leading-snug text-zinc-500">
          Supabase is not configured, so workshop drafts stay on the computer that drew them.
        </p>
      </Section>
    );
  }

  async function list() {
    setBusy(true);
    setNotice(null);
    try {
      setRows(await fetchTeacherDrafts(code, classId));
      setNotice(null);
    } catch (error) {
      setRows([]);
      setNotice(error instanceof Error ? error.message : "Could not list drafts.");
    } finally {
      setBusy(false);
    }
  }

  async function open(studentId: string) {
    setBusy(true);
    setNotice(null);
    try {
      const draft = await fetchTeacherRoute(code, studentId);
      store.dispatch({
        type: "loadRoute",
        levels: draft.levels,
        origin: draft.origin,
        name: draft.name,
      });
      setNotice("Opened that draft in the editor.");
    } catch (error) {
      setNotice(error instanceof Error ? error.message : "Could not open that draft.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <Section title="Student drafts">
      <p className="text-[10px] leading-snug text-zinc-500">
        The teacher code lists workshop levels for one class. Opening one replaces the route in this editor.
      </p>
      <input
        className={field}
        type="password"
        value={code}
        autoComplete="off"
        aria-label="Teacher code"
        placeholder="Teacher code"
        onChange={(e) => setCode(e.target.value)}
      />
      <select
        className={select}
        aria-label="Class"
        value={classId}
        onChange={(e) => setClassId(e.target.value)}
      >
        {WORKSHOP_CLASSES.map((id) => (
          <option key={id} value={id}>
            {COHORT_NAME[id]}
          </option>
        ))}
      </select>
      <button type="button" className={button} disabled={busy || code.trim() === ""} onClick={() => void list()}>
        List drafts
      </button>
      {rows.length > 0 && (
        <ul className="flex flex-col gap-1">
          {rows.map((row) => (
            <li key={row.studentId} className="flex items-center justify-between gap-2 text-xs">
              <span className="min-w-0 truncate">{row.name}</span>
              <button type="button" className={button} disabled={busy} onClick={() => void open(row.studentId)}>
                Open
              </button>
            </li>
          ))}
        </ul>
      )}
      {notice && <p className="text-xs text-amber-300">{notice}</p>}
    </Section>
  );
}

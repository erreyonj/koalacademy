"use client";

import { useState } from "react";
import { COHORT_NAME } from "../../behavior/types";
import { WORKSHOP_CLASSES, saveWorkshopWho, type WorkshopWho } from "../workshop";
import { fetchWorkshopRoster, type WorkshopStudent } from "../workshop-api";
import { button, field, select } from "./fields";

/** Classroom pin, then a class, then a roster name. */
export function WorkshopGate({ onReady }: { onReady: (who: WorkshopWho) => void }) {
  const [pin, setPin] = useState("");
  const [classId, setClassId] = useState<string>(WORKSHOP_CLASSES[0] ?? "6b");
  const [students, setStudents] = useState<WorkshopStudent[] | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function loadRoster() {
    setBusy(true);
    setNotice(null);
    try {
      const rows = await fetchWorkshopRoster(pin, classId);
      setStudents(rows);
      if (rows.length === 0) setNotice("No students on that class roster yet.");
    } catch (error) {
      setStudents(null);
      setNotice(error instanceof Error ? error.message : "Could not load the roster.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="fixed inset-0 z-50 flex justify-center bg-zinc-950 text-zinc-100">
    <div className="flex w-full max-w-md flex-col gap-4 p-8">
      <h1 className="text-xl font-semibold">Level workshop</h1>
      <p className="text-sm text-zinc-400">
        Enter the pin from the board, pick your class, then your name.
      </p>
      <label className="flex flex-col gap-1 text-xs text-zinc-400">
        Pin
        <input
          className={`${field} w-full text-left`}
          type="password"
          value={pin}
          autoComplete="off"
          aria-label="Classroom pin"
          onChange={(e) => {
            setPin(e.target.value);
            setStudents(null);
          }}
        />
      </label>
      <label className="flex flex-col gap-1 text-xs text-zinc-400">
        Class
        <select
          className={`${select} w-full`}
          aria-label="Class"
          value={classId}
          onChange={(e) => {
            setClassId(e.target.value);
            setStudents(null);
          }}
        >
          {WORKSHOP_CLASSES.map((id) => (
            <option key={id} value={id}>
              {COHORT_NAME[id]}
            </option>
          ))}
        </select>
      </label>
      <button
        type="button"
        className={button}
        disabled={busy || pin.trim() === ""}
        onClick={() => void loadRoster()}
      >
        {busy ? "Checking…" : "Show names"}
      </button>
      {students && students.length > 0 && (
        <ul className="flex flex-col gap-1" aria-label="Roster">
          {students.map((student) => (
            <li key={student.id}>
              <button
                type="button"
                className={`${button} w-full justify-start`}
                onClick={() => {
                  const who = {
                    pin: pin.trim(),
                    classId,
                    studentId: student.id,
                    name: student.name,
                  };
                  saveWorkshopWho(who);
                  onReady(who);
                }}
              >
                {student.name}
              </button>
            </li>
          ))}
        </ul>
      )}
      {notice && <p className="text-sm text-amber-300">{notice}</p>}
    </div>
    </main>
  );
}

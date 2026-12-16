"use client";

import { useEffect, useState } from "react";
import { isSupabaseConfigured } from "@/lib/supabase/client";
import {
  loadWorkshopWho,
  saveWorkshopWho,
  type WorkshopWho,
} from "../workshop";
import { StudentEditor } from "./StudentEditor";
import { WorkshopGate } from "./WorkshopGate";

const LOCAL: WorkshopWho = { pin: "", classId: "", studentId: "local", name: "" };

/** Workshop page: a roster gate when Supabase is on, otherwise this browser only. */
export function WorkshopApp() {
  const [remote, setRemote] = useState(false);
  const [who, setWho] = useState<WorkshopWho | null>(null);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    const configured = isSupabaseConfigured();
    setRemote(configured);
    if (!configured) setWho(LOCAL);
    else setWho(loadWorkshopWho());
    setReady(true);
  }, []);

  if (!ready) {
    return (
      <main className="fixed inset-0 z-50 bg-zinc-950 p-8 text-sm text-zinc-400">
        Opening the workshop…
      </main>
    );
  }
  if (remote && !who) {
    return <WorkshopGate onReady={setWho} />;
  }
  return (
    <StudentEditor
      who={who ?? LOCAL}
      remote={remote}
      onSignOut={() => {
        saveWorkshopWho(null);
        setWho(null);
      }}
    />
  );
}

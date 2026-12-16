import { getSupabase, isSupabaseConfigured } from "@/lib/supabase/client";
import { parseLevelSet } from "./model";
import type { LevelFile } from "./types";

export interface WorkshopStudent {
  id: string;
  name: string;
}

export interface TeacherDraftRow {
  studentId: string;
  name: string;
  updatedAt: string;
}

function translate(message: string): Error {
  if (/invalid_code|42501|permission denied/i.test(message)) {
    return new Error("That code did not match.");
  }
  if (/unknown_student/i.test(message)) {
    return new Error("That student is no longer on this roster.");
  }
  if (/invalid_class/i.test(message)) {
    return new Error("That class is not on the roster.");
  }
  if (/route_too_large/i.test(message)) {
    return new Error("This level is too large to save.");
  }
  if (/invalid_route/i.test(message)) {
    return new Error("This level could not be saved.");
  }
  return new Error(message);
}

function asRoute(value: unknown): Record<string, unknown> | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  return value as Record<string, unknown>;
}

export function routeDocument(text: string): Record<string, unknown> {
  const parsed: unknown = JSON.parse(text);
  const doc = asRoute(parsed);
  if (!doc) throw new Error("This level could not be saved.");
  return doc;
}

export function levelsFromRoute(value: unknown): {
  levels: LevelFile[];
  origin?: string;
  name?: string;
} {
  const text = JSON.stringify(value);
  const parsed = parseLevelSet(text);
  if (!parsed.ok) throw new Error(parsed.errors.slice(0, 2).join("; "));
  return {
    levels: parsed.levels,
    ...(parsed.origin ? { origin: parsed.origin } : {}),
    ...(parsed.routeId ? { name: parsed.routeId } : {}),
  };
}

export async function fetchWorkshopRoster(
  pin: string,
  classId: string,
): Promise<WorkshopStudent[]> {
  if (!isSupabaseConfigured()) throw new Error("Supabase is not configured.");
  const { data, error } = await getSupabase().rpc("notehead_workshop_roster", {
    p_pin: pin.trim(),
    p_class: classId,
  });
  if (error) throw translate(error.message);
  return (data ?? []).filter(
    (row): row is WorkshopStudent =>
      typeof row.id === "string" && typeof row.name === "string" && row.name.length > 0,
  );
}

export async function saveWorkshopRoute(
  pin: string,
  classId: string,
  studentId: string,
  routeText: string,
): Promise<void> {
  if (!isSupabaseConfigured()) throw new Error("Supabase is not configured.");
  const { error } = await getSupabase().rpc("notehead_draft_save", {
    p_pin: pin.trim(),
    p_class: classId,
    p_student: studentId,
    p_route: routeDocument(routeText),
  });
  if (error) throw translate(error.message);
}

export async function fetchWorkshopRoute(
  pin: string,
  classId: string,
  studentId: string,
): Promise<ReturnType<typeof levelsFromRoute> | null> {
  if (!isSupabaseConfigured()) return null;
  const { data, error } = await getSupabase().rpc("notehead_draft_get", {
    p_pin: pin.trim(),
    p_class: classId,
    p_student: studentId,
  });
  if (error) throw translate(error.message);
  const doc = asRoute(data);
  if (!doc) return null;
  return levelsFromRoute(doc);
}

export async function fetchTeacherDrafts(
  code: string,
  classId: string,
): Promise<TeacherDraftRow[]> {
  if (!isSupabaseConfigured()) throw new Error("Supabase is not configured.");
  const { data, error } = await getSupabase().rpc("notehead_drafts_for_teacher", {
    p_code: code.trim(),
    p_class: classId,
  });
  if (error) throw translate(error.message);
  return (data ?? []).map((row) => ({
    studentId: row.student_id,
    name: row.name,
    updatedAt: row.updated_at,
  }));
}

export async function fetchTeacherRoute(
  code: string,
  studentId: string,
): Promise<ReturnType<typeof levelsFromRoute>> {
  if (!isSupabaseConfigured()) throw new Error("Supabase is not configured.");
  const { data, error } = await getSupabase().rpc("notehead_draft_for_teacher", {
    p_code: code.trim(),
    p_student: studentId,
  });
  if (error) throw translate(error.message);
  const doc = asRoute(data);
  if (!doc) throw new Error("That draft is empty.");
  return levelsFromRoute(doc);
}

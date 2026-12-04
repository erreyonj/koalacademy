/**
 * Container quests: the game-side state of Borealis containers.
 *
 * A container (drawn in the level editor, see `levels/containers.ts`) groups
 * Borealis into one ordered quest, which may span several zones and levels.
 * This module holds what a run remembers about each quest. Pure.
 *
 * - Collecting a gem advances only the quest it belongs to, and only when its
 *   pitch is the next one that quest asks for.
 * - A wrong pitch fails that quest's attempt and leaves every other quest
 *   alone. The failed quest regenerates `CONTAINER_REGEN_S` seconds later: its
 *   Borealis come back, on every level, and the attempt starts over.
 * - Gems collected in a live attempt stay collected across levels, so a quest
 *   can be carried from one level to the next.
 * - A completed quest pays out once and stays collected.
 */
import {
  CONTAINER_REGEN_S,
  gemKey,
  questChallenge,
  type ContainerQuest,
} from "../../levels/containers";
import type { PitchName } from "./sim";
import { applyCollect, emptyAttempt, type IntervalAttempt } from "./tonation";

export interface QuestState {
  attempt: IntervalAttempt;
  /** Seconds until a failed attempt regenerates. Null unless it has failed. */
  regenIn: number | null;
}

export interface RouteQuests {
  /** By container id. A quest with no entry has not been touched. */
  states: Readonly<Record<string, QuestState>>;
  /** Gems collected in the attempts above, as `gemKey(levelId, gemId)`. */
  collected: readonly string[];
}

export type QuestCollect = "progress" | "success" | "fail" | "spent";

/** What `awardIfNew` keys a container's payout by, so it never clashes with a level id. */
export function questAwardKey(id: string): string {
  return `container:${id}`;
}

export function emptyRouteQuests(): RouteQuests {
  return { states: {}, collected: [] };
}

const FRESH: QuestState = { attempt: emptyAttempt(), regenIn: null };

export function questStateOf(quests: RouteQuests, id: string): QuestState {
  return quests.states[id] ?? FRESH;
}

/** The container id each gem of the route belongs to, by `gemKey`. */
export function questIdsByGem(
  defs: ReadonlyMap<string, ContainerQuest>,
): Map<string, string> {
  const out = new Map<string, string>();
  for (const quest of defs.values()) {
    for (const gem of quest.gems) out.set(gemKey(gem.levelId, gem.gemId), quest.id);
  }
  return out;
}

/**
 * Feed one collected gem into its quest. `spent` means the collect changed
 * nothing about the attempt: it had already failed (and is waiting to
 * regenerate) or already succeeded.
 */
export function collectInQuest(
  quests: RouteQuests,
  quest: ContainerQuest,
  levelId: string,
  gemId: string,
  pitch: PitchName,
): { quests: RouteQuests; result: QuestCollect } {
  const key = gemKey(levelId, gemId);
  const collected = quests.collected.includes(key)
    ? quests.collected
    : [...quests.collected, key];
  const state = questStateOf(quests, quest.id);
  if (state.attempt.failed || state.attempt.succeeded) {
    return { quests: { ...quests, collected }, result: "spent" };
  }
  const outcome = applyCollect(questChallenge(quest), state.attempt, pitch);
  const next: QuestState = {
    attempt: outcome.attempt,
    regenIn: outcome.kind === "fail" ? CONTAINER_REGEN_S : null,
  };
  return {
    quests: { states: { ...quests.states, [quest.id]: next }, collected },
    result: outcome.kind,
  };
}

/**
 * Count the regen timers down by `dt` seconds. A quest whose timer runs out
 * starts over: its attempt is cleared and its gems are no longer collected.
 */
export function tickQuests(
  quests: RouteQuests,
  defs: ReadonlyMap<string, ContainerQuest>,
  dt: number,
): { quests: RouteQuests; regenerated: string[] } {
  if (dt <= 0) return { quests, regenerated: [] };
  let states: Record<string, QuestState> | null = null;
  const regenerated: string[] = [];
  for (const [id, state] of Object.entries(quests.states)) {
    if (state.regenIn === null) continue;
    states ??= { ...quests.states };
    const left = state.regenIn - dt;
    if (left > 0) {
      states[id] = { ...state, regenIn: left };
    } else {
      delete states[id];
      regenerated.push(id);
    }
  }
  if (!states) return { quests, regenerated };
  if (regenerated.length === 0) return { quests: { ...quests, states }, regenerated };
  const freed = new Set<string>();
  for (const id of regenerated) {
    for (const gem of defs.get(id)?.gems ?? []) freed.add(gemKey(gem.levelId, gem.gemId));
  }
  return {
    quests: { states, collected: quests.collected.filter((key) => !freed.has(key)) },
    regenerated,
  };
}

/** Gem ids of one level that a live or finished quest attempt already holds. */
export function collectedGemIds(quests: RouteQuests, levelId: string): Set<string> {
  const lead = `${levelId}/`;
  const out = new Set<string>();
  for (const key of quests.collected) {
    if (key.startsWith(lead)) out.add(key.slice(lead.length));
  }
  return out;
}

/** Whole seconds left before a failed quest regenerates, for the HUD. Null when it is not waiting. */
export function regenSecondsLeft(quests: RouteQuests, id: string): number | null {
  const left = quests.states[id]?.regenIn;
  return left === null || left === undefined ? null : Math.max(1, Math.ceil(left));
}

/**
 * Playtest Tonation, using the game's collect rules.
 *
 * A gem inside a Borealis container advances only that container. Success banks
 * the container's payout once (`container:<id>`), and a container with no
 * payout banks 0. A gem outside every container feeds the level interval from
 * the route events table, which banks once per level id. A wrong pitch fails
 * that attempt and banks nothing.
 */
import type { Borealis } from "../../notehead/modules/borealis";
import {
  collectedGemIds,
  collectInQuest,
  emptyRouteQuests,
  questAwardKey,
  questStateOf,
  type RouteQuests,
} from "../../notehead/modules/quests";
import {
  applyCollect,
  awardIfNew,
  clampTonation,
  emptyAttempt,
  emptyRouteTonation,
  type IntervalAttempt,
  type IntervalChallenge,
  type RouteTonation,
} from "../../notehead/modules/tonation";
import {
  CONTAINER_REGEN_S,
  gemKey,
  type ContainerQuest,
} from "../containers";
import type { PitchName } from "../types";

export interface PlayBank {
  tonation: RouteTonation;
  quests: RouteQuests;
  /** The level interval attempt. Container attempts live on `quests`. */
  attempt: IntervalAttempt;
}

export function emptyPlayBank(): PlayBank {
  return {
    tonation: emptyRouteTonation(),
    quests: emptyRouteQuests(),
    attempt: emptyAttempt(),
  };
}

/** Gems that flipped to collected between two lists of the same level. */
export function collectedSince(before: readonly Borealis[], after: readonly Borealis[]): Borealis[] {
  const was = new Set(before.filter((gem) => gem.collected).map((gem) => gem.id));
  return after.filter((gem) => gem.collected && !was.has(gem.id));
}

/**
 * Fold newly collected gems into the bank. `levelChallenge` is the events-table
 * interval for this level, or null when that level has none.
 */
/** The note a correct, in-order gather should flash in the interval indicator. */
export interface CollectedNotePulse {
  index: number;
  pitch: PitchName;
  /** The order that note belongs to, so a different interval on screen stays still. */
  pitches: readonly PitchName[];
}

export function creditGems(opts: {
  bank: PlayBank;
  levelId: string;
  gems: readonly { id: string; pitch: PitchName }[];
  defs: ReadonlyMap<string, ContainerQuest>;
  questByGem: ReadonlyMap<string, string>;
  levelChallenge: IntervalChallenge | null;
}): { bank: PlayBank; notice: string | null; pulse: CollectedNotePulse | null } {
  let tonation = opts.bank.tonation;
  let quests = opts.bank.quests;
  let attempt = opts.bank.attempt;
  let notice: string | null = null;
  let pulse: CollectedNotePulse | null = null;
  for (const gem of opts.gems) {
    const questId = opts.questByGem.get(gemKey(opts.levelId, gem.id));
    const quest = questId ? opts.defs.get(questId) : undefined;
    if (quest) {
      const fed = collectInQuest(quests, quest, opts.levelId, gem.id, gem.pitch);
      quests = fed.quests;
      if (fed.result === "fail") {
        notice = `Out of order. ${quest.label} resets in ${CONTAINER_REGEN_S} s.`;
      } else if (fed.result === "progress") {
        const got = questStateOf(quests, quest.id).attempt.collected.length;
        notice = `${quest.label} ${got}/${quest.pitches.length}`;
        pulse = { index: got - 1, pitch: gem.pitch, pitches: quest.pitches };
      } else if (fed.result === "success") {
        const before = tonation.value;
        tonation = awardIfNew(tonation, questAwardKey(quest.id), quest.payout);
        notice = lockedNote(quest.label, quest.payout, before, tonation.value);
        const got = questStateOf(quests, quest.id).attempt.collected.length;
        pulse = { index: got - 1, pitch: gem.pitch, pitches: quest.pitches };
      }
      continue;
    }
    if (!opts.levelChallenge) continue;
    const result = applyCollect(opts.levelChallenge, attempt, gem.pitch);
    attempt = result.attempt;
    if (result.kind === "fail") {
      notice = "Out of order — no Tonation this visit. Leave and return to regen.";
    } else if (result.kind === "progress") {
      notice = `${opts.levelChallenge.label} ${attempt.collected.length}/${opts.levelChallenge.pitches.length}`;
      pulse = { index: attempt.collected.length - 1, pitch: gem.pitch, pitches: opts.levelChallenge.pitches };
    } else if (result.kind === "success") {
      const before = tonation.value;
      tonation = awardIfNew(tonation, opts.levelId, opts.levelChallenge.payout);
      notice = lockedNote(opts.levelChallenge.label, opts.levelChallenge.payout, before, tonation.value);
      pulse = { index: attempt.collected.length - 1, pitch: gem.pitch, pitches: opts.levelChallenge.pitches };
    }
  }
  return { bank: { tonation, quests, attempt }, notice, pulse };
}

/** Keep a typed toolbar value without dropping the keys already earned. */
export function adoptTonation(bank: PlayBank, value: number): PlayBank {
  const next = clampTonation(value);
  if (next === bank.tonation.value) return bank;
  return { ...bank, tonation: { ...bank.tonation, value: next } };
}

function lockedNote(label: string, payout: number, before: number, after: number): string {
  const gained = after - before;
  return gained > 0 ? `${label} locked — +${gained}` : `${label} locked — pays ${payout}`;
}

/** Mark gems a live or finished quest already holds, and recount. */
export function withQuestHeld<T extends { borealis: Borealis[]; collected: number }>(
  state: T,
  quests: RouteQuests,
  levelId: string,
): T {
  const held = collectedGemIds(quests, levelId);
  if (held.size === 0) return state;
  let changed = false;
  const borealis = state.borealis.map((gem) => {
    if (!held.has(gem.id) || gem.collected) return gem;
    changed = true;
    return { ...gem, collected: true };
  });
  if (!changed) return state;
  return { ...state, borealis, collected: borealis.filter((gem) => gem.collected).length };
}

/**
 * A failed container's timer ran out: those gems come back uncollected.
 * `spots` are the level's uncollected spawns (id, x, y, pitch, homeX).
 */
export function restoreRegenerated<T extends { borealis: Borealis[]; collected: number }>(
  state: T,
  spots: readonly Borealis[],
  questByGem: ReadonlyMap<string, string>,
  levelId: string,
  regenerated: readonly string[],
): T {
  if (regenerated.length === 0) return state;
  const back = new Set(regenerated);
  let changed = false;
  const borealis = state.borealis.map((gem) => {
    const id = questByGem.get(gemKey(levelId, gem.id));
    const spot = spots.find((entry) => entry.id === gem.id);
    if (!id || !back.has(id) || !spot || !gem.collected) return gem;
    changed = true;
    return { ...spot, collected: false };
  });
  if (!changed) return state;
  return { ...state, borealis, collected: borealis.filter((gem) => gem.collected).length };
}

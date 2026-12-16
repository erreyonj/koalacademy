import { describe, expect, it } from "vitest";
import type { Borealis } from "../../notehead/modules/borealis";
import { questAwardKey, questIdsByGem } from "../../notehead/modules/quests";
import type { IntervalChallenge } from "../../notehead/modules/tonation";
import { questsOf } from "../containers";
import { addBorealis, addContainer, createLevel } from "../model";
import {
  collectedSince,
  creditGems,
  emptyPlayBank,
  restoreRegenerated,
  withQuestHeld,
} from "../playtest/bank";
import type { LevelFile, PitchName } from "../types";

const ASCENDING: IntervalChallenge = {
  pitches: ["E4", "A4"],
  label: "Ascending 4th",
  payout: 5,
};

function gem(id: string, pitch: PitchName, collected = false): Borealis {
  return { id, x: 10, y: 10, pitch, collected, homeX: 10 };
}

function contained(payout?: number): LevelFile {
  let level = createLevel("notch");
  level = addBorealis(level, { id: "gem-1", x: 10, y: 10, pitch: "E4" });
  level = addBorealis(level, { id: "gem-2", x: 20, y: 10, pitch: "A4" });
  level = addContainer(level, {
    key: "zone-1",
    id: "container-1",
    name: "Container 1",
    points: [
      { x: 0, y: 0 },
      { x: 100, y: 0 },
      { x: 100, y: 100 },
      { x: 0, y: 100 },
    ],
    ...(payout !== undefined ? { payout, label: "Arpeggio" } : {}),
  });
  return level;
}

function credit(
  level: LevelFile,
  gems: { id: string; pitch: PitchName }[],
  bank = emptyPlayBank(),
  levelChallenge: IntervalChallenge | null = ASCENDING,
) {
  const defs = questsOf([level]);
  return creditGems({
    bank,
    levelId: level.id,
    gems,
    defs,
    questByGem: questIdsByGem(defs),
    levelChallenge,
  });
}

describe("playtest Tonation banking", () => {
  it("banks a container payout once, in order", () => {
    const level = contained(10);
    const first = credit(level, [{ id: "gem-1", pitch: "E4" }]);
    expect(first.bank.tonation.value).toBe(0);
    expect(first.notice).toBe("Arpeggio 1/2");
    expect(first.pulse).toEqual({ index: 0, pitch: "E4", pitches: ["E4", "A4"] });

    const done = credit(level, [{ id: "gem-2", pitch: "A4" }], first.bank);
    expect(done.bank.tonation.value).toBe(10);
    expect(done.bank.tonation.earnedLevelIds).toEqual([questAwardKey("container-1")]);
    expect(done.notice).toBe("Arpeggio locked — +10");
    expect(done.pulse).toEqual({ index: 1, pitch: "A4", pitches: ["E4", "A4"] });
    expect(done.bank.attempt.collected).toEqual([]);

    const again = credit(level, [{ id: "gem-1", pitch: "E4" }, { id: "gem-2", pitch: "A4" }], done.bank);
    expect(again.bank.tonation.value).toBe(10);
  });

  it("a container with no payout completes and banks nothing", () => {
    const level = contained();
    const mid = credit(level, [{ id: "gem-1", pitch: "E4" }]);
    const done = credit(level, [{ id: "gem-2", pitch: "A4" }], mid.bank);
    expect(done.bank.tonation.value).toBe(0);
    expect(done.notice).toBe("Container 1 locked — pays 0");
    expect(done.bank.tonation.earnedLevelIds).toEqual([questAwardKey("container-1")]);
  });

  it("a gem inside a container does not feed the level interval", () => {
    const level = contained(10);
    const done = credit(level, [
      { id: "gem-1", pitch: "E4" },
      { id: "gem-2", pitch: "A4" },
    ]);
    expect(done.bank.tonation.value).toBe(10);
    expect(done.bank.tonation.earnedLevelIds).not.toContain("notch");
    expect(done.bank.attempt.succeeded).toBe(false);
  });

  it("a gem outside every container uses the level interval", () => {
    let level = createLevel("notch");
    level = addBorealis(level, { id: "gem-1", x: 10, y: 10, pitch: "E4" });
    level = addBorealis(level, { id: "gem-2", x: 20, y: 10, pitch: "A4" });
    const done = credit(level, [
      { id: "gem-1", pitch: "E4" },
      { id: "gem-2", pitch: "A4" },
    ]);
    expect(done.bank.tonation.value).toBe(5);
    expect(done.notice).toBe("Ascending 4th locked — +5");
    expect(done.bank.tonation.earnedLevelIds).toEqual(["notch"]);
  });

  it("an out-of-order collect banks nothing", () => {
    const level = contained(10);
    const failed = credit(level, [{ id: "gem-2", pitch: "A4" }]);
    expect(failed.bank.tonation.value).toBe(0);
    expect(failed.notice).toBe("Out of order. Arpeggio resets in 19 s.");
    expect(failed.pulse).toBeNull();
    expect(failed.bank.quests.states["container-1"]?.attempt.failed).toBe(true);

    const loose = credit(createLevel("notch"), [{ id: "gem-2", pitch: "A4" }]);
    expect(loose.bank.tonation.value).toBe(0);
    expect(loose.notice).toBe("Out of order — no Tonation this visit. Leave and return to regen.");
    expect(loose.pulse).toBeNull();
  });

  it("a second clear of the same container does not pay again", () => {
    const level = contained(10);
    const done = credit(level, [
      { id: "gem-1", pitch: "E4" },
      { id: "gem-2", pitch: "A4" },
    ]);
    const retry = credit(
      level,
      [
        { id: "gem-1", pitch: "E4" },
        { id: "gem-2", pitch: "A4" },
      ],
      { ...done.bank, quests: emptyPlayBank().quests },
    );
    expect(retry.bank.tonation.value).toBe(10);
    expect(retry.notice).toBe("Arpeggio locked — pays 10");
  });

  it("keeps quest-held gems collected and brings a regenerated container back", () => {
    const level = contained(10);
    const done = credit(level, [{ id: "gem-1", pitch: "E4" }]);
    const fresh = [gem("gem-1", "E4"), gem("gem-2", "A4")];
    const held = withQuestHeld({ borealis: fresh, collected: 0 }, done.bank.quests, "notch");
    expect(held.borealis.map((g) => g.collected)).toEqual([true, false]);
    expect(held.collected).toBe(1);

    const defs = questsOf([level]);
    const back = restoreRegenerated(
      held,
      fresh,
      questIdsByGem(defs),
      "notch",
      ["container-1"],
    );
    expect(back.borealis.every((g) => !g.collected)).toBe(true);
    expect(back.collected).toBe(0);
  });

  it("collectedSince reports only the gems that flipped this step", () => {
    const before = [gem("gem-1", "E4", true), gem("gem-2", "A4")];
    const after = [gem("gem-1", "E4", true), gem("gem-2", "A4", true)];
    expect(collectedSince(before, after).map((g) => g.id)).toEqual(["gem-2"]);
  });
});

import { describe, expect, it } from "vitest";
import {
  CONTAINER_REGEN_S,
  questsOf,
  type ContainerQuest,
} from "../../levels/containers";
import { addBorealis, addContainer, createLevel } from "../../levels/model";
import type { LevelFile, PitchName, Pt } from "../../levels/types";
import {
  collectInQuest,
  collectedGemIds,
  emptyRouteQuests,
  questAwardKey,
  questIdsByGem,
  questStateOf,
  regenSecondsLeft,
  tickQuests,
  type RouteQuests,
} from "../modules/quests";
import { awardIfNew, emptyRouteTonation } from "../modules/tonation";

const box = (x0: number, y0: number, x1: number, y1: number): Pt[] => [
  { x: x0, y: y0 },
  { x: x1, y: y0 },
  { x: x1, y: y1 },
  { x: x0, y: y1 },
];

function level(
  id: string,
  gems: [string, number, number, PitchName][],
  zones: [string, string, Pt[]][],
): LevelFile {
  let lv = createLevel(id, "portrait");
  for (const [gemId, x, y, pitch] of gems) lv = addBorealis(lv, { id: gemId, x, y, pitch });
  for (const [key, questId, points] of zones) {
    lv = addContainer(lv, { key, id: questId, name: key, points, label: questId, payout: 5 });
  }
  return lv;
}

// "arp" lives in one level; "span" is one quest across two levels.
const one = level(
  "one",
  [
    ["gem-1", 100, 100, "C4"],
    ["gem-2", 150, 100, "E4"],
    ["gem-3", 100, 150, "G4"],
    ["gem-4", 800, 800, "C4"],
    ["gem-5", 500, 1500, "B4"],
  ],
  [
    ["zone-1", "arp", box(0, 0, 200, 200)],
    ["zone-2", "span", box(700, 700, 900, 900)],
  ],
);
const two = level("two", [["gem-1", 100, 100, "A4"]], [["zone-1", "span", box(0, 0, 200, 200)]]);
const defs = questsOf([one, two]);
const arp = defs.get("arp")!;
const span = defs.get("span")!;

function feed(
  quests: RouteQuests,
  quest: ContainerQuest,
  steps: [string, string, PitchName][],
) {
  let result = "";
  for (const [levelId, gemId, pitch] of steps) {
    const fed = collectInQuest(quests, quest, levelId, gemId, pitch);
    quests = fed.quests;
    result = fed.result;
  }
  return { quests, result };
}

describe("container quests in a run", () => {
  it("maps each gem to its container", () => {
    const byGem = questIdsByGem(defs);
    expect(byGem.get("one/gem-1")).toBe("arp");
    expect(byGem.get("one/gem-4")).toBe("span");
    expect(byGem.get("two/gem-1")).toBe("span");
    expect(byGem.has("one/gem-5")).toBe(false);
  });

  it("advances on the next pitch and succeeds on the last", () => {
    const first = collectInQuest(emptyRouteQuests(), arp, "one", "gem-1", "C4");
    expect(first.result).toBe("progress");
    expect(questStateOf(first.quests, "arp").attempt.collected).toEqual(["C4"]);
    const done = feed(first.quests, arp, [
      ["one", "gem-2", "E4"],
      ["one", "gem-3", "G4"],
    ]);
    expect(done.result).toBe("success");
    expect(questStateOf(done.quests, "arp").attempt.succeeded).toBe(true);
    expect(questStateOf(done.quests, "arp").regenIn).toBeNull();
  });

  it("a wrong pitch fails that container only and starts its 19 s timer", () => {
    const started = feed(emptyRouteQuests(), span, [["one", "gem-4", "C4"]]);
    const failed = collectInQuest(started.quests, arp, "one", "gem-2", "E4");
    expect(failed.result).toBe("fail");
    expect(questStateOf(failed.quests, "arp")).toMatchObject({
      attempt: { failed: true },
      regenIn: CONTAINER_REGEN_S,
    });
    // The other container is untouched and can still be finished.
    expect(questStateOf(failed.quests, "span").attempt).toEqual({
      collected: ["C4"],
      failed: false,
      succeeded: false,
    });
    const other = collectInQuest(failed.quests, span, "two", "gem-1", "A4");
    expect(other.result).toBe("success");
  });

  it("carries a quest across levels: gems stay collected until it ends", () => {
    const started = feed(emptyRouteQuests(), span, [["one", "gem-4", "C4"]]);
    expect([...collectedGemIds(started.quests, "one")]).toEqual(["gem-4"]);
    expect(collectedGemIds(started.quests, "two").size).toBe(0);
    const done = collectInQuest(started.quests, span, "two", "gem-1", "A4");
    expect(done.result).toBe("success");
    expect([...collectedGemIds(done.quests, "two")]).toEqual(["gem-1"]);
    // A finished quest stays collected, and time does not bring it back.
    const later = tickQuests(done.quests, defs, 60);
    expect(later.regenerated).toEqual([]);
    expect([...collectedGemIds(later.quests, "one")]).toEqual(["gem-4"]);
  });

  it("collecting more of a failed container changes nothing but the gem", () => {
    const failed = feed(emptyRouteQuests(), arp, [["one", "gem-3", "G4"]]);
    const waited = tickQuests(failed.quests, defs, 4).quests;
    const more = collectInQuest(waited, arp, "one", "gem-1", "C4");
    expect(more.result).toBe("spent");
    expect(questStateOf(more.quests, "arp").regenIn).toBeCloseTo(CONTAINER_REGEN_S - 4, 5);
    expect([...collectedGemIds(more.quests, "one")].sort()).toEqual(["gem-1", "gem-3"]);
  });

  it("regenerates a failed container when its timer runs out, and only that one", () => {
    let quests = feed(emptyRouteQuests(), span, [["one", "gem-4", "C4"]]).quests;
    quests = feed(quests, arp, [
      ["one", "gem-1", "C4"],
      ["one", "gem-3", "G4"],
    ]).quests;
    expect(regenSecondsLeft(quests, "arp")).toBe(19);
    expect(regenSecondsLeft(quests, "span")).toBeNull();

    const almost = tickQuests(quests, defs, CONTAINER_REGEN_S - 0.5);
    expect(almost.regenerated).toEqual([]);
    expect(regenSecondsLeft(almost.quests, "arp")).toBe(1);
    expect(collectedGemIds(almost.quests, "one").has("gem-1")).toBe(true);

    const back = tickQuests(almost.quests, defs, 0.6);
    expect(back.regenerated).toEqual(["arp"]);
    expect(questStateOf(back.quests, "arp")).toEqual({
      attempt: { collected: [], failed: false, succeeded: false },
      regenIn: null,
    });
    expect([...collectedGemIds(back.quests, "one")]).toEqual(["gem-4"]);
    expect(regenSecondsLeft(back.quests, "arp")).toBeNull();
    // A fresh attempt can now succeed.
    const retry = feed(back.quests, arp, [
      ["one", "gem-1", "C4"],
      ["one", "gem-2", "E4"],
      ["one", "gem-3", "G4"],
    ]);
    expect(retry.result).toBe("success");
  });

  it("does nothing when no timer is running", () => {
    const quests = feed(emptyRouteQuests(), arp, [["one", "gem-1", "C4"]]).quests;
    expect(tickQuests(quests, defs, 1).quests).toBe(quests);
    expect(tickQuests(quests, defs, 0).quests).toBe(quests);
  });

  it("banks a container's payout once, apart from any level id", () => {
    let bank = awardIfNew(emptyRouteTonation(), questAwardKey("arp"), arp.payout);
    expect(bank.value).toBe(5);
    bank = awardIfNew(bank, questAwardKey("arp"), arp.payout);
    expect(bank.value).toBe(5);
    // A level that happens to be called "arp" still pays on its own.
    expect(awardIfNew(bank, "arp", 3).value).toBe(8);
  });
});

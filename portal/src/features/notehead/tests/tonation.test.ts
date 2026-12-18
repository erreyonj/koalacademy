import { describe, expect, it } from "vitest";
import { questChallenge, questsOf } from "../../levels/containers";
import { eventsFor } from "../routes/events";
import { DEFAULT_ROUTE_ID, getRoute } from "../routes/registry";
import {
  applyCollect,
  awardIfNew,
  clampTonation,
  emptyAttempt,
  emptyRouteTonation,
  intervalHudPitches,
  noteTailGateOk,
  tailHullRequired,
  tailTonationRequired,
  TONATION_CAP,
  spendTonation,
  wipeTonation,
} from "../modules/tonation";

const challengeFor = (levelId: string) => eventsFor(DEFAULT_ROUTE_ID, levelId).tonation;
const quests = questsOf(getRoute().levels);

describe("Tonation", () => {
  it("defines notch, stairs, and zig payouts that sum to the cap", () => {
    const notch = quests.get("notch-b")!;
    const stairs = quests.get("stairs-b")!;
    const zig = quests.get("zig-b")!;
    expect(notch.pitches).toEqual(["E4", "A4"]);
    expect(stairs.pitches).toEqual(["C4", "E4", "G4"]);
    expect(zig.pitches).toEqual(["C4", "E4", "A4"]);
    expect(notch.payout).toBe(5);
    expect(stairs.payout).toBe(9);
    expect(zig.payout).toBe(10);
    expect(notch.payout + stairs.payout + zig.payout).toBe(TONATION_CAP);
  });

  it("awards once per level and clamps to the cap", () => {
    const challenge = challengeFor("notch")!;
    let route = emptyRouteTonation();
    route = awardIfNew(route, "notch", challenge.payout);
    expect(route.value).toBe(5);
    route = awardIfNew(route, "notch", challenge.payout);
    expect(route.value).toBe(5);
    expect(clampTonation(99)).toBe(TONATION_CAP);
  });

  it("progresses, succeeds, and fails interval attempts", () => {
    const challenge = challengeFor("notch")!;
    const mid = applyCollect(challenge, emptyAttempt(), "E4");
    expect(mid.kind).toBe("progress");
    const win = applyCollect(challenge, mid.attempt, "A4");
    expect(win.kind).toBe("success");

    const fail = applyCollect(challenge, emptyAttempt(), "A4");
    expect(fail.kind).toBe("fail");
    expect(fail.attempt.failed).toBe(true);
  });

  it("shows every requested pitch in the HUD, whatever the attempt state", () => {
    const stairs = quests.get("stairs-b")!;
    expect(intervalHudPitches(questChallenge(stairs))).toEqual(["C4", "E4", "G4"]);
    expect(intervalHudPitches(challengeFor("notch")!)).toEqual(["E4", "A4"]);
    expect(intervalHudPitches({ pitches: ["C4"], label: "One", payout: 1 })).toBeNull();
  });

  it("hosts no interval on the levels in between", () => {
    expect(challengeFor("landing")).toBeUndefined();
    expect(challengeFor("stairs-zig")).toBeUndefined();
    expect(challengeFor("8thTail")).toBeUndefined();
    expect(challengeFor("nowhere")).toBeUndefined();
  });

  it("gates the eighth Note-Tail by difficulty", () => {
    expect(tailTonationRequired("easy")).toBe(19);
    expect(tailTonationRequired("medium")).toBe(19);
    expect(tailTonationRequired("hard")).toBe(24);
    expect(tailHullRequired("easy")).toBe(0);
    expect(tailHullRequired("medium")).toBe(2);
    expect(tailHullRequired("hard")).toBe(3);

    expect(noteTailGateOk(19, 1, "easy").ok).toBe(true);
    expect(noteTailGateOk(18, 8, "easy").ok).toBe(false);
    expect(noteTailGateOk(19, 1, "medium").reason).toMatch(/Hull/i);
    expect(noteTailGateOk(19, 2, "medium").ok).toBe(true);
    expect(noteTailGateOk(24, 2, "hard").ok).toBe(false);
    expect(noteTailGateOk(24, 3, "hard").ok).toBe(true);
  });

  it("spends the bank when a Note-Tail is collected, and lets a new interval refill it", () => {
    let route = awardIfNew(emptyRouteTonation(), "container:notch-b", 5);
    route = awardIfNew(route, "container:stairs-b", 9);
    route = awardIfNew(route, "container:zig-b", 10);
    expect(route.value).toBe(24);
    route = spendTonation(route);
    expect(route.value).toBe(0);
    expect(route.earnedLevelIds).toEqual([
      "container:notch-b",
      "container:stairs-b",
      "container:zig-b",
    ]);
    expect(awardIfNew(route, "container:notch-b", 5).value).toBe(0);
    route = awardIfNew(route, "container:watchers-b", 19);
    expect(route.value).toBe(19);
  });

  it("wipes the bank for Hard breach", () => {
    let route = awardIfNew(emptyRouteTonation(), "stairs-b", 9);
    expect(route.value).toBe(9);
    route = wipeTonation();
    expect(route).toEqual(emptyRouteTonation());
  });
});

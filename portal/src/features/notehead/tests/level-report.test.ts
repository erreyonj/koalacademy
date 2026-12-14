import { describe, expect, it } from "vitest";
import {
  buildLevelReport,
  emptyVisit,
  formatVisitClock,
  mostUsedTail,
  type LevelVisit,
} from "../modules/level-report";

function visit(patch: Partial<LevelVisit> = {}): LevelVisit {
  return { ...emptyVisit("notch"), ...patch };
}

describe("level report", () => {
  it("formats a visit clock", () => {
    expect(formatVisitClock(65)).toBe("1:05");
    expect(formatVisitClock(0)).toBe("0:00");
  });

  it("picks the tail worn longest, and a tail over the bare hull on a tie", () => {
    expect(mostUsedTail({ none: 10, eighth: 4 }).kind).toBe("none");
    expect(mostUsedTail({ none: 6, eighth: 6 }).kind).toBe("eighth");
    expect(mostUsedTail({}).kind).toBe("none");
  });

  it("builds the breakdown and the hero from one visit", () => {
    const report = buildLevelReport({
      visit: visit({
        seconds: 84,
        launches: 5,
        warps: 2,
        hits: 1,
        breaches: 0,
        tonation: 5,
        borealis: 2,
        intervalCleared: true,
        tailSeconds: { none: 20, eighth: 64 },
        tailsGathered: ["eighth"],
      }),
      levelLabel: "notch",
      goal: "interval",
      goalLabel: "Ascending 4th",
      hull: 9,
      hullMax: 10,
      hasInterval: true,
    });
    expect(report.goalLabel).toBe("Ascending 4th");
    expect(report.rows.map((row) => row.id)).toEqual([
      "time",
      "launches",
      "warps",
      "hull",
      "hits",
      "tonation",
      "borealis",
      "interval",
      "tails",
    ]);
    expect(report.rows.find((row) => row.id === "hull")?.value).toBe("9 / 10");
    expect(report.rows.find((row) => row.id === "tonation")?.value).toBe("+5");
    expect(report.rows.find((row) => row.id === "interval")?.value).toBe("Cleared");
    expect(report.hero.kind).toBe("eighth");
    expect(report.hero.name).toBe("8th Note Tail");
    expect(report.hero.detail).toBe("Equipped 1:04");
  });

  it("says the Notehead flew bare when no tail was worn", () => {
    const report = buildLevelReport({
      visit: visit({ tailSeconds: { none: 12 } }),
      levelLabel: "landing",
      goal: "note-tail",
      goalLabel: "8th Note Tail",
      hull: 10,
      hullMax: 10,
      hasInterval: false,
    });
    expect(report.hero.kind).toBe("none");
    expect(report.hero.detail).toMatch(/without a tail/);
    expect(report.rows.some((row) => row.id === "interval")).toBe(false);
    expect(report.rows.some((row) => row.id === "breaches")).toBe(false);
  });
});

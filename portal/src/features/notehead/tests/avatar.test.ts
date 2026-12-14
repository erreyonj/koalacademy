import { describe, expect, it } from "vitest";
import { anachronDt, shipAvatar, watcherAvatar, type NoteheadAvatar } from "../modules/avatar";

describe("anachromy policy", () => {
  it("slows an avatar that considers the Anachrometer and leaves the others on real time", () => {
    expect(shipAvatar.considerAnachromy).toBe(true);
    expect(watcherAvatar.considerAnachromy).toBe(false);
    expect(anachronDt(1, 0.1, shipAvatar)).toBeCloseTo(0.1);
    expect(anachronDt(1, 0.1, watcherAvatar)).toBe(1);
  });

  it("accepts only avatars that declare the flag", () => {
    const step = (avatar: NoteheadAvatar) => anachronDt(0.5, 0.1, avatar);
    expect(step(watcherAvatar)).toBe(0.5);
    expect(step(shipAvatar)).toBeCloseTo(0.05);
  });
});

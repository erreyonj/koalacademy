import { describe, expect, it } from "vitest";
import { storyZoneAt } from "../../levels/containers";
import { enterStoryReady, interruptsForEvent } from "../modules/story";
import { zoneEnterFor } from "../routes/events";
import { DEFAULT_ROUTE_ID, getRoute } from "../routes/registry";

describe("enter stories", () => {
  const seated = { pending: true, phase: "idle", seated: true, mustCatch: false };

  it("waits for the ship to seat on a normal level", () => {
    expect(enterStoryReady(seated)).toBe(true);
    expect(enterStoryReady({ ...seated, seated: false, phase: "flight" })).toBe(false);
    expect(enterStoryReady({ ...seated, pending: false })).toBe(false);
  });

  it("opens in flight for a mustCatch Enter point", () => {
    const flying = { pending: true, phase: "flight", seated: false, mustCatch: true };
    expect(enterStoryReady(flying)).toBe(true);
    expect(enterStoryReady({ ...flying, pending: false })).toBe(false);
    expect(enterStoryReady({ ...flying, phase: "pulling" })).toBe(false);
  });

  it("warns the player in the zig zone", () => {
    const events = zoneEnterFor(DEFAULT_ROUTE_ID, "zig-z");
    expect(events).toEqual(["zig-perspective-enter"]);
    const [cm] = interruptsForEvent("zig-perspective-enter");
    expect(cm?.kind).toBe("cm");
    expect(cm?.lines.join(" ")).toContain("gravitational readings");
    const level = getRoute().levels.find((item) => item.id === "stairs-zig")!;
    const pitches = level.borealis
      .filter((gem) => storyZoneAt(level, gem)?.id === "zig-z")
      .map((gem) => gem.pitch);
    expect(pitches).toEqual(["C4", "E4", "A4"]);
  });

  it("names the void when the ship draws near it, and keeps a GI for info replay", () => {
    const [cm] = interruptsForEvent("stairs-void-enter");
    expect(cm?.kind).toBe("cm");
    expect(cm?.lines).toEqual([
      "... ... What is that white space there?",
      "Wait... that's why this planet has no Tonation. It's the void!! Better not run into it.",
    ]);
    const [tip] = interruptsForEvent("stairs-void-tip");
    expect(tip?.kind).toBe("gi");
    expect(tip?.lines.join(" ")).toContain("Watch out for the Void");
    expect(tip?.lines.join(" ")).toContain("destroys your ship automatically");
  });

  it("teaches interval direction as a GI on arrival in the stairs zone", () => {
    const events = zoneEnterFor(DEFAULT_ROUTE_ID, "zone-1");
    expect(events).toEqual(["stairs-interval-direction"]);
    const [gi, gate] = interruptsForEvent("stairs-interval-direction");
    expect(gi?.kind).toBe("gi");
    expect(gi?.accent).toBe("interval");
    expect(gi?.lines.join(" ")).toContain("intervals have a direction");
    expect(gi?.lines.join(" ")).toContain("Tap Borealis");
    expect(gate?.kind).toBe("gi");
    expect(gate?.hold).toBe("interval");
    expect(gate?.lines).toEqual([
      "Click the Interval Indicator in the upper right to continue.",
    ]);
    const level = getRoute().levels.find((item) => item.id === "stairs-zig")!;
    const pitches = level.borealis
      .filter((gem) => storyZoneAt(level, gem)?.id === "zone-1")
      .map((gem) => gem.pitch);
    expect(pitches).toEqual(["C4", "E4", "G4"]);
  });
});

import { describe, expect, it } from "vitest";
import { questsOf, storyZoneAt } from "../../levels/containers";
import { enterStoryReady, interruptsForEvent, openingGemMiss } from "../modules/story";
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
  }, 15_000);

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

  it("teaches the map when watchers_1 is gathered out of opening order", () => {
    const [cm, gate, plan] = interruptsForEvent("watchers-order");
    expect(cm?.kind).toBe("cm");
    expect(cm?.lines).toEqual(["Wait... is this the right Borealis order?"]);
    expect(gate?.hold).toBe("map");
    expect(gate?.lines).toEqual(["Try this map button."]);
    expect(plan?.cue).toBe("first-borealis");
    expect(plan?.lines[0]).toContain("starting with This one:");
    const quest = [...questsOf(getRoute("watchers").levels).values()].find((item) =>
      item.gems.some((gem) => gem.levelId === "watchers_1"),
    );
    const first = quest?.gems[0] ?? null;
    expect(first).toEqual({ levelId: "watchers_1", gemId: "gem-1", pitch: "D4" });
    const miss = { levelId: "watchers_1", first, alreadyCollected: 0, gemId: "gem-2" };
    expect(openingGemMiss(miss)).toBe(true);
    expect(openingGemMiss({ ...miss, gemId: "gem-1" })).toBe(false);
    expect(openingGemMiss({ ...miss, alreadyCollected: 1 })).toBe(false);
    expect(openingGemMiss({ ...miss, levelId: "stairs-zig" })).toBe(false);
  }, 15_000);

  it("teaches the 8th Tail on arrival, then stealth the first time a Watcher sees the ship", () => {
    expect(zoneEnterFor("watchers", "zone-2")).toEqual(["watchers-enter"]);
    expect(zoneEnterFor("keno-tutorial", "zone-2")).toEqual([]);
    const [captain, repair, shifter, live, eighth] = interruptsForEvent("watchers-enter");
    expect(captain?.kind).toBe("cm");
    expect(captain?.lines).toEqual([
      "Hmm.. I've heard of these.",
      "Watchers. They're living beings from this planet, but they're moving erratically...",
      "I wonder what their deal is?...",
      "... ... Oh! I found the schematic for the 8thTail",
    ]);
    expect(repair?.lines).toEqual([
      "You acquired and repaired the 8thNote Tail.",
      "It measures ambient rhythmic movement with echolocation.",
      "It also cloaks the ship to hide from Watchers!",
    ]);
    expect(shifter?.hold).toBe("shifter");
    expect(shifter?.lines).toEqual(["Pull the Shifter to arm a new Note Tail"]);
    expect(live?.radial).toBe("stay");
    expect(live?.hold).toBeUndefined();
    expect(live?.lines).toEqual(["Your collected Note Tails live here."]);
    expect(eighth?.hold).toBe("eighth");
    expect(eighth?.lines).toEqual([
      "Swipe the shifter to choose a Tail. Scroll to the 8thTail, then tap the screen to continue.",
    ]);
    const [spotted, cooldown] = interruptsForEvent("watchers-spotted");
    expect(spotted?.hold).toBe("stealth");
    expect(spotted?.lines).toEqual([
      "The Watcher spotted you! Tap the shifter to engage stealth mode.",
    ]);
    expect(cooldown?.hold).toBeUndefined();
    expect(cooldown?.replenish).toBe("stealth");
    expect(cooldown?.lines).toEqual([
      "Your stealth slowly depletes but refreshes quickly.",
      "It goes on cooldown if exhausted. Tap anywhere to continue.",
    ]);
  });
});

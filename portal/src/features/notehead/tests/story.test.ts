import { describe, expect, it } from "vitest";
import { enterStoryReady, interruptsForEvent } from "../modules/story";
import { eventsFor } from "../routes/events";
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

  it("warns the player on zig", () => {
    const events = eventsFor(DEFAULT_ROUTE_ID, "zig");
    expect(events.enter).toEqual(["zig-perspective-enter"]);
    const [cm] = interruptsForEvent("zig-perspective-enter");
    expect(cm?.kind).toBe("cm");
    expect(cm?.lines.join(" ")).toContain("gravitational readings");
    const level = getRoute().scenes.get("zig")!.level;
    expect(level.enters[0]?.mustCatch).toBe(true);
  });

  it("teaches interval direction as a GI on arrival at stairs", () => {
    const events = eventsFor(DEFAULT_ROUTE_ID, "stairs");
    expect(events.enter).toEqual(["stairs-interval-direction"]);
    const [gi] = interruptsForEvent("stairs-interval-direction");
    expect(gi?.kind).toBe("gi");
    expect(gi?.accent).toBe("interval");
    expect(gi?.lines.join(" ")).toContain("intervals have a direction");
    expect(gi?.lines.join(" ")).toContain("Tap Borealis");
  });
});

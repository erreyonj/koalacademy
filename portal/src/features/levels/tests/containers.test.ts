import { describe, expect, it } from "vitest";
import {
  CONTAINER_REGEN_S,
  outlineCrossesItself,
  overlappingZoneKeys,
  pendingZoneEnter,
  pointInZone,
  questChallenge,
  questsOf,
  storyZoneAt,
  zoneAt,
  zonesOverlap,
} from "../containers";
import { toView } from "../geometry";
import {
  addBorealis,
  addContainer,
  addStoryZone,
  createLevel,
  parseLevel,
  patchContainer,
  removeSelection,
  serializeLevel,
  validateLevel,
} from "../model";
import { playBlocker } from "../playtest/runtime";
import type { ContainerZone, LevelFile, PitchName, Pt, StoryZone } from "../types";
import { harness, v } from "./harness";

const box = (x0: number, y0: number, x1: number, y1: number): Pt[] => [
  { x: x0, y: y0 },
  { x: x1, y: y0 },
  { x: x1, y: y1 },
  { x: x0, y: y1 },
];

const zone = (key: string, id: string, points: Pt[], extra: Partial<ContainerZone> = {}): ContainerZone => ({
  key,
  id,
  name: key,
  points,
  ...extra,
});

function withGems(id: string, gems: [string, number, number, PitchName][]): LevelFile {
  let lv = createLevel(id, "portrait");
  for (const [gemId, x, y, pitch] of gems) lv = addBorealis(lv, { id: gemId, x, y, pitch });
  return lv;
}

describe("container geometry", () => {
  it("knows what is inside an outline, including a concave one", () => {
    const l: Pt[] = [
      { x: 0, y: 0 },
      { x: 300, y: 0 },
      { x: 300, y: 100 },
      { x: 100, y: 100 },
      { x: 100, y: 300 },
      { x: 0, y: 300 },
    ];
    expect(pointInZone({ x: 50, y: 250 }, l)).toBe(true);
    expect(pointInZone({ x: 250, y: 50 }, l)).toBe(true);
    expect(pointInZone({ x: 250, y: 250 }, l)).toBe(false);
    expect(pointInZone({ x: -1, y: 50 }, l)).toBe(false);
  });

  it("finds overlap by crossing edges and by containment", () => {
    const a = box(0, 0, 200, 200);
    expect(zonesOverlap(a, box(100, 100, 300, 300))).toBe(true);
    expect(zonesOverlap(a, box(50, 50, 150, 150))).toBe(true);
    expect(zonesOverlap(box(50, 50, 150, 150), a)).toBe(true);
    expect(zonesOverlap(a, a)).toBe(true);
    // A diamond whose corners sit on the square's edges is still inside it.
    expect(
      zonesOverlap(a, [
        { x: 100, y: 0 },
        { x: 200, y: 100 },
        { x: 100, y: 200 },
        { x: 0, y: 100 },
      ]),
    ).toBe(true);
  });

  it("does not call touching zones overlapping", () => {
    const a = box(0, 0, 200, 200);
    expect(zonesOverlap(a, box(200, 0, 400, 200))).toBe(false);
    expect(zonesOverlap(a, box(200, 200, 400, 400))).toBe(false);
    expect(zonesOverlap(a, box(260, 0, 400, 200))).toBe(false);
  });

  it("spots an outline that crosses itself", () => {
    expect(outlineCrossesItself(box(0, 0, 100, 100))).toBe(false);
    expect(
      outlineCrossesItself([
        { x: 0, y: 0 },
        { x: 100, y: 100 },
        { x: 100, y: 0 },
        { x: 0, y: 100 },
      ]),
    ).toBe(true);
  });
});

describe("containers in the level file", () => {
  const base = withGems("a", [["gem-1", 100, 100, "C4"]]);

  it("are absent on a level with none, and round-trip when present", () => {
    expect(JSON.parse(serializeLevel(base))).not.toHaveProperty("containers");
    const lv = addContainer(base, zone("zone-1", "zig", box(0, 0, 200, 200), { label: "Contour", payout: 10 }));
    expect(validateLevel(lv)).toEqual([]);
    const parsed = parseLevel(serializeLevel(lv));
    expect(parsed.ok && parsed.level).toEqual(lv);
    expect(parsed.ok && parsed.level.containers![0]).toEqual({
      key: "zone-1",
      id: "zig",
      name: "zone-1",
      points: box(0, 0, 200, 200),
      label: "Contour",
      payout: 10,
    });
  });

  it("drops the key again when the last container goes", () => {
    const lv = addContainer(base, zone("zone-1", "zig", box(0, 0, 200, 200)));
    const gone = removeSelection(lv, { kind: "container", id: "zone-1" });
    expect(gone).not.toHaveProperty("containers");
  });

  it("deletes one corner while the outline can spare it, else the whole zone", () => {
    const lv = addContainer(base, zone("zone-1", "zig", box(0, 0, 200, 200)));
    const three = removeSelection(lv, { kind: "container", id: "zone-1", vertex: 0 });
    expect(three.containers![0]!.points).toHaveLength(3);
    const none = removeSelection(three, { kind: "container", id: "zone-1", vertex: 0 });
    expect(none.containers).toBeUndefined();
  });

  it("clears an empty label and a zero payout", () => {
    let lv = addContainer(base, zone("zone-1", "zig", box(0, 0, 200, 200), { label: "Contour", payout: 10 }));
    lv = patchContainer(lv, "zone-1", { label: " ", payout: 0 });
    expect(lv.containers![0]).not.toHaveProperty("label");
    expect(lv.containers![0]).not.toHaveProperty("payout");
  });

  it("rejects overlapping containers, and blocks Play on them", () => {
    let lv = addContainer(base, zone("zone-1", "stairs", box(0, 0, 200, 200), { name: "Stairs" }));
    lv = addContainer(lv, zone("zone-2", "zig", box(150, 150, 400, 400), { name: "Zig" }));
    const errors = validateLevel(lv);
    expect(errors).toEqual(['containers "Stairs" and "Zig" overlap. Containers must not overlap.']);
    expect(playBlocker(lv)).toMatch(/overlap/);
    expect(parseLevel(JSON.stringify(JSON.parse(serializeLevel(lv)))).ok).toBe(false);
    expect([...overlappingZoneKeys(lv)].sort()).toEqual(["zone-1", "zone-2"]);
    // Sharing an id does not excuse it.
    const same = patchContainer(lv, "zone-2", { id: "stairs" });
    expect(validateLevel(same)).toHaveLength(1);
    // Pulled apart, the level is fine.
    const apart = patchContainer(lv, "zone-2", { points: box(200, 200, 400, 400) });
    expect(validateLevel(apart)).toEqual([]);
    expect(overlappingZoneKeys(apart).size).toBe(0);
  });

  it("rejects malformed containers", () => {
    const bad = (patch: Record<string, unknown>) =>
      validateLevel({ ...base, containers: [{ ...zone("zone-1", "zig", box(0, 0, 200, 200)), ...patch }] }).join("\n");
    expect(bad({ key: "" })).toMatch(/key must be a non-empty string/);
    expect(bad({ id: " " })).toMatch(/id must be a non-empty string/);
    expect(bad({ points: box(0, 0, 10, 10).slice(0, 2) })).toMatch(/needs at least 3 points/);
    expect(bad({ payout: -1 })).toMatch(/payout must be a number, 0 or more/);
    expect(
      bad({
        points: [
          { x: 0, y: 0 },
          { x: 100, y: 100 },
          { x: 100, y: 0 },
          { x: 0, y: 100 },
        ],
      }),
    ).toMatch(/the outline crosses itself/);
    expect(
      validateLevel({
        ...base,
        containers: [zone("zone-1", "a", box(0, 0, 10, 10)), zone("zone-1", "b", box(50, 50, 60, 60))],
      }).join("\n"),
    ).toMatch(/duplicate key "zone-1"/);
  });
});

describe("container quests", () => {
  const first = addContainer(
    addContainer(
      withGems("one", [
        ["gem-1", 100, 100, "C4"],
        ["gem-2", 800, 800, "G4"],
        ["gem-3", 150, 150, "E4"],
        ["gem-4", 500, 1500, "B4"],
      ]),
      zone("zone-1", "zig", box(0, 0, 200, 200), { name: "Zig" }),
    ),
    zone("zone-2", "far", box(700, 700, 900, 900), { name: "Far", label: "Solo", payout: 2 }),
  );
  const second = addContainer(
    withGems("two", [
      ["gem-1", 400, 400, "A4"],
      ["gem-2", 50, 50, "D4"],
    ]),
    zone("zone-1", "zig", box(300, 300, 500, 500), { label: "Contour", payout: 10 }),
  );

  it("says which zone a point is in", () => {
    expect(zoneAt(first, { x: 100, y: 100 })?.key).toBe("zone-1");
    expect(zoneAt(first, { x: 800, y: 800 })?.id).toBe("far");
    expect(zoneAt(first, { x: 500, y: 1500 })).toBeNull();
    expect(zoneAt(createLevel("none"), { x: 1, y: 1 })).toBeNull();
  });

  it("joins zones that share an id across levels into one quest, in route then gem order", () => {
    const quests = questsOf([first, second]);
    expect([...quests.keys()]).toEqual(["zig", "far"]);
    const zig = quests.get("zig")!;
    expect(zig.pitches).toEqual(["C4", "E4", "A4"]);
    expect(zig.gems).toEqual([
      { levelId: "one", gemId: "gem-1", pitch: "C4" },
      { levelId: "one", gemId: "gem-3", pitch: "E4" },
      { levelId: "two", gemId: "gem-1", pitch: "A4" },
    ]);
    expect(zig.zones).toBe(2);
    // Route order decides: with the levels swapped the quest starts on A.
    expect(questsOf([second, first]).get("zig")!.pitches).toEqual(["A4", "C4", "E4"]);
  });

  it("takes the first label and payout set in route order, and falls back to a name", () => {
    const quests = questsOf([first, second]);
    expect(questChallenge(quests.get("zig")!)).toEqual({
      pitches: ["C4", "E4", "A4"],
      label: "Contour",
      payout: 10,
    });
    expect(quests.get("far")).toMatchObject({ label: "Solo", payout: 2, pitches: ["G4"] });
    expect(questsOf([first]).get("zig")).toMatchObject({ label: "Zig", payout: 0 });
  });

  it("leaves gems outside every zone out of every quest", () => {
    const quests = questsOf([first, second]);
    const members = [...quests.values()].flatMap((q) => q.gems.map((g) => `${g.levelId}/${g.gemId}`));
    expect(members).not.toContain("one/gem-4");
    expect(members).not.toContain("two/gem-2");
    expect(questsOf([createLevel("plain")]).size).toBe(0);
  });

  it("regenerates a failed container after 19 seconds", () => {
    expect(CONTAINER_REGEN_S).toBe(19);
  });
});

describe("borealis tool: draw mode", () => {
  function draw(h: ReturnType<typeof harness>, corners: [number, number][]) {
    for (const [x, y] of corners) h.click(v(x, y));
  }
  function drawing() {
    const h = harness();
    h.tool("borealis");
    h.key("r");
    return h;
  }
  const square: [number, number][] = [
    [40, 40],
    [120, 40],
    [120, 120],
    [40, 120],
  ];

  it("R flips between placing gems and drawing containers", () => {
    const h = harness();
    h.tool("borealis");
    expect(h.state.options.borealis.mode).toBe("place");
    h.key("r");
    expect(h.state.options.borealis.mode).toBe("draw");
    expect(h.state.tool).toBe("borealis");
    h.click(v(100, 100));
    expect(h.level.borealis).toHaveLength(0);
    h.key("r");
    expect(h.state.options.borealis.mode).toBe("place");
    // Flipping away throws the unfinished outline out.
    expect(h.state.draft).toBeNull();
  });

  it("clicking the first corner closes the outline into a named container", () => {
    const h = drawing();
    draw(h, square);
    expect(h.level.containers).toBeUndefined();
    h.click(v(40, 40));
    expect(h.level.containers).toHaveLength(1);
    const made = h.level.containers![0]!;
    expect(made).toMatchObject({ key: "zone-1", id: "container-1", name: "Container 1" });
    expect(made.points).toHaveLength(4);
    expect(toView("portrait", made.points[2]!).x).toBeCloseTo(120, 1);
    expect(h.state.selection).toEqual({ kind: "container", id: "zone-1" });
    expect(h.state.draft).toBeNull();
    expect(h.undoDepth).toBe(1);
    h.key("z", { ctrlKey: true });
    expect(h.level.containers).toBeUndefined();
  });

  it("Enter closes it, Backspace drops the last corner, Esc throws it away", () => {
    const h = drawing();
    draw(h, square);
    h.key("Backspace");
    expect(h.state.draft!.points).toHaveLength(3);
    h.key("Enter");
    expect(h.level.containers![0]!.points).toHaveLength(3);

    draw(h, [
      [20, 200],
      [60, 200],
    ]);
    // Two corners are not a zone yet.
    h.key("Enter");
    expect(h.level.containers).toHaveLength(1);
    h.key("Escape");
    expect(h.state.draft).toBeNull();
    expect(h.level.containers).toHaveLength(1);
  });

  it("gives each new container its own id, unused anywhere in the route", () => {
    const h = drawing();
    draw(h, [...square, [40, 40]]);
    draw(h, [
      [20, 200],
      [60, 200],
      [60, 260],
      [20, 200],
    ]);
    expect(h.level.containers!.map((c) => [c.key, c.id])).toEqual([
      ["zone-1", "container-1"],
      ["zone-2", "container-2"],
    ]);
  });

  it("drags a corner, adds one on an edge, and moves the zone from inside", () => {
    const h = drawing();
    draw(h, [...square, [40, 40]]);
    const corner = h.level.containers![0]!.points[2]!;
    h.drag(corner, v(140, 140));
    expect(toView("portrait", h.level.containers![0]!.points[2]!).x).toBeCloseTo(140, 1);
    expect(h.state.selection).toEqual({ kind: "container", id: "zone-1", vertex: 2 });

    // The top edge runs from (40,40) to (120,40): press its middle and pull up.
    h.drag(v(80, 40), v(80, 20));
    const pts = h.level.containers![0]!.points;
    expect(pts).toHaveLength(5);
    expect(toView("portrait", pts[1]!).y).toBeCloseTo(20, 1);

    const before = h.level.containers![0]!.points.map((p) => toView("portrait", p));
    h.drag(v(80, 80), v(100, 100));
    const after = h.level.containers![0]!.points.map((p) => toView("portrait", p));
    after.forEach((p, i) => {
      expect(p.x - before[i]!.x).toBeCloseTo(20, 1);
      expect(p.y - before[i]!.y).toBeCloseTo(20, 1);
    });
    expect(h.level.containers).toHaveLength(1);
  });

  it("the Select tool picks a container by its edge, corner or inside, and Delete removes it", () => {
    const h = drawing();
    draw(h, [...square, [40, 40]]);
    h.tool("select");
    h.click(v(80, 80));
    expect(h.state.selection).toEqual({ kind: "container", id: "zone-1" });
    h.click(v(40, 40));
    expect(h.state.selection).toEqual({ kind: "container", id: "zone-1", vertex: 0 });
    h.key("Delete");
    expect(h.level.containers![0]!.points).toHaveLength(3);
    h.click(v(120, 80));
    expect(h.state.selection).toEqual({ kind: "container", id: "zone-1" });
    h.key("Delete");
    expect(h.level.containers).toBeUndefined();
    expect(h.state.selection).toBeNull();
  });

  it("a gem still wins the click over the container around it", () => {
    const h = harness();
    h.tool("borealis");
    h.click(v(80, 80));
    h.key("r");
    draw(h, [...square, [40, 40]]);
    h.tool("select");
    h.click(v(80, 80));
    expect(h.state.selection).toEqual({ kind: "borealis", id: "gem-1" });
  });

  it("leaves the outline behind on a tool switch, and does nothing on a locked layer", () => {
    const h = drawing();
    draw(h, square.slice(0, 2));
    h.tool("terrain");
    expect(h.state.draft).toBeNull();

    const locked = drawing();
    locked.store.dispatch({ type: "layer", layer: "borealis", patch: { locked: true } });
    draw(locked, [...square, [40, 40]]);
    expect(locked.level.containers).toBeUndefined();
    expect(locked.state.draft).toBeNull();
  });
});

const story = (key: string, id: string, points: Pt[], name = key): StoryZone => ({
  key,
  id,
  name,
  points,
});

describe("story zones in the level file", () => {
  const base = withGems("a", [["gem-1", 100, 100, "C4"]]);

  it("are absent on a level with none, and round-trip when present", () => {
    expect(JSON.parse(serializeLevel(base))).not.toHaveProperty("zones");
    const lv = addStoryZone(base, story("story-1", "zone-1", box(0, 0, 200, 200), "Landing"));
    expect(validateLevel(lv)).toEqual([]);
    const parsed = parseLevel(serializeLevel(lv));
    expect(parsed.ok && parsed.level.zones).toEqual([
      {
        key: "story-1",
        id: "zone-1",
        name: "Landing",
        points: box(0, 0, 200, 200),
      },
    ]);
  });

  it("drops the key when the last zone goes, and a corner while the outline can spare it", () => {
    const lv = addStoryZone(base, story("story-1", "zone-1", box(0, 0, 200, 200)));
    const three = removeSelection(lv, { kind: "zone", id: "story-1", vertex: 0 });
    expect(three.zones![0]!.points).toHaveLength(3);
    const gone = removeSelection(three, { kind: "zone", id: "story-1", vertex: 0 });
    expect(gone).not.toHaveProperty("zones");
  });

  it("rejects overlap within zones, and allows a story zone over a Borealis container", () => {
    const over = addStoryZone(
      addContainer(base, zone("zone-1", "zig", box(0, 0, 200, 200))),
      story("story-1", "place", box(0, 0, 200, 200)),
    );
    expect(validateLevel(over)).toEqual([]);
    expect(storyZoneAt(over, { x: 50, y: 50 })?.id).toBe("place");
    expect(zoneAt(over, { x: 50, y: 50 })?.id).toBe("zig");

    const clash = addStoryZone(over, story("story-2", "other", box(100, 100, 300, 300)));
    expect(validateLevel(clash).some((e) => e.includes("must not overlap"))).toBe(true);
    expect(validateLevel(clash, { draft: true })).toEqual([]);
  });
});

describe("when a story zone plays", () => {
  const seen = ["zone:landing"];
  const ready = {
    zoneId: "landing",
    hasEvents: true,
    seen: [] as string[],
    seated: true,
    mustCatchFlight: false,
  };

  it("plays once as soon as the ship is inside", () => {
    expect(pendingZoneEnter(ready)).toBe("zone:landing");
    expect(pendingZoneEnter({ ...ready, seated: false })).toBe("zone:landing");
    expect(pendingZoneEnter({ ...ready, seen })).toBeNull();
    expect(pendingZoneEnter({ ...ready, hasEvents: false })).toBeNull();
    expect(pendingZoneEnter({ ...ready, zoneId: null })).toBeNull();
  });

  it("waits for a seat when the zone asks for one", () => {
    const seat = { ...ready, when: "seat" as const };
    expect(pendingZoneEnter(seat)).toBe("zone:landing");
    expect(pendingZoneEnter({ ...seat, seated: false })).toBeNull();
    const flying = { ...seat, seated: false, mustCatchFlight: true };
    expect(pendingZoneEnter(flying)).toBe("zone:landing");
    expect(pendingZoneEnter({ ...flying, mustCatchFlight: false })).toBeNull();
  });
});

describe("zones tool", () => {
  function draw(h: ReturnType<typeof harness>, corners: [number, number][]) {
    for (const [x, y] of corners) h.click(v(x, y));
  }
  const square: [number, number][] = [
    [40, 40],
    [120, 40],
    [120, 120],
    [40, 120],
  ];

  it("closes an outline into a story zone and leaves Borealis containers alone", () => {
    const h = harness();
    h.tool("zones");
    draw(h, [...square, [40, 40]]);
    expect(h.level.zones).toHaveLength(1);
    expect(h.level.zones![0]).toMatchObject({ key: "story-1", id: "zone-1", name: "Zone 1" });
    expect(h.level.containers).toBeUndefined();
    expect(h.state.selection).toEqual({ kind: "zone", id: "story-1" });
    expect(h.state.draft).toBeNull();
  });

  it("does nothing on a locked zones layer", () => {
    const h = harness();
    h.tool("zones");
    h.store.dispatch({ type: "layer", layer: "zones", patch: { locked: true } });
    draw(h, [...square, [40, 40]]);
    expect(h.level.zones).toBeUndefined();
  });
});

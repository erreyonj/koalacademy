# Level editor: design breakdown

Dev-only authoring tool for Notehead levels, at `/tools/games/notehead/levels/`. It writes `<id>.level.json` files. The game does not read them. A playtest mode runs a level in a sandbox using the game's own physics.

This document records why the key pieces are built the way they are, and what would change that decision.

## Map

```mermaid
flowchart LR
  tools[tools: pointer + key handlers] -->|dispatch| store[store: reducer, undo, layers]
  toolbar[Toolbar.tsx] -->|dispatch| store
  store --> level[LevelFile: logical coords, serializable]
  geometry[geometry.ts: coords, snapping, hit-testing] --> tools
  level --> adapter[adapter.ts: previewLevel]
  adapter --> canvas[EditorCanvas: SVG preview]
  adapter --> playtest[playtest runtime]
  level --> persist[persist.ts: JSON file, localStorage]
```

Three rules hold the design together:

1. **One authored model.** `LevelFile` (logical space, +y up, 900x1600) is the only thing that is saved. Everything else is derived from it or is transient.
2. **Tools never mutate the level.** They dispatch actions. The reducer owns undo.
3. **Reuse the game's code, not a copy of it.** Preview and playtest call the game's own sim and art. The editor does not re-implement physics or rock rendering.

## geometry.ts

### What it is

Pure functions, no React, no state. Five jobs:

| Job | Functions |
| --- | --- |
| Coordinate spaces | `toView`, `fromView`, `scaleOf`, `viewSizeOf`, `outerRect` |
| Snapping | `snapToGrid` |
| Segment and polygon math | `distToSegment`, `pointInPolygon` |
| Terrain closing | `terrainOutline` (with `boundaryProject`, `perimeterT`) |
| Hit-testing | `findEnter/Borealis/BandEnd/BandBody/Exit/TerrainVertex/TerrainSegment/TerrainBody`, `hitTest` |

### Why it is hand-written

- **The coordinate math must be the game's math.** `toView` and `fromView` wrap `toSvg` and `fromSvgPoint` from `sim.ts`. A level drawn here has to land where the game puts it, to the pixel. A generic library would give us a second transform to keep in sync.
- **Landscape space is anisotropic.** Logical 900x1600 maps to a 554x308 view with different scale on each axis (about 1.6 logical per unit in x, 5.2 in y). The 554x308 size makes one view unit about the same pixels as in portrait, so a band of the same view width looks the same size in both. A circle of pick radius in logical space is an ellipse on screen. So all snapping, tolerances and distances are measured in view units, which are what the person sees. Most libraries assume one uniform scale.
- **The sizes are tiny.** A level has dozens of items. Linear scans in `hitTest` cost nothing. A spatial index would be complexity with no payoff.
- **Zero dependencies, fully testable.** Every function runs in node under vitest with no DOM.

### If a regular dev found a library for this: how the library authors would explain it

The honest framing: these libraries are right for a different problem. Each would say roughly the following.

| Piece | Library a dev might reach for | How its authors would explain it | Why we did not use it |
| --- | --- | --- | --- |
| `toView` / `fromView` | `DOMMatrix` / SVG CTM, d3-scale, Paper.js `Matrix` | "A transform is an affine matrix. Compose translate, scale and rotate, invert it for the reverse, and every shape in the scene shares one pipeline." | Ours is one fixed flip-and-scale per region, and it already exists in `sim.ts`. A matrix would be a second source of truth. The editor does use the live SVG CTM for pointer-to-view conversion, which is the right place for a matrix. |
| `snapToGrid` | tldraw / Excalidraw snapping | "Snapping is a set of snap targets with a pixel threshold. You collect candidate points, pick the nearest within threshold, and show guides." | Our only target is a fixed view-space grid. |
| `distToSegment`, `pointInPolygon` | Turf (`nearestPointOnLine`, `booleanPointInPolygon`), `point-in-polygon` | "Point-in-polygon is ray casting with edge cases for points on the boundary. Distance to a line is projection clamped to the segment. We handle geodesic input and holes." | Same algorithms, minus the generality. Ours is 15 lines of ray casting and one clamped projection. Turf would add geodesic handling we do not use. |
| `hitTest` | Paper.js `hitTest`, Konva `getIntersection`, tldraw `Geometry2d.hitTestPoint` | "Every shape reports its own hit area. The scene walks them in z-order, with a margin, and returns the first hit." | We do this too, but the priority is by size of target, not z-order: markers, vertices, band ends, bands, exits, segments, then rock fill. Without that, rock fill would swallow every click on a vertex drawn over it. |
| `terrainOutline` | `polygon-clipping`, Clipper, Turf `polygonize` | "Closing and combining shapes is a boolean operation on polygons. Use a robust sweep so self-intersections and degenerate input are handled." | Our rule is not a general boolean op. It is a game rule: an open line is finished off-frame by walking the frame border clockwise, so rock sits on the right of the drawing direction. That rule has no library equivalent. |

Where a library would genuinely win, and when to switch:

- **Curved terrain** (bezier or spline edges): bring in Paper.js or bezier-js for hit-testing and flattening.
- **Hundreds of shapes**: add an R-tree (`rbush`) so `hitTest` is not a linear scan per pointer move.
- **Union / subtract of rock** (carving caves): use `polygon-clipping` or Clipper. Hand-rolling robust polygon booleans is a known trap.
- **Self-intersection validation**: today `validateLevel` does not reject a terrain line that crosses itself. A library like Turf's `kinks` would add that check.

### Design choices worth knowing

- **Tolerance in view units, with floors.** Markers use `max(tol, MARKER)` so they stay pickable when zoomed far out.
- **Open-line closing.** `boundaryProject` pushes each end to the nearest frame edge. `perimeterT` turns a border point into a distance along the perimeter. The ring then adds any corners between the two ends, walking clockwise. Rock is on the right of the drawing direction, so a floor drawn left to right has rock below it. `F` flips the side.
- **Bleed area.** `outerRect` extends past the frame by `OVER = 16` (landscape has no camera pad: the frame is the canvas), matching how far the game draws rock past the frame.
- **Layers in the hit path.** `editable(layers, id)` is checked inside `hitTest`. A hidden or locked layer cannot be picked, so the toolbar needs no hit-test logic of its own.

### Known limits

- `findTerrainBody` rebuilds each outline per hit-test call. Fine at this size, wasteful at scale.
- No self-intersection check on drawn terrain.
- `pointInPolygon` treats points exactly on an edge as undefined. The vertex and segment finders run first, so in practice this does not matter.

## adapter.ts

### What it is

A one-way, pure conversion from the authored `LevelFile` to the game's runtime shapes: `Mass`, `Ledge`, `Borealis`, `FrameOpening`, `ExitZone`, `Body`. `previewLevel(level, { ticks })` returns all of them at once.

### The pattern

This is the Adapter pattern at a boundary, sometimes called an anti-corruption layer. Two models exist for good reasons and should not leak into each other:

| | Authored model (`LevelFile`) | Runtime model (game types) |
| --- | --- | --- |
| Space | Logical, +y up | Mix of logical and view space (masses are view space) |
| Purpose | Saved, versioned, diffed in git | Drawn and simulated every frame |
| Extra fields | None. Only what a designer decides | `collected`, `homeX`, `restingOn`, computed score marks |
| Stability | `version: 1`, parsed strictly | Free to change with the game |

If the file stored runtime shapes, every game refactor would break saved levels. If the game consumed authored shapes directly, it would carry editor concerns. The adapter is the single place where the two meet.

### Key decisions

- **Derive, do not store.** Rock outlines and score marks are computed from the drawn points. The file stores only the points, a `closed` flag and a `tickSeed`.
- **Determinism through `tickSeed`.** The game's `scoreMarks` takes a seeded random source. The file stores a seed derived from the shape id (`hashSeed`, FNV-1a). The same file always draws the same rock marks, in the editor, in the playtest and later in the game.
- **Preview equals game.** `scoreMarks` is exported from the game module and called as is. What you see is what the game's drawing code produces, not an approximation.
- **Tick cache.** Mark generation is the expensive part. A small keyed cache (64 entries, keyed by view, closed flag, seed and the ring's points) avoids recomputing unchanged shapes.
- **`ticks: false` during drags.** Terrain edits change the ring on every pointer move, so the canvas turns marks off for the gesture and regenerates them on release. Dragging stays smooth.
- **It is the seam for two consumers.** The editor canvas and the playtest runtime both call `previewLevel`. When the game later reads authored levels, this is the conversion it needs.

### Known drift risk

`zoneFromExit` re-states the chevron placement that lives in `exit-zone.ts` (inset 12 or 20, edge at `width - 8`, arrow at `width - 26`, and so on). If the game changes those constants, the preview drifts silently. The clean fix is to export the placement from `exit-zone.ts` and have the adapter call it. `down` exits return `null` because the game has no art for them.

## Toolbar.tsx

### Ideology

The toolbar is a **controlled view over a store**. It holds no state, owns no rules, and contains no hit-testing. It receives `store` and `state`, renders from `state`, and sends intent with `store.dispatch` or `switchTool`.

```mermaid
flowchart LR
  state[EditorState] --> render[Toolbar render]
  render -->|click| intent["dispatch(action) / switchTool"]
  intent --> reducer[reduce]
  reducer --> state
```

This is unidirectional data flow, the same shape as Redux or Elm, in about 40 lines of store code (`createEditorStore`).

### Decisions

- **Tools are data, not JSX.** The buttons come from `TOOL_ORDER.map(id => TOOLS[id])`. A tool declares its `label` and `hotkey`. Adding a tool means adding a file to `tools/` and one entry in the registry. The toolbar does not change.
- **One path for click and key.** A button click calls `switchTool`, the same function a hotkey calls. Both cancel any gesture in progress the same way. Two paths would drift.
- **Rules live in the reducer, not the UI.** Visibility and lock are plain state. Their effect (a hidden layer cannot be picked) is enforced in `hitTest`. While a playtest runs, the reducer refuses every action except stopping or loading. The toolbar then needs only `inert` and a dimmed look, with no per-button guards.
- **Custom store, not a library.** `createEditorStore` is `getState`, `dispatch`, `subscribe`, read through `useSyncExternalStore`. That keeps the store usable without React, so tool tests run in node through a harness that drives the same functions the canvas calls. Zustand or Redux Toolkit would work, but would add a dependency for what is now a 40-line file.
- **Undo is a reducer feature.** `past` and `future` stacks, with `live` edits and `base` so one drag is one undo step. The toolbar's buttons only dispatch `undo` and `redo`, and read `past.length` and `future.length` to disable themselves.
- **Void bands.** The band tool's Kind menu includes `void`. A void band is a grain ribbon, not a surface. The grain follows the stroke in logical space (+y up): drawing toward +x points it down, −x up, +y right, and −y left. A void with no stored flow still dissolves toward the middle of the frame. `hitsVoid` is true when the ship's path comes within a ship-radius of it, in the game and in the playtest. A void dragged more up-and-down than across stands vertical (`y0`/`y1` on a constant `x`, `x1` equal to `x0`) so it can sit along a side edge; it still only destroys. The game shatters the ship and retries the current level (Hard still wipes Tonation, the same as a hull breach, with no hull-teaching GI). The playtest holds the ship-shatter animation (`SHATTER_FRAMES`, the same 880 ms as a hull breach) and then resets the run with the notice "Void."
- **Terrain copy and paste.** Command-C (Ctrl-C) or the Copy terrain button copies the selected terrain shape, vertex pick included (`copyTerrainSelection`). Command-V or Paste terrain adds a duplicate nudged by `TERRAIN_PASTE_NUDGE` (logical px, up and to the right) and selects it; that is one undo step. `EditorState.terrainClip` holds geometry only (a fresh id and `tickSeed` are minted on paste), is not part of undo, and survives switching levels, so a shape can move between levels of the route. Each paste advances the clip, so repeats step apart. A hidden or locked terrain layer, or a gesture in progress, refuses the paste.
- **Accessible by default.** `role="toolbar"`, `aria-label`, `aria-pressed` on toggles, `aria-label` on icon-only buttons, and `title` carrying the shortcut.
- **Plain Tailwind, no component kit.** Dev-only tool, so a shared `button` class string and `clsx` are enough.

### Design menu

`DesignPanel.tsx` sits after Layers and holds three collapsible lists (open state is local to the panel, Background starts open).

- **Background** lists `SKY_BGS` (`notehead/modules/sky-bgs.ts`). A click sets `level.sky` through the same `edit` action as every other change, so it undoes.
- **Terrain** lists `TERRAIN_STYLES` (`notehead/modules/terrain-styles.ts`): `ink` and `flash`. A click sets `level.terrainStyle` and shows a swatch drawn by the same `TerrainMass` component as the level.
- **SFX** is a placeholder until sound kits and dynamic audio loading exist.

Both fields store a catalog id, never a path. Absent means the default (`motion-1`, `ink`), so older files are unchanged. `buildLevelScene` hands both to the region registry (`RegionData.sky`, `RegionData.terrainStyle`), so the game draws the same sky and rock as the editor and playtest.

Terrain styles are vector, not images. `ink` is a solid fill with score marks. `flash` (`terrain-pattern.ts`) grows cracks and tapered wedges from a jittered grid hashed by cell, clipped to the rock outline, so the pattern does not shift while a shape is dragged. To add a style: add a catalog entry, then draw it in `TerrainMass`.

### Known smells

- `const env = { tolerance: 3 }` is repeated in `Toolbar.tsx` and `LevelEditor.tsx`, and the canvas has its own `PICK_PX`. These should become one exported constant.
- The file is about 190 lines and holds five separate sections (Play, Tools, History, Snapping, Layers); Design is already split out into `DesignPanel`. If it grows, split into `ToolPalette`, `HistoryControls`, `SnapControls` and `LayerList`. The props already allow that without changing the data flow.
- `Toolbar` imports `playBlocker` from the playtest runtime to explain why Play is disabled. That is a presentation concern reading a pure function, which is fine, but it is the one place the toolbar knows about a rule.

## Playtest sandbox (summary)

- `playtest/runtime.ts` is pure. It builds a scene from `previewLevel`, then steps the game's own `step`, `resolveMassesAgainst`, `stepBorealis` and `containAgainstOpenings`.
- It never reads the game's region registry or progress. It uses the pseudo-regions `launch` / `landscape` for its own helpers, never the game's route-level ids. A test snapshots `massesFor` for every shipped route level before and after a run to prove it.
- The only game-file change is `resolveMassesAgainst` in `collide.ts`, with a test showing it matches `resolveMasses` for every level of the shipped route.
- `PlaytestView.tsx` draws its own SVG using the game's art components. It does not use `SceneFrame`, because `SceneFrame` reads rock from the global registry.

### Play mode tools and HUD

- **Session, not level.** `EditorState.play` (`PlaySession`) holds Anachrometer on/off, display Hull and Tonation, the Borealis cursor toggle, Borealis added during play and the selected one. It resets on every Play and every Stop and is never written to the level file. `session` and `gem` actions pass the "frozen while playing" gate in `store.ts`; level edits still do not.
- **Toolbar.** Sandbox tools and Play tools are two panels in one CSS grid cell. The hidden one is transparent, shifted aside and `inert`, so the swap is a pure CSS transition (about 200 ms, small stagger, off under `prefers-reduced-motion`). History, Snapping and Layers stay dimmed and inert while playing.
- **Anachrometer.** The runtime reuses the game's helpers (`engageWarp`, `followWarpBand`, `canWarp`). A press mid-flight, with the toggle on, holds a band under the ship; the loop runs the ship at `WARP_TIME_SCALE` while Borealis keep real time (`tickBorealis`). The warp band is a cue, not a surface. Release launches from it; a tiny pull lets go; touching a real surface drops it.
- **Borealis cursor.** Click on empty space adds, click on a gem selects, double-click removes. The rules are pure functions in `playtest/cursor.ts`. Only added gems can be edited; the level's own stay put. Sidebar section "Playtest Borealis" edits pitch (A3 to E5) and position, a "New gem pitch" select sets what the cursor places, and `syncExtras` moves the running gems without resetting the ship.
- **Hull and Tonation are display values.** Nothing in a flight spends hull or tonation. The HUD reuses the game's `.notehead-tonation` and `.notehead-hull` classes so it reads like the real one.

### Routes: several levels, one sandbox

- **Library.** `EditorState.library` holds every level of the route and `activeIndex` the open one. `state.level` is still the single thing the canvas and tools edit; `syncLibrary` (one choke point in `reduce`) keeps `library[activeIndex] === state.level` after every action, so edit, undo and redo all land in the route with no per-action bookkeeping. Opening another level (`selectLevel`, `addLevel`, `removeLevel`, `loadRoute`) starts fresh history for it, so undo never crosses levels.
- **Explicit links.** An exit may carry `to`, the id of the level it leads to (`ExitOpening.to`). Absent means a dead end, exactly as before, so single level files are unchanged. Links are by id, not by list position, so a route can be a graph and reordering the list never rewires it. Renaming a level retargets the exits that pointed at it (in the same reducer step, so undo restores them). Duplicate ids are refused everywhere (import, Id field); a `to` naming a level that is not in the route is a warning, not an error.
- **Files.** Import takes any number of files, each a level or an array of levels, joined in the order given; any bad file or repeated id rejects the whole import (`parseLevelTexts`). Export JSON writes the open level; Copy JSON puts that same level text on the clipboard. Export route writes one **route file** (`<route-name>.route.json`): `{version: 1, id, origin, levels}`. Copy route puts that same route text on the clipboard so it can be pasted over the existing file. The **Route name** field (Route section; `EditorState.routeName`, letters, digits, `_` and `-`) is that `id` and the file name slug, kept apart from level ids so a route is never mistaken for its first level. Unnamed (null) falls back to the first level's id. Import restores the name from the file's `id`, and autosave keeps it. Bare arrays and single level files still import; they have no origin, so the first level is used. Autosave stores the whole route and the open index under a v2 key and still reads the old single-level key once.
- **Image export.** Export PNG / Export SVG (File section) save the open level's playable frame as `<id>.png` / `<id>.svg` for use as an image reference (`export-image.tsx`). The level is redrawn in a detached clean SVG (rock in the level's terrain style, bands, Borealis; no handles, grid, labels, exits or video sky) on the sky gradient, or with **Transparent** on nothing. Hidden layers are left out. Styles and the Borealis image are inlined so the SVG stands alone; the PNG is that SVG rasterized at `imageScale` (long side near 2400px).
- **Editor UI.** The File section lists the route (click to open, drag to reorder, cross to remove; native drag and drop). The Route section under Level shows "Level n of m" and a "goes to" select per exit, with "Auto-link by order" filling empty targets (up and right to the next level, down to the previous). The selected exit has the same select.
- **Play across a door.** `advance` treats an exit with `to` as a door and sets `departed` instead of clearing. A door is never locked by Borealis or Tonation (a player may skip them at any time in the tutorial route); only an exit with no target still needs every Borealis ("Left early" otherwise). `playtest/route.ts` (pure) decides the landing: forward goes to the target's Enter point and velocity; back through a down door comes in through the target's own door that leads here (x or y kept inside that gap, falling or flying in), else the Enter point. The run's shots, hard hits, resets and clock carry over; Borealis added during play stay with the level they were added in. `R` restarts the level, Shift+R restarts from the level Play was pressed on. "Level cleared" shows only at an exit with no target.
- **Origin and keys.** `EditorState.originId` is the level the route begins on, even out of list order; null means the first level. It is set only in the Route section ("Set Origin"). P (and the Play button) plays from the open level; Shift+P plays from the origin. `EditorState.playFrom` records which level the running playtest began on and is what `PlaytestView` receives, so Shift+R restarts from there. A blocked start (for example the origin has no enter point) shows its reason as a short alert over the canvas for Shift+P. The origin follows renames, clears when its level is removed or a new route is imported, and is written into the route file (`origin`) as well as the autosave, so the game starts the route there. Importing a route file restores it; an `origin` naming a level that is not in the file rejects the import. Shift+Command+arrow (Ctrl on Windows) opens the level the open level's exit facing that way leads to (`exitDestination` in `store.ts`); no exit that way, no target, or a target outside the route shows a short alert over the canvas ("No right exit"). Left never has an exit.
- **The game plays these files.** `notehead/routes/registry.ts` loads `*.route.json`, validates it with `validateRoute` and builds a scene per level; `notehead/routes/runtime.ts` carries the same door semantics as `playtest/route.ts` into the game (see `GAME_SPEC.md`, Route). What a level *does* (stories, Tonation, Note-Tail) is a code table in `notehead/routes/events/`, not in the level file.
- **Not here.** Per-level progress is not remembered: a Borealis collected in one level is uncollected if you come back. The route is a sandbox for testing flow, not a save game.

### Entrances: more than one way in

A level can have several entrances, so two stretches of a merged level (Stairs and Zig in one space) can each have their own arrival point.

- **In memory** a level holds `enters: EnterPoint[]`, each `{id, name?, x, y, vx, vy, mustCatch?}`. The first is the **origin**: the pose Play uses, and the one an exit arrives at when it names no entrance. The first entrance's id is `enter`; later ones are `enter-2`, `enter-3`.
- **In the file** `enter` is still the origin, written without its id when that id is `enter`, so a one-entrance level is written exactly as before. `enters` (the whole list, origin first) is added only when there is more than one. `clean` and `toFile` in `model.ts` are the only two places that know both shapes; a test round-trips every shipped route file and expects it unchanged.
- **Exits** gain an optional `enter`: the id of the entrance to arrive at, in the level `to` names. It is dropped when the exit loses its target or is pointed at a different level, because the id belonged to the old target. `removeEnter` clears it on the level's own exits. `validateRoute` warns when it names an entrance the target does not have, and the game refuses a route with that warning.
- **Arrival rule** (`playtest/route.ts`, and the same in `notehead/routes/runtime.ts`): an exit that names an entrance puts the ship at that entrance's position and velocity, whichever way the exit faces. An exit into its own level stays a soft re-entry (`reenterLevel`: Borealis and the run's counters are kept). An exit that names none behaves as it always did.
- **Editor.** In Enter mode a click on empty space **adds** an entrance, a drag out of the click sets its launch velocity, and a click on an existing one drags it. Delete removes the selected entrance but never the last one; removing the origin promotes the next. The Inspector has the entrance's name, "Start here" (makes it the origin) and "Must catch the ship". The exit Inspector and the Route section have "Arrives at": the target level's entrances, with "default" meaning the origin.

### Borealis containers

A container is a drawn zone that groups the Borealis inside it into one ordered quest, so one level can ask for C-E-G in one place and C-E-A in another.

- **Shape.** `level.containers` (absent when empty): `{key, id, name, points, label?, payout?}`. `points` is a closed outline of three or more corners. `key` is unique in the level and is what selection uses. `id` is the quest id and may be shared, in the same level or across levels: zones with the same id are one quest.
- **Membership is geometric.** A gem belongs to a container when it sits inside one of its zones (`zoneAt`). Nothing is stored on the gem, so moving a gem or a zone changes membership with no bookkeeping. `questsOf(levels)` in `containers.ts` builds the quests: gems in route level order, then by their place in that level's `borealis` list. The label is the first one set in route order, else the first zone name; the payout is the first one set, else 0.
- **Zones must not overlap.** Two zones that overlap in one level, or an outline that crosses itself, are `validateLevel` errors: the canvas turns both red and marks them "(overlaps)", Play is blocked, an import of the file is rejected and the game will not load it. Zones that only touch along a border are fine. This keeps "which zone is the ship in" a question with one answer. The editor can still hold the overlap while it is being fixed, so the autosave reads its route in `draft` mode (`parseLevelSet(text, { draft: true })`), which skips these two layout checks and nothing else; without that a refresh would drop the whole route. Export route still writes the file, and its notice says the game and Import will refuse it and why (`routeProblems`).
- **Drawing.** The Borealis tool has two modes; pressing its key again (R) flips them. Draw mode: click to add corners, click the first corner or press Enter to close, Backspace drops the last corner, Esc throws the outline away. With no outline in progress, drag a corner, press an edge to add a corner there, or drag inside a zone to move it. Closing a zone is one undo step. The Select tool picks zones too (a gem inside still wins the click); Delete removes the selected corner while the outline has more than three, else the zone.
- **Playtest.** The HUD has an `interval:` line: inside a zone it shows that container's label and pitches, outside every zone it shows the level's events-table interval, if the route has one. Credit, payout and the regen timer are game-side only (`notehead/modules/quests.ts`); the playtest does not score.

### Pitch is a Borealis property only

Height used to map to a pitch (the game's launch ladder), which only made sense while levels were not connected. That mapping is gone: no pitch rows or ruler, no pitch snap, no auto pitch. Bands (`BandSpot`) carry no pitch; the adapter fills the game's required `Ledge.pitch` with one fixed value (`asLedge` in `model.ts`) that nothing in the physics reads. A Borealis is assigned a pitch from A3 to E5 (`BOREALIS_PITCHES`), chosen in the tool options or the Inspector, and a drag never changes it. Old files with a band pitch still load: `parseLevel` copies only known fields, so it is dropped.

### Incident: "Level cleared" the instant Play starts, and Play again does nothing

**Symptom.** Pressing Play showed the "Level cleared" modal at once, with 0 shots. "Play again" appeared dead: the modal came straight back.

**Evidence (runtime logs, not guesses).** The test level had no Borealis, and a down exit spanning almost the whole floor (x 18 to 774). The enter point was on or just above the floor.

- On the first frame (later, the second), `touchedOpening` was true for the down exit, with `clock` at 0 to 0.033.
- With 0 Borealis, `allCollected` is true, so any exit trigger counted as a clear.
- "Play again" did run. The log showed the click reaching the handler, a fresh `createState`, then the same `left detected` 1 to 35 ms later. The reset worked. The identical start cleared again, which looked like a dead button.
- Click delivery was not the problem. Window-level pointer logs showed `pointerdown`, `mouseup` and `click` landing on the button.

**Root cause.** Not a UI bug. The level was degenerate: a ship released above a floor-wide down exit falls into it before the player can act. The game's down exit fires when a falling hull touches the floor inside the gap, which is correct for the game's reverse routes, and the playtest reused it faithfully. "Play again" restarts from the same enter point, so it replays the same instant exit forever.

**Fix, and the one that failed.**

1. First attempt: block Play if the ship would trigger an exit on frame one. This was too narrow. Moving the enter point up a little moved the trigger to frame two, and the same symptom came back.
2. Final fix: `playBlocker` flies the level hands-off for up to 10 s (`exitsUnattended` in `playtest/runtime.ts`). If the ship leaves through an exit before it lands on any ledge, Play is disabled with "The ship flies out an exit before it lands on anything. Start it higher or away from the exit." This checks the real condition (nothing playable happens) instead of one frame of it. It uses the same `advance` loop as the run, so the check cannot disagree with the playtest.
3. Deliberate case: `EnterPoint.mustCatch` (Inspector "Must catch" checkbox, written to the file only when true). A level whose ship is meant to leave an exit, or loop through a portal back into itself, before landing (`zig`) is only playable by catching the ship with an Anachrometer warp. With the flag set, `playBlocker` skips the unattended-flight check; without it, the message tells the author to set the flag. A playtest of a `mustCatch` level starts with the Anachrometer toggle on (also when a route travels into one). The game uses the same flag to fire the level's enter story while the ship is still in flight (`NoteheadApp` enter gate).

**Design notes from this fix.**

- Validate by simulating, not by special cases. The first-frame test was a symptom check. The unattended flight is the property we actually care about.
- The Toolbar memoizes the check on the level and skips it during a drag, because it runs up to 600 simulation frames.
- `buildScene` only applies the static checks (valid file, enter point, exit). The flight check lives in `playBlocker`, so the playtest runtime and its tests can still build scenes for levels that are deliberately degenerate.
- A level with 0 Borealis still clears the moment the ship leaves through an exit. That is intentional (nothing to collect), but it is why this bug read as "cleared" instead of "left early".

## Report: orientation and device support

Written after phone screenshots of the tutorial (Nov 29). Status: decided for now, with the triggers below that reopen it.

### What the screenshots show

Both shots are the `zig` level, the one landscape level in the tutorial, on a phone.

- **Phone held upright:** the 554x308 frame is squeezed to the screen width, about 330 to 360 px wide and under 200 px tall, in the middle of a mostly black screen.
- **Phone held sideways:** no better. The frame is still about 360 px wide, under half the width and about half the height of the screen. The cause is the HUD row, hint line and music bar, which reserve `--nh-chrome` (10.5rem, about 168 px) of a roughly 390 px tall screen. The frame is sized to what is left, so rotating the phone does not help.
- **The rotate prompt is gone.** `GAME_SPEC.md` says landscape levels "force landscape device orientation with an on-screen prompt when portrait". The CSS (`.notehead-landscape-prompt`) is still in `notehead.css` but no component renders it. iOS Safari cannot lock orientation, so a prompt is the only tool the web has.

### Why Staff Decode works everywhere and Notehead does not

Staff Decode is DOM layout. Its phone layout is a media query (`max-width: 700px` or `max-height: 500px`) that reflows the same elements, so there is no fixed shape to protect.

Notehead is an aspect-locked frame. The physics runs in a 900x1600 logical world, the portrait view is 200x360 and the landscape view is 554x308 (`sim.ts`). A level is authored for one of those shapes, and the ship, bands, gems and aim cone are all sized against it. The game cannot reflow: shrinking is the only response to a screen of the wrong shape. A phone layout is therefore not a CSS pass. It is a second set of levels, or a rotation or crop of the existing ones.

### The tutorial route today

| Level | Orientation |
| --- | --- |
| `notch` | portrait |
| `landing` | portrait |
| `stairs` | portrait |
| `zig` | landscape |
| `8thTail` | portrait |

Four portrait levels and one landscape level. A player who holds the device one way for the first three levels has to turn it for `zig` and turn it back for `8thTail`. The mixed route is the real problem, more than any one device.

### What the class actually uses

The curriculum plans around 1:1 iPads (6-8) and a limited iPad rotation (3-5). Notehead is a classroom game on the portal, not a phone game. An iPad (about 4:3) is close enough to square that both frames fit at a usable size in either orientation: from the stage CSS, the landscape frame comes out around 650 to 850 px wide on an iPad, and the portrait frame is a centered column up to 28rem wide. The mixed route works on an iPad without turning the device, because each frame just scales to fit. Only the phone, with its much taller and narrower shape plus the fixed chrome, breaks.

### Decision

1. **The supported targets are iPad, Chromebook and laptop.** Test and tune there. Both orientations stay available as an authoring choice, because the editor, the sim and the stage CSS already handle both and neither is worse on a tablet.
2. **Phones are best effort.** The game should load, run and be completable, but we do not build a phone layout, do not author phone-specific levels, and do not trade away iPad quality for phone quality. Staff Decode remains the phone-friendly game.
3. **We do not pick one global orientation yet.** Making the whole game portrait would mean redrawing `zig` and giving up wide levels. Making it landscape would mean redrawing four levels and losing the tall climb that the slingshot lesson is built on. Neither is justified while the real audience is on iPads, where both work.
4. **A route should still avoid flipping orientation more than it must.** When a level is not teaching something that needs the wide frame, author it in the same orientation as its neighbours. Group landscape levels together rather than alternating.

### Tutorial fix (proposed, not built)

The tutorial is the first thing a student sees, so a phone should not look broken there. Two small changes cover it without a phone layout:

1. **Bring the rotate prompt back, for phone-sized screens only.** Use the same breakpoint as the rest of the game (`max-width: 700px`, `max-height: 500px`). Show it when a level's orientation does not match how the phone is held, and let the player dismiss it and play anyway. iPads and laptops never see it.
2. **Give the frame the height on a phone held sideways.** Under the same breakpoint, collapse the HUD row, hint line and music bar (stack them, shrink them, or tuck the music bar into a corner) so `--nh-chrome` drops from about 10.5rem to about 4rem. By the same stage formula that takes the landscape frame from about 360 px to about 520 px wide on an 844 px wide phone.

The longer fix, if phones ever matter, is to give `zig` a portrait version so the tutorial is portrait end to end.

### Update: the viewfinder (decided, supersedes point 3)

Point 3 above left the orientation open. The answer is: **every level is landscape, and a level can be bigger than the screen.**

- The 554 by 308 frame we draw today becomes the viewfinder. A *wide* level is a world twice that in each direction (1108 by 616 view units, four times the area). The camera still shows one of those frames.
- The camera follows the ship, eased and clamped to the world. Once the ship is seated and still for about 2.4 s it eases out to the whole level, and it eases back in on the next pointer-down (`modules/camera.ts`, pure, tested).
- **The camera belongs to the view, not the physics.** `SvgNoteheadView` steps it each paint and writes one CSS transform onto the world layer, so a camera move never re-renders React. Nothing in the sim reads it. Pulls are sized by screen pixels at the viewfinder's scale, so aiming feels the same however far out the camera is.
- **The game sky is drawn, and it lags the rock.** Nebula, stars, and glints sit in the world on depth layers that move less than the camera, so a wide pan carries the rock farther than the stars. The level editor still plays the clip; on a wide level it stamps that clip once per landscape frame so the picture is not stretched across the world.
- The editor playtest runs the same camera (`PlaytestView`), by moving its SVG `viewBox` to the camera window. The editor canvas itself shows the whole world so a level can be authored end to end.

**How the world scale is stored (deviation from the plan).** The plan asked for a world scale field on the level, default 1. Instead it is a third value of the level's existing `view` field: `"portrait" | "landscape" | "wide"`. `view` already threads through geometry, the adapter, the cursor, the editor and the sim, and a separate field would have to be kept in step with it everywhere. Existing files are unchanged because none of them say `"wide"`. The cost is that scale is two sizes (1x and 2x) rather than any number. If a 3x world is ever wanted, `WIDE_SCALE` in `sim.ts` is the one number, and an authored `scale` can replace the string at that point.

**Why the wide world is isotropic.** The collision ship is a logical circle of radius `SHIP_R` (about 31). Landscape maps that circle through unequal scales, so it draws as a wide ellipse. A wide level uses one scale on both axes, `WIDE_LOGICAL = SHIP_R / 3.4`, so the collision hull is a circle of radius 3.4 view units — the enter marker. The drawn ship is a pill 11.5 across and 9 tall. The view stays 1108 by 616. The logical world is that view times `WIDE_LOGICAL` (about 10139 by 5637). Portrait and landscape are unchanged. `motionOf` stretches wide-region gravity, slide, and hit speeds by the same factors that moved stored coordinates (`WIDE_REMAP`), so a jump still crosses the same amount of the picture.

**Switching an existing level to wide.** The editor keeps logical coordinates when you change the view, so a portrait or landscape shape sits in the lower-left of the larger world. Authored wide levels were remapped by `WIDE_REMAP` so their picture on the 1108 by 616 canvas did not move.

**Not in this pass.** Redrawing the five tutorial levels, a phone layout or rotate prompt, encoding the sky larger than 4K, and removing the portrait view from the sim. All shipped levels still use `portrait` or `landscape` and play exactly as before.

**Verified.** The camera maths, the wide world's physics and edges, and the level model have unit tests. In a desktop browser, with the tutorial's `notch` and `zig` temporarily switched to `wide` (reverted), the camera followed the ship, eased out to the whole world after the idle beat (transform settling at `scale(0.5)`), and eased back in on a pointer-down. The 4K sky video showed across the whole world.

**Not verified.** An iPad, a long play session, and the editor playtest's camera in a browser (it is covered by typing and the shared camera module only). Video decode cost at 2x the frame on a low-end Chromebook is untested.

### What would reopen this

- Usage numbers or teacher reports showing students play Notehead on phones at home.
- A Chromebook or tablet size where either frame lands too small.
- A new Note-Tail family (RESOURCING.md: the quarter-note staff runner, the eighth-note mazes) that needs one fixed orientation to read well. That is the likely moment to choose a global orientation, with a tablet readability prototype first, as RESOURCING already suggests.

### Not verified

The numbers above come from the stage CSS and the two screenshots, not from a device measurement. I did not test on a physical iPad.

## skeleton.ts (terrain skeletons)

The Generate section of the inspector replaces the level's terrain with a sketch from rot.js (`Map.Cellular` for caves, `Map.Digger` for rooms). It is a starting point to edit by hand, not a level generator.

- **Editor only.** `skeleton.ts` is the only file that imports `rot-js`; the game and the saved level never see it. Once generated, the shapes are ordinary `TerrainShape`s.
- **Deterministic.** `RNG.setSeed(seed)` runs inside `generateSkeleton`, so a seed plus view plus cell size always gives the same terrain.
- **Grid in view space.** The wall grid covers the view (cell size is in view units, default 18, about 80 logical px on a portrait frame), so cells stay square on the landscape frame. Corners map back to logical space with `fromView`.
- **Tracing.** Each wall/floor edge is directed with the wall on its right, then chained into polylines. A wall touching the frame becomes an open line (grid-border edges are skipped, so its ends sit on the frame and `terrainOutline` closes it off-frame). A free-standing wall becomes a closed ring. A wall that runs all the way round the floor (Digger always does) would fill the floor if closed, so it becomes an open line with a zero-width slit out to the frame; the frame closure then walks a full lap and the rock is the frame minus the floor.
- **Only terrain.** Bands, Borealis, void lines, the enter point and exits are never generated; place those by hand. Generate is one `edit` (one undo step), asks before replacing existing terrain, and does nothing while the terrain layer is locked.
- **Not checked.** A generated cave is one flyable space, but nothing checks that the ship fits through its narrowest gap. Try a larger cell size if it is too tight.

## What is deliberately not here

- A phone-specific layout or phone-specific levels (see the orientation report above).

- The game reading `src/features/notehead/levels/*.level.json`.
- Curved terrain, rock boolean operations, or a spatial index.
- Hull HP, story and audio in the playtest.
- A server. The app is a static export, so saving is a file download plus a `localStorage` autosave.
- Per-level progress in the editor playtest. (The game itself now reads route files; see above.)

/**
 * Coordinates, snapping, and hit-testing for the editor.
 *
 * Level data lives in logical space (900×1600, +y up). The game draws it in a
 * y-down SVG view (portrait 200×360, landscape 554×308). Landscape logical
 * space is anisotropic, so every distance a person can see is measured in
 * view space, never logical space.
 */
import {
  LANDSCAPE_REGION,
  LAUNCH_REGION,
  SHIP_R,
  WIDE_HULL_H,
  WIDE_HULL_W,
  WIDE_REGION,
  worldOfView,
  fromSvgPoint,
  ledgeEnds,
  svgViewFor,
  toSvg,
  voidInwardPoint,
  landscapeCameraFrame,
  type RegionId,
  type SvgViewSize,
} from "../notehead/modules/sim";
import { asLedge, round2 } from "./model";
import { pointInZone } from "./containers";
import type {
  BandSpot,
  ExitOpening,
  LayerId,
  Layers,
  LevelFile,
  LevelView,
  Pt,
  Selection,
  TerrainShape,
} from "./types";

/** How far masses run past the frame (matches `OVER` in the game's terrain). */
export const OVER = 16;

/** The plain frame region the editor uses for a view (not a route level). */
export function regionOf(view: LevelView): RegionId {
  if (view === "wide") return WIDE_REGION;
  return view === "landscape" ? LANDSCAPE_REGION : LAUNCH_REGION;
}

export function viewSizeOf(view: LevelView): SvgViewSize {
  return svgViewFor(regionOf(view));
}

export function toView(view: LevelView, p: Pt): Pt {
  return toSvg(p.x, p.y, regionOf(view));
}

export function fromView(view: LevelView, p: Pt): Pt {
  return fromSvgPoint(p.x, p.y, regionOf(view));
}

/** Logical points per view unit, per axis. */
export function scaleOf(view: LevelView): { sx: number; sy: number } {
  const size = viewSizeOf(view);
  const world = worldOfView(view);
  return { sx: world.w / size.w, sy: world.h / size.h };
}

/**
 * View-space radii of the drawn hull. The collision shape is a logical circle
 * of `SHIP_R`. Landscape maps that circle to an ellipse. Wide draws a pill
 * {@link WIDE_HULL_W} across and {@link WIDE_HULL_H} tall.
 */
export function shipGaugeRadii(view: LevelView): { rx: number; ry: number } {
  if (view === "wide") return { rx: WIDE_HULL_W / 2, ry: WIDE_HULL_H / 2 };
  const { sx, sy } = scaleOf(view);
  return { rx: SHIP_R / sx, ry: SHIP_R / sy };
}

export interface Rect {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
}

/** The frame plus the bleed the game draws rock into (zig adds its camera pad). */
export function outerRect(view: LevelView): Rect {
  const size = viewSizeOf(view);
  if (view !== "portrait") {
    const { ox, oy } = landscapeCameraFrame(size);
    return {
      x0: -ox - OVER,
      y0: -oy - OVER,
      x1: size.w + ox + OVER,
      y1: size.h + oy + OVER,
    };
  }
  return { x0: -OVER, y0: -OVER, x1: size.w + OVER, y1: size.h + OVER };
}

export function distance(a: Pt, b: Pt): number {
  return Math.hypot(a.x - b.x, a.y - b.y);
}

export interface ViewBox {
  x: number;
  y: number;
  w: number;
  h: number;
}

/** Keep a zoomed view inside a range around the fitted frame. */
export function clampZoomWidth(w: number, home: ViewBox): number {
  return Math.min(home.w * 4, Math.max(home.w / 10, w));
}

/**
 * View box after a pinch. `factor` is start-distance / current-distance, so
 * spreading the fingers zooms in. The view point under the pinch at the start
 * stays under the current midpoint, which pans as the fingers slide.
 */
export function boxAfterPinch(
  start: ViewBox,
  at: Pt,
  factor: number,
  mid: Pt,
  frame: { left: number; top: number; width: number; height: number },
  home: ViewBox,
): ViewBox {
  const w = clampZoomWidth(start.w * factor, home);
  const f = start.w === 0 ? 1 : w / start.w;
  const h = start.h * f;
  const sx = frame.width > 0 ? w / frame.width : 1;
  const sy = frame.height > 0 ? h / frame.height : 1;
  return {
    x: at.x - (mid.x - frame.left) * sx,
    y: at.y - (mid.y - frame.top) * sy,
    w,
    h,
  };
}

// Snapping

/** Snap a logical point to a grid measured in view units. 0 turns the grid off. */
export function snapToGrid(view: LevelView, p: Pt, grid: number): Pt {
  if (grid <= 0) return { x: round2(p.x), y: round2(p.y) };
  const v = toView(view, p);
  const snapped = {
    x: Math.round(v.x / grid) * grid,
    y: Math.round(v.y / grid) * grid,
  };
  const back = fromView(view, snapped);
  return { x: round2(back.x), y: round2(back.y) };
}

// Segment + polygon math (view space)

export function distToSegment(
  p: Pt,
  a: Pt,
  b: Pt,
): { dist: number; t: number; at: Pt } {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const lengthSq = dx * dx + dy * dy;
  const t =
    lengthSq === 0
      ? 0
      : Math.max(
          0,
          Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / lengthSq),
        );
  const at = { x: a.x + dx * t, y: a.y + dy * t };
  return { dist: distance(p, at), t, at };
}

export function pointInPolygon(p: Pt, ring: readonly Pt[]): boolean {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const a = ring[i]!;
    const b = ring[j]!;
    if (a.y > p.y === b.y > p.y) continue;
    const cross = a.x + ((p.y - a.y) / (b.y - a.y)) * (b.x - a.x);
    if (p.x < cross) inside = !inside;
  }
  return inside;
}

// Terrain outline

function clamp(n: number, lo: number, hi: number): number {
  return Math.max(lo, Math.min(hi, n));
}

/** Nearest point on the rectangle's border (clamps points that sit outside). */
function boundaryProject(p: Pt, r: Rect): Pt {
  const inside = p.x > r.x0 && p.x < r.x1 && p.y > r.y0 && p.y < r.y1;
  if (!inside) return { x: clamp(p.x, r.x0, r.x1), y: clamp(p.y, r.y0, r.y1) };
  const gaps = [
    { d: p.y - r.y0, at: { x: p.x, y: r.y0 } },
    { d: r.x1 - p.x, at: { x: r.x1, y: p.y } },
    { d: r.y1 - p.y, at: { x: p.x, y: r.y1 } },
    { d: p.x - r.x0, at: { x: r.x0, y: p.y } },
  ];
  gaps.sort((a, b) => a.d - b.d);
  return gaps[0]!.at;
}

/** Clockwise (on screen) distance around the border, from the top-left corner. */
function perimeterT(q: Pt, r: Rect): number {
  const w = r.x1 - r.x0;
  const h = r.y1 - r.y0;
  const edges = [
    { d: Math.abs(q.y - r.y0), t: q.x - r.x0 },
    { d: Math.abs(q.x - r.x1), t: w + (q.y - r.y0) },
    { d: Math.abs(q.y - r.y1), t: w + h + (r.x1 - q.x) },
    { d: Math.abs(q.x - r.x0), t: 2 * w + h + (r.y1 - q.y) },
  ];
  edges.sort((a, b) => a.d - b.d);
  return edges[0]!.t;
}

/**
 * Closed outline of a terrain shape in view space.
 *
 * Closed shapes are used as drawn. An open line is finished off-frame: both
 * ends run out to the frame border and the ring walks clockwise (on screen)
 * between them. That puts the rock on the right-hand side of the drawing
 * direction (draw a floor left to right and the rock sits below it).
 */
export function terrainOutline(view: LevelView, shape: TerrainShape): Pt[] {
  const pts = shape.points.map((p) => toView(view, p));
  if (shape.closed || pts.length < 2) return pts;

  const r = outerRect(view);
  const start = boundaryProject(pts[0]!, r);
  const end = boundaryProject(pts[pts.length - 1]!, r);
  const w = r.x1 - r.x0;
  const h = r.y1 - r.y0;
  const total = 2 * (w + h);

  const ring = [...pts];
  const last = pts[pts.length - 1]!;
  if (distance(last, end) > 1e-6) ring.push(end);

  const tEnd = perimeterT(end, r);
  let tStart = perimeterT(start, r);
  if (tStart <= tEnd) tStart += total;

  const corners = [
    { t: 0, at: { x: r.x0, y: r.y0 } },
    { t: w, at: { x: r.x1, y: r.y0 } },
    { t: w + h, at: { x: r.x1, y: r.y1 } },
    { t: 2 * w + h, at: { x: r.x0, y: r.y1 } },
  ];
  const between: { t: number; at: Pt }[] = [];
  for (const lap of [0, total]) {
    for (const c of corners) {
      const t = c.t + lap;
      if (t > tEnd + 1e-6 && t < tStart - 1e-6) between.push({ t, at: c.at });
    }
  }
  between.sort((a, b) => a.t - b.t);
  for (const c of between) ring.push(c.at);

  if (distance(start, pts[0]!) > 1e-6) ring.push(start);
  return ring;
}

// Band geometry

/** Both ends of a ledge in logical space. */
export function bandEnds(band: BandSpot): [Pt, Pt] {
  return ledgeEnds(asLedge(band));
}

/** Both ends of a ledge in view space. */
export function bandEndsView(view: LevelView, band: BandSpot): [Pt, Pt] {
  const [a, b] = bandEnds(band);
  return [toView(view, a), toView(view, b)];
}

/**
 * Where a void ribbon aims. A drawn void points off the stroke; an older void
 * with no flow still aims at the middle of the frame.
 */
export function voidInwardView(
  view: LevelView,
  band: BandSpot,
  frame: { w: number; h: number },
): Pt {
  const [a, b] = bandEndsView(view, band);
  return voidInwardPoint(
    (a.x + b.x) / 2,
    (a.y + b.y) / 2,
    band.kind === "void" ? band.flow : undefined,
    (x, y) => toView(view, { x, y }),
    frame.w / 2,
    frame.h / 2,
  );
}

// Exit geometry

/** The span an opening covers, drawn along its frame edge, in view space. */
export function exitSegmentView(
  view: LevelView,
  exit: Pick<ExitOpening, "facing" | "x0" | "x1" | "y0" | "y1">,
): [Pt, Pt] {
  const world = worldOfView(view);
  if (exit.facing === "right") {
    return [
      toView(view, { x: world.w, y: exit.y0 }),
      toView(view, { x: world.w, y: exit.y1 }),
    ];
  }
  const edge = exit.facing === "up" ? world.h : 0;
  return [
    toView(view, { x: exit.x0, y: edge }),
    toView(view, { x: exit.x1, y: edge }),
  ];
}

// Layers

export function layerOf(kind: Selection["kind"]): LayerId {
  switch (kind) {
    case "terrain":
      return "terrain";
    case "band":
      return "band";
    case "borealis":
    case "container":
      return "borealis";
    case "zone":
      return "zones";
    case "enter":
    case "exit":
      return "enterExit";
    case "watcher":
      return "enemies";
  }
}

export function defaultLayers(): Layers {
  return {
    terrain: { visible: true, locked: false },
    band: { visible: true, locked: false },
    borealis: { visible: true, locked: false },
    zones: { visible: true, locked: false },
    enterExit: { visible: true, locked: false },
    enemies: { visible: true, locked: false },
  };
}

/** A layer takes pointer edits only while visible and unlocked. */
export function editable(layers: Layers, id: LayerId): boolean {
  return layers[id].visible && !layers[id].locked;
}

// Hit-testing (tolerance is in view units)

export type Hit =
  | { kind: "terrain-vertex"; id: string; index: number }
  | { kind: "terrain-segment"; id: string; index: number; at: Pt }
  | { kind: "terrain-body"; id: string }
  | { kind: "band-end"; id: string; end: 0 | 1 }
  | { kind: "band-body"; id: string }
  | { kind: "borealis"; id: string }
  | { kind: "watcher"; id: string }
  | { kind: "enter"; id: string }
  | { kind: "exit"; id: string }
  /** Container hits carry the zone `key` as `id`. */
  | { kind: "container-vertex"; id: string; index: number }
  | { kind: "container-segment"; id: string; index: number; at: Pt }
  | { kind: "container-body"; id: string }
  /** Story-zone hits carry the zone `key` as `id`. */
  | { kind: "story-vertex"; id: string; index: number }
  | { kind: "story-segment"; id: string; index: number; at: Pt }
  | { kind: "story-body"; id: string };

/** Minimum pick radius for point-like markers, in view units. */
const MARKER = 5;

export function findEnter(
  level: LevelFile,
  p: Pt,
  tol: number,
): Hit | null {
  const v = toView(level.view, p);
  let best: { id: string; d: number } | null = null;
  for (const enter of level.enters) {
    const d = distance(v, toView(level.view, enter));
    if (d <= Math.max(tol, MARKER) && (!best || d < best.d)) {
      best = { id: enter.id, d };
    }
  }
  return best ? { kind: "enter", id: best.id } : null;
}

export function findContainerVertex(
  level: LevelFile,
  p: Pt,
  tol: number,
): Hit | null {
  const v = toView(level.view, p);
  let best: { id: string; index: number; d: number } | null = null;
  for (const zone of level.containers ?? []) {
    zone.points.forEach((pt, index) => {
      const d = distance(v, toView(level.view, pt));
      if (d <= Math.max(tol, MARKER * 0.7) && (!best || d < best.d)) {
        best = { id: zone.key, index, d };
      }
    });
  }
  const hit = best as { id: string; index: number } | null;
  return hit ? { kind: "container-vertex", id: hit.id, index: hit.index } : null;
}

/** Nearest edge of any container outline. */
export function findContainerSegment(
  level: LevelFile,
  p: Pt,
  tol: number,
): Hit | null {
  const v = toView(level.view, p);
  let best: { id: string; index: number; at: Pt; d: number } | null = null;
  for (const zone of level.containers ?? []) {
    const pts = zone.points.map((pt) => toView(level.view, pt));
    for (let i = 0; i < pts.length; i++) {
      const hit = distToSegment(v, pts[i]!, pts[(i + 1) % pts.length]!);
      if (hit.dist <= tol + 1.5 && (!best || hit.dist < best.d)) {
        best = { id: zone.key, index: i, at: hit.at, d: hit.dist };
      }
    }
  }
  const hit = best as { id: string; index: number; at: Pt } | null;
  return hit
    ? {
        kind: "container-segment",
        id: hit.id,
        index: hit.index,
        at: fromView(level.view, hit.at),
      }
    : null;
}

export function findContainerBody(level: LevelFile, p: Pt): Hit | null {
  const zones = level.containers ?? [];
  for (let i = zones.length - 1; i >= 0; i--) {
    if (pointInZone(p, zones[i]!.points)) return { kind: "container-body", id: zones[i]!.key };
  }
  return null;
}

export function findStoryVertex(level: LevelFile, p: Pt, tol: number): Hit | null {
  const v = toView(level.view, p);
  let best: { id: string; index: number; d: number } | null = null;
  for (const zone of level.zones ?? []) {
    zone.points.forEach((pt, index) => {
      const d = distance(v, toView(level.view, pt));
      if (d <= Math.max(tol, MARKER * 0.7) && (!best || d < best.d)) {
        best = { id: zone.key, index, d };
      }
    });
  }
  const hit = best as { id: string; index: number } | null;
  return hit ? { kind: "story-vertex", id: hit.id, index: hit.index } : null;
}

export function findStorySegment(level: LevelFile, p: Pt, tol: number): Hit | null {
  const v = toView(level.view, p);
  let best: { id: string; index: number; at: Pt; d: number } | null = null;
  for (const zone of level.zones ?? []) {
    const pts = zone.points.map((pt) => toView(level.view, pt));
    for (let i = 0; i < pts.length; i++) {
      const hit = distToSegment(v, pts[i]!, pts[(i + 1) % pts.length]!);
      if (hit.dist <= tol + 1.5 && (!best || hit.dist < best.d)) {
        best = { id: zone.key, index: i, at: hit.at, d: hit.dist };
      }
    }
  }
  const hit = best as { id: string; index: number; at: Pt } | null;
  return hit
    ? {
        kind: "story-segment",
        id: hit.id,
        index: hit.index,
        at: fromView(level.view, hit.at),
      }
    : null;
}

export function findStoryBody(level: LevelFile, p: Pt): Hit | null {
  const zones = level.zones ?? [];
  for (let i = zones.length - 1; i >= 0; i--) {
    if (pointInZone(p, zones[i]!.points)) return { kind: "story-body", id: zones[i]!.key };
  }
  return null;
}

export function findBorealis(
  level: LevelFile,
  p: Pt,
  tol: number,
  skipId?: string,
): Hit | null {
  const v = toView(level.view, p);
  let best: { id: string; d: number } | null = null;
  for (const gem of level.borealis) {
    if (gem.id === skipId) continue;
    const d = distance(v, toView(level.view, gem));
    if (d <= Math.max(tol, MARKER) && (!best || d < best.d)) {
      best = { id: gem.id, d };
    }
  }
  return best ? { kind: "borealis", id: best.id } : null;
}

/** Pick a Watcher by its body (view radius ~7). */
export function findWatcher(
  level: LevelFile,
  p: Pt,
  tol: number,
): Hit | null {
  const v = toView(level.view, p);
  let best: { id: string; d: number } | null = null;
  for (const w of level.watchers ?? []) {
    const d = distance(v, toView(level.view, w));
    if (d <= Math.max(tol, 7) && (!best || d < best.d)) {
      best = { id: w.id, d };
    }
  }
  return best ? { kind: "watcher", id: best.id } : null;
}

export function findBandEnd(level: LevelFile, p: Pt, tol: number): Hit | null {
  const v = toView(level.view, p);
  let best: { id: string; end: 0 | 1; d: number } | null = null;
  for (const band of level.bands) {
    bandEndsView(level.view, band).forEach((e, i) => {
      const d = distance(v, e);
      if (d <= Math.max(tol, MARKER) && (!best || d < best.d)) {
        best = { id: band.id, end: i as 0 | 1, d };
      }
    });
  }
  const hit = best as { id: string; end: 0 | 1 } | null;
  return hit ? { kind: "band-end", id: hit.id, end: hit.end } : null;
}

export function findBandBody(level: LevelFile, p: Pt, tol: number): Hit | null {
  const v = toView(level.view, p);
  let best: { id: string; d: number } | null = null;
  for (const band of level.bands) {
    const [a, b] = bandEndsView(level.view, band);
    const d = distToSegment(v, a, b).dist;
    if (d <= tol + 1.5 && (!best || d < best.d)) best = { id: band.id, d };
  }
  return best ? { kind: "band-body", id: best.id } : null;
}

export function findExit(level: LevelFile, p: Pt, tol: number): Hit | null {
  const v = toView(level.view, p);
  let best: { id: string; d: number } | null = null;
  for (const exit of level.exits) {
    const [a, b] = exitSegmentView(level.view, exit);
    const d = distToSegment(v, a, b).dist;
    if (d <= tol + 2 && (!best || d < best.d)) best = { id: exit.id, d };
  }
  return best ? { kind: "exit", id: best.id } : null;
}

export function findTerrainVertex(
  level: LevelFile,
  p: Pt,
  tol: number,
): Hit | null {
  const v = toView(level.view, p);
  let best: { id: string; index: number; d: number } | null = null;
  for (const shape of level.terrain) {
    shape.points.forEach((pt, index) => {
      const d = distance(v, toView(level.view, pt));
      if (d <= Math.max(tol, MARKER * 0.7) && (!best || d < best.d)) {
        best = { id: shape.id, index, d };
      }
    });
  }
  const hit = best as { id: string; index: number } | null;
  return hit ? { kind: "terrain-vertex", id: hit.id, index: hit.index } : null;
}

/** Nearest drawn segment of any terrain line (not the closing run off-frame). */
export function findTerrainSegment(
  level: LevelFile,
  p: Pt,
  tol: number,
): Hit | null {
  const v = toView(level.view, p);
  let best: { id: string; index: number; at: Pt; d: number } | null = null;
  for (const shape of level.terrain) {
    const pts = shape.points.map((pt) => toView(level.view, pt));
    const count = shape.closed ? pts.length : pts.length - 1;
    for (let i = 0; i < count; i++) {
      const hit = distToSegment(v, pts[i]!, pts[(i + 1) % pts.length]!);
      if (hit.dist <= tol + 1.5 && (!best || hit.dist < best.d)) {
        best = { id: shape.id, index: i, at: hit.at, d: hit.dist };
      }
    }
  }
  const hit = best as { id: string; index: number; at: Pt } | null;
  return hit
    ? {
        kind: "terrain-segment",
        id: hit.id,
        index: hit.index,
        at: fromView(level.view, hit.at),
      }
    : null;
}

export function findTerrainBody(
  level: LevelFile,
  p: Pt,
): Hit | null {
  const v = toView(level.view, p);
  // Later shapes draw on top, so test them first.
  for (let i = level.terrain.length - 1; i >= 0; i--) {
    const shape = level.terrain[i]!;
    if (pointInPolygon(v, terrainOutline(level.view, shape))) {
      return { kind: "terrain-body", id: shape.id };
    }
  }
  return null;
}

/**
 * The one item under the pointer across every editable layer. Small targets
 * beat large ones: markers, vertices, bands, exits, segments, then rock fill,
 * then the inside of a Borealis container.
 */
export function hitTest(
  level: LevelFile,
  layers: Layers,
  p: Pt,
  tol: number,
): Hit | null {
  const ee = editable(layers, "enterExit");
  const gems = editable(layers, "borealis");
  const zones = editable(layers, "zones");
  const bands = editable(layers, "band");
  const rock = editable(layers, "terrain");
  const enemies = editable(layers, "enemies");
  return (
    (ee ? findEnter(level, p, tol) : null) ??
    (gems ? findBorealis(level, p, tol) : null) ??
    (enemies ? findWatcher(level, p, tol) : null) ??
    (bands ? findBandEnd(level, p, tol) : null) ??
    (rock ? findTerrainVertex(level, p, tol) : null) ??
    (gems ? findContainerVertex(level, p, tol) : null) ??
    (zones ? findStoryVertex(level, p, tol) : null) ??
    (bands ? findBandBody(level, p, tol) : null) ??
    (ee ? findExit(level, p, tol) : null) ??
    (rock ? findTerrainSegment(level, p, tol) : null) ??
    (gems ? findContainerSegment(level, p, tol) : null) ??
    (zones ? findStorySegment(level, p, tol) : null) ??
    (rock ? findTerrainBody(level, p) : null) ??
    (gems ? findContainerBody(level, p) : null) ??
    (zones ? findStoryBody(level, p) : null)
  );
}

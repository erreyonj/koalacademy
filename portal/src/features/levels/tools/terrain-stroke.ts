/**
 * Freehand pencil and erase strokes for the terrain tool. View-space distances
 * decide spacing and erase radius; the returned shapes stay in logical space.
 */
import { distance, distToSegment, fromView, pointInPolygon, terrainOutline, toView } from "../geometry";
import { hashSeed, nextId, round2 } from "../model";
import type { LevelView, Pt, TerrainShape } from "../types";

/** Smallest gap between pencil samples, in view units. */
export const PENCIL_MIN_VIEW = 2;
/** Erase brush radius in view units. */
export const ERASE_RADIUS_VIEW = 6;

/** True when `next` is far enough from `last` to keep as another pencil sample. */
export function farEnough(view: LevelView, last: Pt, next: Pt): boolean {
  return distance(toView(view, last), toView(view, next)) >= PENCIL_MIN_VIEW;
}

function lerp(a: Pt, b: Pt, t: number): Pt {
  return { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t };
}

/** Chords around a brush circle. A semicircle lands on about half of these. */
const ARC_STEPS = 16;

function nearPt(a: Pt, b: Pt): boolean {
  return distance(a, b) < 0.35;
}

function inDisk(p: Pt, center: Pt, radius: number): boolean {
  return distance(p, center) < radius - 0.05;
}

function signedArea(points: readonly Pt[]): number {
  let sum = 0;
  for (let i = 0; i < points.length; i++) {
    const a = points[i]!;
    const b = points[(i + 1) % points.length]!;
    sum += a.x * b.y - b.x * a.y;
  }
  return sum / 2;
}

function pointOnCircle(center: Pt, radius: number, angle: number): Pt {
  return {
    x: center.x + Math.cos(angle) * radius,
    y: center.y + Math.sin(angle) * radius,
  };
}

/** Points strictly between `from` and `to` along the arc whose middle sits in the rock. */
function arcBetween(
  center: Pt,
  radius: number,
  from: Pt,
  to: Pt,
  inRock: (p: Pt) => boolean,
): Pt[] {
  const a0 = Math.atan2(from.y - center.y, from.x - center.x);
  let ccw = Math.atan2(to.y - center.y, to.x - center.x) - a0;
  while (ccw <= 1e-6) ccw += Math.PI * 2;
  while (ccw > Math.PI * 2) ccw -= Math.PI * 2;
  const sweeps = [ccw, ccw - Math.PI * 2];
  const built = sweeps.map((sweep) => {
    const steps = Math.max(1, Math.round((Math.abs(sweep) / (Math.PI * 2)) * ARC_STEPS));
    const pts: Pt[] = [];
    for (let i = 1; i < steps; i++) pts.push(pointOnCircle(center, radius, a0 + (sweep * i) / steps));
    return { sweep, pts, mid: pointOnCircle(center, radius, a0 + sweep / 2) };
  });
  const inside = built.filter((arc) => inRock(arc.mid));
  const pick =
    inside.length === 1
      ? inside[0]!
      : inside.length > 1
        ? inside.reduce((a, b) => (Math.abs(a.sweep) >= Math.abs(b.sweep) ? a : b))
        : built.reduce((a, b) => (Math.abs(a.sweep) <= Math.abs(b.sweep) ? a : b));
  return pick.pts;
}

function circleLoop(center: Pt, radius: number, positive: boolean): Pt[] {
  const pts: Pt[] = [];
  for (let i = 0; i < ARC_STEPS; i++) {
    const angle = (positive ? 1 : -1) * ((i / ARC_STEPS) * Math.PI * 2);
    pts.push(pointOnCircle(center, radius, angle));
  }
  if (positive === signedArea(pts) < 0) pts.reverse();
  return pts;
}

type DiskHit = { seg: number; t: number; at: Pt };

function circleHits(points: readonly Pt[], closed: boolean, center: Pt, radius: number): DiskHit[] {
  const n = points.length;
  const segs = closed ? n : Math.max(0, n - 1);
  const hits: DiskHit[] = [];
  for (let i = 0; i < segs; i++) {
    const a = points[i]!;
    const b = points[closed ? (i + 1) % n : i + 1]!;
    const abx = b.x - a.x;
    const aby = b.y - a.y;
    const acx = a.x - center.x;
    const acy = a.y - center.y;
    const aa = abx * abx + aby * aby;
    if (aa < 1e-8) continue;
    const bb = 2 * (acx * abx + acy * aby);
    const cc = acx * acx + acy * acy - radius * radius;
    const disc = bb * bb - 4 * aa * cc;
    if (disc < 0) continue;
    const root = Math.sqrt(disc);
    for (const t of [(-bb - root) / (2 * aa), (-bb + root) / (2 * aa)]) {
      if (t <= 1e-3 || t >= 1 - 1e-3) continue;
      hits.push({ seg: i, t, at: lerp(a, b, t) });
    }
  }
  hits.sort((a, b) => a.seg - b.seg || a.t - b.t);
  const kept: DiskHit[] = [];
  for (const hit of hits) {
    const prev = kept[kept.length - 1];
    if (prev && nearPt(prev.at, hit.at)) continue;
    kept.push(hit);
  }
  return kept;
}

function verticesBetween(points: readonly Pt[], closed: boolean, from: DiskHit, to: DiskHit): Pt[] {
  const n = points.length;
  if (from.seg === to.seg && to.t > from.t) return [];
  const out: Pt[] = [];
  let seg = from.seg;
  const segs = closed ? n : Math.max(0, n - 1);
  for (let step = 0; step < segs + 1; step++) {
    const vIndex = closed ? (seg + 1) % n : seg + 1;
    if (!closed && vIndex >= n) break;
    out.push(points[vIndex]!);
    seg = closed ? (seg + 1) % segs : seg + 1;
    if (seg === to.seg) break;
    if (!closed && seg >= segs) break;
  }
  return out;
}

function spanInDisk(points: readonly Pt[], closed: boolean, from: DiskHit, to: DiskHit, center: Pt, radius: number): boolean {
  if (from.seg === to.seg && to.t > from.t) return inDisk(lerp(from.at, to.at, 0.5), center, radius);
  const n = points.length;
  const next = points[closed ? (from.seg + 1) % n : from.seg + 1];
  if (!next) return false;
  return inDisk(lerp(from.at, next, 0.05), center, radius);
}

function logicalOf(view: LevelView, p: Pt, originals: readonly { view: Pt; logical: Pt }[]): Pt {
  const found = originals.find((item) => nearPt(item.view, p));
  if (found) return { ...found.logical };
  const back = fromView(view, p);
  return { x: round2(back.x), y: round2(back.y) };
}

function deduped(points: Pt[]): Pt[] {
  const out: Pt[] = [];
  for (const p of points) {
    const prev = out[out.length - 1];
    if (prev && nearPt(prev, p)) continue;
    out.push(p);
  }
  if (out.length > 2 && nearPt(out[0]!, out[out.length - 1]!)) out.pop();
  return out;
}

/** A round hole joined to the outline by a there-and-back slit, so the fill stays one ring. */
function withHole(viewPts: readonly Pt[], closed: boolean, center: Pt, radius: number, outline: readonly Pt[]): Pt[] {
  const loop = circleLoop(center, radius, signedArea(outline) < 0);
  let bestSeg = 0;
  let bestAt = viewPts[0]!;
  let bestDist = Infinity;
  const segs = closed ? viewPts.length : Math.max(0, viewPts.length - 1);
  for (let i = 0; i < segs; i++) {
    const a = viewPts[i]!;
    const b = viewPts[closed ? (i + 1) % viewPts.length : i + 1]!;
    const abx = b.x - a.x;
    const aby = b.y - a.y;
    const len = abx * abx + aby * aby;
    const t = len === 0 ? 0 : Math.max(0, Math.min(1, ((center.x - a.x) * abx + (center.y - a.y) * aby) / len));
    const at = lerp(a, b, t);
    const dist = distance(at, center);
    if (dist < bestDist) {
      bestDist = dist;
      bestSeg = i;
      bestAt = at;
    }
  }
  let start = 0;
  let startDist = Infinity;
  loop.forEach((p, i) => {
    const dist = distance(p, bestAt);
    if (dist < startDist) {
      startDist = dist;
      start = i;
    }
  });
  const ordered = [...loop.slice(start), ...loop.slice(0, start)];
  const door = ordered[0]!;
  const out: Pt[] = [];
  for (let i = 0; i <= bestSeg; i++) out.push(viewPts[i]!);
  out.push(bestAt, door, ...ordered.slice(1), door, bestAt);
  for (let i = bestSeg + 1; i < viewPts.length; i++) out.push(viewPts[i]!);
  return deduped(out);
}

/**
 * Polygon minus the brush disk. A disk in the rock with no edge crossings
 * becomes a round hole. A disk on an edge replaces that span with the arc,
 * a semicircle when the brush sits on a straight edge.
 */
function carveView(viewPts: Pt[], closed: boolean, center: Pt, radius: number, inRock: (p: Pt) => boolean): Pt[] | null {
  const hits = circleHits(viewPts, closed, center, radius);
  if (hits.length < 2) {
    if (viewPts.length > 0 && viewPts.every((p) => distance(p, center) <= radius + 0.2)) return null;
    return viewPts;
  }
  const pairs: [DiskHit, DiskHit][] = [];
  if (closed) {
    for (let i = 0; i < hits.length; i++) pairs.push([hits[i]!, hits[(i + 1) % hits.length]!]);
  } else {
    for (let i = 0; i < hits.length - 1; i++) pairs.push([hits[i]!, hits[i + 1]!]);
  }
  const out: Pt[] = [];
  if (!closed && !inDisk(viewPts[0]!, center, radius)) {
    out.push(viewPts[0]!);
    for (let i = 1; i <= hits[0]!.seg; i++) out.push(viewPts[i]!);
  }
  pairs.forEach(([from, to], index) => {
    if (index === 0) out.push(from.at);
    if (spanInDisk(viewPts, closed, from, to, center, radius)) {
      out.push(...arcBetween(center, radius, from.at, to.at, inRock));
    } else {
      out.push(...verticesBetween(viewPts, closed, from, to));
    }
    out.push(to.at);
  });
  if (!closed && !inDisk(viewPts[viewPts.length - 1]!, center, radius)) {
    const last = hits[hits.length - 1]!;
    for (let i = last.seg + 1; i < viewPts.length; i++) out.push(viewPts[i]!);
  }
  const next = deduped(out);
  const need = closed ? 3 : 2;
  return next.length >= need ? next : null;
}

function carveDisk(view: LevelView, shape: TerrainShape, sample: Pt, radius: number): TerrainShape | null {
  if (shape.points.length < 2) return shape;
  const center = toView(view, sample);
  const originals = shape.points.map((logical) => ({ view: toView(view, logical), logical }));
  const viewPts = originals.map((item) => item.view);
  const outline = terrainOutline(view, shape);
  const inRock = (p: Pt) => pointInPolygon(p, outline);
  const hits = circleHits(viewPts, shape.closed, center, radius);
  let carved: Pt[] | null;
  if (hits.length < 2 && inRock(center) && !viewPts.some((p) => inDisk(p, center, radius))) {
    carved = withHole(viewPts, shape.closed, center, radius, outline);
  } else {
    carved = carveView(viewPts, shape.closed, center, radius, inRock);
  }
  if (!carved) return null;
  if (carved === viewPts) return shape;
  return {
    ...shape,
    points: deduped(carved).map((p) => logicalOf(view, p, originals)),
  };
}

/**
 * Carve the brush out of the rock. Each sample is a disk: wholly inside the
 * rock it cuts a round hole, and across an edge it cuts the arc of that disk
 * (a semicircle when the brush is centered on a straight edge). Samples apply
 * in order, so a drag unions the disks. One drag stays one undo step.
 */
export function eraseTerrainShapes(
  view: LevelView,
  shapes: readonly TerrainShape[],
  samples: readonly Pt[],
  radius = ERASE_RADIUS_VIEW,
): TerrainShape[] {
  if (samples.length === 0) {
    return shapes.map((s) => ({ ...s, points: s.points.map((p) => ({ ...p })) }));
  }
  let current = shapes.map((s) => ({ ...s, points: s.points.map((p) => ({ ...p })) }));
  for (const sample of samples) {
    const center = toView(view, sample);
    const bite = new Set<string>();
    let nearestHole: { id: string; dist: number } | null = null;
    for (const shape of current) {
      const viewPts = shape.points.map((p) => toView(view, p));
      const hits = circleHits(viewPts, shape.closed, center, radius);
      if (hits.length >= 2 || viewPts.every((p) => distance(p, center) <= radius + 0.2)) {
        bite.add(shape.id);
        continue;
      }
      if (!pointInPolygon(center, terrainOutline(view, shape))) continue;
      if (viewPts.some((p) => inDisk(p, center, radius))) continue;
      const segs = shape.closed ? viewPts.length : Math.max(0, viewPts.length - 1);
      let dist = Infinity;
      for (let i = 0; i < segs; i++) {
        dist = Math.min(dist, distToSegment(center, viewPts[i]!, viewPts[(i + 1) % viewPts.length]!).dist);
      }
      if (!nearestHole || dist < nearestHole.dist) nearestHole = { id: shape.id, dist };
    }
    if (bite.size === 0 && nearestHole) bite.add(nearestHole.id);
    const next: TerrainShape[] = [];
    for (const shape of current) {
      if (!bite.has(shape.id)) {
        next.push(shape);
        continue;
      }
      const carved = carveDisk(view, shape, sample, radius);
      if (carved) next.push(carved);
    }
    current = next;
  }
  return current;
}


/** How close a stroke end must land, in view units, to join an existing edge. */
const JOIN_VIEW = 3;
/** A self-crossing smaller than this (view units squared) is treated as wobble. */
const MIN_LOOP_AREA = 36;

type ShapePos = { seg: number; t: number; at: Pt };
type StrokeHit = { strokeT: number; shape: ShapePos };

function segCross(
  a: Pt,
  b: Pt,
  c: Pt,
  d: Pt,
): { t: number; u: number } | null {
  const rx = b.x - a.x;
  const ry = b.y - a.y;
  const sx = d.x - c.x;
  const sy = d.y - c.y;
  const denom = rx * sy - ry * sx;
  if (Math.abs(denom) < 1e-9) return null;
  const qpx = c.x - a.x;
  const qpy = c.y - a.y;
  const t = (qpx * sy - qpy * sx) / denom;
  const u = (qpx * ry - qpy * rx) / denom;
  if (t < -1e-6 || t > 1 + 1e-6 || u < -1e-6 || u > 1 + 1e-6) return null;
  return {
    t: Math.min(1, Math.max(0, t)),
    u: Math.min(1, Math.max(0, u)),
  };
}

function shoelace(pts: readonly Pt[]): number {
  let sum = 0;
  for (let i = 0; i < pts.length; i++) {
    const a = pts[i]!;
    const b = pts[(i + 1) % pts.length]!;
    sum += a.x * b.y - b.x * a.y;
  }
  return Math.abs(sum) / 2;
}

function dedupePts(view: LevelView, pts: readonly Pt[], closed: boolean): Pt[] {
  const out: Pt[] = [];
  for (const p of pts) {
    const prev = out[out.length - 1];
    if (prev && distance(toView(view, prev), toView(view, p)) < 0.25) continue;
    out.push({ x: round2(p.x), y: round2(p.y) });
  }
  if (closed && out.length > 2) {
    const a = out[0]!;
    const b = out[out.length - 1]!;
    if (distance(toView(view, a), toView(view, b)) < 0.25) out.pop();
  }
  return out;
}

function segTotal(n: number, closed: boolean): number {
  return closed ? n : Math.max(0, n - 1);
}

function normalizePos(
  points: readonly Pt[],
  closed: boolean,
  seg: number,
  t: number,
  at: Pt,
): ShapePos {
  const segs = segTotal(points.length, closed);
  if (segs === 0) return { seg: 0, t: 0, at };
  if (t >= 1 - 1e-6) {
    const next = seg + 1;
    if (closed || next < segs) {
      const ss = closed ? next % segs : next;
      return { seg: ss, t: 0, at: { ...points[ss]! } };
    }
    return { seg, t: 1, at };
  }
  return { seg, t, at };
}

/** Vertices strictly between `from` and `to` walking forward along the shape. */
function forwardVerts(
  points: readonly Pt[],
  closed: boolean,
  from: ShapePos,
  to: ShapePos,
): Pt[] {
  const n = points.length;
  const segs = segTotal(n, closed);
  if (segs === 0) return [];
  if (from.seg === to.seg && from.t <= to.t + 1e-9) return [];
  const out: Pt[] = [];
  let seg = from.seg;
  for (let step = 0; step < segs + 1; step++) {
    const vIndex = closed ? (seg + 1) % n : seg + 1;
    if (!closed && vIndex >= n) break;
    out.push({ ...points[vIndex]! });
    seg = closed ? (seg + 1) % segs : seg + 1;
    if (seg === to.seg) break;
    if (!closed && seg >= segs) break;
  }
  return out;
}

function pointOnStroke(stroke: readonly Pt[], t: number): Pt {
  if (t <= 0) return { ...stroke[0]! };
  const max = stroke.length - 1;
  if (t >= max) return { ...stroke[max]! };
  const seg = Math.floor(t);
  return lerp(stroke[seg]!, stroke[seg + 1]!, t - seg);
}

/** Stroke samples from `fromT` to `toT`, including both ends. Reverses when needed. */
function strokeBetween(stroke: readonly Pt[], fromT: number, toT: number): Pt[] {
  const reverse = fromT > toT + 1e-9;
  const a = Math.min(fromT, toT);
  const b = Math.max(fromT, toT);
  const pts: Pt[] = [pointOnStroke(stroke, a)];
  for (let i = 1; i < stroke.length - 1; i++) {
    if (i > a + 1e-9 && i < b - 1e-9) pts.push({ ...stroke[i]! });
  }
  pts.push(pointOnStroke(stroke, b));
  return reverse ? [...pts].reverse() : pts;
}

function shapeEdges(shape: TerrainShape): { a: Pt; b: Pt; seg: number }[] {
  const pts = shape.points;
  const n = pts.length;
  const segs = segTotal(n, shape.closed);
  const out: { a: Pt; b: Pt; seg: number }[] = [];
  for (let i = 0; i < segs; i++) {
    out.push({
      a: pts[i]!,
      b: pts[shape.closed ? (i + 1) % n : i + 1]!,
      seg: i,
    });
  }
  return out;
}

function collectHits(view: LevelView, shape: TerrainShape, stroke: readonly Pt[]): StrokeHit[] {
  const hits: StrokeHit[] = [];
  const edges = shapeEdges(shape);
  for (let i = 0; i < stroke.length - 1; i++) {
    const s0 = stroke[i]!;
    const s1 = stroke[i + 1]!;
    const vs0 = toView(view, s0);
    const vs1 = toView(view, s1);
    for (const edge of edges) {
      const cross = segCross(vs0, vs1, toView(view, edge.a), toView(view, edge.b));
      if (!cross) continue;
      hits.push({
        strokeT: i + cross.t,
        shape: normalizePos(shape.points, shape.closed, edge.seg, cross.u, lerp(edge.a, edge.b, cross.u)),
      });
    }
  }
  for (const strokeT of [0, Math.max(0, stroke.length - 1)]) {
    const p = stroke[strokeT]!;
    const vp = toView(view, p);
    let best: StrokeHit | null = null;
    let bestDist = JOIN_VIEW;
    for (const edge of edges) {
      const proj = distToSegment(vp, toView(view, edge.a), toView(view, edge.b));
      if (proj.dist > bestDist) continue;
      bestDist = proj.dist;
      best = {
        strokeT,
        shape: normalizePos(shape.points, shape.closed, edge.seg, proj.t, lerp(edge.a, edge.b, proj.t)),
      };
    }
    if (best) hits.push(best);
  }
  hits.sort((a, b) => a.strokeT - b.strokeT);
  const kept: StrokeHit[] = [];
  for (const hit of hits) {
    const prev = kept[kept.length - 1];
    if (
      prev &&
      (hit.strokeT - prev.strokeT < 1e-3 ||
        distance(toView(view, prev.shape.at), toView(view, hit.shape.at)) < 1)
    ) {
      continue;
    }
    kept.push(hit);
  }
  return kept;
}

function samePos(a: ShapePos, b: ShapePos): boolean {
  return a.seg === b.seg && Math.abs(a.t - b.t) < 1e-4;
}

function earlier(a: ShapePos, b: ShapePos): boolean {
  if (a.seg !== b.seg) return a.seg < b.seg;
  return a.t <= b.t;
}

function loopArea(view: LevelView, arc: readonly Pt[], chain: readonly Pt[]): number {
  const ring = [...arc, ...[...chain].reverse()];
  if (ring.length < 3) return 0;
  return shoelace(ring.map((p) => toView(view, p)));
}

function spliceOpen(
  view: LevelView,
  shape: TerrainShape,
  hits: readonly StrokeHit[],
  stroke: readonly Pt[],
): Pt[] | null {
  const first = hits[0]!;
  const last = hits[hits.length - 1]!;
  if (samePos(first.shape, last.shape)) return null;
  const lo = earlier(first.shape, last.shape) ? first : last;
  const hi = lo === first ? last : first;
  const arc = strokeBetween(stroke, lo.strokeT, hi.strokeT);
  const pts = shape.points;
  const prefix = pts.slice(0, lo.shape.seg + 1).map((p) => ({ ...p }));
  const suffix = pts.slice(hi.shape.seg + 1).map((p) => ({ ...p }));
  const next = dedupePts(view, [...prefix, ...arc, ...suffix], false);
  return next.length >= 2 ? next : null;
}

function spliceClosed(
  view: LevelView,
  shape: TerrainShape,
  hits: readonly StrokeHit[],
  stroke: readonly Pt[],
): Pt[] | null {
  const h0 = hits[0]!;
  const h1 = hits[hits.length - 1]!;
  if (samePos(h0.shape, h1.shape)) return null;
  const arc = strokeBetween(stroke, h0.strokeT, h1.strokeT);
  const chain01 = forwardVerts(shape.points, true, h0.shape, h1.shape);
  const chain10 = forwardVerts(shape.points, true, h1.shape, h0.shape);
  const area01 = loopArea(view, arc, chain01);
  const area10 = loopArea(view, arc, chain10);
  if (Math.min(area01, area10) < 1) return null;
  const pts =
    area01 <= area10
      ? [h0.shape.at, ...arc.slice(1, -1), h1.shape.at, ...chain10]
      : [h0.shape.at, ...chain01, h1.shape.at, ...[...arc].reverse().slice(1, -1)];
  const next = dedupePts(view, pts, true);
  return next.length >= 3 ? next : null;
}

/**
 * The enclosed part of a stroke that crosses itself. Tails before the crossing
 * and after it are dropped. Returns null when the loop is only wobble.
 */
function largestLoop(view: LevelView, stroke: readonly Pt[]): Pt[] | null {
  let best: { area: number; pts: Pt[] } | null = null;
  for (let i = 0; i < stroke.length - 1; i++) {
    for (let j = i + 2; j < stroke.length - 1; j++) {
      const cross = segCross(
        toView(view, stroke[i]!),
        toView(view, stroke[i + 1]!),
        toView(view, stroke[j]!),
        toView(view, stroke[j + 1]!),
      );
      if (!cross) continue;
      const pts = strokeBetween(stroke, i + cross.t, j + cross.u);
      const area = shoelace(pts.map((p) => toView(view, p)));
      if (!best || area > best.area) best = { area, pts };
    }
  }
  if (!best || best.area < MIN_LOOP_AREA || best.pts.length < 3) return null;
  const loop = dedupePts(view, best.pts, true);
  return loop.length >= 3 ? loop : null;
}

/**
 * Commit a pencil stroke.
 *
 * A stroke that meets one shape twice replaces the outline between those
 * points (the smaller loop when the shape is closed) and drops the loose
 * tails. A stroke that crosses itself becomes a closed ring with the tails
 * clipped off. Anything else is a new open line.
 */
export function applyPencilStroke(
  view: LevelView,
  shapes: readonly TerrainShape[],
  stroke: readonly Pt[],
): { terrain: TerrainShape[]; selectId: string } | null {
  if (stroke.length < 2) return null;
  const samples = stroke.map((p) => ({ x: round2(p.x), y: round2(p.y) }));

  let best: { shape: TerrainShape; hits: StrokeHit[] } | null = null;
  let bestSpan = 0;
  for (const shape of shapes) {
    if (shape.points.length < 2) continue;
    const hits = collectHits(view, shape, samples);
    if (hits.length < 2) continue;
    const span = hits[hits.length - 1]!.strokeT - hits[0]!.strokeT;
    if (span <= bestSpan) continue;
    best = { shape, hits };
    bestSpan = span;
  }
  if (best) {
    const points = best.shape.closed
      ? spliceClosed(view, best.shape, best.hits, samples)
      : spliceOpen(view, best.shape, best.hits, samples);
    if (points) {
      return {
        terrain: shapes.map((s) => (s.id === best!.shape.id ? { ...s, points } : s)),
        selectId: best.shape.id,
      };
    }
  }

  const loop = largestLoop(view, samples);
  if (loop) {
    const id = nextId("terrain", shapes);
    return {
      terrain: [...shapes, { id, points: loop, closed: true, tickSeed: hashSeed(id) }],
      selectId: id,
    };
  }

  const open = dedupePts(view, samples, false);
  if (open.length < 2) return null;
  const id = nextId("terrain", shapes);
  return {
    terrain: [...shapes, { id, points: open, closed: false, tickSeed: hashSeed(id) }],
    selectId: id,
  };
}

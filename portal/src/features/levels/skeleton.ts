/**
 * Terrain skeletons. A seeded rot.js map (a cave or rooms) is sampled as a
 * wall/floor grid over the level's frame, and the wall edges are traced into
 * the same `TerrainShape` polylines the terrain tool draws. The result is a
 * sketch to edit by hand: once it is on the level it is ordinary terrain, and
 * rot.js is not involved again. Editor only; the game never imports this.
 *
 * The grid is laid out in view space (what the player sees), so cells stay
 * square even on the anisotropic landscape frame, then each corner is mapped
 * back to logical space.
 */
import { Map as RotMap, RNG } from "rot-js";
import { fromView, viewSizeOf } from "./geometry";
import { hashSeed, nextId, roundPt } from "./model";
import type { LevelFile, LevelView, TerrainShape } from "./types";

export type SkeletonAlgorithm = "cave" | "rooms";

export interface SkeletonOptions {
  algorithm: SkeletonAlgorithm;
  /** Integer seed. The same seed, view and options always give the same shapes. */
  seed: number;
  /** Cell size in view units. About 18 matches 80 logical px on a portrait frame. */
  cell: number;
}

export const DEFAULT_SKELETON: SkeletonOptions = { algorithm: "cave", seed: 1, cell: 18 };
export const CELL_MIN = 8;
export const CELL_MAX = 60;

/** A wall/floor grid: `wall[row][col]`, row 0 at the top of the frame. */
export type WallGrid = readonly (readonly boolean[])[];

export interface TracedShape {
  points: { x: number; y: number }[];
  closed: boolean;
}

interface Edge {
  ax: number;
  ay: number;
  bx: number;
  by: number;
  used: boolean;
}

const key = (x: number, y: number) => `${x},${y}`;

/**
 * Trace the boundary between wall and floor cells into shapes. Each edge runs
 * with the wall on its right, which is the side rock fills in the editor.
 * Edges along the grid border are left out: a wall that reaches the frame
 * becomes an open line whose ends sit on the frame, and the adapter closes it
 * off-frame. A wall that does not touch the frame becomes a closed ring.
 */
export function traceWalls(wall: WallGrid, view: LevelView): TracedShape[] {
  const rows = wall.length;
  const cols = rows > 0 ? wall[0]!.length : 0;
  if (rows === 0 || cols === 0) return [];
  const size = viewSizeOf(view);
  const cw = size.w / cols;
  const ch = size.h / rows;
  const solid = (c: number, r: number) => wall[r]?.[c] === true;

  const edges: Edge[] = [];
  const add = (ax: number, ay: number, bx: number, by: number) =>
    edges.push({ ax, ay, bx, by, used: false });
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      if (!solid(c, r)) continue;
      if (r > 0 && !solid(c, r - 1)) add(c, r, c + 1, r);
      if (r < rows - 1 && !solid(c, r + 1)) add(c + 1, r + 1, c, r + 1);
      if (c > 0 && !solid(c - 1, r)) add(c, r + 1, c, r);
      if (c < cols - 1 && !solid(c + 1, r)) add(c + 1, r, c + 1, r + 1);
    }
  }

  const out = new Map<string, Edge[]>();
  for (const edge of edges) {
    const k = key(edge.ax, edge.ay);
    const list = out.get(k);
    if (list) list.push(edge);
    else out.set(k, [edge]);
  }
  const onBorder = (x: number, y: number) => x === 0 || x === cols || y === 0 || y === rows;
  const next = (x: number, y: number) => out.get(key(x, y))?.find((e) => !e.used);

  const toShape = (corners: [number, number][], closed: boolean): TracedShape => ({
    closed,
    points: simplify(corners, closed).map(([x, y]) => roundPt(fromView(view, { x: x * cw, y: y * ch }))),
  });

  const shapes: TracedShape[] = [];

  // Open lines first: they begin on a border corner, and only one edge meets a border corner.
  for (const edge of edges) {
    if (edge.used || !onBorder(edge.ax, edge.ay)) continue;
    const corners: [number, number][] = [[edge.ax, edge.ay]];
    let at: Edge | undefined = edge;
    while (at) {
      at.used = true;
      corners.push([at.bx, at.by]);
      if (onBorder(at.bx, at.by)) break;
      at = next(at.bx, at.by);
    }
    shapes.push(toShape(corners, false));
  }

  // What is left are rings.
  for (const edge of edges) {
    if (edge.used) continue;
    const corners: [number, number][] = [];
    let at: Edge | undefined = edge;
    while (at) {
      at.used = true;
      corners.push([at.ax, at.ay]);
      if (at.bx === edge.ax && at.by === edge.ay) break;
      at = next(at.bx, at.by);
    }
    if (corners.length < 4) continue;
    if (area(corners) > 0) {
      shapes.push(toShape(corners, true));
      continue;
    }
    // Wall runs around this loop, so a closed shape would fill the floor instead.
    // Cut a slit through the wall out to the frame and make it an open line.
    const keyhole = slit(corners, solid, cols, rows);
    if (keyhole) shapes.push(toShape(keyhole, false));
  }
  return shapes;
}

/** Shoelace area in grid space (y down): positive when the ring runs clockwise on screen. */
function area(ring: [number, number][]): number {
  let sum = 0;
  for (let i = 0; i < ring.length; i++) {
    const [x0, y0] = ring[i]!;
    const [x1, y1] = ring[(i + 1) % ring.length]!;
    sum += x0 * y1 - x1 * y0;
  }
  return sum;
}

/**
 * An open line for a ring with wall outside it: in along a straight run of wall
 * cells from the frame, once around the ring, and back out the same way. The
 * frame closure then walks a full lap, so the rock is the frame minus the floor.
 */
function slit(
  ring: [number, number][],
  solid: (c: number, r: number) => boolean,
  cols: number,
  rows: number,
): [number, number][] | null {
  const n = ring.length;
  for (let i = 0; i < n; i++) {
    const [ax, ay] = ring[i]!;
    const [bx, by] = ring[(i + 1) % n]!;
    const nx = -(by - ay);
    const ny = bx - ax;
    const mx = (ax + bx) / 2;
    const my = (ay + by) / 2;
    let cx = mx + nx / 2;
    let cy = my + ny / 2;
    let clear = true;
    while (cx > 0 && cx < cols && cy > 0 && cy < rows) {
      if (!solid(Math.floor(cx), Math.floor(cy))) {
        clear = false;
        break;
      }
      cx += nx;
      cy += ny;
    }
    if (!clear) continue;
    const q: [number, number] = [cx - nx / 2, cy - ny / 2];
    const m: [number, number] = [mx, my];
    const around = Array.from({ length: n }, (_, k) => ring[(i + 1 + k) % n]!);
    return [q, m, ...around, m, q];
  }
  return null;
}

/** Drop corners that sit on a straight run, keeping an open line's two ends. */
function simplify(corners: [number, number][], closed: boolean): [number, number][] {
  const n = corners.length;
  return corners.filter((p, i) => {
    if (!closed && (i === 0 || i === n - 1)) return true;
    const a = corners[(i + n - 1) % n]!;
    const b = corners[(i + 1) % n]!;
    const cross = (p[0] - a[0]) * (b[1] - p[1]) - (p[1] - a[1]) * (b[0] - p[0]);
    const dot = (p[0] - a[0]) * (b[0] - p[0]) + (p[1] - a[1]) * (b[1] - p[1]);
    // Straight on (not a turn, and not a doubling back along a slit).
    return cross !== 0 || dot < 0;
  });
}

/** Wall/floor grid for a view from a seeded rot.js generator. `true` is wall. */
export function wallGridFor(view: LevelView, opts: SkeletonOptions): boolean[][] {
  const size = viewSizeOf(view);
  const cell = Math.min(CELL_MAX, Math.max(CELL_MIN, opts.cell));
  const cols = Math.max(3, Math.round(size.w / cell));
  const rows = Math.max(3, Math.round(size.h / cell));
  RNG.setSeed(Math.trunc(opts.seed) || 1);

  const wall: boolean[][] = Array.from({ length: rows }, () => Array<boolean>(cols).fill(true));
  const read = (x: number, y: number, contents: number) => {
    if (wall[y]) wall[y]![x] = contents === 1;
  };
  if (opts.algorithm === "rooms") {
    new RotMap.Digger(cols, rows).create(read);
  } else {
    const cave = new RotMap.Cellular(cols, rows);
    cave.randomize(0.52);
    for (let pass = 0; pass < 4; pass++) cave.create();
    // Tunnels between pockets so the whole cave is one flyable space.
    cave.connect(read, 0);
  }
  return wall;
}

/** A terrain skeleton for `view`, as shapes ready to put on a level. */
export function generateSkeleton(view: LevelView, opts: SkeletonOptions): TerrainShape[] {
  const shapes: TerrainShape[] = [];
  for (const traced of traceWalls(wallGridFor(view, opts), view)) {
    const id = nextId("terrain", shapes);
    shapes.push({ id, points: traced.points, closed: traced.closed, tickSeed: hashSeed(id) });
  }
  return shapes;
}

/** The level with its terrain replaced by a fresh skeleton. Everything else is kept. */
export function applySkeleton(level: LevelFile, opts: SkeletonOptions): LevelFile {
  return { ...level, terrain: generateSkeleton(level.view, opts) };
}

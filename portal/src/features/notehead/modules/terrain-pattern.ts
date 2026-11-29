/**
 * The `flash` terrain look: a cracked-facet pattern grown from a jittered
 * grid of sites. Cell edges are the cracks; a few cell corners get a small
 * tapered wedge. The pattern covers the rock's bounding box and the caller
 * clips it to the outline, so no polygon clipping happens here.
 *
 * Sites are placed from a hash of their grid cell, not from a running random
 * stream, so the pattern stays put while a shape is dragged and only the
 * clip changes.
 */
import type { Mass, Point } from "./terrain";

/** Grid pitch in view units. */
export const FLASH_CELL = 30;
/** How far a site wanders from its cell center, in cells. */
const JITTER = 0.8;
/** Neighbor rings that can still bound a cell. */
const REACH = 2;
/** Share of cracks dropped so the net reads as broken, not woven. */
const DROP = 0.1;
/** Share of cell corners that grow a wedge. */
const WEDGE_SHARE = 0.3;
const WEDGE_REACH = 12;

export interface FlashPattern {
  /** Each crack is one straight segment (two points). */
  cracks: Point[][];
  /** Each wedge is a closed triangle. */
  wedges: Point[][];
}

function hash(ix: number, iy: number, seed: number, salt: number): number {
  let h =
    Math.imul(ix, 0x27d4eb2d) ^
    Math.imul(iy, 0x165667b1) ^
    Math.imul(seed + salt, 0x9e3779b1);
  h = Math.imul(h ^ (h >>> 15), 0x85ebca6b);
  h ^= h >>> 13;
  h = Math.imul(h, 0xc2b2ae35);
  h ^= h >>> 16;
  return (h >>> 0) / 4294967296;
}

/** A stable seed from a mass id. */
export function patternSeed(id: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < id.length; i++) {
    h = Math.imul(h ^ id.charCodeAt(i), 0x01000193);
  }
  return h >>> 0;
}

function siteOf(ix: number, iy: number, seed: number): Point {
  return {
    x: (ix + 0.5 + (hash(ix, iy, seed, 1) - 0.5) * JITTER) * FLASH_CELL,
    y: (iy + 0.5 + (hash(ix, iy, seed, 2) - 0.5) * JITTER) * FLASH_CELL,
  };
}

/** Keep the part of a convex polygon nearer `site` than `other`. */
function clipToSide(poly: Point[], site: Point, other: Point): Point[] {
  const dx = other.x - site.x;
  const dy = other.y - site.y;
  const mx = (site.x + other.x) / 2;
  const my = (site.y + other.y) / 2;
  const side = (p: Point) => (p.x - mx) * dx + (p.y - my) * dy;
  const out: Point[] = [];
  for (let i = 0; i < poly.length; i++) {
    const cur = poly[i]!;
    const prev = poly[(i + poly.length - 1) % poly.length]!;
    const sc = side(cur);
    const sp = side(prev);
    const cross = () => {
      const t = sp / (sp - sc);
      return { x: prev.x + (cur.x - prev.x) * t, y: prev.y + (cur.y - prev.y) * t };
    };
    if (sc <= 0) {
      if (sp > 0) out.push(cross());
      out.push(cur);
    } else if (sp <= 0) {
      out.push(cross());
    }
  }
  return out;
}

function cellOf(ix: number, iy: number, seed: number): Point[] {
  const site = siteOf(ix, iy, seed);
  const reach = FLASH_CELL * 1.5;
  let poly: Point[] = [
    { x: site.x - reach, y: site.y - reach },
    { x: site.x + reach, y: site.y - reach },
    { x: site.x + reach, y: site.y + reach },
    { x: site.x - reach, y: site.y + reach },
  ];
  for (let dy = -REACH; dy <= REACH && poly.length > 2; dy++) {
    for (let dx = -REACH; dx <= REACH && poly.length > 2; dx++) {
      if (dx === 0 && dy === 0) continue;
      poly = clipToSide(poly, site, siteOf(ix + dx, iy + dy, seed));
    }
  }
  return poly;
}

function edgeKey(a: Point, b: Point): string {
  const ka = `${Math.round(a.x * 20)},${Math.round(a.y * 20)}`;
  const kb = `${Math.round(b.x * 20)},${Math.round(b.y * 20)}`;
  return ka < kb ? `${ka}|${kb}` : `${kb}|${ka}`;
}

function toward(from: Point, to: Point, reach: number): Point {
  const length = Math.hypot(to.x - from.x, to.y - from.y) || 1;
  const step = Math.min(reach, length * 0.5);
  return {
    x: from.x + ((to.x - from.x) / length) * step,
    y: from.y + ((to.y - from.y) / length) * step,
  };
}

/** Cracks and wedges for the box `[minX, maxX] x [minY, maxY]`. */
export function flashFor(
  box: { minX: number; maxX: number; minY: number; maxY: number },
  seed: number,
): FlashPattern {
  const cracks: Point[][] = [];
  const wedges: Point[][] = [];
  const seen = new Set<string>();
  const x0 = Math.floor(box.minX / FLASH_CELL) - 1;
  const x1 = Math.floor(box.maxX / FLASH_CELL) + 1;
  const y0 = Math.floor(box.minY / FLASH_CELL) - 1;
  const y1 = Math.floor(box.maxY / FLASH_CELL) + 1;

  for (let iy = y0; iy <= y1; iy++) {
    for (let ix = x0; ix <= x1; ix++) {
      const poly = cellOf(ix, iy, seed);
      for (let i = 0; i < poly.length; i++) {
        const a = poly[i]!;
        const b = poly[(i + 1) % poly.length]!;
        const key = edgeKey(a, b);
        if (!seen.has(key)) {
          seen.add(key);
          const mid = hash(Math.round(((a.x + b.x) / 2) * 10), Math.round(((a.y + b.y) / 2) * 10), seed, 3);
          if (mid >= DROP) cracks.push([a, b]);
        }
        if (hash(ix, iy, seed, 10 + i) < WEDGE_SHARE) {
          const prev = poly[(i + poly.length - 1) % poly.length]!;
          wedges.push([a, toward(a, prev, WEDGE_REACH), toward(a, b, WEDGE_REACH)]);
        }
      }
    }
  }
  return { cracks, wedges };
}

const cache = new WeakMap<Mass, FlashPattern>();

/** The flash pattern for one rock, cached on the mass. */
export function flashPatternOf(mass: Mass): FlashPattern {
  const hit = cache.get(mass);
  if (hit) return hit;
  const xs = mass.outline.map((p) => p.x);
  const ys = mass.outline.map((p) => p.y);
  const pattern = flashFor(
    {
      minX: Math.min(...xs),
      maxX: Math.max(...xs),
      minY: Math.min(...ys),
      maxY: Math.max(...ys),
    },
    patternSeed(mass.id),
  );
  cache.set(mass, pattern);
  return pattern;
}

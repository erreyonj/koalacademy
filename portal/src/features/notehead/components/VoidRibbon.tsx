"use client";

import { useEffect, useRef } from "react";

/**
 * A void boundary drawn as an elevated warp dissolving into fine
 * monochromatic stipple grain. The default ink is white. Hard invert paints
 * the same grain in dark ink so it still reads on a light sky. Purely
 * procedural on a per-ribbon canvas — no video asset to download or key,
 * identical across browsers, and collision still reads the ledge geometry.
 */

/** Ribbon reach into the level, in SVG view units. Plumes, dust, and the white edge are fractions of this, so this is the one scale for how far the dissolve extends. */
export const VOID_THICKNESS = 84;
/** Backing pixels per view unit so individual stipple grains stay sharp. */
const SUPERSAMPLE = 2;
/** Coarse grid step (in canvas pixels) for the smooth warp/plume field. */
const FIELD_STEP = 4;
/** Target redraw interval (~24 fps) for calm, film-like grain motion. */
const FRAME_MS = 42;

const NOISE_W = 512;
const NOISE_H = 256;

/** Deterministic tileable byte noise for crisp, non-flickering stipple layers. */
function makeNoise(seed: number): Uint8Array {
  const out = new Uint8Array(NOISE_W * NOISE_H);
  let s = seed >>> 0;
  for (let i = 0; i < out.length; i += 1) {
    s ^= s << 13;
    s ^= s >>> 17;
    s ^= s << 5;
    out[i] = s & 255;
  }
  return out;
}

const NOISE_A = makeNoise(0x9e3779b9);
const NOISE_B = makeNoise(0x517cc1b7);

type Painter = (timeSec: number) => void;

const painters = new Set<Painter>();
let rafId = 0;
let lastPaint = 0;

function prefersReducedMotion(): boolean {
  return (
    typeof window !== "undefined" &&
    window.matchMedia?.("(prefers-reduced-motion: reduce)").matches
  );
}

function tick(now: number): void {
  if (now - lastPaint >= FRAME_MS) {
    lastPaint = now;
    const t = now * 0.001;
    for (const paint of painters) paint(t);
  }
  rafId = painters.size > 0 ? window.requestAnimationFrame(tick) : 0;
}

function register(paint: Painter): void {
  painters.add(paint);
  // Paint immediately so the first frame is populated before the next rAF.
  paint(typeof performance !== "undefined" ? performance.now() * 0.001 : 0);
  if (!rafId && !prefersReducedMotion()) {
    lastPaint = typeof performance !== "undefined" ? performance.now() : 0;
    rafId = window.requestAnimationFrame(tick);
  }
}

function unregister(paint: Painter): void {
  painters.delete(paint);
  if (painters.size === 0 && rafId) {
    window.cancelAnimationFrame(rafId);
    rafId = 0;
  }
}

function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = Math.max(0, Math.min(1, (x - edge0) / (edge1 - edge0)));
  return t * t * (3 - 2 * t);
}

/**
 * Evaluate the smooth organic dissolve field on a coarse grid.
 * Output packs two 0..1 channels per cell:
 *   - density: stipple cloud density (organic diagonal plumes + valleys)
 *   - glow:    luminous warp horizon hugging the boundary line
 */
function fillCoarseField(
  density: Float32Array,
  glow: Float32Array,
  cw: number,
  ch: number,
  w: number,
  h: number,
  length: number,
  thickness: number,
  phaseSeed: number,
  t: number,
  drift: number,
): void {
  const invW = w > 1 ? 1 / (w - 1) : 0;
  const invH = h > 1 ? 1 / (h - 1) : 0;
  const feather = Math.min(16, Math.max(6, length * 0.24));
  const maxBevel = length * 0.36;

  for (let gy = 0; gy < ch; gy += 1) {
    const py = Math.min(h - 1, gy * FIELD_STEP);
    // d = 0 right on the void boundary line, d = 1 farthest into space.
    const d = py * invH;
    const inwardDist = d * thickness;
    const bevel = Math.min(inwardDist * 0.72, maxBevel);
    // Tight radiant white horizon right along the void edge; stipple carries the rest.
    const baseGlow = Math.pow(1 - d, 6.4);
    const outerFade = 1 - smoothstep(0.74, 1.0, d);
    const shear = inwardDist * 0.68;

    for (let gx = 0; gx < cw; gx += 1) {
      const px = Math.min(w - 1, gx * FIELD_STEP);
      const u = px * invW * length;
      const edgeDist = Math.min(u, length - u);
      const endMask =
        d < 0.035
          ? smoothstep(-2, 3, edgeDist)
          : smoothstep(bevel - feather, bevel + feather, edgeDist);

      const idx = gy * cw + gx;
      if (endMask <= 0.001) {
        density[idx] = 0;
        glow[idx] = 0;
        continue;
      }

      // Diagonal coordinate with gentle organic domain warp.
      const s = u + shear + phaseSeed;
      const warp =
        Math.sin(s * 0.018 + t * 0.22) * 28 +
        Math.cos(s * 0.044 - t * 0.16) * 12;
      const sw = s + warp;

      // Sweeping diagonal plumes & recessed dark valleys (fine-grain mist silhouette).
      const along = t;
      const across = t * drift;
      const swell = 0.5 + 0.5 * Math.sin(sw * 0.025 + along * 0.17);
      const plume = 0.5 + 0.5 * Math.sin(sw * 0.056 - d * 2.4 - across * 0.24);
      const wisp = 0.5 + 0.5 * Math.cos(sw * 0.115 + d * 3.6 + across * 0.29);

      // Sharpen crests so taller plumes billow out while valleys dip cleanly back.
      const crest = swell * swell * 0.44 + plume * 0.24 + wisp * 0.08;
      const reach = 0.24 + crest;
      const normD = d / reach;

      // Sculpted luminous grain ridges & darker pockets inside the mid-field.
      const ridgeWave = Math.sin(sw * 0.041 - d * 4.1 + across * 0.2);
      const ridge = 0.64 + 0.36 * (0.5 + 0.5 * ridgeWave);

      let dens = normD < 1 ? Math.pow(1 - normD, 1.55) * ridge : 0;
      // Sparse outer dust halo reaching past plume crests so grains dissolve into space.
      const dustTail = Math.pow(Math.max(0, 1 - d / (reach + 0.26)), 3.1) * 0.22;
      dens = Math.min(1, (dens + dustTail) * outerFade * endMask);

      // Elevated white warp glow hugging the boundary, swelling softly beneath plumes.
      const g = Math.min(
        1,
        (baseGlow * (0.84 + 0.26 * swell) + Math.pow(1 - d, 11) * 0.52) * endMask,
      );

      density[idx] = dens;
      glow[idx] = g;
    }
  }
}

/**
 * A void boundary drawn as a warp dissolving into fine stipple grain along
 * `(x1,y1)-(x2,y2)` in SVG view units. The ribbon sits entirely on the inward
 * side facing `(inwardX, inwardY)`. `invert` uses the dark palette.
 */
export function VoidRibbon({
  x1,
  y1,
  x2,
  y2,
  inwardX,
  inwardY,
  thickness = VOID_THICKNESS,
  pointOut = false,
  invert = false,
  testId,
}: {
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  /** A point on the inside of the boundary, in the same view space as the ends. */
  inwardX: number;
  inwardY: number;
  thickness?: number;
  /** Grain travels away from the line, toward `inward`. Otherwise it drifts back to the line. */
  pointOut?: boolean;
  /** Dark grain for a light sky. The shape of the dissolve stays the same. */
  invert?: boolean;
  testId?: string;
}) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const dx = x2 - x1;
  const dy = y2 - y1;
  const length = Math.hypot(dx, dy);
  const angle = (Math.atan2(dy, dx) * 180) / Math.PI;
  // Local +y is the right-hand side of the segment after the group rotation.
  const cos = length > 0 ? dx / length : 1;
  const sin = length > 0 ? dy / length : 0;
  const localY = -(inwardX - (x1 + x2) / 2) * sin + (inwardY - (y1 + y2) / 2) * cos;
  const extendNegative = localY < 0;
  // When extending along local +y, row 0 is the boundary edge (d = 0).
  // When extending along local -y, row h-1 is the boundary edge (d = 0).
  const flip = !extendNegative;
  // Deterministic offset per segment so neighboring voids never share identical waves.
  const phaseSeed = (x1 * 0.73 + y1 * 1.19 + x2 * 0.41) % 500;

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || length <= 0) return;
    const w = Math.max(1, Math.round(length * SUPERSAMPLE));
    const h = Math.max(1, Math.round(thickness * SUPERSAMPLE));
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const img = ctx.createImageData(w, h);
    const pixels = img.data;
    const cw = Math.ceil((w - 1) / FIELD_STEP) + 1;
    const ch = Math.ceil((h - 1) / FIELD_STEP) + 1;
    const densityGrid = new Float32Array(cw * ch);
    const glowGrid = new Float32Array(cw * ch);

    const paint: Painter = (t) => {
      fillCoarseField(
        densityGrid,
        glowGrid,
        cw,
        ch,
        w,
        h,
        length,
        thickness,
        phaseSeed,
        t,
        pointOut ? -1 : 1,
      );

      // Stipple travels toward the line, or out along the flow when the stroke set one.
      const scrollSign = pointOut ? -1 : 1;
      const scrollA = Math.floor(t * 9) * scrollSign;
      const scrollB = Math.floor(t * 16) * scrollSign;
      const driftX = Math.floor(Math.sin(t * 0.35) * 6);

      for (let py = 0; py < h; py += 1) {
        // Logical distance-row from boundary: 0 = on void line, h-1 = deep in space.
        const dyRow = flip ? py : h - 1 - py;
        const gy = dyRow / FIELD_STEP;
        const gy0 = gy | 0;
        const gy1 = gy0 + 1 < ch ? gy0 + 1 : gy0;
        const fy = gy - gy0;
        const row0 = gy0 * cw;
        const row1 = gy1 * cw;

        const nRowA = ((dyRow + scrollA) & (NOISE_H - 1)) * NOISE_W;
        const nRowB = ((dyRow + scrollB) & (NOISE_H - 1)) * NOISE_W;
        let out = py * w * 4;

        for (let px = 0; px < w; px += 1) {
          const gx = px / FIELD_STEP;
          const gx0 = gx | 0;
          const gx1 = gx0 + 1 < cw ? gx0 + 1 : gx0;
          const fx = gx - gx0;

          const i00 = row0 + gx0;
          const i10 = row0 + gx1;
          const i01 = row1 + gx0;
          const i11 = row1 + gx1;

          const dTop = densityGrid[i00]! + (densityGrid[i10]! - densityGrid[i00]!) * fx;
          const dBot = densityGrid[i01]! + (densityGrid[i11]! - densityGrid[i01]!) * fx;
          const dens = dTop + (dBot - dTop) * fy;

          const gTop = glowGrid[i00]! + (glowGrid[i10]! - glowGrid[i00]!) * fx;
          const gBot = glowGrid[i01]! + (glowGrid[i11]! - glowGrid[i01]!) * fx;
          const gVal = gTop + (gBot - gTop) * fy;

          if (dens <= 0.008 && gVal <= 0.008) {
            pixels[out] = 0;
            pixels[out + 1] = 0;
            pixels[out + 2] = 0;
            pixels[out + 3] = 0;
            out += 4;
            continue;
          }

          // Two crisp persistent noise samples for stochastic stipple dissolution.
          const nA = NOISE_A[nRowA + (px & (NOISE_W - 1))]! / 255;
          const nB = NOISE_B[nRowB + ((px + driftX) & (NOISE_W - 1))]! / 255;

          // True stochastic mezzotint: fade via particle sparsity so outer grains stay crisp.
          let grain = 0;
          const stippleProb = dens * dens * 0.55 + dens * 0.42;
          if (nA < stippleProb) {
            const strength = (stippleProb - nA) / (stippleProb + 0.001);
            grain = 0.58 + 0.42 * Math.sqrt(strength);
          }
          // Sparse pinpoint white specks detaching into dark space at the fringe.
          const speckProb = dens * dens * 0.35 + dens * 0.1;
          if (nB < speckProb) {
            const mote = 0.68 + 0.32 * (1 - nB / (speckProb + 0.001));
            if (mote > grain) grain = mote;
          }

          // Combine the tight luminous white warp edge with the crisp stipple cloud.
          const grainAlpha = grain * (0.58 + 0.42 * dens);
          const alpha = Math.min(1, gVal * 0.98 + grainAlpha * (1 - gVal * 0.65));

          // White core on a dark sky. Hard invert flips that to dark ink on a light sky.
          const coolness = (1 - gVal) * (1 - grain * 0.65);
          pixels[out] = invert ? Math.round(18 + coolness * 28) : Math.round(255 - coolness * 22);
          pixels[out + 1] = invert ? Math.round(22 + coolness * 26) : Math.round(255 - coolness * 11);
          pixels[out + 2] = invert ? Math.round(36 + coolness * 40) : 255;
          pixels[out + 3] = Math.round(alpha * 255);
          out += 4;
        }
      }

      ctx.putImageData(img, 0, 0);
    };

    register(paint);
    return () => unregister(paint);
  }, [length, thickness, flip, phaseSeed, pointOut, invert]);

  if (length <= 0) return null;
  return (
    <g transform={`translate(${x1} ${y1}) rotate(${angle})`} data-testid={testId}>
      <foreignObject
        x={0}
        y={extendNegative ? -thickness : 0}
        width={length}
        height={thickness}
        pointerEvents="none"
      >
        <canvas
          ref={canvasRef}
          style={{ display: "block", width: "100%", height: "100%", pointerEvents: "none" }}
        />
      </foreignObject>
    </g>
  );
}

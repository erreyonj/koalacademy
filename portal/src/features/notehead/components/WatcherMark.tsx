/**
 * Watcher sentry mark: pointy hex body, slit eye on the facing seam, and a
 * vision cone. Drawn in view space (+y down). Facing is an eight-way
 * heading: 0 N … 7 NW. A forward step eases clockwise. A return to the
 * start eases back the other way, so the cone retraces the scan. The pupil
 * stays fixed to the mauve tip seam.
 */

import { useEffect, useRef, useState } from "react";
import type { WatcherFacing } from "../../levels/types";
import {
  WATCHER_CONE_HALF,
  WATCHER_CONE_LEN,
  WATCHER_R,
} from "../modules/watchers";

export type { WatcherFacing };

export { WATCHER_CONE_HALF, WATCHER_CONE_LEN, WATCHER_R };

const MAUVE = "#8E4B6A";
const BEIGE = "#C4B49A";
const SEAM = "#0a0a0c";
const CONE = "#6a6e74";

/** One eighth-turn. Short enough that a sixteenth still reads as a sweep. */
const TURN_MS = 180;

/** Pointy-top hex vertices in local SVG space (tip at (0, −R)). */
function hexVerts(r: number): { x: number; y: number }[] {
  const out: { x: number; y: number }[] = [];
  for (let i = 0; i < 6; i++) {
    const a = -Math.PI / 2 + (i * Math.PI) / 3;
    out.push({ x: r * Math.cos(a), y: r * Math.sin(a) });
  }
  return out;
}

function tri(a: { x: number; y: number }, b: { x: number; y: number }): string {
  return `M 0 0 L ${a.x.toFixed(2)} ${a.y.toFixed(2)} L ${b.x.toFixed(2)} ${b.y.toFixed(2)} Z`;
}

function diamond(cx: number, cy: number, along: number, across: number): string {
  // Thin diamond along −y (facing tip): tips at ±along on the seam, ±across across it.
  return [
    `M ${cx.toFixed(2)} ${(cy - along).toFixed(2)}`,
    `L ${(cx + across).toFixed(2)} ${cy.toFixed(2)}`,
    `L ${cx.toFixed(2)} ${(cy + along).toFixed(2)}`,
    `L ${(cx - across).toFixed(2)} ${cy.toFixed(2)} Z`,
  ].join(" ");
}

function conePath(r: number, len: number, half: number): string {
  const tip = r * 1.05;
  const end = tip + len;
  const w0 = tip * Math.tan(half);
  const w1 = end * Math.tan(half);
  return [
    `M ${(-w0).toFixed(2)} ${(-tip).toFixed(2)}`,
    `L ${(-w1).toFixed(2)} ${(-end).toFixed(2)}`,
    `L ${w1.toFixed(2)} ${(-end).toFixed(2)}`,
    `L ${w0.toFixed(2)} ${(-tip).toFixed(2)} Z`,
  ].join(" ");
}

/** Stationary Watcher: hex body, slit eye, vision cone. */
export function WatcherMark({
  x,
  y,
  facing = 0,
  selected = false,
  showCone = true,
  alert = false,
  unwind = false,
  still = false,
  testId = "watcher",
}: {
  /** View-space center (+y down). */
  x: number;
  y: number;
  facing?: WatcherFacing;
  selected?: boolean;
  showCone?: boolean;
  /** The ship is inside the cone. Brighter fill, no gameplay effect. */
  alert?: boolean;
  /** Spin back to this heading instead of continuing clockwise. */
  unwind?: boolean;
  /** Snap the turn. Also snaps when the system asks for reduced motion. */
  still?: boolean;
  testId?: string;
}) {
  const spin = useRef(facing * 45);
  const [deg, setDeg] = useState(facing * 45);
  const [systemStill, setSystemStill] = useState(false);
  const snap = still || systemStill;

  useEffect(() => {
    const query = window.matchMedia("(prefers-reduced-motion: reduce)");
    const sync = () => setSystemStill(query.matches);
    sync();
    query.addEventListener("change", sync);
    return () => query.removeEventListener("change", sync);
  }, []);

  useEffect(() => {
    const next = facing * 45;
    const current = ((spin.current % 360) + 360) % 360;
    let delta = (next - current + 360) % 360;
    // A return wider than one eighth-turn would keep turning clockwise
    // through the closed headings. Spin back along the scan instead.
    if (unwind && delta > 45) delta -= 360;
    if (snap || delta === 0) {
      spin.current = next;
      setDeg(next);
      return;
    }
    const from = spin.current;
    const to = from + delta;
    const start = performance.now();
    let raf = 0;
    const tick = (now: number) => {
      const t = Math.min(1, (now - start) / TURN_MS);
      const eased = 1 - (1 - t) ** 3;
      const value = from + (to - from) * eased;
      spin.current = value;
      setDeg(value);
      if (t < 1) raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [facing, snap, unwind]);
  const r = WATCHER_R;
  const verts = hexVerts(r);
  // Two mauve triangles share the tip (vertex 0): (0,1) and (5,0).
  const mauve = [tri(verts[0]!, verts[1]!), tri(verts[5]!, verts[0]!)];
  const beige = [
    tri(verts[1]!, verts[2]!),
    tri(verts[2]!, verts[3]!),
    tri(verts[3]!, verts[4]!),
    tri(verts[4]!, verts[5]!),
  ];
  const gradId = `watcher-cone-${testId}`;
  const coneColor = alert ? "#ffe27a" : CONE;
  // Cartoon eye on the facing seam (~3× the old slit), looking toward the cone.
  const eyeCy = -r * 0.38;
  const scleraAlong = r * 0.58;
  const scleraAcross = r * 0.36;
  const irisR = r * 0.28;
  const pupilR = r * 0.14;
  const glintR = r * 0.08;

  return (
    <g
      transform={`translate(${x.toFixed(2)} ${y.toFixed(2)}) rotate(${deg.toFixed(2)})`}
      pointerEvents="none"
      data-testid={testId}
      data-facing={facing}
      data-alert={alert ? "true" : undefined}
    >
      {showCone && (
        <g>
          <defs>
            <linearGradient
              id={gradId}
              gradientUnits="objectBoundingBox"
              x1="0"
              y1="1"
              x2="0"
              y2="0"
            >
              <stop offset="0" stopColor={coneColor} stopOpacity="1" />
              <stop offset="1" stopColor={coneColor} stopOpacity="0" />
            </linearGradient>
          </defs>
          <path d={conePath(r, WATCHER_CONE_LEN, WATCHER_CONE_HALF)} fill={`url(#${gradId})`} />
        </g>
      )}

      {beige.map((d, i) => (
        <path key={`b${i}`} d={d} fill={BEIGE} stroke={SEAM} strokeWidth={0.45} strokeLinejoin="round" />
      ))}
      {mauve.map((d, i) => (
        <path key={`m${i}`} d={d} fill={MAUVE} stroke={SEAM} strokeWidth={0.45} strokeLinejoin="round" />
      ))}

      {/* Cartoon eye: big almond sclera, round iris/pupil, bright glint */}
      <path
        d={diamond(0, eyeCy, scleraAlong, scleraAcross)}
        fill="#f7f1e6"
        stroke={SEAM}
        strokeWidth={0.7}
        strokeLinejoin="round"
      />
      <circle cx={0} cy={eyeCy - r * 0.06} r={irisR} fill={MAUVE} stroke={SEAM} strokeWidth={0.35} />
      <circle cx={0} cy={eyeCy - r * 0.06} r={pupilR} fill="#121014" />
      <circle
        cx={-r * 0.1}
        cy={eyeCy - r * 0.18}
        r={glintR}
        fill="#fffdf8"
      />
      <circle
        cx={r * 0.08}
        cy={eyeCy + r * 0.02}
        r={glintR * 0.45}
        fill="#fffdf8"
        opacity={0.7}
      />

      {selected && (
        <circle
          cx={0}
          cy={0}
          r={r + 2.2}
          fill="none"
          stroke="#ffe27a"
          strokeWidth={0.8}
          strokeDasharray="2 1.5"
        />
      )}
    </g>
  );
}

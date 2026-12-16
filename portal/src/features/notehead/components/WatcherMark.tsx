/**
 * Watcher sentry mark: a dark mass held in a pale wireframe, a flat eye
 * opening on the facing side, and a vision cone. Drawn in view space (+y
 * down). Facing is an eight-way heading: 0 N … 7 NW. Each step takes the
 * short arc, so a gap in the scan swings back across the open headings
 * instead of the long way into the wall. The eye stays on the facing side.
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

/** Cool slate. The alert still uses the cone's warning yellow. */
const CONE = "#8e98a6";
const CAGE = "#e7e2d8";
const SUBSTANCE = "#141c2c";
const SUBSTANCE_LIT = "#2a3a52";
/** Flat opening. No iris, no pupil. */
const EYE = "#d5d8de";

/** One eighth-turn. Short enough that a sixteenth still reads as a sweep. */
const TURN_MS = 180;

const PHI = (1 + Math.sqrt(5)) / 2;

interface Vec3 {
  x: number;
  y: number;
  z: number;
}

/** Unit icosahedron. Edge length is 2. */
function icoVerts(): Vec3[] {
  const verts: Vec3[] = [];
  for (const s of [-1, 1]) {
    for (const t of [-1, 1]) {
      verts.push({ x: 0, y: s, z: t * PHI });
      verts.push({ x: s, y: t * PHI, z: 0 });
      verts.push({ x: t * PHI, y: 0, z: s });
    }
  }
  return verts;
}

/** Oblique view so the cage reads as a volume, with the mass toward the cone. */
function projectCage(r: number): { x: number; y: number; z: number }[] {
  const yaw = 0.9;
  const pitch = 0.75;
  const roll = 0.4;
  const fit = r * 0.5;
  return icoVerts().map((p) => {
    const x1 = p.x * Math.cos(yaw) + p.z * Math.sin(yaw);
    const z1 = -p.x * Math.sin(yaw) + p.z * Math.cos(yaw);
    const y2 = p.y * Math.cos(pitch) - z1 * Math.sin(pitch);
    const z2 = p.y * Math.sin(pitch) + z1 * Math.cos(pitch);
    const x3 = x1 * Math.cos(roll) - y2 * Math.sin(roll);
    const y3 = x1 * Math.sin(roll) + y2 * Math.cos(roll);
    return { x: x3 * fit, y: -y3 * fit, z: z2 };
  });
}

function cageEdges(r: number): { d: string; z: number }[] {
  const raw = icoVerts();
  const pts = projectCage(r);
  const edges: { d: string; z: number }[] = [];
  for (let i = 0; i < raw.length; i++) {
    for (let j = i + 1; j < raw.length; j++) {
      const a = raw[i]!;
      const b = raw[j]!;
      const dx = a.x - b.x;
      const dy = a.y - b.y;
      const dz = a.z - b.z;
      const dist = dx * dx + dy * dy + dz * dz;
      if (dist > 4.2 || dist < 3.6) continue;
      const p = pts[i]!;
      const q = pts[j]!;
      edges.push({
        d: `M ${p.x.toFixed(2)} ${p.y.toFixed(2)} L ${q.x.toFixed(2)} ${q.y.toFixed(2)}`,
        z: (p.z + q.z) / 2,
      });
    }
  }
  edges.sort((a, b) => a.z - b.z);
  return edges;
}

/** Irregular mass, biased toward the facing side so it fills the cage. */
function substancePath(r: number): string {
  const s = r * 0.76;
  const ring: [number, number][] = [
    [0.04, -1.12],
    [0.62, -0.82],
    [1.0, -0.18],
    [0.74, 0.42],
    [0.16, 0.68],
    [-0.42, 0.52],
    [-0.96, 0.02],
    [-0.58, -0.72],
  ];
  const n = ring.length;
  const at = (i: number) => ring[(i + n) % n]!;
  const start = at(0);
  let d = `M ${(start[0] * s).toFixed(2)} ${(start[1] * s).toFixed(2)}`;
  for (let i = 0; i < n; i++) {
    const a = at(i - 1);
    const b = at(i);
    const c = at(i + 1);
    const e = at(i + 2);
    const c1x = b[0] + (c[0] - a[0]) / 6;
    const c1y = b[1] + (c[1] - a[1]) / 6;
    const c2x = c[0] - (e[0] - b[0]) / 6;
    const c2y = c[1] - (e[1] - b[1]) / 6;
    d += ` C ${(c1x * s).toFixed(2)} ${(c1y * s).toFixed(2)} ${(c2x * s).toFixed(2)} ${(c2y * s).toFixed(2)} ${(c[0] * s).toFixed(2)} ${(c[1] * s).toFixed(2)}`;
  }
  return `${d} Z`;
}

/** Flat polygonal opening on the facing side. */
function eyePath(r: number): string {
  const cy = -r * 0.22;
  const er = r * 0.24;
  const pts: string[] = [];
  for (let i = 0; i < 6; i++) {
    const a = -Math.PI / 2 + (i * Math.PI) / 3;
    pts.push(`${(Math.cos(a) * er * 0.92).toFixed(2)} ${(cy + Math.sin(a) * er).toFixed(2)}`);
  }
  return `M ${pts.join(" L ")} Z`;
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

/** Watcher: substance in a wireframe, flat eye opening, vision cone. */
export function WatcherMark({
  x,
  y,
  facing = 0,
  selected = false,
  showCone = true,
  alert = false,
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
    // Wider than a half turn is the long way, through headings left out of
    // the scan. Spin back the short way.
    if (delta > 180) delta -= 360;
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
  }, [facing, snap]);
  const r = WATCHER_R;
  const edges = cageEdges(r);
  const split = edges.findIndex((edge) => edge.z >= 0);
  const back = split === -1 ? edges : edges.slice(0, split);
  const front = split === -1 ? [] : edges.slice(split);
  const gradId = `watcher-cone-${testId}`;
  const massId = `watcher-mass-${testId}`;
  const coneColor = alert ? "#ffe27a" : CONE;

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

      {back.map((edge, i) => (
        <path
          key={`back${i}`}
          d={edge.d}
          fill="none"
          stroke={CAGE}
          strokeWidth={0.38}
          strokeLinejoin="round"
          opacity={0.4}
        />
      ))}

      <defs>
        <radialGradient id={massId} cx="42%" cy="38%" r="68%">
          <stop offset="0" stopColor={SUBSTANCE_LIT} />
          <stop offset="1" stopColor={SUBSTANCE} />
        </radialGradient>
      </defs>
      <path d={substancePath(r)} fill={`url(#${massId})`} />

      {front.map((edge, i) => (
        <path
          key={`front${i}`}
          d={edge.d}
          fill="none"
          stroke={CAGE}
          strokeWidth={0.48}
          strokeLinejoin="round"
          strokeLinecap="round"
        />
      ))}
      <path d={eyePath(r)} fill={EYE} />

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

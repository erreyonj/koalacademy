import { CHART_FADE_LENGTH, toSvg, type RegionId } from "../modules/sim";

/** Opacity steps along the fade; more steps = smoother fade. */
const FADE_STEPS = 12;
const PEAK_OPACITY = 0.82;

/** Fraction of the fade length past the apex (0 at the apex, 1 gone) → opacity. */
function fadeAt(u: number): number {
  return PEAK_OPACITY * Math.max(0, 1 - u);
}

export function Trajectory({
  points,
  apex,
  regionId = "launch",
}: {
  points: readonly { x: number; y: number }[];
  apex: { x: number; y: number } | null;
  regionId?: RegionId;
}) {
  if (!points || points.length < 2) return null;

  // Cumulative path length (logical units) per point.
  const lengths: number[] = [0];
  for (let i = 1; i < points.length; i++) {
    const a = points[i - 1]!;
    const b = points[i]!;
    lengths.push(lengths[i - 1]! + Math.hypot(b.x - a.x, b.y - a.y));
  }
  const total = lengths[lengths.length - 1]!;

  // Path length at the apex: everything up to it is full strength, the fade
  // only starts after it.
  let apexLength = 0;
  if (apex) {
    let best = Infinity;
    for (let i = 0; i < points.length; i++) {
      const dist = Math.hypot(points[i]!.x - apex.x, points[i]!.y - apex.y);
      if (dist < best) {
        best = dist;
        apexLength = lengths[i]!;
      }
    }
  }
  // Ended early (landed / left the frame) rather than fading out completely.
  const fadedOut = total - apexLength >= CHART_FADE_LENGTH * 0.98;

  const svgPoints = points.map((point) => toSvg(point.x, point.y, regionId));
  const end = svgPoints[svgPoints.length - 1]!;

  // Step -1 = up to the apex (full strength); 0.. = fade steps after it.
  const stepFor = (length: number): number => {
    if (length <= apexLength) return -1;
    const u = (length - apexLength) / CHART_FADE_LENGTH;
    return Math.min(FADE_STEPS - 1, Math.floor(Math.min(1, u) * FADE_STEPS));
  };
  const opacityFor = (step: number): number =>
    step < 0 ? PEAK_OPACITY : fadeAt((step + 0.5) / FADE_STEPS);

  const buckets: { d: string; opacity: number }[] = [];
  let bucket: number | null = null;
  let d = "";
  for (let i = 0; i < svgPoints.length - 1; i++) {
    const step = stepFor((lengths[i]! + lengths[i + 1]!) / 2);
    const from = svgPoints[i]!;
    const to = svgPoints[i + 1]!;
    if (step !== bucket) {
      if (d && bucket !== null) {
        buckets.push({ d, opacity: opacityFor(bucket) });
      }
      bucket = step;
      d = `M ${from.x.toFixed(1)} ${from.y.toFixed(1)}`;
    }
    d += ` L ${to.x.toFixed(1)} ${to.y.toFixed(1)}`;
  }
  if (d && bucket !== null) buckets.push({ d, opacity: opacityFor(bucket) });

  const peak = apex ? toSvg(apex.x, apex.y, regionId) : null;

  return (
    <g data-testid="shot-chart" pointerEvents="none">
      {buckets.map((entry, index) => (
        <path
          key={index}
          className="notehead-chart"
          d={entry.d}
          opacity={entry.opacity}
          strokeLinecap="butt"
        />
      ))}
      {peak && (
        <circle
          className="notehead-chart-apex"
          cx={peak.x}
          cy={peak.y}
          r={3.2}
          opacity={PEAK_OPACITY}
          data-testid="shot-chart-apex"
        />
      )}
      {!fadedOut && (
        <circle
          className="notehead-chart-end"
          cx={end.x}
          cy={end.y}
          r={2.4}
          opacity={0.55}
        />
      )}
    </g>
  );
}

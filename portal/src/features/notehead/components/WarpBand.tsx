import { glowColor, type ShipGlow } from "../modules/momentum";
import { SHIP_R, svgViewFor, toSvg, type RegionId } from "../modules/sim";

/** Same seat the ship uses, so the arc shares the hull's center. */
function seatFor(regionId: RegionId): number {
  const view = svgViewFor(regionId);
  return view.h - toSvg(0, SHIP_R, regionId).y;
}

const WHITE = [255, 255, 255] as const;
const SHADE = [22, 30, 44] as const;
const TRACE_S = "1.5s";
/** Resting hull rim, in units of `ry / 6`, matching Ship. */
const RIM_UNITS = 1.5;
/** Dark plate that sits outside the rim stroke (`notehead-ship-edge`). */
const PLATE = 0.7;
/** Clear space between that plate and the traveling stroke. */
const GAP = 1.15;

function reducedMotion(): boolean {
  return (
    typeof window !== "undefined" &&
    window.matchMedia("(prefers-reduced-motion: reduce)").matches
  );
}

/**
 * Mid-flight Frequency Band. A thin arc travels a capsule just outside the
 * ship's border, growing and shrinking like a loader. The stroke uses the
 * same rim gradient as the hull.
 */
export function WarpBand({
  cx,
  cy,
  rx,
  ry,
  regionId,
  glow,
  testId,
}: {
  cx: number;
  cy: number;
  rx: number;
  ry: number;
  regionId: RegionId;
  glow: ShipGlow;
  testId: string;
}) {
  const seat = seatFor(regionId);
  const unit = ry / 6;
  const rim = RIM_UNITS * unit;
  const stroke = rim * 0.85;
  const offset = rim / 2 + PLATE + GAP + stroke / 2;
  const ax = rx + offset;
  const ay = ry + offset;
  const dx = Math.cos(glow.angle);
  const dy = Math.sin(glow.angle);
  const reach = Math.abs(dx) * (ax - ay) + ay;
  const still = reducedMotion();
  const rimId = `nh-warp-rim-${testId}`;
  return (
    <g
      transform={`translate(${cx.toFixed(2)} ${(cy + seat - ry).toFixed(2)})`}
      pointerEvents="none"
      data-testid={testId}
      aria-label="Frequency Band"
    >
      <defs>
        <linearGradient
          id={rimId}
          gradientUnits="userSpaceOnUse"
          x1={-dx * reach}
          y1={-dy * reach}
          x2={dx * reach}
          y2={dy * reach}
        >
          <stop offset="0" stopColor={glowColor(glow, SHADE, 0.9)} />
          <stop offset="0.45" stopColor={glowColor(glow, SHADE, 0.5)} />
          <stop offset="0.8" stopColor={glowColor(glow)} />
          <stop offset="1" stopColor={glowColor(glow, WHITE, 0.35)} />
        </linearGradient>
      </defs>
      <rect
        x={-ax}
        y={-ay}
        width={ax * 2}
        height={ay * 2}
        rx={ay}
        fill="none"
        stroke={`url(#${rimId})`}
        strokeWidth={stroke}
        strokeLinecap="round"
        strokeLinejoin="round"
        pathLength={100}
        strokeDasharray={still ? "35 65" : "2 98"}
        strokeDashoffset={0}
      >
        {still ? null : (
          <>
            <animate
              attributeName="stroke-dasharray"
              values="2 98; 72 28; 2 98"
              keyTimes="0; 0.5; 1"
              dur={TRACE_S}
              repeatCount="indefinite"
              calcMode="spline"
              keySplines="0.45 0 0.55 1; 0.45 0 0.55 1"
            />
            <animate
              attributeName="stroke-dashoffset"
              values="0; -40; -100"
              keyTimes="0; 0.5; 1"
              dur={TRACE_S}
              repeatCount="indefinite"
              calcMode="spline"
              keySplines="0.45 0 0.55 1; 0.45 0 0.55 1"
            />
          </>
        )}
      </rect>
    </g>
  );
}

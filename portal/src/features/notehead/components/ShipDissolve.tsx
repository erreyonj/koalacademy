import type { CSSProperties } from "react";
import {
  SHIP_R,
  svgViewFor,
  toSvg,
  type RegionId,
} from "../modules/sim";

/** Match Ship seating so the grains leave the drawn hull. */
function seatFor(regionId: RegionId): number {
  const view = svgViewFor(regionId);
  return view.h - toSvg(0, SHIP_R, regionId).y;
}

function unit(index: number): number {
  let s = (index + 1) * 0x9e3779b9;
  s ^= s << 13;
  s ^= s >>> 17;
  s ^= s << 5;
  return (s >>> 0) / 4294967296;
}

/**
 * White stipple born inside the notehead. Each grain holds, then drifts
 * outward and thins — the hull coming apart into the void's grain, not a
 * shard burst.
 */
const GRAINS = Array.from({ length: 40 }, (_, index) => {
  const angle = unit(index) * Math.PI * 2;
  const radius = Math.sqrt(unit(index + 40));
  const along = Math.cos(angle) * radius;
  const across = Math.sin(angle) * radius;
  return {
    along,
    across,
    drift: 0.45 + unit(index + 80) * 1.15,
    size: 0.11 + unit(index + 120) * 0.22,
    delay: unit(index + 160) * 0.14,
  };
});

/**
 * Void hit: the notehead bleaches white and unravels into stipple. Hull
 * breach keeps {@link ShipBreach}. CSS drives the motion so reduced-motion
 * can collapse to a fade.
 */
export function ShipDissolve({
  cx,
  cy,
  rx,
  ry,
  regionId = "launch",
  testId = "ship-dissolve",
}: {
  cx: number;
  cy: number;
  rx: number;
  ry: number;
  regionId?: RegionId;
  testId?: string;
}) {
  const seat = seatFor(regionId);
  const reach = Math.max(rx, ry) * 2.1;

  return (
    <g
      className="notehead-ship-dissolve"
      transform={`translate(${cx.toFixed(2)} ${(cy + seat - ry).toFixed(2)})`}
      pointerEvents="none"
      data-testid={testId}
    >
      <ellipse className="notehead-ship-dissolve-bloom" rx={rx * 1.7} ry={ry * 1.7} />
      <rect
        className="notehead-ship-dissolve-hull"
        x={-rx}
        y={-ry}
        width={rx * 2}
        height={ry * 2}
        rx={ry}
      />
      {GRAINS.map((grain, index) => {
        const fromX = grain.along * rx * 0.92;
        const fromY = grain.across * ry * 0.92;
        const toX = grain.along * reach * grain.drift;
        const toY = grain.across * reach * grain.drift;
        const r = ry * grain.size;
        return (
          <circle
            key={index}
            className="notehead-ship-dissolve-grain"
            r={r}
            style={
              {
                "--nh-dissolve-from-x": `${fromX.toFixed(2)}px`,
                "--nh-dissolve-from-y": `${fromY.toFixed(2)}px`,
                "--nh-dissolve-to-x": `${toX.toFixed(2)}px`,
                "--nh-dissolve-to-y": `${toY.toFixed(2)}px`,
                "--nh-dissolve-delay": `${grain.delay.toFixed(3)}s`,
              } as CSSProperties
            }
          />
        );
      })}
    </g>
  );
}

/**
 * Watcher shots. A flying mark is a small rectangle along the eye. A miss
 * breaks into a short stipple. A hit is drawn on the ship: grains pull into
 * the hull.
 */

import type { CSSProperties } from "react";
import {
  SHIP_R,
  svgViewFor,
  toSvg,
  type RegionId,
} from "../modules/sim";
import type { WatcherShot } from "../modules/watchers";

/** Drift offsets in view units. Forward is −y, matching facing 0. */
const END_GRAINS = [
  { x: 0, y: -2.4 },
  { x: 0.9, y: -1.5 },
  { x: -0.8, y: -1.6 },
  { x: 1.2, y: -0.3 },
  { x: -1.1, y: -0.2 },
  { x: 0.4, y: 0.7 },
  { x: -0.5, y: 0.8 },
] as const;

/** Start offsets for grains that fall into the hull. */
const ABSORB_GRAINS = [
  { x: 4.2, y: -1.1 },
  { x: -3.6, y: -2.2 },
  { x: 2.2, y: 2.6 },
  { x: -2.4, y: 3.1 },
  { x: 0.2, y: -4.2 },
  { x: 3.2, y: 1.4 },
] as const;

function seatFor(regionId: RegionId): number {
  const view = svgViewFor(regionId);
  return view.h - toSvg(0, SHIP_R, regionId).y;
}

function FlightMark({ shot, regionId }: { shot: WatcherShot; regionId: RegionId }) {
  const at = toSvg(shot.x, shot.y, regionId);
  const rot = shot.facing * 45;
  if (shot.phase === "fly") {
    return (
      <g
        transform={`translate(${at.x.toFixed(2)} ${at.y.toFixed(2)}) rotate(${rot})`}
        data-testid={`watcher-shot-${shot.id}`}
        data-phase="fly"
      >
        <rect className="notehead-watcher-shot" x={-0.55} y={-2.05} width={1.1} height={2.7} />
      </g>
    );
  }
  if (shot.phase !== "dissolve") return null;
  return (
    <g
      transform={`translate(${at.x.toFixed(2)} ${at.y.toFixed(2)}) rotate(${rot})`}
      data-testid={`watcher-shot-${shot.id}`}
      data-phase="dissolve"
    >
      {END_GRAINS.map((grain, index) => (
        <circle
          key={index}
          className="notehead-watcher-shot-grain"
          r={0.28}
          style={
            {
              "--nh-shot-x": `${grain.x.toFixed(2)}px`,
              "--nh-shot-y": `${grain.y.toFixed(2)}px`,
            } as CSSProperties
          }
        />
      ))}
    </g>
  );
}

/** Rectangles and miss-stipple. Drawn with the watchers, under the ship. */
export function WatcherFlightShots({
  shots,
  regionId,
}: {
  shots: readonly WatcherShot[];
  regionId: RegionId;
}) {
  return (
    <>
      {shots.map((shot) => (
        <FlightMark key={shot.id} shot={shot} regionId={regionId} />
      ))}
    </>
  );
}

/**
 * Hull absorption. `cx`/`cy` are the same view point passed to the ship,
 * before the seat offset, so the grains land on the drawn hull.
 */
export function WatcherAbsorbShots({
  shots,
  cx,
  cy,
  regionId,
  rx,
  ry,
}: {
  shots: readonly WatcherShot[];
  cx: number;
  cy: number;
  regionId: RegionId;
  rx: number;
  ry: number;
}) {
  const absorbing = shots.filter((shot) => shot.phase === "absorb");
  if (absorbing.length === 0) return null;
  const seat = seatFor(regionId);
  return (
    <g
      transform={`translate(${cx.toFixed(2)} ${(cy + seat - ry).toFixed(2)})`}
      pointerEvents="none"
    >
      {absorbing.map((shot) => (
        <g key={shot.id} data-testid={`watcher-absorb-${shot.id}`}>
          {ABSORB_GRAINS.map((grain, index) => (
            <circle
              key={index}
              className="notehead-watcher-absorb-grain"
              r={Math.min(rx, ry) * 0.08}
              style={
                {
                  "--nh-shot-x": `${(grain.x * (rx / 8)).toFixed(2)}px`,
                  "--nh-shot-y": `${(grain.y * (ry / 6)).toFixed(2)}px`,
                } as CSSProperties
              }
            />
          ))}
        </g>
      ))}
    </g>
  );
}

import {
  SHIP_R,
  svgViewFor,
  toSvg,
  type RegionId,
} from "../modules/sim";

/**
 * One-shot success aura on the hull: a soft bloom, three expanding rings,
 * and a short white rim sweep. The seat offset matches the ship capsule.
 */
export function TonalAura({
  cx,
  cy,
  rx,
  ry,
  regionId,
  testId = "tonal-aura",
}: {
  cx: number;
  cy: number;
  rx: number;
  ry: number;
  regionId: RegionId;
  testId?: string;
}) {
  const view = svgViewFor(regionId);
  const seat = view.h - toSvg(0, SHIP_R, regionId).y;
  const y = cy + seat - ry;
  return (
    <g
      data-testid={testId}
      transform={`translate(${cx.toFixed(2)} ${y.toFixed(2)})`}
      pointerEvents="none"
    >
      <defs>
        <radialGradient id="nh-aura-bloom" cx="50%" cy="50%" r="50%">
          <stop offset="0%" stopColor="var(--nh-band)" stopOpacity="0.55" />
          <stop offset="100%" stopColor="var(--nh-band)" stopOpacity="0" />
        </radialGradient>
      </defs>
      <g className="notehead-aura-bloom">
        <ellipse rx={rx * 2.4} ry={ry * 2.6} fill="url(#nh-aura-bloom)" />
      </g>
      {([0, 1, 2] as const).map((index) => (
        <g key={index} className="notehead-aura-ring" data-i={index}>
          <ellipse rx={rx} ry={ry} />
        </g>
      ))}
      <g className="notehead-aura-shimmer">
        <ellipse rx={rx * 1.06} ry={ry * 1.08} />
      </g>
    </g>
  );
}

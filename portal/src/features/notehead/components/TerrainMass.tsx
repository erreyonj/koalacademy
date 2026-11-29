import { memo } from "react";
import { flashPatternOf } from "../modules/terrain-pattern";
import { resolveTerrainStyleId } from "../modules/terrain-styles";
import type { Mass, Point } from "../modules/terrain";

function stroke(points: readonly Point[]): string {
  return points
    .map(
      (point, index) =>
        `${index === 0 ? "M" : "L"} ${point.x.toFixed(1)} ${point.y.toFixed(1)}`,
    )
    .join(" ");
}

function ring(points: readonly Point[]): string {
  return `${stroke(points)} Z`;
}

/**
 * One rock in a terrain style. `scope` keeps the clip id unique when the same
 * mass is drawn in more than one place (game, editor, playtest, swatch).
 * Memoized: a mass and a style id are all it reads.
 */
export const TerrainMass = memo(function TerrainMass({
  mass,
  style,
  scope,
  testId,
}: {
  mass: Mass;
  style?: string;
  scope: string;
  testId?: string;
}) {
  const look = resolveTerrainStyleId(style);
  const outline = ring(mass.outline);
  const ticks = mass.ticks.length > 0 ? mass.ticks.map(stroke).join(" ") : "";

  if (look === "flash") {
    const { cracks, wedges } = flashPatternOf(mass);
    const clipId = `nh-rock-clip-${scope}-${mass.id}`;
    return (
      <g data-testid={testId ?? mass.id} data-terrain-style="flash">
        <clipPath id={clipId}>
          <path d={outline} />
        </clipPath>
        <path className="notehead-terrain" d={outline} />
        <g clipPath={`url(#${clipId})`}>
          <path className="notehead-terrain-crack" d={cracks.map(stroke).join(" ")} />
          <path className="notehead-terrain-wedge" d={wedges.map(ring).join(" ")} />
          {ticks && <path className="notehead-terrain-tick" d={ticks} />}
        </g>
        <path className="notehead-terrain-rim" d={outline} />
      </g>
    );
  }

  return (
    <g data-testid={testId ?? mass.id}>
      <path className="notehead-terrain" d={outline} />
      {ticks && <path className="notehead-terrain-tick" d={ticks} />}
    </g>
  );
});

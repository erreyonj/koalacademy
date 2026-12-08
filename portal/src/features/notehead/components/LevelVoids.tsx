import { ledgesFor, ledgeEnds, svgViewFor, toSvg, type RegionId } from "../modules/sim";
import { VoidRibbon } from "./VoidRibbon";

/**
 * Void ribbons for a region, drawn in the backdrop before the rock so the
 * dissolve sits under the terrain. The live layer keeps bands and the ship.
 */
export function LevelVoids({ regionId }: { regionId: RegionId }) {
  const frame = svgViewFor(regionId);
  const voids = ledgesFor(regionId).filter((ledge) => ledge.kind === "void");
  if (voids.length === 0) return null;
  return (
    <g className="notehead-voids" pointerEvents="none">
      {voids.map((ledge) => {
        const [p0, p1] = ledgeEnds(ledge);
        const a = toSvg(p0.x, p0.y, regionId);
        const b = toSvg(p1.x, p1.y, regionId);
        return (
          <VoidRibbon
            key={ledge.id}
            x1={a.x}
            y1={a.y}
            x2={b.x}
            y2={b.y}
            inwardX={frame.w / 2}
            inwardY={frame.h / 2}
            testId={`void-${ledge.id}`}
          />
        );
      })}
    </g>
  );
}

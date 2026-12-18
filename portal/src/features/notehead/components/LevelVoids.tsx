import { skyTheme } from "../modules/sky-bgs";
import { regionData } from "../modules/regions";
import { ledgesFor, ledgeEnds, svgViewFor, toSvg, voidInwardPoint, type RegionId } from "../modules/sim";
import { VoidRibbon } from "./VoidRibbon";

/**
 * Void ribbons for a region, drawn in the backdrop before the rock so the
 * dissolve sits under the terrain. The live layer keeps bands and the ship.
 */
export function LevelVoids({ regionId }: { regionId: RegionId }) {
  const frame = svgViewFor(regionId);
  const invert = skyTheme(regionData(regionId)?.sky).invert === true;
  const voids = ledgesFor(regionId).filter((ledge) => ledge.kind === "void");
  if (voids.length === 0) return null;
  return (
    <g className="notehead-voids" pointerEvents="none">
      {voids.map((ledge) => {
        const [p0, p1] = ledgeEnds(ledge);
        const a = toSvg(p0.x, p0.y, regionId);
        const b = toSvg(p1.x, p1.y, regionId);
        const aim = voidInwardPoint(
          (a.x + b.x) / 2,
          (a.y + b.y) / 2,
          ledge.flow,
          (x, y) => toSvg(x, y, regionId),
          frame.w / 2,
          frame.h / 2,
        );
        return (
          <VoidRibbon
            key={ledge.id}
            x1={a.x}
            y1={a.y}
            x2={b.x}
            y2={b.y}
            inwardX={aim.x}
            inwardY={aim.y}
            pointOut={ledge.flow !== undefined}
            invert={invert}
            testId={`void-${ledge.id}`}
          />
        );
      })}
    </g>
  );
}

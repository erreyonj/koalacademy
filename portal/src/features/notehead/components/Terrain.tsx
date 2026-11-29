import { memo } from "react";
import type { RegionId } from "../modules/sim";
import { regionData } from "../modules/regions";
import { massesFor } from "../modules/terrain";
import { TerrainMass } from "./TerrainMass";

/** Every rock in a region, back to front, in the region's terrain style. */
export const Terrain = memo(function Terrain({
  regionId,
}: {
  regionId: RegionId;
}) {
  const style = regionData(regionId)?.terrainStyle;
  return (
    <g className="notehead-masses" pointerEvents="none">
      {massesFor(regionId).map((mass) => (
        <TerrainMass key={mass.id} mass={mass} style={style} scope={regionId} />
      ))}
    </g>
  );
});

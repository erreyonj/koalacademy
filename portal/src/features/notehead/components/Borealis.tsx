import borealisArt from "../assets/art/notehead-borealis-collectible-main.png";
import { BOREALIS_VIEW_SIZE } from "../modules/borealis";
import { toSvg, type PitchName, type RegionId } from "../modules/sim";

/** Soft PNG orb at a logical-world Borealis point. */
export function BorealisMark({
  x,
  y,
  pitch,
  collected,
  regionId = "launch",
  testId = "borealis",
  cue = false,
  scale = 1,
}: {
  x: number;
  y: number;
  pitch: PitchName;
  collected: boolean;
  regionId?: RegionId;
  testId?: string;
  /** The order lesson is pointing at this orb. */
  cue?: boolean;
  /** 1 in flight. The level map passes 2 so the orb stays readable. */
  scale?: number;
}) {
  if (collected) return null;
  const center = toSvg(x, y, regionId);
  const size = BOREALIS_VIEW_SIZE * scale;
  return (
    <image
      className={cue ? "notehead-borealis is-order-cue" : "notehead-borealis"}
      href={borealisArt.src}
      x={center.x - size / 2}
      y={center.y - size / 2}
      width={size}
      height={size}
      preserveAspectRatio="xMidYMid meet"
      data-testid={testId}
      data-pitch={pitch}
    />
  );
}

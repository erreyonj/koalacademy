import { memo, type CSSProperties, type ReactNode } from "react";
import {
  WIDE_SCALE,
  isLandscapeRegion,
  isWideRegion,
  landscapeCameraFrame,
  svgViewFor,
  type RegionId,
} from "../modules/sim";
import type { GesturePhase } from "../modules/view";
import { regionData } from "../modules/regions";
import { Sky } from "./Sky";
import { VideoSky } from "./VideoSky";
import { Terrain } from "./Terrain";
import { LevelVoids } from "./LevelVoids";

/**
 * Static backdrop SVG (sky + rock) isolated on its own layer so per-frame
 * ship, band, and trajectory mutations never re-rasterize the background.
 */
const SceneBackdrop = memo(function SceneBackdrop({
  regionId,
}: {
  regionId: RegionId;
}) {
  const content = svgViewFor(regionId);
  const camera = isLandscapeRegion(regionId) ? landscapeCameraFrame(content) : null;
  const W = camera?.view.w ?? content.w;
  const H = camera?.view.h ?? content.h;
  return (
    <>
      <VideoSky
        layer
        skyId={regionData(regionId)?.sky}
        portrait={!isLandscapeRegion(regionId)}
        width={W}
        height={H}
      />
      <svg
        className="notehead-backdrop-svg"
        viewBox={`0 0 ${W} ${H}`}
        preserveAspectRatio="xMidYMid meet"
        aria-hidden="true"
      >
        <defs>
          <clipPath id={`nh-bg-frame-${regionId}`}>
            <rect width={W} height={H} rx={7} />
          </clipPath>
        </defs>
        <g clipPath={`url(#nh-bg-frame-${regionId})`}>
          <Sky regionId={regionId} />
          {camera ? (
            <g transform={`translate(${camera.ox} ${camera.oy})`}>
              <LevelVoids regionId={regionId} />
              <Terrain regionId={regionId} />
            </g>
          ) : (
            <>
              <LevelVoids regionId={regionId} />
              <Terrain regionId={regionId} />
            </>
          )}
        </g>
      </svg>
    </>
  );
});

/**
 * The frame every region shares: static sky + rock backdrop behind the live
 * foreground SVG. Art is clipped to that region's view box (portrait or landscape).
 */
export function SceneFrame({
  regionId,
  label,
  testId,
  phase,
  children,
}: {
  regionId: RegionId;
  label: string;
  testId: string;
  phase: GesturePhase;
  children: ReactNode;
}) {
  const content = svgViewFor(regionId);
  const landscape = isLandscapeRegion(regionId);
  const wide = isWideRegion(regionId);
  const camera = landscape ? landscapeCameraFrame(content) : null;
  const W = camera?.view.w ?? content.w;
  const H = camera?.view.h ?? content.h;
  const stack = (
    <div className="notehead-frame-stack">
      <SceneBackdrop regionId={regionId} />
      <svg
        className="notehead-live-svg"
        viewBox={`0 0 ${W} ${H}`}
        // Meet keeps the full art frame visible (no crop/zoom from slice).
        preserveAspectRatio="xMidYMid meet"
        role="img"
        aria-label={label}
        data-testid={testId}
        data-phase={phase}
        data-view={wide ? "wide" : landscape ? "landscape" : "portrait"}
      >
        <defs>
          <clipPath id={`nh-frame-${regionId}`}>
            <rect width={W} height={H} rx={7} />
          </clipPath>
        </defs>
        <g clipPath={`url(#nh-frame-${regionId})`}>
          {camera ? (
            <g transform={`translate(${camera.ox} ${camera.oy})`}>{children}</g>
          ) : (
            children
          )}
        </g>
      </svg>
    </div>
  );
  if (!wide) return stack;
  // A wide level: the stack is the whole world, WIDE_SCALE times the frame in each
  // direction. The viewfinder shows one frame of it. The view sets the world's
  // transform every paint (see SvgNoteheadView), so the camera never re-renders React.
  return (
    <div className="notehead-viewfinder" data-testid="level-viewfinder">
      <div
        className="notehead-world"
        data-testid="level-world"
        style={{ "--nh-world-k": WIDE_SCALE } as CSSProperties}
      >
        {stack}
      </div>
    </div>
  );
}

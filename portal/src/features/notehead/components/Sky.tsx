"use client";

import { memo, type ReactNode } from "react";
import { useSettings } from "../hooks/useSettings";
import { seeded } from "../modules/rand";
import { regionData } from "../modules/regions";
import {
  LANDSCAPE_VIEW,
  isLandscapeRegion,
  isWideRegion,
  landscapeCameraFrame,
  svgViewFor,
  type RegionId,
  type SvgViewSize,
} from "../modules/sim";

/** The sky of the bare "launch" pseudo-region; route levels seed theirs from the level id. */
const LAUNCH_SEED = 0x11;

/** How far each layer rides with the camera. 0 stays glued to the window, 1 locks to the rock. */
const FAR = 0.16;
const MID = 0.42;
const NEAR = 0.74;

function seedFor(regionId: RegionId): number {
  return regionData(regionId)?.skySeed ?? LAUNCH_SEED;
}

const TINTS = ["#ffffff", "#d6e6ff", "#a9c9f5"] as const;
const TONES = ["cloud", "wash", "band"] as const;

interface Star {
  x: number;
  y: number;
  r: number;
  tint: string;
  alpha: number;
  /** Twinkle phase, seconds. Only the near glints use it. */
  delay: number;
}

interface Nebula {
  x: number;
  y: number;
  rx: number;
  ry: number;
  turn: number;
  alpha: number;
  tone: (typeof TONES)[number];
}

interface SkyField {
  nebulas: Nebula[];
  stars: Star[];
  nearStars: Star[];
  glints: Star[];
  w: number;
  h: number;
}

function frameFor(regionId: RegionId): SvgViewSize {
  return isLandscapeRegion(regionId)
    ? landscapeCameraFrame(svgViewFor(regionId)).view
    : svgViewFor(regionId);
}

function buildSky(regionId: RegionId): SkyField {
  const { w: W, h: H } = frameFor(regionId);
  // Wide worlds pan, so each lagging layer needs field past the rock or the window runs off it.
  const pad = isWideRegion(regionId) ? 0.5 : 0;
  const padX = W * pad;
  const padY = H * pad;
  const spanX = W + padX * 2;
  const spanY = H + padY * 2;
  const k = Math.max(1, Math.round(W / LANDSCAPE_VIEW.w));
  const area = (spanX / W) * (spanY / H);
  const rand = seeded(seedFor(regionId));

  const nebulas: Nebula[] = [];
  for (let index = 0; index < 6; index++) {
    nebulas.push({
      x: -padX + rand() * spanX,
      y: -padY + rand() * spanY,
      rx: (70 + rand() * 110) * k,
      ry: (36 + rand() * 64) * k,
      turn: rand() * 180,
      alpha: 0.45 + rand() * 0.4,
      tone: TONES[index % TONES.length]!,
    });
  }

  const stars: Star[] = [];
  const nearStars: Star[] = [];
  for (let index = 0; index < Math.round(130 * k * k * area); index++) {
    const size = rand();
    const star: Star = {
      x: -padX + rand() * spanX,
      y: -padY + rand() * spanY,
      r: 0.2 + size * size * size * 0.75,
      tint: TINTS[Math.floor(rand() * TINTS.length)] ?? TINTS[0],
      alpha: 0.35 + rand() * 0.65,
      delay: rand() * 5.6,
    };
    if (size > 0.82) nearStars.push(star);
    else stars.push(star);
  }

  const glints: Star[] = [];
  for (let index = 0; index < Math.round(7 * k * k * area); index++) {
    glints.push({
      x: -padX + rand() * spanX,
      y: -padY + rand() * spanY,
      r: 1.6 + rand() * 1.5,
      tint: TINTS[index % TINTS.length] ?? TINTS[0],
      alpha: 0.7 + rand() * 0.3,
      delay: rand() * 5.6,
    });
  }

  return { nebulas, stars, nearStars, glints, w: W, h: H };
}

const fields = new Map<RegionId, SkyField>();

function skyFor(regionId: RegionId): SkyField {
  let field = fields.get(regionId);
  if (!field) {
    field = buildSky(regionId);
    fields.set(regionId, field);
  }
  return field;
}

/** Four-point star, pinched at the waist. */
function glintPath(r: number): string {
  const w = r * 0.22;
  return `M 0 ${-r} L ${w} ${-w} L ${r} 0 L ${w} ${w} L 0 ${r} L ${-w} ${w} L ${-r} 0 L ${-w} ${-w} Z`;
}

function Depth({ depth, children }: { depth: number; children: ReactNode }) {
  return (
    <g className="notehead-sky-depth" data-depth={depth}>
      {children}
    </g>
  );
}

/**
 * The sky. Depth layers lag the camera (see SvgNoteheadView), so a wide world
 * pans the rock farther than the stars. No video and no stretched plates.
 */
export const Sky = memo(function Sky({ regionId }: { regionId: RegionId }) {
  const settings = useSettings();
  const field = skyFor(regionId);
  const { w: W, h: H } = field;
  if (!settings.videoSky) return null;
  return (
    <g
      className="notehead-sky"
      data-still={settings.reduceMotion ? "on" : "off"}
      pointerEvents="none"
    >
      <defs>
        <linearGradient id={`nh-sky-void-${regionId}`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" className="notehead-sky-top" />
          <stop offset="1" className="notehead-sky-bottom" />
        </linearGradient>
        <radialGradient id={`nh-sky-cloud-${regionId}`}>
          <stop offset="0" className="notehead-sky-cloud" stopOpacity="0.7" />
          <stop offset="0.62" className="notehead-sky-cloud" stopOpacity="0.28" />
          <stop offset="1" stopColor="transparent" stopOpacity="0" />
        </radialGradient>
        <radialGradient id={`nh-sky-wash-${regionId}`}>
          <stop offset="0" className="notehead-sky-wash" stopOpacity="0.55" />
          <stop offset="0.58" className="notehead-sky-wash" stopOpacity="0.22" />
          <stop offset="1" stopColor="transparent" stopOpacity="0" />
        </radialGradient>
        <radialGradient id={`nh-sky-band-${regionId}`}>
          <stop offset="0" className="notehead-sky-band" stopOpacity="0.5" />
          <stop offset="0.62" className="notehead-sky-band" stopOpacity="0.18" />
          <stop offset="1" stopColor="transparent" stopOpacity="0" />
        </radialGradient>
      </defs>
      <rect width={W} height={H} fill={`url(#nh-sky-void-${regionId})`} />
      <Depth depth={FAR}>
        {field.nebulas.map((blob, index) => (
          <ellipse
            key={index}
            cx={blob.x}
            cy={blob.y}
            rx={blob.rx}
            ry={blob.ry}
            opacity={blob.alpha}
            fill={`url(#nh-sky-${blob.tone}-${regionId})`}
            transform={`rotate(${blob.turn.toFixed(1)} ${blob.x.toFixed(1)} ${blob.y.toFixed(1)})`}
          />
        ))}
      </Depth>
      <Depth depth={MID}>
        {field.stars.map((star, index) => (
          <circle
            key={index}
            cx={star.x}
            cy={star.y}
            r={star.r}
            fill={star.tint}
            opacity={star.alpha}
          />
        ))}
      </Depth>
      <Depth depth={NEAR}>
        {field.nearStars.map((star, index) => (
          <circle
            key={index}
            cx={star.x}
            cy={star.y}
            r={star.r * 1.8}
            fill={star.tint}
            opacity={star.alpha}
          />
        ))}
        {field.glints.map((star, index) => (
          <path
            key={index}
            className="notehead-sky-twinkle"
            d={glintPath(star.r)}
            fill={star.tint}
            opacity={star.alpha}
            style={{ animationDelay: `-${star.delay.toFixed(2)}s` }}
            transform={`translate(${star.x.toFixed(1)} ${star.y.toFixed(1)})`}
          />
        ))}
      </Depth>
    </g>
  );
});

"use client";

import { memo, type ReactNode } from "react";
import { useSettings } from "../hooks/useSettings";
import { seeded } from "../modules/rand";
import { regionData, skySeedOf } from "../modules/regions";
import { skyTheme, type SkyTheme } from "../modules/sky-bgs";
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

const TONES = ["cloud", "wash", "band"] as const;

interface Star {
  x: number;
  y: number;
  r: number;
  /** Index into the theme's star colors, chosen when the field is built. */
  tint: number;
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

function buildField(W: number, H: number, seed: number, pad: number): SkyField {
  const padX = W * pad;
  const padY = H * pad;
  const spanX = W + padX * 2;
  const spanY = H + padY * 2;
  const k = Math.max(1, Math.round(W / LANDSCAPE_VIEW.w));
  const area = (spanX / W) * (spanY / H);
  const rand = seeded(seed);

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
      tint: Math.floor(rand() * 3),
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
      tint: index % 3,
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
    const { w, h } = frameFor(regionId);
    field = buildField(w, h, seedFor(regionId), isWideRegion(regionId) ? 0.5 : 0);
    fields.set(regionId, field);
  }
  return field;
}

const levelFields = new Map<string, SkyField>();

function levelField(width: number, height: number, seedKey: string): SkyField {
  const key = `${seedKey}:${width}x${height}`;
  let field = levelFields.get(key);
  if (!field) {
    field = buildField(width, height, skySeedOf(seedKey), 0);
    levelFields.set(key, field);
  }
  return field;
}

function scopeId(id: string): string {
  return id.replace(/[^a-zA-Z0-9_-]/g, "") || "sky";
}

function SkyPaint({
  field,
  theme,
  scope,
  still,
}: {
  field: SkyField;
  theme: SkyTheme;
  scope: string;
  still: boolean;
}) {
  const { w: W, h: H } = field;
  const coreOpacity = theme.invert ? 0.92 : 0.7;
  const haloOpacity = theme.invert ? 0.72 : 0.28;
  return (
    <g className="notehead-sky" data-still={still ? "on" : "off"} pointerEvents="none">
      <defs>
        <linearGradient id={`nh-sky-void-${scope}`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor={theme.top} />
          <stop offset="1" stopColor={theme.bottom} />
        </linearGradient>
        {theme.nebulas.map((nebula, index) => (
          <radialGradient key={index} id={`nh-sky-n${index}-${scope}`}>
            <stop offset="0" stopColor={nebula.core} stopOpacity={coreOpacity} />
            <stop offset="0.55" stopColor={nebula.halo} stopOpacity={haloOpacity} />
            <stop offset="1" stopColor={nebula.halo} stopOpacity={0} />
          </radialGradient>
        ))}
      </defs>
      <rect width={W} height={H} fill={`url(#nh-sky-void-${scope})`} />
      <Depth depth={FAR}>
        {field.nebulas.map((blob, index) => {
          const tone = TONES.indexOf(blob.tone);
          return (
            <ellipse
              key={index}
              cx={blob.x}
              cy={blob.y}
              rx={blob.rx}
              ry={blob.ry}
              opacity={blob.alpha}
              fill={`url(#nh-sky-n${tone}-${scope})`}
              transform={`rotate(${blob.turn.toFixed(1)} ${blob.x.toFixed(1)} ${blob.y.toFixed(1)})`}
            />
          );
        })}
      </Depth>
      <Depth depth={MID}>
        {field.stars.map((star, index) => (
          <circle
            key={index}
            cx={star.x}
            cy={star.y}
            r={star.r}
            fill={theme.stars[star.tint] ?? theme.stars[0]}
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
            fill={theme.stars[star.tint] ?? theme.stars[0]}
            opacity={star.alpha}
          />
        ))}
        {field.glints.map((star, index) => (
          <path
            key={index}
            className="notehead-sky-twinkle"
            d={glintPath(star.r)}
            fill={theme.stars[star.tint] ?? theme.stars[0]}
            opacity={star.alpha}
            style={{ animationDelay: `-${star.delay.toFixed(2)}s` }}
            transform={`translate(${star.x.toFixed(1)} ${star.y.toFixed(1)})`}
          />
        ))}
      </Depth>
    </g>
  );
}

/** The authored sky for an editor or playtest frame. Always drawn. */
export function LevelSky({
  width,
  height,
  seedKey,
  skyId,
}: {
  width: number;
  height: number;
  seedKey: string;
  skyId?: string;
}) {
  const settings = useSettings();
  const field = levelField(width, height, seedKey);
  return (
    <SkyPaint
      field={field}
      theme={skyTheme(skyId)}
      scope={scopeId(`level-${seedKey}-${width}`)}
      still={settings.reduceMotion}
    />
  );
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
  if (!settings.videoSky) return null;
  const skyId = regionData(regionId)?.sky;
  return (
    <SkyPaint
      field={skyFor(regionId)}
      theme={skyTheme(skyId)}
      scope={scopeId(regionId)}
      still={settings.reduceMotion}
    />
  );
});

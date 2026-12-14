"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { resolveAsset } from "../../games/asset-preload";
import { skySource } from "../modules/sky-clips";
import { useSettings } from "../hooks/useSettings";
import { LANDSCAPE_VIEW } from "../modules/sim";

/**
 * Wide worlds are an exact grid of landscape frames. One decoded clip is
 * stamped into each cell so the follow camera still sees the file at the
 * zoom it was authored for.
 */
function tileGrid(width: number, height: number): { cols: number; rows: number } | null {
  if (width < LANDSCAPE_VIEW.w * 1.5 || height < LANDSCAPE_VIEW.h * 1.5) return null;
  const cols = Math.round(width / LANDSCAPE_VIEW.w);
  const rows = Math.round(height / LANDSCAPE_VIEW.h);
  if (Math.abs(width - cols * LANDSCAPE_VIEW.w) > 0.01) return null;
  if (Math.abs(height - rows * LANDSCAPE_VIEW.h) > 0.01) return null;
  return { cols, rows };
}

/** Seconds the outgoing copy fades while the incoming copy fades up. */
const CROSSFADE_S = 1.5;

/**
 * Safari and iPad WebKit paint a video inside SVG `foreignObject` above the
 * rest of the SVG. Chromium does not, and an HTML sky that tracks a changing
 * view box flickers there, so only WebKit gets the under-SVG layer.
 */
export function needsHtmlSky(): boolean {
  if (typeof navigator === "undefined") return false;
  const ua = navigator.userAgent;
  return /AppleWebKit/i.test(ua) && !/Chrome|Chromium|Edg\//i.test(ua);
}

/**
 * Looping sky video, clipped to a view box. Landscape plays the landscape
 * file. Portrait plays that background's portrait file, or turns the
 * landscape master 90° clockwise when it has none.
 *
 * In the game, two copies overlap at the seam: the next pass fades in over
 * the last CROSSFADE_S of the current one. The level editor uses a single
 * looping video instead — a dissolve of two identical clips reads as flicker
 * on the desktop editor canvas.
 */
export function VideoSky({
  skyId,
  portrait,
  width,
  height,
  layer = false,
  crossfade = true,
}: {
  skyId?: string;
  portrait: boolean;
  width: number;
  height: number;
  /**
   * Draw as a plain HTML layer under the scene SVG instead of inside it.
   * WebKit (iPad, iPhone) paints a video inside `foreignObject` above the
   * other SVG content, so the game, the level editor, and the editor playtest
   * use the layer. The editor positions this host to the playable frame as
   * the view box pans and zooms.
   */
  layer?: boolean;
  /**
   * Dissolve between two copies at the loop seam. The game wants this; the
   * editor turns it off so only one clip plays.
   */
  crossfade?: boolean;
}) {
  const { src: clipSrc, turn } = skySource(skyId, portrait);
  // Boot preloads the clip; this is the local copy when it did.
  const src = resolveAsset(clipSrc);
  const leadRef = useRef<HTMLVideoElement>(null);
  const followRef = useRef<HTMLVideoElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const tiles = useMemo(() => tileGrid(width, height), [width, height]);
  const [systemReduce, setReduce] = useState(false);
  // Player display settings apply to the game's layer, not the editor canvas.
  const settings = useSettings();
  const reduce = systemReduce || (layer && crossfade && settings.reduceMotion);
  const videoOn = !layer || !crossfade || settings.videoSky;

  useEffect(() => {
    const query = window.matchMedia("(prefers-reduced-motion: reduce)");
    const apply = () => setReduce(query.matches);
    apply();
    query.addEventListener("change", apply);
    return () => query.removeEventListener("change", apply);
  }, []);

  useEffect(() => {
    const lead = leadRef.current;
    if (!lead) return;
    const follow = crossfade ? followRef.current : null;
    if (crossfade && !follow) return;
    const cols = tiles?.cols ?? 1;
    const rows = tiles?.rows ?? 1;
    lead.muted = true;
    lead.style.opacity = "1";
    if (follow) {
      follow.muted = true;
      follow.style.opacity = "0";
    }

    const paint = () => {
      const canvas = canvasRef.current;
      if (!tiles || !canvas) return;
      const parent = canvas.parentElement;
      if (!parent) return;
      const dpr = window.devicePixelRatio || 1;
      const w = Math.max(1, Math.round(parent.clientWidth * dpr));
      const h = Math.max(1, Math.round(parent.clientHeight * dpr));
      if (w < 2 || h < 2) return;
      if (canvas.width !== w || canvas.height !== h) {
        canvas.width = w;
        canvas.height = h;
      }
      const ctx = canvas.getContext("2d");
      if (!ctx) return;
      ctx.clearRect(0, 0, w, h);
      const tw = w / cols;
      const th = h / rows;
      const stamp = (video: HTMLVideoElement, alpha: number) => {
        if (alpha <= 0.001 || video.readyState < 2) return;
        for (let row = 0; row < rows; row++) {
          for (let col = 0; col < cols; col++) {
            ctx.save();
            ctx.globalAlpha = alpha;
            // The left column mirrors so the two halves meet at the center seam.
            if (col < cols / 2) {
              ctx.translate((col + 1) * tw, row * th);
              ctx.scale(-1, 1);
              ctx.drawImage(video, 0, 0, tw, th);
            } else {
              ctx.drawImage(video, col * tw, row * th, tw, th);
            }
            ctx.restore();
          }
        }
      };
      if (follow) {
        stamp(lead, Number(lead.style.opacity));
        stamp(follow, Number(follow.style.opacity));
      } else {
        stamp(lead, 1);
      }
      ctx.globalAlpha = 1;
    };

    if (reduce) {
      lead.pause();
      follow?.pause();
      paint();
      return;
    }

    let raf = 0;
    const loop = () => {
      paint();
      raf = window.requestAnimationFrame(loop);
    };

    // Editor / simple loop: one video, native loop. No second copy to dissolve.
    if (!follow) {
      lead.loop = true;
      void lead.play().catch(() => {});
      if (tiles) raf = window.requestAnimationFrame(loop);
      return () => {
        window.cancelAnimationFrame(raf);
        lead.pause();
      };
    }

    let role: "lead" | "follow" = "lead";
    let blending = false;

    const pair = () =>
      role === "lead" ? [lead, follow] : [follow, lead];

    const tick = () => {
      const [current, next] = pair();
      const dur = current.duration;
      if (Number.isFinite(dur) && dur > CROSSFADE_S * 2) {
        const remain = dur - current.currentTime;
        if (!blending && remain <= CROSSFADE_S) {
          blending = true;
          try {
            next.currentTime = 0;
          } catch {
            // Ignore seek errors before the buffer is ready.
          }
          next.style.opacity = "0";
          void next.play().catch(() => {});
        }
        if (blending) {
          const t = Math.min(1, Math.max(0, (CROSSFADE_S - remain) / CROSSFADE_S));
          current.style.opacity = String(1 - t);
          next.style.opacity = String(t);
          if (t >= 1 || current.ended) {
            current.pause();
            try {
              current.currentTime = 0;
            } catch {
              // Ignore seek errors before the buffer is ready.
            }
            current.style.opacity = "0";
            next.style.opacity = "1";
            role = role === "lead" ? "follow" : "lead";
            blending = false;
          }
        }
      }
      paint();
      raf = window.requestAnimationFrame(tick);
    };

    void lead.play().catch(() => {});
    raf = window.requestAnimationFrame(tick);
    return () => window.cancelAnimationFrame(raf);
  }, [reduce, src, videoOn, crossfade, tiles]);

  const player = (
    <div
      className="notehead-sky-video"
      data-turn={turn ? "cw" : "none"}
      data-tile={tiles ? "on" : "off"}
      style={{
        ["--nh-sky-w" as string]: width,
        ["--nh-sky-h" as string]: height,
      }}
    >
      {videoOn ? (
        <>
          <video
            key={`${src}-a`}
            ref={leadRef}
            src={src}
            muted
            playsInline
            preload="auto"
            loop={!crossfade}
          />
          {crossfade ? (
            <video
              key={`${src}-b`}
              ref={followRef}
              src={src}
              muted
              playsInline
              preload="auto"
            />
          ) : null}
          {tiles ? <canvas ref={canvasRef} aria-hidden="true" /> : null}
        </>
      ) : null}
    </div>
  );

  if (layer) {
    return (
      <div
        className="notehead-sky-layer"
        aria-hidden="true"
        style={{
          ["--nh-sky-w" as string]: width,
          ["--nh-sky-h" as string]: height,
          ["--nh-sky-r" as string]: `${(7 / width) * 100}% / ${(7 / height) * 100}%`,
        }}
      >
        <div className="notehead-sky-frame">{player}</div>
      </div>
    );
  }

  return (
    <foreignObject x={0} y={0} width={width} height={height} pointerEvents="none">
      {player}
    </foreignObject>
  );
}

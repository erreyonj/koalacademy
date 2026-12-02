"use client";

import { useEffect, useRef, useState } from "react";
import { resolveAsset } from "../../games/asset-preload";
import { skySource } from "../modules/sky-clips";
import { useSettings } from "../hooks/useSettings";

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
    lead.muted = true;
    lead.style.opacity = "1";
    if (follow) {
      follow.muted = true;
      follow.style.opacity = "0";
    }
    if (reduce) {
      lead.pause();
      follow?.pause();
      return;
    }

    // Editor / simple loop: one video, native loop. No second copy to dissolve.
    if (!follow) {
      lead.loop = true;
      void lead.play().catch(() => {});
      return () => {
        lead.pause();
      };
    }

    let role: "lead" | "follow" = "lead";
    let blending = false;
    let raf = 0;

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
      raf = window.requestAnimationFrame(tick);
    };

    void lead.play().catch(() => {});
    raf = window.requestAnimationFrame(tick);
    return () => window.cancelAnimationFrame(raf);
  }, [reduce, src, videoOn, crossfade]);

  const player = (
    <div
      className="notehead-sky-video"
      data-turn={turn ? "cw" : "none"}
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

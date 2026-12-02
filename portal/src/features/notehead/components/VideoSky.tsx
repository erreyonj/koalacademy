"use client";

import { useEffect, useRef, useState } from "react";
import { resolveAsset } from "../../games/asset-preload";
import { skySource } from "../modules/sky-clips";
import { useSettings } from "../hooks/useSettings";

/** Seconds the outgoing copy fades while the incoming copy fades up. */
const CROSSFADE_S = 1.5;

/**
 * Looping sky video, clipped to a view box. Landscape plays the landscape
 * file. Portrait plays that background's portrait file, or turns the
 * landscape master 90° clockwise when it has none.
 *
 * Two copies overlap at the seam: the next pass fades in over the last
 * CROSSFADE_S of the current one, so the cut reads as a dissolve.
 */
export function VideoSky({
  skyId,
  portrait,
  width,
  height,
  layer = false,
}: {
  skyId?: string;
  portrait: boolean;
  width: number;
  height: number;
  /**
   * Draw as a plain HTML layer under the scene SVG instead of inside it.
   * WebKit (iPad, iPhone) paints a video inside `foreignObject` at its CSS
   * size, above the other SVG content, so the game uses the layer. The
   * editor canvas pans and zooms in one SVG, so it keeps the SVG form.
   */
  layer?: boolean;
}) {
  const { src: clipSrc, turn } = skySource(skyId, portrait);
  // Boot preloads the clip; this is the local copy when it did.
  const src = resolveAsset(clipSrc);
  const leadRef = useRef<HTMLVideoElement>(null);
  const followRef = useRef<HTMLVideoElement>(null);
  const [systemReduce, setReduce] = useState(false);
  // The player's display settings apply to the game's layer, not the editor canvas.
  const settings = useSettings();
  const reduce = systemReduce || (layer && settings.reduceMotion);
  const videoOn = !layer || settings.videoSky;

  useEffect(() => {
    const query = window.matchMedia("(prefers-reduced-motion: reduce)");
    const apply = () => setReduce(query.matches);
    apply();
    query.addEventListener("change", apply);
    return () => query.removeEventListener("change", apply);
  }, []);

  useEffect(() => {
    const lead = leadRef.current;
    const follow = followRef.current;
    if (!lead || !follow) return;
    lead.muted = true;
    follow.muted = true;
    lead.style.opacity = "1";
    follow.style.opacity = "0";
    if (reduce) {
      lead.pause();
      follow.pause();
      return;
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
  }, [reduce, src, videoOn]);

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
          />
          <video
            key={`${src}-b`}
            ref={followRef}
            src={src}
            muted
            playsInline
            preload="auto"
          />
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

"use client";

import { useEffect, useRef, useState, type PointerEvent as ReactPointerEvent } from "react";
import type { PaletteId } from "@/lib/notation/noteColors";
import { pitchFromStaffLine, snapStaffLine } from "@/lib/notation/pitch";
import type { ScoreExcerpt } from "@/lib/notation/types";
import {
  clientToSvg,
  type HitEvent,
  type PlayHighlight,
  type RenderedStave,
  type RenderResult,
} from "./renderScore";

export type StaffClick = {
  pitch: string;
  measureIndex: number;
};

export type KeyAreaClick = {
  action: "add" | "remove";
};

interface NotationStaffProps {
  score: ScoreExcerpt;
  interactive?: boolean;
  wrapSystems?: boolean;
  /** Uniform zoom for the drawn staff (1 = default). */
  scale?: number;
  /** Tighter vertical canvas so the staff fills more of the box. */
  compact?: boolean;
  /** Now-playing note flash (pattern 2). */
  highlight?: PlayHighlight | null;
  /** When true, playback highlight uses the palette color. */
  colorize?: boolean;
  /** Active absolute-pitch palette. */
  paletteId?: PaletteId;
  label?: string;
  onStaffClick?: (click: StaffClick) => void;
  onEventClick?: (hit: HitEvent, pitch: string) => void;
  onEventDoubleClick?: (hit: HitEvent) => void;
  onKeyAreaClick?: (click: KeyAreaClick) => void;
  /** Solve + Note cursor: drag an unlocked note to a new line or space. */
  pitchDrag?: boolean;
  /** Draw the green target line while dragging. */
  showDragGuide?: boolean;
  /** A tap that does not drag still fires onEventClick. */
  tapClick?: boolean;
  /** Rests stay clickable while note dragging is on. */
  restClicks?: boolean;
  /** Solve + Erase cursor: delete on tap, without the double-click wait. */
  immediateErase?: boolean;
  /** Solve notes that already match their letter. They ignore drag and delete. */
  isEventLocked?: (hit: HitEvent) => boolean;
  onEventPitchDrop?: (hit: HitEvent, pitch: string) => void;
  /** Fired after each successful draw, once the DOM height is final. */
  onRender?: (info: { systemCount: number; wrapSystems: boolean }) => void;
}

const DOUBLE_CLICK_MS = 350;
const DRAG_THRESHOLD_PX = 8;

type DragGuide = {
  top: number;
  left: number;
  width: number;
};

type NoteGesture = {
  pointerId: number;
  hit: HitEvent;
  startX: number;
  startY: number;
  dragging: boolean;
  pitch: string;
};

export function NotationStaff({
  score,
  interactive = false,
  wrapSystems = false,
  scale = 1,
  compact = false,
  highlight = null,
  colorize = false,
  paletteId = "roygbiv",
  label = "Musical staff",
  onStaffClick,
  onEventClick,
  onEventDoubleClick,
  onKeyAreaClick,
  onEventPitchDrop,
  pitchDrag = false,
  showDragGuide = true,
  tapClick = false,
  restClicks = false,
  immediateErase = false,
  isEventLocked,
  onRender,
}: NotationStaffProps) {
  const hostRef = useRef<HTMLDivElement>(null);
  const resultRef = useRef<RenderResult | null>(null);
  const onRenderRef = useRef(onRender);
  onRenderRef.current = onRender;
  const [systemCount, setSystemCount] = useState(1);
  const pendingEventClickRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  // pointerdown.detail is always 0 in Chrome — track double-clicks ourselves.
  const lastEventTapRef = useRef<{ key: string; at: number } | null>(null);
  const gestureRef = useRef<NoteGesture | null>(null);
  const [dragGuide, setDragGuide] = useState<DragGuide | null>(null);
  const [dragging, setDragging] = useState(false);
  const [error, setError] = useState<string | null>(null);

  function clearPendingEventClick() {
    if (pendingEventClickRef.current == null) return;
    clearTimeout(pendingEventClickRef.current);
    pendingEventClickRef.current = null;
  }

  useEffect(() => {
    const host = hostRef.current;
    if (!host) return;

    let cancelled = false;

    const draw = async () => {
      try {
        const { renderScore } = await import("./renderScore");
        if (cancelled || !hostRef.current) return;
        const zoom = scale > 0 ? scale : 1;
        const cssWidth = hostRef.current.clientWidth || 480;
        const width = Math.max(240, Math.floor(cssWidth / zoom));
        // Hold the current height while redrawing so the host can't collapse
        // and clamp the scroller's scrollTop mid-render.
        const host = hostRef.current;
        host.style.minHeight = `${host.offsetHeight}px`;
        let result: RenderResult;
        try {
          const handed = score.measures.some((measure) =>
            measure.events.some((event) => event.kind === "note" && event.hand),
          );
          result = await renderScore(host, score, width, {
            wrapSystems,
            highlight,
            colorize,
            paletteId,
            ...(handed
              ? {
                  systemTop: 24,
                  systemHeight: wrapSystems ? 196 : 176,
                }
              : compact
                ? {
                    systemTop: 20,
                    // Wrapped systems need room for stems/beams so rows don't overlap.
                    systemHeight: wrapSystems ? 155 : 112,
                  }
                : {}),
          });
        } finally {
          host.style.minHeight = "";
        }
        if (cancelled) return;
        resultRef.current = result;
        setError(null);
        setSystemCount(result.systemCount);
        onRenderRef.current?.({ systemCount: result.systemCount, wrapSystems });
      } catch (err) {
        if (cancelled) return;
        resultRef.current = null;
        const message =
          err instanceof Error ? err.message : "Could not render the staff.";
        setError(message);
        if (hostRef.current) {
          hostRef.current.innerHTML = "";
        }
      }
    };

    const observer = new ResizeObserver(() => {
      void draw();
    });
    observer.observe(host);
    void draw();

    return () => {
      cancelled = true;
      observer.disconnect();
      clearPendingEventClick();
    };
  }, [score, wrapSystems, scale, compact, highlight, colorize, paletteId]);

  function staffPoint(clientX: number, clientY: number) {
    const host = hostRef.current;
    const rendered = resultRef.current;
    const svg = host?.querySelector("svg");
    const staff = host?.parentElement;
    if (!host || !rendered || !svg || !staff) return null;
    const point = clientToSvg(svg, clientX, clientY);
    const staveInfo = staveAtPoint(rendered.staves, point, true);
    if (!staveInfo) return null;
    return { host, rendered, svg, staff, point, staveInfo };
  }

  function guideFor(
    staff: Element,
    svg: SVGSVGElement,
    staveInfo: RenderedStave,
    line: number,
  ): DragGuide | null {
    const ctm = svg.getScreenCTM();
    if (!ctm) return null;
    const y = staveInfo.stave.getYForLine(line);
    const pt = svg.createSVGPoint();
    pt.x = staveInfo.x;
    pt.y = y;
    const start = pt.matrixTransform(ctm);
    pt.x = staveInfo.x + staveInfo.width;
    const end = pt.matrixTransform(ctm);
    const rect = staff.getBoundingClientRect();
    return {
      top: start.y - rect.top,
      left: start.x - rect.left,
      width: Math.max(end.x - start.x, 0),
    };
  }

  /** Pitch and guide for a pointer, tracking the system under Y while dragging. */
  function pitchAt(clientX: number, clientY: number, preferY = false) {
    const located = staffPoint(clientX, clientY);
    if (!located) return null;
    const { rendered, svg, staff, point } = located;
    const staveInfo = preferY
      ? (staveAtPoint(rendered.staves, point, false) ?? located.staveInfo)
      : located.staveInfo;
    const line = snapStaffLine(staveInfo.stave.getLineForY(point.y));
    return {
      pitch: pitchFromStaffLine(score.clef, line),
      staveInfo,
      guide: guideFor(staff, svg, staveInfo, line),
      point,
      rendered,
    };
  }

  function eventKind(hit: HitEvent) {
    return score.measures[hit.measureIndex]?.events[hit.eventIndex]?.kind ?? null;
  }

  function isDoubleTap(hit: HitEvent) {
    const hitKey = `${hit.measureIndex}:${hit.eventIndex}`;
    const now = performance.now();
    const prev = lastEventTapRef.current;
    return {
      hitKey,
      isDouble: prev != null && prev.key === hitKey && now - prev.at <= DOUBLE_CLICK_MS,
      now,
    };
  }

  function finishGesture(event: ReactPointerEvent<HTMLDivElement>, commit: boolean) {
    const gesture = gestureRef.current;
    if (!gesture || gesture.pointerId !== event.pointerId) return;
    const { hit, pitch, dragging } = gesture;
    gestureRef.current = null;
    setDragGuide(null);
    setDragging(false);
    if (!commit) return;
    if (dragging) onEventPitchDrop?.(hit, pitch);
    else if (tapClick) onEventClick?.(hit, pitch);
  }

  function handlePointerDown(event: ReactPointerEvent<HTMLDivElement>) {
    if (!interactive || error) return;
    const located = pitchAt(event.clientX, event.clientY);
    if (!located) return;
    const { point, staveInfo, rendered } = located;

    const first = rendered.staves[0];
    // Key-signature clicks only apply on the first system — later systems start
    // further left without a clef, so x < first.noteStartX would steal note hits.
    const onFirstSystem =
      first != null &&
      point.y >= first.y - 8 &&
      point.y <= first.y + first.height + 8;
    if (onFirstSystem && first && point.x < first.noteStartX) {
      clearPendingEventClick();
      const mid = first.x + (first.noteStartX - first.x) * 0.55;
      onKeyAreaClick?.({ action: point.x < mid ? "remove" : "add" });
      return;
    }

    const hit = hitEvent(rendered.events, point.x, point.y, staveInfo.measureIndex);
    if (hit) {
      if (isEventLocked?.(hit)) return;
      const tap = isDoubleTap(hit);
      if (immediateErase) {
        clearPendingEventClick();
        lastEventTapRef.current = null;
        onEventDoubleClick?.(hit);
        return;
      }
      if (pitchDrag && (eventKind(hit) === "note" || !restClicks)) {
        if (tap.isDouble) {
          clearPendingEventClick();
          lastEventTapRef.current = null;
          gestureRef.current = null;
          setDragGuide(null);
          onEventDoubleClick?.(hit);
          return;
        }
        lastEventTapRef.current = { key: tap.hitKey, at: tap.now };
        clearPendingEventClick();
        if (eventKind(hit) === "note") {
          gestureRef.current = {
            pointerId: event.pointerId,
            hit,
            startX: event.clientX,
            startY: event.clientY,
            dragging: false,
            pitch: located.pitch,
          };
          try {
            event.currentTarget.setPointerCapture(event.pointerId);
          } catch {
            // A pointer that is already released cannot be captured.
          }
        }
        return;
      }
      if (tap.isDouble) {
        clearPendingEventClick();
        lastEventTapRef.current = null;
        onEventDoubleClick?.(hit);
        return;
      }
      lastEventTapRef.current = { key: tap.hitKey, at: tap.now };
      // Defer so a double-click can cancel and remove instead of replace.
      clearPendingEventClick();
      pendingEventClickRef.current = setTimeout(() => {
        pendingEventClickRef.current = null;
        onEventClick?.(hit, located.pitch);
      }, DOUBLE_CLICK_MS);
      return;
    }
    clearPendingEventClick();
    lastEventTapRef.current = null;
    onStaffClick?.({ pitch: located.pitch, measureIndex: staveInfo.measureIndex });
  }

  function handlePointerMove(event: ReactPointerEvent<HTMLDivElement>) {
    const gesture = gestureRef.current;
    if (!gesture || gesture.pointerId !== event.pointerId) return;
    const dist = Math.hypot(event.clientX - gesture.startX, event.clientY - gesture.startY);
    if (!gesture.dragging && dist < DRAG_THRESHOLD_PX) return;
    const next = pitchAt(event.clientX, event.clientY, true);
    if (!next) return;
    if (!gesture.dragging) {
      lastEventTapRef.current = null;
      setDragging(true);
    }
    gesture.dragging = true;
    gesture.pitch = next.pitch;
    if (showDragGuide) setDragGuide(next.guide);
  }

  function handlePointerUp(event: ReactPointerEvent<HTMLDivElement>) {
    finishGesture(event, true);
  }

  function handlePointerCancel(event: ReactPointerEvent<HTMLDivElement>) {
    finishGesture(event, false);
  }

  return (
    <div
      className={`notation-staff${interactive ? " is-interactive" : ""}${error ? " has-error" : ""}${dragging ? " is-dragging" : ""}`}
      data-testid="notation-staff"
      data-system-count={systemCount}
      role="img"
      aria-label={error ? `Notation error: ${error}` : label}
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={handlePointerUp}
      onPointerCancel={handlePointerCancel}
    >
      {/* SVG host is separate so renderScore's innerHTML wipe does not remove the error UI. */}
      <div className="notation-staff-host" ref={hostRef} />
      {dragGuide ? (
        <div
          className="notation-drag-guide"
          aria-hidden="true"
          style={{ top: dragGuide.top, left: dragGuide.left, width: dragGuide.width }}
        />
      ) : null}
      {error ? (
        <p className="notation-staff-error" role="alert">
          Notation could not load ({error}). Try refreshing the page.
        </p>
      ) : null}
    </div>
  );
}

function staveAtPoint(
  staves: RenderedStave[],
  point: { x: number; y: number },
  requireX: boolean,
): RenderedStave | null {
  const inside = staves.find(
    (entry) =>
      (!requireX || (point.x >= entry.x && point.x <= entry.x + entry.width)) &&
      point.y >= entry.y &&
      point.y <= entry.y + entry.height,
  );
  if (inside) return inside;
  let best: RenderedStave | null = null;
  let bestDist = Infinity;
  for (const entry of staves) {
    if (requireX && (point.x < entry.x || point.x > entry.x + entry.width)) continue;
    const dist = Math.abs(point.y - (entry.y + entry.height / 2));
    if (dist < bestDist) {
      best = entry;
      bestDist = dist;
    }
  }
  return best ?? staves[0] ?? null;
}

function hitEvent(
  events: HitEvent[],
  x: number,
  y: number,
  preferMeasure?: number,
): HitEvent | null {
  const pad = 10;
  let best: HitEvent | null = null;
  let bestScore = Infinity;
  for (const event of events) {
    const inside =
      x >= event.x - pad &&
      x <= event.x + event.w + pad &&
      y >= event.y - pad &&
      y <= event.y + event.h + pad;
    if (!inside) continue;
    const cx = event.x + event.w / 2;
    const cy = event.y + event.h / 2;
    // Prefer same-measure hits, then nearest 2D center (avoids cross-system steals).
    const measureBias =
      preferMeasure != null && event.measureIndex !== preferMeasure ? 40 : 0;
    const dist = Math.hypot(x - cx, y - cy) + measureBias;
    if (dist < bestScore) {
      best = event;
      bestScore = dist;
    }
  }
  return best;
}

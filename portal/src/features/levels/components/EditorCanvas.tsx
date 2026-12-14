"use client";

import {
  useEffect,
  useMemo,
  useRef,
  useState,
  type PointerEvent as ReactPointerEvent,
} from "react";
import { clsx } from "clsx";
import "../../notehead/notehead.css";
import { Band } from "../../notehead/components/Band";
import { TerrainMass } from "../../notehead/components/TerrainMass";
import { needsHtmlSky, VideoSky } from "../../notehead/components/VideoSky";
import { HULL_VIEW_R } from "../../notehead/modules/sim";
import { VoidRibbon } from "../../notehead/components/VoidRibbon";
import { BorealisMark } from "../../notehead/components/Borealis";
import { ExitMark } from "../../notehead/components/ExitZone";
import { WatcherMark } from "../../notehead/components/WatcherMark";
import { DEFAULT_CHASE_BOUNDARY } from "../../notehead/modules/watchers";
import { previewLevel } from "../adapter";
import { overlappingStoryKeys, overlappingZoneKeys } from "../containers";
import { enterLabel } from "../model";
import {
  bandEndsView,
  voidInwardView,
  boxAfterPinch,
  clampZoomWidth,
  exitSegmentView,
  fromView,
  outerRect,
  shipGaugeRadii,
  toView,
  viewSizeOf,
  type ViewBox,
} from "../geometry";
import type { EditorState, EditorStore } from "../store";
import { TOOLS, makeCtx, pointerDown, pointerMove, pointerUp, type HostEnv } from "../tools";
import { VELOCITY_PER_UNIT } from "../tools/gestures";
import type { LevelView, Pt } from "../types";

const PICK_PX = 9;
const ACCENT = "#ffe27a";
const DRAWN = "#9fd4ff";

const ZONE = "#8fe3c0";
const STORY = "#c9b6ff";
const CLASH = "#ff7a7a";

type Box = ViewBox;

function fitBox(view: LevelView): Box {
  const r = outerRect(view);
  // Just enough air around the bleed outline that handles at the edge stay reachable.
  const pad = 6;
  return { x: r.x0 - pad, y: r.y0 - pad, w: r.x1 - r.x0 + pad * 2, h: r.y1 - r.y0 + pad * 2 };
}

function pathOf(points: readonly Pt[], closed = false): string {
  if (points.length === 0) return "";
  return (
    points.map((p, i) => `${i === 0 ? "M" : "L"} ${p.x.toFixed(2)} ${p.y.toFixed(2)}`).join(" ") +
    (closed ? " Z" : "")
  );
}

const HINTS: Record<string, string> = {
  select:
    "Click to pick, drag to move, Delete removes, F flips a terrain line, Esc clears. Command-C copies a terrain shape, Command-V pastes it.",
  "terrain-points":
    "Click to add points. Click the first point or press Enter to finish. Backspace drops a point. Alt-click starts a new line over rock. Rock sits on the right of the line you draw.",
  "terrain-pencil":
    "Drag to draw rock. A loop drops its loose ends and closes. A stroke that meets an edge twice replaces the stretch between those points. Rock sits on the right. Short flicks are ignored.",
  "terrain-erase":
    "Drag to carve rock out with the brush. A press inside rock cuts a round hole. A press on an edge cuts a semicircular bite. The stroke is one undo step.",
  band: "Drag to draw a ledge. Drag a void up or down to stand it along an edge. A void's grain follows the stroke: right points down, left points up, up points right, down points left. Drag an end to resize (Shift tilts a horizontal band). Drag the body to move it. Kind 'void' is a boundary: touching it destroys the ship and retries the level.",
  "borealis-place":
    "Click to place the next gem. Drag to move. Shift-drag onto another gem to reorder. Press R to draw containers.",
  "borealis-draw":
    "Click to add corners of a container. Click the first corner or press Enter to close it. Drag a corner to move it, click an edge to add one, drag inside to move the zone. Containers must not overlap. Press R to place gems.",
  zones:
    "Click to add corners of a story zone. Click the first corner or press Enter to close it. Drag a corner, click an edge to add one, or drag inside to move the zone. Zones must not overlap each other. The id is the key for zone enter stories.",
  "enter-exit-enter":
    "Click empty space to add an entrance, drag out to aim its launch velocity. Drag an entrance to move it. The origin is where Play starts; an exit can arrive at any of them. Press E for exits.",
  "enter-exit-exit": "Click near the top, right, or bottom edge, drag along it to set the span. Press E for enter.",
  watcher:
    "Click to place a Watcher facing up. Drag to move. Set facing in the inspector. The cone shows coverage only — no detection yet.",
};

export function EditorCanvas({
  store,
  state,
  zoomKey,
}: {
  store: EditorStore;
  state: EditorState;
  /** Bump to refit the view. */
  zoomKey: number;
}) {
  const { level } = state;
  const svgRef = useRef<SVGSVGElement>(null);
  const [box, setBox] = useState<Box>(() => fitBox(level.view));
  const boxRef = useRef(box);
  boxRef.current = box;
  const spaceRef = useRef(false);
  const [space, setSpace] = useState(false);
  const pan = useRef<{ cx: number; cy: number; box: Box; scale: number } | null>(null);
  const [panning, setPanning] = useState(false);
  const [zoomMode, setZoomMode] = useState(false);
  const zoomModeRef = useRef(false);
  zoomModeRef.current = zoomMode;
  const [shipMode, setShipMode] = useState(false);
  const shipModeRef = useRef(false);
  shipModeRef.current = shipMode;
  const pointers = useRef(new Map<number, { x: number; y: number }>());
  const pinchRef = useRef<{ dist: number; at: Pt; box: Box } | null>(null);
  const toolSeen = useRef(state.tool);

  useEffect(() => {
    if (toolSeen.current === state.tool) return;
    toolSeen.current = state.tool;
    setZoomMode(false);
    setShipMode(false);
  }, [state.tool]);

  useEffect(() => {
    setBox(fitBox(level.view));
  }, [level.view, zoomKey]);

  const size = viewSizeOf(level.view);
  const [htmlSky, setHtmlSky] = useState(false);
  useEffect(() => setHtmlSky(needsHtmlSky()), []);
  // HTML sky under the SVG on WebKit only. Synced to the playable frame so it
  // pans and zooms with the viewBox. Chromium keeps foreignObject (no resize flicker).
  const [skyFrame, setSkyFrame] = useState({ left: 0, top: 0, w: 0, h: 0 });
  const skyFrameRef = useRef(skyFrame);
  skyFrameRef.current = skyFrame;
  const skyHostRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!htmlSky) return;
    const svg = svgRef.current;
    const host = skyHostRef.current;
    if (!svg || !host) return;
    const apply = (next: { left: number; top: number; w: number; h: number }) => {
      // Transform-only updates avoid layout feedback with the SVG.
      host.style.transform = `translate(${next.left}px, ${next.top}px)`;
      host.style.width = `${next.w}px`;
      host.style.height = `${next.h}px`;
      skyFrameRef.current = next;
    };
    const sync = () => {
      const ctm = svg.getScreenCTM();
      if (!ctm) return;
      const origin = svg.getBoundingClientRect();
      const map = (x: number, y: number) => {
        const p = svg.createSVGPoint();
        p.x = x;
        p.y = y;
        return p.matrixTransform(ctm);
      };
      const a = map(0, 0);
      const b = map(size.w, size.h);
      const next = {
        left: a.x - origin.left,
        top: a.y - origin.top,
        w: Math.max(0, b.x - a.x),
        h: Math.max(0, b.y - a.y),
      };
      const prev = skyFrameRef.current;
      if (
        Math.abs(prev.left - next.left) <= 0.05 &&
        Math.abs(prev.top - next.top) <= 0.05 &&
        Math.abs(prev.w - next.w) <= 0.05 &&
        Math.abs(prev.h - next.h) <= 0.05
      ) {
        return;
      }
      apply(next);
      setSkyFrame(next);
    };
    sync();
    const ro = new ResizeObserver(sync);
    ro.observe(svg);
    return () => ro.disconnect();
  }, [htmlSky, box.x, box.y, box.w, box.h, size.w, size.h]);

  useEffect(() => {
    const down = (e: KeyboardEvent) => {
      if (e.code !== "Space") return;
      const t = e.target as HTMLElement | null;
      if (t && /^(input|textarea|select|button)$/i.test(t.tagName)) return;
      e.preventDefault();
      spaceRef.current = true;
      setSpace(true);
    };
    const up = (e: KeyboardEvent) => {
      if (e.code !== "Space") return;
      spaceRef.current = false;
      setSpace(false);
    };
    window.addEventListener("keydown", down);
    window.addEventListener("keyup", up);
    return () => {
      window.removeEventListener("keydown", down);
      window.removeEventListener("keyup", up);
    };
  }, []);

  // Wheel zoom needs a non-passive listener to stop the page scrolling.
  useEffect(() => {
    const svg = svgRef.current;
    if (!svg) return;
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      const ctm = svg.getScreenCTM();
      if (!ctm) return;
      const pt = svg.createSVGPoint();
      pt.x = e.clientX;
      pt.y = e.clientY;
      const at = pt.matrixTransform(ctm.inverse());
      const b = boxRef.current;
      const home = fitBox(store.getState().level.view);
      const factor = Math.exp(e.deltaY * 0.0015);
      const w = clampZoomWidth(b.w * factor, home);
      const f = w / b.w;
      setBox({
        x: at.x - (at.x - b.x) * f,
        y: at.y - (at.y - b.y) * f,
        w,
        h: b.h * f,
      });
    };
    svg.addEventListener("wheel", onWheel, { passive: false });
    return () => svg.removeEventListener("wheel", onWheel);
  }, [store]);

  const ticks = !(state.gesture && state.gesture.kind.startsWith("terrain"));
  const preview = useMemo(() => previewLevel(level, { ticks }), [level, ticks]);
  const outer = outerRect(level.view);

  function scaleOf(): number {
    return svgRef.current?.getScreenCTM()?.a ?? 1;
  }

  function viewPoint(e: { clientX: number; clientY: number }): Pt {
    const svg = svgRef.current;
    const ctm = svg?.getScreenCTM();
    if (!svg || !ctm) return { x: 0, y: 0 };
    const pt = svg.createSVGPoint();
    pt.x = e.clientX;
    pt.y = e.clientY;
    const at = pt.matrixTransform(ctm.inverse());
    return { x: at.x, y: at.y };
  }

  function envFor(e: ReactPointerEvent): HostEnv {
    return {
      tolerance: PICK_PX / scaleOf(),
      mods: { shift: e.shiftKey, alt: e.altKey, meta: e.metaKey || e.ctrlKey },
    };
  }

  function logical(e: ReactPointerEvent): Pt {
    return fromView(store.getState().level.view, viewPoint(e));
  }

  function capture(e: ReactPointerEvent<SVGSVGElement>) {
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      // Synthetic pointers (tests, automation) have nothing to capture.
    }
  }

  function clientToView(clientX: number, clientY: number): Pt | null {
    const svg = svgRef.current;
    const ctm = svg?.getScreenCTM();
    if (!svg || !ctm) return null;
    const pt = svg.createSVGPoint();
    pt.x = clientX;
    pt.y = clientY;
    const at = pt.matrixTransform(ctm.inverse());
    return { x: at.x, y: at.y };
  }

  function pointerPair(): { dist: number; midX: number; midY: number } | null {
    const pts = [...pointers.current.values()];
    if (pts.length < 2) return null;
    const a = pts[0]!;
    const b = pts[1]!;
    return {
      dist: Math.hypot(a.x - b.x, a.y - b.y),
      midX: (a.x + b.x) / 2,
      midY: (a.y + b.y) / 2,
    };
  }

  function beginPinch() {
    const pair = pointerPair();
    if (!pair) return;
    const at = clientToView(pair.midX, pair.midY);
    if (!at) return;
    pan.current = null;
    setPanning(false);
    pinchRef.current = { dist: Math.max(pair.dist, 1), at, box: boxRef.current };
  }

  function applyPinch() {
    const pinch = pinchRef.current;
    const pair = pointerPair();
    const svg = svgRef.current;
    if (!pinch || !pair || !svg) return;
    const frame = svg.getBoundingClientRect();
    setBox(
      boxAfterPinch(
        pinch.box,
        pinch.at,
        pinch.dist / Math.max(pair.dist, 1),
        { x: pair.midX, y: pair.midY },
        frame,
        fitBox(store.getState().level.view),
      ),
    );
  }

  /** Zoom mode takes the touch so the active tool does not also draw. */
  function navigatingTouch(e: ReactPointerEvent<SVGSVGElement>): boolean {
    return zoomModeRef.current && (e.pointerType !== "mouse" || e.button === 0);
  }

  function onPointerDown(e: ReactPointerEvent<SVGSVGElement>) {
    if (shipModeRef.current) {
      e.preventDefault();
      store.dispatch({ type: "hover", p: logical(e) });
      return;
    }
    if (navigatingTouch(e)) {
      pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
      e.preventDefault();
      if (pointers.current.size >= 2) beginPinch();
      else {
        pinchRef.current = null;
        pan.current = { cx: e.clientX, cy: e.clientY, box: boxRef.current, scale: scaleOf() };
        setPanning(true);
      }
      return;
    }
    if (e.button === 1 || (e.button === 0 && spaceRef.current)) {
      e.preventDefault();
      capture(e);
      pan.current = { cx: e.clientX, cy: e.clientY, box: boxRef.current, scale: scaleOf() };
      setPanning(true);
      return;
    }
    if (e.button !== 0) return;
    capture(e);
    pointerDown(store, envFor(e), logical(e));
  }

  function onPointerMove(e: ReactPointerEvent<SVGSVGElement>) {
    if (shipModeRef.current) {
      store.dispatch({ type: "hover", p: logical(e) });
      return;
    }
    if (zoomModeRef.current && pointers.current.has(e.pointerId)) {
      pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (pinchRef.current && pointers.current.size >= 2) {
        applyPinch();
        return;
      }
    }
    const p = pan.current;
    if (p) {
      setBox({
        ...p.box,
        x: p.box.x - (e.clientX - p.cx) / p.scale,
        y: p.box.y - (e.clientY - p.cy) / p.scale,
      });
      return;
    }
    if (zoomModeRef.current) return;
    pointerMove(store, envFor(e), logical(e));
  }

  function onPointerUp(e: ReactPointerEvent<SVGSVGElement>) {
    if (shipModeRef.current) return;
    if (pointers.current.has(e.pointerId)) {
      pointers.current.delete(e.pointerId);
      if (pointers.current.size >= 2) beginPinch();
      else if (pointers.current.size === 1) {
        pinchRef.current = null;
        const [left] = [...pointers.current.values()];
        pan.current = {
          cx: left!.x,
          cy: left!.y,
          box: boxRef.current,
          scale: scaleOf(),
        };
        setPanning(true);
      } else {
        pinchRef.current = null;
        pan.current = null;
        setPanning(false);
      }
      return;
    }
    if (pan.current) {
      pan.current = null;
      setPanning(false);
      return;
    }
    if (zoomModeRef.current) return;
    pointerUp(store, envFor(e), logical(e));
  }

  const ghost =
    zoomMode || shipMode
      ? null
      : TOOLS[state.tool].ghost?.(makeCtx(store, { tolerance: PICK_PX / scaleOf() }));
  const view = level.view;
  const { layers, selection } = state;
  const hintKey =
    state.tool === "enter-exit"
      ? `enter-exit-${state.options.enterExit.mode}`
      : state.tool === "borealis"
        ? `borealis-${state.options.borealis.mode === "draw" ? "draw" : "place"}`
        : state.tool === "terrain"
          ? `terrain-${state.options.terrain?.mode ?? "points"}`
          : state.tool;
  const clashing = useMemo(() => overlappingZoneKeys(level), [level]);
  const storyClashing = useMemo(() => overlappingStoryKeys(level), [level]);
  const zoneHandles =
    state.tool === "select" ||
    (state.tool === "borealis" && state.options.borealis.mode === "draw");
  const storyHandles = state.tool === "select" || state.tool === "zones";
  const hover = state.hover;

  const grid = state.options.grid;
  const gridPath = useMemo(() => {
    if (grid <= 0) return "";
    const parts: string[] = [];
    for (let x = 0; x <= size.w; x += grid) parts.push(`M ${x} 0 L ${x} ${size.h}`);
    for (let y = 0; y <= size.h; y += grid) parts.push(`M 0 ${y} L ${size.w} ${y}`);
    return parts.join(" ");
  }, [grid, size.w, size.h]);

  const dim = (id: keyof typeof layers) => (layers[id].locked ? 0.55 : 1);
  const cursor = shipMode
    ? "none"
    : zoomMode || space
      ? panning
        ? "grabbing"
        : "grab"
      : TOOLS[state.tool].cursor;
  const showHandles = state.tool === "terrain" || state.tool === "select";
  const gauge = shipMode && hover ? shipGaugeRadii(level.view) : null;
  const gaugeAt = gauge && hover ? toView(level.view, hover) : null;

  const selected = (kind: string, id: string) => selection?.kind === kind && selection.id === id;

  return (
    <div
      className="notehead-page"
      style={{
        minHeight: 0,
        height: "100%",
        display: "block",
        position: "relative",
        overflow: "hidden",
      }}
    >
      {/* WebKit only: under-SVG HTML sky. Chromium uses foreignObject inside the SVG. */}
      {htmlSky && (
        <div
          ref={skyHostRef}
          className="editor-sky-host pointer-events-none absolute overflow-hidden"
          aria-hidden="true"
          style={{
            left: 0,
            top: 0,
            width: skyFrame.w,
            height: skyFrame.h,
            transform: `translate(${skyFrame.left}px, ${skyFrame.top}px)`,
            willChange: "transform",
          }}
        >
          <VideoSky
            layer
            crossfade={false}
            skyId={level.sky}
            portrait={level.view === "portrait"}
            width={size.w}
            height={size.h}
          />
        </div>
      )}
      <svg
        ref={svgRef}
        data-testid="level-canvas"
        viewBox={`${box.x} ${box.y} ${box.w} ${box.h}`}
        width="100%"
        height="100%"
        style={{ cursor, touchAction: "none", display: "block", position: "relative", zIndex: 1 }}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerCancel={onPointerUp}
        onContextMenu={(e) => e.preventDefault()}
      >
        {/* Bleed outside the frame. Frame fill is clear when the HTML sky sits under the SVG. */}
        <rect x={outer.x0} y={outer.y0} width={outer.x1 - outer.x0} height={-outer.y0} fill="#05080f" />
        <rect x={outer.x0} y={size.h} width={outer.x1 - outer.x0} height={outer.y1 - size.h} fill="#05080f" />
        <rect x={outer.x0} y={0} width={-outer.x0} height={size.h} fill="#05080f" />
        <rect x={size.w} y={0} width={outer.x1 - size.w} height={size.h} fill="#05080f" />
        <rect
          x={outer.x0}
          y={outer.y0}
          width={outer.x1 - outer.x0}
          height={outer.y1 - outer.y0}
          fill="none"
          stroke="#2a3548"
          strokeWidth={0.6}
          strokeDasharray="2 2"
        />
        <rect
          x={0}
          y={0}
          width={size.w}
          height={size.h}
          fill={htmlSky ? "none" : "#0b111d"}
        />
        {!htmlSky && (
          <VideoSky
            crossfade={false}
            skyId={level.sky}
            portrait={level.view === "portrait"}
            width={size.w}
            height={size.h}
          />
        )}
        {gridPath && <path d={gridPath} stroke="#7f93ad" strokeWidth={0.12} opacity={0.35} fill="none" />}

        {/* Voids paint under the rock. Handles and labels stay with the other bands. */}
        {layers.band.visible && (
          <g opacity={dim("band")} pointerEvents="none">
            {preview.ledges.map((ledge) => {
              if (ledge.kind !== "void") return null;
              const [a, b] = bandEndsView(view, ledge);
              const aim = voidInwardView(view, ledge, size);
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
                  testId={`void-${ledge.id}`}
                />
              );
            })}
          </g>
        )}

        {/* Rock */}
        {layers.terrain.visible && (
          <g opacity={dim("terrain")} pointerEvents="none">
            {preview.masses.map((mass) => (
              <TerrainMass key={mass.id} mass={mass} style={level.terrainStyle} scope="editor" />
            ))}
            {level.terrain.map((shape) => {
              const pts = shape.points.map((p) => toView(view, p));
              const on = selected("terrain", shape.id);
              return (
                <g key={shape.id}>
                  <path
                    d={pathOf(pts, shape.closed)}
                    fill="none"
                    stroke={on ? ACCENT : DRAWN}
                    strokeWidth={on ? 1.1 : 0.7}
                    opacity={on ? 1 : 0.6}
                    strokeLinejoin="round"
                  />
                  {(on || showHandles) &&
                    pts.map((p, i) => (
                      <circle
                        key={i}
                        cx={p.x}
                        cy={p.y}
                        r={on && selection?.vertex === i ? 2.4 : 1.5}
                        fill={on && selection?.vertex === i ? ACCENT : "#0b111d"}
                        stroke={on ? ACCENT : DRAWN}
                        strokeWidth={0.7}
                      />
                    ))}
                </g>
              );
            })}
          </g>
        )}

        {/* Ledges */}
        {layers.band.visible && (
          <g opacity={dim("band")} pointerEvents="none">
            {preview.ledges.map((ledge) => {
              const [a, b] = bandEndsView(view, ledge);
              const on = selected("band", ledge.id);
              const flat = ledge.kind === "band" && !ledge.slope;
              return (
                <g key={ledge.id} data-testid={ledge.id}>
                  {flat ? (
                    <Band x0={a.x} x1={b.x} y={a.y} sag={{ x: 0, y: 0 }} testId={`band-${ledge.id}`} />
                  ) : ledge.kind === "void" ? null : (
                    <line
                      className={ledge.kind === "band" ? "notehead-band" : "notehead-tread"}
                      x1={a.x}
                      y1={a.y}
                      x2={b.x}
                      y2={b.y}
                      strokeWidth={ledge.kind === "block" ? 3.4 : undefined}
                    />
                  )}
                  {on && (
                    <line x1={a.x} y1={a.y} x2={b.x} y2={b.y} stroke={ACCENT} strokeWidth={0.9} opacity={0.9} />
                  )}
                  {(on || state.tool === "band" || state.tool === "select") &&
                    [a, b].map((p, i) => (
                      <circle key={i} cx={p.x} cy={p.y} r={on ? 2.4 : 1.8} fill="#0b111d" stroke={on ? ACCENT : "#8fb4c4"} strokeWidth={0.8} />
                    ))}
                  {ledge.kind !== "band" && (
                    <text
                      x={(a.x + b.x) / 2}
                      y={Math.min(a.y, b.y) - 3}
                      fontSize={4.4}
                      textAnchor="middle"
                      fill={on ? ACCENT : "#c5d4de"}
                      fontFamily="ui-monospace, monospace"
                    >
                      {ledge.kind}
                    </text>
                  )}
                </g>
              );
            })}
          </g>
        )}

        {/* Borealis */}
        {layers.borealis.visible && (
          <g opacity={dim("borealis")} pointerEvents="none">
            {(level.containers ?? []).map((zone) => {
              const pts = zone.points.map((p) => toView(view, p));
              const on = selected("container", zone.key);
              const bad = clashing.has(zone.key);
              const color = bad ? CLASH : on ? ACCENT : ZONE;
              const top = pts.reduce((best, p) => (p.y < best.y ? p : best), pts[0]!);
              return (
                <g key={zone.key} data-testid={`container-${zone.key}`} data-overlap={bad}>
                  <path
                    d={pathOf(pts, true)}
                    fill={color}
                    fillOpacity={on ? 0.1 : 0.05}
                    stroke={color}
                    strokeWidth={on ? 1.1 : 0.8}
                    strokeDasharray="3 2.5"
                    strokeLinejoin="round"
                  />
                  {(on || zoneHandles) &&
                    pts.map((p, i) => (
                      <circle
                        key={i}
                        cx={p.x}
                        cy={p.y}
                        r={on && selection?.vertex === i ? 2.4 : 1.5}
                        fill={on && selection?.vertex === i ? ACCENT : "#0b111d"}
                        stroke={color}
                        strokeWidth={0.7}
                      />
                    ))}
                  <text x={top.x} y={top.y - 3} fontSize={4.2} textAnchor="middle" fill={color} fontFamily="ui-monospace, monospace">
                    {zone.name || zone.id}
                    {zone.name && zone.name !== zone.id ? ` · ${zone.id}` : ""}
                    {bad ? " (overlaps)" : ""}
                  </text>
                </g>
              );
            })}
            {preview.borealis.map((gem, index) => {
              const at = toView(view, gem);
              const on = selected("borealis", gem.id);
              return (
                <g key={gem.id}>
                  <BorealisMark
                    x={gem.x}
                    y={gem.y}
                    pitch={gem.pitch}
                    collected={false}
                    regionId={preview.regionId}
                    testId={`borealis-${gem.id}`}
                  />
                  <circle cx={at.x} cy={at.y} r={on ? 6 : 4.2} fill="none" stroke={on ? ACCENT : "#9fd4ff"} strokeWidth={0.7} opacity={0.9} />
                  <circle cx={at.x + 6.5} cy={at.y - 6.5} r={3.1} fill="#0b111d" stroke={ACCENT} strokeWidth={0.6} />
                  <text x={at.x + 6.5} y={at.y - 5.1} fontSize={4} textAnchor="middle" fill={ACCENT} fontFamily="ui-monospace, monospace">
                    {index + 1}
                  </text>
                  <text x={at.x} y={at.y + 10} fontSize={4.2} textAnchor="middle" fill="#c5d4de" fontFamily="ui-monospace, monospace">
                    {gem.pitch}
                  </text>
                </g>
              );
            })}
          </g>
        )}

        {/* Watchers */}
        {layers.enemies.visible && (
          <g opacity={dim("enemies")} pointerEvents="none">
            {(level.watchers ?? []).map((w) => {
              const at = toView(view, w);
              const leash = w.chaseBoundary ?? DEFAULT_CHASE_BOUNDARY;
              const on = selected("watcher", w.id);
              return (
                <g key={w.id}>
                  <circle
                    cx={at.x}
                    cy={at.y}
                    r={leash}
                    fill="none"
                    stroke={on ? "#ffe27a" : "#6a6e74"}
                    strokeWidth={0.6}
                    strokeDasharray="3 2"
                    opacity={on ? 0.7 : 0.35}
                    data-testid={`watcher-leash-${w.id}`}
                  />
                  <WatcherMark
                    x={at.x}
                    y={at.y}
                    facing={w.facing}
                    selected={on}
                    testId={`watcher-${w.id}`}
                  />
                </g>
              );
            })}
          </g>
        )}

        {/* Story zones */}
        {layers.zones.visible && (
          <g opacity={dim("zones")} pointerEvents="none">
            {(level.zones ?? []).map((zone) => {
              const pts = zone.points.map((p) => toView(view, p));
              const on = selected("zone", zone.key);
              const bad = storyClashing.has(zone.key);
              const color = bad ? CLASH : on ? ACCENT : STORY;
              const top = pts.reduce((best, p) => (p.y < best.y ? p : best), pts[0]!);
              return (
                <g key={zone.key} data-testid={`zone-${zone.key}`} data-overlap={bad}>
                  <path
                    d={pathOf(pts, true)}
                    fill={color}
                    fillOpacity={on ? 0.1 : 0.05}
                    stroke={color}
                    strokeWidth={on ? 1.1 : 0.8}
                    strokeDasharray="2 2"
                    strokeLinejoin="round"
                  />
                  {(on || storyHandles) &&
                    pts.map((p, i) => (
                      <circle
                        key={i}
                        cx={p.x}
                        cy={p.y}
                        r={on && selection?.vertex === i ? 2.4 : 1.5}
                        fill={on && selection?.vertex === i ? ACCENT : "#0b111d"}
                        stroke={color}
                        strokeWidth={0.7}
                      />
                    ))}
                  <text x={top.x} y={top.y - 3} fontSize={4.2} textAnchor="middle" fill={color} fontFamily="ui-monospace, monospace">
                    {zone.name || zone.id}
                    {zone.name && zone.name !== zone.id ? ` · ${zone.id}` : ""}
                    {bad ? " (overlaps)" : ""}
                  </text>
                </g>
              );
            })}
          </g>
        )}

        {/* Exits + enter */}
        {layers.enterExit.visible && (
          <g opacity={dim("enterExit")} pointerEvents="none">
            {level.exits.map((exit) => {
              const [a, b] = exitSegmentView(view, exit);
              const on = selected("exit", exit.id);
              const zone = preview.exitZones.find((z) => z.id === exit.id)?.zone ?? null;
              const mid = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
              return (
                <g key={exit.id}>
                  {on && (
                    <line
                      x1={a.x}
                      y1={a.y}
                      x2={b.x}
                      y2={b.y}
                      stroke={ACCENT}
                      strokeWidth={1.2}
                      strokeLinecap="round"
                      opacity={0.7}
                    />
                  )}
                  {zone ? (
                    <ExitMark zone={zone} lit />
                  ) : (
                    <g className="notehead-exit">
                      <path
                        className="notehead-exit-arrow"
                        d={`M ${mid.x - 10} ${mid.y - 22} L ${mid.x} ${mid.y - 10} L ${mid.x + 10} ${mid.y - 22}`}
                      />
                    </g>
                  )}
                </g>
              );
            })}
            {level.enters.map((enter, index) => {
              const at = toView(view, enter);
              const tip = toView(view, {
                x: enter.x + enter.vx / VELOCITY_PER_UNIT,
                y: enter.y + enter.vy / VELOCITY_PER_UNIT,
              });
              const len = Math.hypot(tip.x - at.x, tip.y - at.y);
              const on = selected("enter", enter.id);
              const origin = index === 0;
              const ang = Math.atan2(tip.y - at.y, tip.x - at.x);
              const head = (side: number) => ({
                x: tip.x - Math.cos(ang + side) * 4,
                y: tip.y - Math.sin(ang + side) * 4,
              });
              const h1 = head(0.45);
              const h2 = head(-0.45);
              return (
                <g key={enter.id} data-testid={`enter-${enter.id}`} data-origin={origin}>
                  {len > 1 && (
                    <path
                      d={`M ${at.x} ${at.y} L ${tip.x} ${tip.y} M ${h1.x} ${h1.y} L ${tip.x} ${tip.y} L ${h2.x} ${h2.y}`}
                      fill="none"
                      stroke={on ? ACCENT : "#8fb4c4"}
                      strokeWidth={0.9}
                      strokeLinecap="round"
                      strokeLinejoin="round"
                    />
                  )}
                  <circle
                    cx={at.x}
                    cy={at.y}
                    r={HULL_VIEW_R}
                    fill="#0b111d"
                    stroke={on ? ACCENT : "#8fb4c4"}
                    strokeWidth={1}
                    strokeDasharray={origin ? undefined : "1.6 1.2"}
                  />
                  {/* The origin is the filled dot; the others are arrival points only. */}
                  {origin && <circle cx={at.x} cy={at.y} r={1.1} fill={on ? ACCENT : "#eaf2fb"} />}
                  <text x={at.x} y={at.y - 6} fontSize={4.2} textAnchor="middle" fill="#c5d4de" fontFamily="ui-monospace, monospace">
                    {level.enters.length === 1 && !enter.name ? "enter" : enterLabel(enter)}
                    {origin && level.enters.length > 1 ? " (start)" : ""}
                  </text>
                </g>
              );
            })}
          </g>
        )}

        {/* Draft + tool ghost */}
        {ghost}

        {/* True-scale hull gauge: logical SHIP_R mapped to the view. */}
        {gauge && gaugeAt && (
          <g pointerEvents="none" data-testid="editor-ship-gauge">
            <ellipse
              cx={gaugeAt.x}
              cy={gaugeAt.y}
              rx={gauge.rx}
              ry={gauge.ry}
              fill="#0b111d"
              stroke="#eaf2fb"
              strokeWidth={0.9}
              opacity={0.92}
            />
            <ellipse
              cx={gaugeAt.x}
              cy={gaugeAt.y}
              rx={gauge.rx * 0.42}
              ry={gauge.ry * 0.36}
              fill="none"
              stroke="#9fd4ff"
              strokeWidth={0.5}
              opacity={0.7}
            />
          </g>
        )}

        {/* Playable frame outline on top so rock bleed never hides it. */}
        <rect x={0} y={0} width={size.w} height={size.h} fill="none" stroke="#5f7aa0" strokeWidth={0.5} pointerEvents="none" />
      </svg>

      <div className="pointer-events-none absolute left-2 top-2 max-w-[28rem] rounded bg-black/60 px-2 py-1 text-[11px] leading-snug text-zinc-200">
        {shipMode
          ? "Hull size at the pointer. Drag to check clearances. Tap Ship again to use the tool."
          : zoomMode
            ? "Pinch to zoom. Drag with one finger to pan. Tap Zoom again to use the tool."
            : HINTS[hintKey]}
      </div>
      <div className="absolute bottom-2 right-2 z-20 flex gap-1">
        <button
          type="button"
          data-testid="editor-ship"
          aria-pressed={shipMode}
          title="Show the ship's collision size under the pointer. The current tool ignores touches until you turn this off."
          className={clsx(
            "rounded border px-2.5 py-1.5 text-xs shadow",
            shipMode
              ? "border-sky-400 bg-sky-500/30 text-sky-100"
              : "border-zinc-600 bg-zinc-900/90 text-zinc-100",
          )}
          onClick={() => {
            setShipMode((on) => {
              if (!on) setZoomMode(false);
              return !on;
            });
          }}
        >
          Ship
        </button>
        <button
          type="button"
          data-testid="editor-zoom"
          aria-pressed={zoomMode}
          title="Turn on pinch zoom. The current tool ignores touches until you turn this off."
          className={clsx(
            "rounded border px-2.5 py-1.5 text-xs shadow",
            zoomMode
              ? "border-sky-400 bg-sky-500/30 text-sky-100"
              : "border-zinc-600 bg-zinc-900/90 text-zinc-100",
          )}
          onClick={() => {
            setZoomMode((on) => {
              if (!on) setShipMode(false);
              return !on;
            });
          }}
        >
          Zoom
        </button>
      </div>
      <div className="pointer-events-none absolute bottom-2 left-2 rounded bg-black/60 px-2 py-1 font-mono text-[11px] text-zinc-300">
        {hover
          ? `x ${Math.round(hover.x)}  y ${Math.round(hover.y)}`
          : "x -  y -"}
        {"  "}
        {level.view}
      </div>
    </div>
  );
}

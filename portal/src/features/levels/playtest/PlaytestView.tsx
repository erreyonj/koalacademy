"use client";

import {
  useEffect,
  useMemo,
  useRef,
  useState,
  type MouseEvent as ReactMouseEvent,
  type PointerEvent as ReactPointerEvent,
} from "react";
import "../../notehead/notehead.css";
import { Band } from "../../notehead/components/Band";
import { TerrainMass } from "../../notehead/components/TerrainMass";
import { needsHtmlSky, VideoSky } from "../../notehead/components/VideoSky";
import { BorealisMark } from "../../notehead/components/Borealis";
import { ExitMark } from "../../notehead/components/ExitZone";
import { Ship, type ShipLook } from "../../notehead/components/Ship";
import { ShipBreach } from "../../notehead/components/ShipBreach";
import { Trajectory } from "../../notehead/components/Trajectory";
import {
  WARP_BAND_ID,
  WARP_TIME_SCALE,
  followWarpBand,
  wholePulseAmount,
} from "../../notehead/modules/anachrometer";
import { REST_GLOW } from "../../notehead/modules/momentum";
import {
  cameraStart,
  stepCamera,
  windowOf,
  type CameraState,
  type CameraWindow,
} from "../../notehead/modules/camera";
import {
  FIXED_DT,
  isDockableBand,
  isSlopedStep,
  ledgeById,
  step,
  svgViewFor,
  toSvg,
} from "../../notehead/modules/sim";
import { eventsFor } from "../../notehead/routes/events";
import { intervalHudPitches } from "../../notehead/modules/tonation";
import { previewLevel } from "../adapter";
import { questsOf, zoneAt } from "../containers";
import { bandEndsView, exitSegmentView, outerRect, scaleOf, toView, viewSizeOf } from "../geometry";
import { originOf } from "../model";
import type { Action, PlaySession } from "../store";
import type { LevelFile, Pt } from "../types";
import { cursorAction } from "./cursor";
import { PlayHud, type PlayInterval } from "./PlayHud";
import { arrive, buildRouteScenes, enterLevel, reenterLevel } from "./route";
import {
  advance,
  canEngageWarp,
  chartShot,
  createState,
  engageWarpState,
  fire,
  resetState,
  stepBody,
  syncExtras,
  tickBorealis,
  withExtras,
  type PlaytestScene,
  type PlaytestState,
} from "./runtime";

/** Longest frame the loop will catch up on (seconds), so a hidden tab does not fast-forward. */
const MAX_FRAME = 0.1;

interface Pull {
  /** Pointer-down point, view space. */
  from: Pt;
  /** Drag in logical space (+y up). */
  drag: Pt;
}

interface Frame {
  state: PlaytestState;
  /** Hull bleach while warping, 0..1 (wall-clock, like the game's). */
  whole: number;
  pull: Pull | null;
  /** The viewfinder window on a wide level, view units. Null on a plain frame. */
  cam: CameraWindow | null;
}

function sameRestingFrame(prev: Frame, next: Frame): boolean {
  if (prev.whole !== next.whole || prev.pull !== next.pull) return false;
  if (prev.cam?.x !== next.cam?.x || prev.cam?.y !== next.cam?.y || prev.cam?.w !== next.cam?.w) {
    return false;
  }
  const a = prev.state;
  const b = next.state;
  if (
    a.cleared !== b.cleared ||
    a.departed !== b.departed ||
    a.collected !== b.collected ||
    a.shots !== b.shots ||
    a.hardHits !== b.hardHits ||
    a.resets !== b.resets ||
    a.notice !== b.notice ||
    a.warp !== b.warp ||
    a.shatter !== b.shatter
  ) {
    return false;
  }
  const ba = a.body;
  const bb = b.body;
  if (
    ba.x !== bb.x ||
    ba.y !== bb.y ||
    ba.vx !== bb.vx ||
    ba.vy !== bb.vy ||
    ba.restingOn !== bb.restingOn ||
    Math.hypot(bb.vx, bb.vy) >= 60
  ) {
    return false;
  }
  if (a.borealis.length !== b.borealis.length) return false;
  for (let i = 0; i < a.borealis.length; i++) {
    const ga = a.borealis[i]!;
    const gb = b.borealis[i]!;
    if (ga.x !== gb.x || ga.y !== gb.y || ga.collected !== gb.collected) {
      return false;
    }
  }
  return true;
}

function previewPlaytestSubstep(
  scene: PlaytestScene,
  state: PlaytestState,
  rem: number,
): PlaytestState {
  if (rem <= 1e-6 || state.cleared || state.departed || state.shatter > 0) return state;
  const dt = Math.min(rem, FIXED_DT);
  const seat = ledgeById(scene.ledges, state.body.restingOn);
  if (state.body.restingOn && !isSlopedStep(seat)) {
    if (!isDockableBand(seat)) return state;
    const docked = step(state.body, scene.ledges, dt).body;
    return { ...state, body: docked, clock: state.clock + dt };
  }
  const subBody = stepBody(scene, state.body, dt).body;
  let subWarp = state.warp;
  if (subWarp) {
    subWarp =
      subBody.restingOn && subBody.restingOn !== WARP_BAND_ID
        ? null
        : followWarpBand(subBody, subWarp.pitch);
  }
  return { ...state, body: subBody, warp: subWarp, clock: state.clock + dt };
}

function lookFor(state: PlaytestState, whole: number): ShipLook {
  const { vx, vy } = state.body;
  const speed = Math.hypot(vx, vy);
  const glow =
    speed < 60
      ? REST_GLOW
      : {
          ...REST_GLOW,
          angle: Math.atan2(-vy, vx),
          lift: Math.max(-1, Math.min(1, vy / 620)),
          energy: Math.min(1, speed / 1500),
        };
  return { glow, clock: state.clock, still: false, whole };
}

/**
 * Runs a level in a sandbox: the game's physics over the level's own terrain,
 * bands, Borealis and exits. It reads nothing from, and writes nothing to, the
 * game's regions or progress. Drag anywhere to pull back, release to launch
 * from the ledge the ship rests on; with the Anachrometer on, press mid-flight
 * to slow the world and aim from the air. With the Borealis cursor, click adds
 * a gem, a click on one selects it and a double-click removes it. `R`
 * restarts the level, Shift+R restarts the route from its first level.
 * Leaving is the host's job.
 *
 * With a route (`levels`), an exit with a `to` target is a door: the ship
 * flies on into that level with its counters, and Borealis added during play
 * stay behind with the level they were added in. A door back into the same
 * level is a soft re-entry: the run and its Borealis carry on.
 *
 * The interval line of the HUD follows the Borealis container the ship is in,
 * and falls back to the level's entry in the route's events table (`routeId`).
 */
export function PlaytestView({
  levels,
  startIndex,
  session,
  dispatch,
  onExit,
  routeId = null,
}: {
  levels: readonly LevelFile[];
  startIndex: number;
  /** The route's name, for the events table the game reads level intervals from. */
  routeId?: string | null;
  session: PlaySession;
  dispatch: (action: Action) => void;
  onExit: () => void;
}) {
  const routeScenes = useMemo(() => buildRouteScenes(levels), [levels]);
  const quests = useMemo(() => questsOf(levels), [levels]);
  const [index, setIndex] = useState(startIndex);
  const level = levels[index] ?? levels[startIndex]!;
  const base = routeScenes.get(level.id) ?? null;
  const scene = useMemo(
    () => (base ? withExtras(base, session.extraBorealis) : null),
    [base, session.extraBorealis],
  );
  const preview = useMemo(() => previewLevel(level), [level]);
  const view = level.view;
  const size = viewSizeOf(view);
  const outer = outerRect(view);

  const svgRef = useRef<SVGSVGElement>(null);
  const skyHostRef = useRef<HTMLDivElement>(null);
  const skyFrameRef = useRef({ left: 0, top: 0, w: 0, h: 0 });
  const [htmlSky, setHtmlSky] = useState(false);
  const [skyFrame, setSkyFrame] = useState({ left: 0, top: 0, w: 0, h: 0 });
  useEffect(() => setHtmlSky(needsHtmlSky()), []);
  const stateRef = useRef<PlaytestState | null>(null);
  const pullRef = useRef<Pull | null>(null);
  const accRef = useRef(0);
  const chartCacheRef = useRef<{
    scene: PlaytestScene;
    key: string;
    value: ReturnType<typeof chartShot>;
  } | null>(null);
  const warpStartRef = useRef(0);
  // The viewfinder for a wide level, eased in the loop like the game's.
  const camRef = useRef<{ scene: PlaytestScene; state: CameraState } | null>(null);
  const indexRef = useRef(index);
  // A state built by travel, waiting for the level swap to render.
  const pendingRef = useRef<{ id: string } | null>(null);
  // The loop and handlers read the latest scene and session without re-subscribing.
  const sceneRef = useRef(scene);
  const sessionRef = useRef(session);
  const [frame, setFrame] = useState<Frame | null>(null);

  // WebKit paints a foreignObject video above the level. Keep the sky in HTML
  // under this SVG, fitted to the playable frame as the camera moves.
  useEffect(() => {
    if (!htmlSky) return;
    const svg = svgRef.current;
    const host = skyHostRef.current;
    if (!svg || !host) return;
    const apply = (next: { left: number; top: number; w: number; h: number }) => {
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
        Math.abs(prev.left - next.left) <= 0.5 &&
        Math.abs(prev.top - next.top) <= 0.5 &&
        Math.abs(prev.w - next.w) <= 0.5 &&
        Math.abs(prev.h - next.h) <= 0.5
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
  }, [htmlSky, frame, size.w, size.h]);

  useEffect(() => {
    sceneRef.current = scene;
    sessionRef.current = session;
  }, [scene, session]);

  // A fresh run only when the level itself changes (travel brings its own).
  useEffect(() => {
    indexRef.current = index;
    if (pendingRef.current?.id === level.id) pendingRef.current = null;
    else stateRef.current = base ? createState(sceneRef.current ?? base) : null;
    pullRef.current = null;
    accRef.current = 0;
    // Arriving in a level whose Enter point must be caught: make the warp available.
    if (originOf(level)?.mustCatch && !sessionRef.current.anachrometer) {
      dispatch({ type: "session", patch: { anachrometer: true } });
    }
    setFrame(
      stateRef.current ? { state: stateRef.current, whole: 0, pull: null, cam: null } : null,
    );
  }, [base, index, level.id]);

  /**
   * Put the ship in `target` (a level index) with a ready state. The
   * session's added Borealis belong to the level they were added in, so a
   * change of level drops them.
   */
  function switchLevel(
    target: number,
    make: (scene: PlaytestScene) => PlaytestState,
  ): boolean {
    const next = levels[target];
    const scene = next ? routeScenes.get(next.id) : null;
    if (!next || !scene) return false;
    const changed = target !== indexRef.current;
    if (changed) {
      dispatch({ type: "gem", op: "clear" });
      sceneRef.current = scene;
      pendingRef.current = { id: next.id };
      indexRef.current = target;
      setIndex(target);
    }
    stateRef.current = make(changed ? scene : (sceneRef.current ?? scene));
    pullRef.current = null;
    accRef.current = 0;
    return true;
  }

  // Added Borealis join, move or leave the running flight without a reset.
  useEffect(() => {
    if (!stateRef.current) return;
    stateRef.current = syncExtras(stateRef.current, session.extraBorealis);
  }, [session.extraBorealis]);

  // Fixed-step loop on refs, one React render per frame. While a warp is held
  // the ship runs at WARP_TIME_SCALE and the Borealis keep real time.
  useEffect(() => {
    if (!base) return;
    let raf = 0;
    let last = performance.now();
    accRef.current = 0;
    const loop = (now: number) => {
      const real = Math.min(MAX_FRAME, (now - last) / 1000);
      last = now;
      const live = sceneRef.current;
      let current = stateRef.current;
      if (current && live) {
        const warping = current.warp !== null;
        accRef.current += real * (warping ? WARP_TIME_SCALE : 1);
        while (accRef.current >= FIXED_DT) {
          accRef.current -= FIXED_DT;
          current = advance(live, current, { gems: current.warp === null });
          if (current.departed) break;
        }
        if (current.departed) {
          const here = levels[indexRef.current]!;
          const arrival = arrive(levels, routeScenes, here, current.departed, current.body);
          const before = current;
          if ("error" in arrival) {
            current = resetState(live, { ...before, departed: null }, arrival.error);
          } else if (arrival.index === indexRef.current) {
            // Back into the same level: a soft re-entry keeps the run and its Borealis.
            current = reenterLevel(before, arrival.body, "Looped back in");
            stateRef.current = current;
          } else {
            const prev = before;
            const ok = switchLevel(arrival.index, (scene) =>
              enterLevel(scene, prev, arrival.body, `Entered ${levels[arrival.index]!.id}`),
            );
            current = ok ? stateRef.current! : resetState(live, { ...before, departed: null });
          }
          // An entrance that must be caught is unplayable without the warp.
          if (!("error" in arrival) && arrival.mustCatch && !sessionRef.current.anachrometer) {
            dispatch({ type: "session", patch: { anachrometer: true } });
          }
          accRef.current = 0;
        }
        if (current.warp) {
          current = tickBorealis(current, real);
          if (warpStartRef.current === 0) warpStartRef.current = now;
        } else {
          warpStartRef.current = 0;
        }
        stateRef.current = current;
        const renderState = previewPlaytestSubstep(live, current, accRef.current);
        const whole = renderState.warp
          ? wholePulseAmount((now - warpStartRef.current) / 1000)
          : 0;
        let cam: CameraWindow | null = null;
        if (live.view === "wide") {
          const world = svgViewFor(live.regionId);
          const ship = toSvg(renderState.body.x, renderState.body.y, live.regionId);
          const prev = camRef.current;
          const state =
            prev && prev.scene === live
              ? stepCamera(prev.state, {
                  world,
                  ship,
                  calm:
                    renderState.body.restingOn !== null &&
                    pullRef.current === null &&
                    renderState.warp === null,
                  dt: real,
                })
              : cameraStart(world, ship);
          camRef.current = { scene: live, state };
          cam = windowOf(state, world);
        } else {
          camRef.current = null;
        }
        const nextFrame: Frame = {
          state: renderState,
          whole,
          pull: pullRef.current,
          cam,
        };
        setFrame((prev) =>
          prev && sameRestingFrame(prev, nextFrame) ? prev : nextFrame,
        );
      }
      raf = window.requestAnimationFrame(loop);
    };
    raf = window.requestAnimationFrame(loop);
    return () => window.cancelAnimationFrame(raf);
    // `switchLevel` only reads refs and stable props; the loop restarts per level.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [base, levels, routeScenes]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      const live = sceneRef.current;
      const run = stateRef.current;
      if (e.key.toLowerCase() !== "r" || !live || !run) return;
      e.preventDefault();
      if (e.shiftKey && indexRef.current !== startIndex) {
        const prev = run;
        switchLevel(startIndex, (scene) => ({
          ...enterLevel(scene, prev, scene.start),
          resets: prev.resets + 1,
        }));
        return;
      }
      stateRef.current = resetState(live, run);
      pullRef.current = null;
      accRef.current = 0;
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [levels, routeScenes, startIndex]);

  function viewPoint(e: { clientX: number; clientY: number }): Pt {
    const ctm = svgRef.current?.getScreenCTM();
    if (!ctm) return { x: 0, y: 0 };
    const inv = ctm.inverse();
    return {
      x: inv.a * e.clientX + inv.c * e.clientY + inv.e,
      y: inv.b * e.clientX + inv.d * e.clientY + inv.f,
    };
  }

  function dragOf(from: Pt, to: Pt): Pt {
    const { sx, sy } = scaleOf(view);
    return { x: (to.x - from.x) * sx, y: -(to.y - from.y) * sy };
  }

  function onPointerDown(e: ReactPointerEvent<SVGSVGElement>) {
    if (e.button !== 0 || !scene || session.borealisTool) return;
    let current = stateRef.current;
    if (!current || current.cleared || current.departed || current.shatter > 0) return;
    if (!current.body.restingOn) {
      // Mid-flight: only an Anachrometer warp opens an aim.
      if (!canEngageWarp(current, session.anachrometer)) return;
      if (accRef.current > 1e-6) {
        current = previewPlaytestSubstep(scene, current, accRef.current);
        accRef.current = 0;
      }
      if (!canEngageWarp(current, session.anachrometer)) return;
      current = engageWarpState(current, session.anachrometer);
      stateRef.current = current;
      warpStartRef.current = 0;
    }
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      // Synthetic pointers have nothing to capture.
    }
    pullRef.current = { from: viewPoint(e), drag: { x: 0, y: 0 } };
  }

  function onPointerMove(e: ReactPointerEvent<SVGSVGElement>) {
    const active = pullRef.current;
    if (!active) return;
    pullRef.current = { from: active.from, drag: dragOf(active.from, viewPoint(e)) };
  }

  function onPointerUp(e: ReactPointerEvent<SVGSVGElement>) {
    const active = pullRef.current;
    if (!active || !scene) return;
    pullRef.current = null;
    const drag = dragOf(active.from, viewPoint(e));
    let current = stateRef.current;
    if (current) {
      if (!current.body.restingOn && accRef.current > 1e-6) {
        current = previewPlaytestSubstep(scene, current, accRef.current);
        accRef.current = 0;
      }
      stateRef.current = fire(scene, current, drag);
    }
  }

  /** Borealis cursor: click adds or selects, double-click removes. */
  function onClick(e: ReactMouseEvent<SVGSVGElement>) {
    if (!session.borealisTool) return;
    const action = cursorAction(view, session.extraBorealis, viewPoint(e), e.detail);
    if (action.kind === "add") dispatch({ type: "gem", op: "add", x: action.x, y: action.y });
    else if (action.kind === "select") dispatch({ type: "session", patch: { selectedGem: action.id } });
    else if (action.kind === "remove") dispatch({ type: "gem", op: "remove", id: action.id });
  }

  const state = frame?.state ?? null;
  const pull = frame?.pull ?? null;
  if (!scene || !state) {
    return (
      <div className="flex h-full items-center justify-center text-sm text-zinc-400">
        This level cannot be played yet.
      </div>
    );
  }

  const pad = 14;
  // A wide level is seen through the camera window. Every other level shows its whole frame.
  const cam = frame?.cam ?? null;
  const box = cam ?? {
    x: outer.x0 - pad,
    y: outer.y0 - pad,
    w: outer.x1 - outer.x0 + pad * 2,
    h: outer.y1 - outer.y0 + pad * 2,
  };
  const ship = toSvg(state.body.x, state.body.y, scene.regionId);
  const chartHome = state.warp ? WARP_BAND_ID : null;
  let chart: ReturnType<typeof chartShot> | null = null;
  if (pull && (state.body.restingOn || state.warp)) {
    const chartKey = `${state.body.restingOn ?? chartHome ?? ""}|${Math.round(state.body.x * 4)}|${Math.round(state.body.y * 4)}|${Math.round(pull.drag.x * 4)}|${Math.round(pull.drag.y * 4)}`;
    const cached = chartCacheRef.current;
    if (cached && cached.scene === scene && cached.key === chartKey) {
      chart = cached.value;
    } else {
      chart = chartShot(scene, state.body, pull.drag, chartHome);
      chartCacheRef.current = { scene, key: chartKey, value: chart };
    }
  }
  const remaining = state.total - state.collected;
  const exitLit = remaining === 0;

  // The interval the HUD asks for: the container the ship is in, else the level's own.
  const zone = zoneAt(level, state.body);
  const quest = zone ? (quests.get(zone.id) ?? null) : null;
  const levelInterval = routeId ? (eventsFor(routeId, level.id).tonation ?? null) : null;
  const interval: PlayInterval | null = quest
    ? { source: "container", id: quest.id, label: quest.label, pitches: quest.pitches }
    : levelInterval && intervalHudPitches(levelInterval)
      ? { source: "level", id: level.id, label: levelInterval.label, pitches: levelInterval.pitches }
      : null;

  return (
    <div
      className="notehead-page relative overflow-hidden"
      style={{ minHeight: 0, height: "100%", display: "block" }}
      data-testid="playtest"
      data-cleared={state.cleared}
      data-level-id={level.id}
    >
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
          }}
        >
          <VideoSky
            layer
            crossfade={false}
            skyId={level.sky}
            portrait={view === "portrait"}
            width={size.w}
            height={size.h}
          />
        </div>
      )}
      <svg
        ref={svgRef}
        data-testid="playtest-canvas"
        viewBox={`${box.x} ${box.y} ${box.w} ${box.h}`}
        width="100%"
        height="100%"
        style={{
          touchAction: "none",
          display: "block",
          position: "relative",
          zIndex: 1,
          cursor: session.borealisTool ? "crosshair" : state.body.restingOn || state.warp ? "grab" : "default",
        }}
        onClick={onClick}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerCancel={onPointerUp}
      >
        {htmlSky ? (
          <>
            <rect x={outer.x0} y={outer.y0} width={outer.x1 - outer.x0} height={-outer.y0} fill="#05080f" />
            <rect x={outer.x0} y={size.h} width={outer.x1 - outer.x0} height={outer.y1 - size.h} fill="#05080f" />
            <rect x={outer.x0} y={0} width={-outer.x0} height={size.h} fill="#05080f" />
            <rect x={size.w} y={0} width={outer.x1 - size.w} height={size.h} fill="#05080f" />
          </>
        ) : (
          <>
            <rect
              x={outer.x0}
              y={outer.y0}
              width={outer.x1 - outer.x0}
              height={outer.y1 - outer.y0}
              fill="#05080f"
            />
            <rect x={0} y={0} width={size.w} height={size.h} fill="#0b111d" />
            <VideoSky
              crossfade={false}
              skyId={level.sky}
              portrait={view === "portrait"}
              width={size.w}
              height={size.h}
            />
          </>
        )}

        <g pointerEvents="none">
          {preview.masses.map((mass) => (
            <TerrainMass
              key={mass.id}
              mass={mass}
              style={level.terrainStyle}
              scope="play"
              testId={`play-${mass.id}`}
            />
          ))}

          {preview.ledges.map((ledge) => {
            const [a, b] = bandEndsView(view, ledge);
            const flat = ledge.kind === "band" && !ledge.slope;
            const hot = state.body.restingOn === ledge.id;
            return flat ? (
              <Band
                key={ledge.id}
                x0={a.x}
                x1={b.x}
                y={a.y}
                sag={{ x: 0, y: hot ? 1.5 : 0 }}
                hot={hot}
                testId={`play-band-${ledge.id}`}
              />
            ) : (
              <line
                key={ledge.id}
                className={
                  ledge.kind === "void"
                    ? "notehead-void"
                    : ledge.kind === "band"
                      ? "notehead-band"
                      : "notehead-tread"
                }
                x1={a.x}
                y1={a.y}
                x2={b.x}
                y2={b.y}
                strokeWidth={ledge.kind === "block" ? 3.4 : undefined}
              />
            );
          })}

          {(level.containers ?? []).map((c) => {
            const on = zone?.key === c.key;
            const pts = c.points.map((pt) => toView(view, pt));
            const top = pts.reduce((best, pt) => (pt.y < best.y ? pt : best), pts[0]!);
            return (
              <g key={c.key} data-testid={`play-container-${c.key}`} data-active={on}>
                <path
                  d={`${pts.map((pt, i) => `${i === 0 ? "M" : "L"} ${pt.x.toFixed(2)} ${pt.y.toFixed(2)}`).join(" ")} Z`}
                  fill="#8fe3c0"
                  fillOpacity={on ? 0.08 : 0.02}
                  stroke="#8fe3c0"
                  strokeWidth={on ? 0.9 : 0.5}
                  strokeDasharray="3 2.5"
                  opacity={on ? 0.9 : 0.45}
                />
                <text x={top.x} y={top.y - 3} fontSize={4.2} textAnchor="middle" fill="#8fe3c0" opacity={on ? 0.95 : 0.55} fontFamily="ui-monospace, monospace">
                  {c.name || c.id}
                </text>
              </g>
            );
          })}

          {state.borealis.map((gem) => (
            <BorealisMark
              key={gem.id}
              x={gem.x}
              y={gem.y}
              pitch={gem.pitch}
              collected={gem.collected}
              regionId={scene.regionId}
              testId={`play-borealis-${gem.id}`}
            />
          ))}

          {level.exits.map((exit) => {
            const [a, b] = exitSegmentView(view, exit);
            const zone = preview.exitZones.find((z) => z.id === exit.id)?.zone ?? null;
            // A door to another level is never locked by Borealis.
            const lit = exitLit || exit.to !== undefined;
            return (
              <g key={exit.id}>
                <line
                  x1={a.x}
                  y1={a.y}
                  x2={b.x}
                  y2={b.y}
                  stroke="#c4a0f5"
                  strokeWidth={2}
                  strokeLinecap="round"
                  opacity={lit ? 0.8 : 0.2}
                />
                {zone && <ExitMark zone={zone} lit={lit} />}
              </g>
            );
          })}

          {state.warp && (() => {
            const [a, b] = bandEndsView(view, state.warp);
            return <Band x0={a.x} x1={b.x} y={a.y} sag={{ x: 0, y: 0 }} hot testId="play-warp-band" />;
          })()}

          {session.selectedGem &&
            (() => {
              const gem = state.borealis.find((g) => g.id === session.selectedGem);
              if (!gem) return null;
              const at = toSvg(gem.x, gem.y, scene.regionId);
              return (
                <circle
                  cx={at.x}
                  cy={at.y}
                  r={6}
                  fill="none"
                  stroke="#9fd4ff"
                  strokeWidth={0.6}
                  strokeDasharray="1.5 1.5"
                  data-testid="play-gem-selected"
                />
              );
            })()}

          {chart && <Trajectory points={chart.points} apex={chart.apex} regionId={scene.regionId} />}
          {pull && (
            <line
              x1={ship.x}
              y1={ship.y}
              x2={ship.x - (pull.drag.x / scaleOf(view).sx)}
              y2={ship.y + (pull.drag.y / scaleOf(view).sy)}
              stroke="#9fd4ff"
              strokeWidth={0.6}
              strokeDasharray="1.5 1.5"
              opacity={0.7}
            />
          )}

          {state.shatter > 0 ? (
            <ShipBreach
              cx={ship.x}
              cy={ship.y}
              rx={8}
              ry={6}
              regionId={scene.regionId}
              testId="playtest-ship-breach"
            />
          ) : (
            <Ship
              cx={ship.x}
              cy={ship.y}
              rx={8}
              ry={6}
              look={lookFor(state, frame?.whole ?? 0)}
              testId="playtest-ship"
              regionId={scene.regionId}
            />
          )}
        </g>
      </svg>

      <PlayHud
        state={state}
        session={session}
        inRoute={levels.length > 1}
        interval={interval}
      />

      {state.cleared && (
        <div className="absolute inset-0 flex items-center justify-center bg-zinc-950/70">
          <div className="rounded border border-emerald-400/60 bg-zinc-900 px-6 py-5 text-center text-zinc-100" data-testid="playtest-cleared">
            <div className="text-lg font-semibold text-emerald-200">Level cleared</div>
            <div className="mt-1 font-mono text-xs text-zinc-400">
              {state.shots} shots · {state.hardHits} hard hits · {state.resets} resets
            </div>
            <div className="mt-4 flex justify-center gap-2">
              <button
                type="button"
                className="rounded border border-zinc-600 bg-zinc-800 px-3 py-1 text-sm hover:bg-zinc-700"
                onClick={() => {
                  if (index !== startIndex) {
                    switchLevel(startIndex, (scene) => createState(scene));
                    return;
                  }
                  const live = sceneRef.current;
                  if (live) stateRef.current = createState(live);
                }}
              >
                Play again
              </button>
              <button
                type="button"
                className="rounded border border-zinc-600 bg-zinc-800 px-3 py-1 text-sm hover:bg-zinc-700"
                onClick={onExit}
              >
                Back to editor
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

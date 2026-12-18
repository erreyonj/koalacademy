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
import { RegionFade, useRegionFade } from "../../notehead/components/RegionFade";
import { TerrainMass } from "../../notehead/components/TerrainMass";
import { LevelSky } from "../../notehead/components/Sky";
import { skyTheme } from "../../notehead/modules/sky-bgs";
import { BorealisMark } from "../../notehead/components/Borealis";
import { ExitMark } from "../../notehead/components/ExitZone";
import { WatcherMark } from "../../notehead/components/WatcherMark";
import { WatcherAbsorbShots, WatcherFlightShots } from "../../notehead/components/WatcherShots";
import { anachronDt, shipAvatar, watcherAvatar } from "../../notehead/modules/avatar";
import {
  resolveTempo,
  liveWatchers,
  nextDownbeat,
  stepWatcherShots,
  stepWatchers,
  watcherTouchesShip,
  WATCHER_TOUCH_GRACE,
  type WatcherMotion,
  type WatcherShot,
} from "../../notehead/modules/watchers";
import { Ship, type ShipLook } from "../../notehead/components/Ship";
import { ShipDissolve } from "../../notehead/components/ShipDissolve";
import { TailStick, type TailChoice } from "../../notehead/components/TailStick";
import { Trajectory } from "../../notehead/components/Trajectory";
import { VoidRibbon } from "../../notehead/components/VoidRibbon";
import { WarpBand } from "../../notehead/components/WarpBand";
import {
  WARP_BAND_ID,
  WARP_TIME_SCALE,
  followWarpBand,
  wholePulseAmount,
} from "../../notehead/modules/anachrometer";
import {
  alignStealthMetronome,
  playHullHit,
  startStealthMetronome,
  stopStealthMetronome,
} from "../../notehead/modules/audio";
import { REST_GLOW } from "../../notehead/modules/momentum";
import { settingsStore } from "../../notehead/modules/settings";
import {
  STEALTH_CAP,
  disengageStealth,
  idleStealth,
  stealthOpacity,
  stepStealth,
  toggleStealth,
  type StealthState,
} from "../../notehead/modules/stealth";
import {
  cameraStart,
  cameraZoomedOut,
  recallCamera,
  stepCamera,
  windowOf,
  type CameraState,
  type CameraWindow,
} from "../../notehead/modules/camera";
import {
  FIXED_DT,
  hullRadii,
  isDockableBand,
  isSlopedStep,
  ledgeById,
  step,
  svgViewFor,
  toSvg,
} from "../../notehead/modules/sim";
import type { Borealis } from "../../notehead/modules/borealis";
import { questIdsByGem, regenSecondsLeft, tickQuests } from "../../notehead/modules/quests";
import { emptyAttempt, intervalHudPitches } from "../../notehead/modules/tonation";
import { eventsFor } from "../../notehead/routes/events";
import { previewLevel } from "../adapter";
import { gemKey, questsOf, zoneAt } from "../containers";
import {
  adoptTonation,
  collectedSince,
  creditGems,
  emptyPlayBank,
  restoreRegenerated,
  withQuestHeld,
  type PlayBank,
} from "./bank";
import { bandEndsView, outerRect, scaleOf, toView, viewSizeOf, voidInwardView } from "../geometry";
import { originOf } from "../model";
import type { Action, PlaySession } from "../store";
import type { LevelFile, Pt } from "../types";
import { cursorAction } from "./cursor";
import type { NotePulse } from "../../notehead/components/IntervalHud";
import { PlayHud, type PlayInterval } from "./PlayHud";
import { arrive, buildRouteScenes, enterLevel, reenterLevel } from "./route";
import { handoffNotice, handoffOf } from "../../notehead/routes/switch";
import {
  advance,
  canEngageWarp,
  chartShot,
  collectedClear,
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

/** Notices `advance` sets when it respawns the level's Borealis in place. */
const LEVEL_RETRY_NOTICE = new Set([
  "Out of bounds.",
  "Void.",
  "Stuck on rock.",
  "Left early. Collect every Borealis first.",
]);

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
  /** Level clock for avatars that ignore the Anachrometer. */
  worldClock: number;
  shots: readonly WatcherShot[];
}

function shotFrameKey(shots: readonly WatcherShot[]): string {
  let key = "";
  for (const shot of shots) {
    key += `${shot.id}:${shot.phase}:${shot.x.toFixed(1)},${shot.y.toFixed(1)};`;
  }
  return key;
}

function sameRestingFrame(prev: Frame, next: Frame): boolean {
  if (prev.whole !== next.whole || prev.pull !== next.pull || prev.worldClock !== next.worldClock) {
    return false;
  }
  if (shotFrameKey(prev.shots) !== shotFrameKey(next.shots)) return false;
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

function lookFor(
  state: PlaytestState,
  whole: number,
  stealth: StealthState,
  stealthClock: number,
): ShipLook {
  const { vx, vy } = state.body;
  const speed = Math.hypot(vx, vy);
  const still = settingsStore.get().reduceMotion;
  const glow =
    speed < 60
      ? REST_GLOW
      : {
          ...REST_GLOW,
          angle: Math.atan2(-vy, vx),
          lift: Math.max(-1, Math.min(1, vy / 620)),
          energy: Math.min(1, speed / 1500),
        };
  return {
    glow,
    clock: state.clock,
    still,
    whole,
    stealthAlpha: stealth.engaged
      ? stealthOpacity(stealthClock, still)
      : undefined,
  };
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
 * Collecting banks Tonation the way the game does: a gem inside a container
 * advances that container and pays its payout (0 when the container has none);
 * a gem outside every container feeds the level interval. Each pays once.
 */
export function PlaytestView({
  levels,
  startIndex,
  session,
  dispatch,
  onExit,
  routeId = null,
  completeOnCollect = false,
}: {
  levels: readonly LevelFile[];
  startIndex: number;
  /** The route's name, for the events table the game reads level intervals from. */
  routeId?: string | null;
  /** Workshop: the clear screen appears once three Borealis are collected. */
  completeOnCollect?: boolean;
  session: PlaySession;
  dispatch: (action: Action) => void;
  onExit: () => void;
}) {
  const routeScenes = useMemo(() => buildRouteScenes(levels), [levels]);
  const quests = useMemo(() => questsOf(levels), [levels]);
  const questByGem = useMemo(() => questIdsByGem(quests), [quests]);
  const questsRef = useRef(quests);
  const questByGemRef = useRef(questByGem);
  const routeIdRef = useRef(routeId);
  questsRef.current = quests;
  questByGemRef.current = questByGem;
  routeIdRef.current = routeId;
  const bankRef = useRef<PlayBank>(emptyPlayBank());
  const noteRef = useRef<string | null>(null);
  const hudKeyRef = useRef("");
  const [bankHud, setBankHud] = useState<{ note: string | null; regen: Record<string, number> }>({
    note: null,
    regen: {},
  });
  const notePulseSeqRef = useRef(0);
  const [notePulse, setNotePulse] = useState<NotePulse | null>(null);
  const [index, setIndex] = useState(startIndex);
  const regionFade = useRegionFade();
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
  const stateRef = useRef<PlaytestState | null>(null);
  const pullRef = useRef<Pull | null>(null);
  const accRef = useRef(0);
  /** Level clock. Warp scales the ship accumulator, not this. */
  const worldClockRef = useRef(0);
  const watcherMotionRef = useRef<WatcherMotion[]>([]);
  const watcherShotsRef = useRef<WatcherShot[]>([]);
  const watcherClockPrevRef = useRef(0);
  const watcherTouchGraceRef = useRef(0);
  const [runHull, setRunHull] = useState(session.hull);
  const [tailRadialOpen, setTailRadialOpen] = useState(false);
  const tailRadialOpenRef = useRef(false);
  const [stealth, setStealth] = useState<StealthState>(idleStealth);
  const [armedTail, setArmedTail] = useState<TailChoice | null>(null);
  const stealthRef = useRef<StealthState>(idleStealth());
  const stealthClockRef = useRef(0);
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
  const completeOnCollectRef = useRef(completeOnCollect);
  completeOnCollectRef.current = completeOnCollect;
  const [frame, setFrame] = useState<Frame | null>(null);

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
    worldClockRef.current = 0;
    watcherMotionRef.current = [];
    watcherShotsRef.current = [];
    watcherClockPrevRef.current = 0;
    watcherTouchGraceRef.current = 0;
    syncTailMusicClock();
    // Arriving in a level whose Enter point must be caught: make the warp available.
    if (originOf(level)?.mustCatch && !sessionRef.current.anachrometer) {
      dispatch({ type: "session", patch: { anachrometer: true } });
    }
    setFrame(
      stateRef.current
        ? { state: stateRef.current, whole: 0, pull: null, cam: null, worldClock: 0, shots: [] }
        : null,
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
  ): "fade" | "now" | "miss" {
    const next = levels[target];
    const scene = next ? routeScenes.get(next.id) : null;
    if (!next || !scene) return "miss";
    const changed = target !== indexRef.current;
    const commit = () => {
      if (changed) {
        dispatch({ type: "gem", op: "clear" });
        sceneRef.current = scene;
        pendingRef.current = { id: next.id };
        indexRef.current = target;
        setIndex(target);
        if (tailMusicOnRef.current) {
          alignStealthMetronome(resolveTempo(next.tempo));
        } else if (tailMusicAtRef.current !== null) {
          tailMusicAtRef.current = 0;
        }
      }
      let nextState = make(changed ? scene : (sceneRef.current ?? scene));
      if (changed) {
        // A new level starts its interval over. Container quests carry across.
        bankRef.current = { ...bankRef.current, attempt: emptyAttempt() };
        nextState = withQuestHeld(nextState, bankRef.current.quests, next.id);
      }
      stateRef.current = nextState;
      pullRef.current = null;
      accRef.current = 0;
    };
    // Same level: no picture change. A different level fades first, and the
    // caller keeps painting the exit until `commit` lands under the veil.
    if (!changed) {
      commit();
      return "now";
    }
    regionFade.play(commit);
    return "fade";
  }

  const publishStealth = (next: StealthState) => {
    const prev = stealthRef.current;
    stealthRef.current = next;
    if (
      prev.engaged !== next.engaged ||
      Math.floor(prev.gauge) !== Math.floor(next.gauge)
    ) {
      setStealth(next);
    }
  };

  const tailMusicOnRef = useRef(false);
  const tailMusicAtRef = useRef<number | null>(null);

  const syncTailMusicClock = () => {
    if (tailMusicOnRef.current) {
      alignStealthMetronome(resolveTempo(levels[indexRef.current]?.tempo));
    } else if (tailMusicAtRef.current !== null) {
      tailMusicAtRef.current = 0;
    }
  };

  const startTailMusic = () => {
    if (tailMusicOnRef.current) return;
    tailMusicOnRef.current = true;
    tailMusicAtRef.current = null;
    startStealthMetronome(resolveTempo(levels[indexRef.current]?.tempo));
  };
  const startTailMusicRef = useRef(startTailMusic);
  startTailMusicRef.current = startTailMusic;

  const armTail = (tail: TailChoice) => {
    setArmedTail(tail);
    if (tail === "eighth") {
      if (tailMusicOnRef.current || tailMusicAtRef.current !== null) return;
      tailMusicAtRef.current = nextDownbeat(
        worldClockRef.current,
        resolveTempo(levels[indexRef.current]?.tempo),
      );
      return;
    }
    tailMusicAtRef.current = null;
    if (!tailMusicOnRef.current) return;
    tailMusicOnRef.current = false;
    stopStealthMetronome();
  };
  const publishStealthRef = useRef(publishStealth);
  publishStealthRef.current = publishStealth;

  const openTailRadial = () => {
    if (tailRadialOpenRef.current) return;
    if (pullRef.current) return;
    tailRadialOpenRef.current = true;
    setTailRadialOpen(true);
  };
  const closeTailRadial = () => {
    if (!tailRadialOpenRef.current) return;
    tailRadialOpenRef.current = false;
    setTailRadialOpen(false);
  };
  const engageTail = (tail: TailChoice) => {
    stealthClockRef.current = 0;
    if (tail === "none") {
      if (stealthRef.current.engaged) publishStealth(disengageStealth(stealthRef.current));
      return;
    }
    publishStealth(toggleStealth(stealthRef.current));
  };

  useEffect(() => () => stopStealthMetronome(), []);

  // Added Borealis join, move or leave the running flight without a reset.
  useEffect(() => {
    if (!stateRef.current) return;
    stateRef.current = syncExtras(stateRef.current, session.extraBorealis);
  }, [session.extraBorealis]);

  /** Newly collected gems bank Tonation with the game's container and level rules. */
  function creditCollects(before: readonly Borealis[], after: readonly Borealis[]) {
    const level = levels[indexRef.current];
    if (!level) return;
    const authored = new Set(level.borealis.map((gem) => gem.id));
    const fresh = collectedSince(before, after).filter(
      (gem) => questByGemRef.current.has(gemKey(level.id, gem.id)) || authored.has(gem.id),
    );
    if (fresh.length === 0) return;
    // A typed toolbar value wins until the next collect adds to it.
    bankRef.current = adoptTonation(bankRef.current, sessionRef.current.tonation);
    const route = routeIdRef.current;
    const credited = creditGems({
      bank: bankRef.current,
      levelId: level.id,
      gems: fresh,
      defs: questsRef.current,
      questByGem: questByGemRef.current,
      levelChallenge: route ? (eventsFor(route, level.id).tonation ?? null) : null,
    });
    bankRef.current = credited.bank;
    if (credited.pulse) {
      notePulseSeqRef.current += 1;
      setNotePulse({
        id: notePulseSeqRef.current,
        index: credited.pulse.index,
        pitch: credited.pulse.pitch,
        pitches: credited.pulse.pitches,
      });
    }
    if (credited.notice) noteRef.current = credited.notice;
    const value = bankRef.current.tonation.value;
    if (sessionRef.current.tonation !== value) {
      sessionRef.current = { ...sessionRef.current, tonation: value };
      dispatch({ type: "session", patch: { tonation: value } });
    }
  }

  function publishBankHud() {
    const regen: Record<string, number> = {};
    for (const id of questsRef.current.keys()) {
      const left = regenSecondsLeft(bankRef.current.quests, id);
      if (left !== null) regen[id] = left;
    }
    const note = noteRef.current;
    const key = `${note ?? ""}|${Object.entries(regen)
      .map(([id, left]) => `${id}:${left}`)
      .join(",")}`;
    if (key === hudKeyRef.current) return;
    hudKeyRef.current = key;
    setBankHud({ note, regen });
  }

  // Fixed-step loop on refs, one React render per frame. While a warp is held
  // the ship runs at WARP_TIME_SCALE. Borealis and Watchers keep real time.
  useEffect(() => {
    if (!base) return;
    let raf = 0;
    let last = performance.now();
    accRef.current = 0;
    const loop = (now: number) => {
      // The picture is fading. Leave the ship where the exit put it.
      if (regionFade.holding()) {
        last = now;
        raf = window.requestAnimationFrame(loop);
        return;
      }
      if (tailRadialOpenRef.current) {
        last = now;
        raf = window.requestAnimationFrame(loop);
        return;
      }
      const real = Math.min(MAX_FRAME, (now - last) / 1000);
      last = now;
      const live = sceneRef.current;
      let current = stateRef.current;
      if (current && live) {
        if (stealthRef.current.engaged || stealthRef.current.gauge < STEALTH_CAP) {
          if (stealthRef.current.engaged) stealthClockRef.current += real;
          publishStealthRef.current(stepStealth(stealthRef.current, real));
        }
        const warping = current.warp !== null;
        const warpScale = warping ? WARP_TIME_SCALE : 1;
        accRef.current += anachronDt(real, warpScale, shipAvatar);
        const watcherDt = anachronDt(real, warpScale, watcherAvatar);
        worldClockRef.current += watcherDt;
        const tailMusicAt = tailMusicAtRef.current;
        if (tailMusicAt !== null && worldClockRef.current >= tailMusicAt) {
          startTailMusicRef.current();
        }
        while (accRef.current >= FIXED_DT) {
          accRef.current -= FIXED_DT;
          const prevGems = current.borealis;
          const prevCollected = current.collected;
          current = advance(live, current, { gems: current.warp === null });
          creditCollects(prevGems, current.borealis);
          if (
            current.collected < prevCollected &&
            LEVEL_RETRY_NOTICE.has(current.notice ?? "")
          ) {
            // The flight put the gems back. The level interval starts over with them.
            bankRef.current = { ...bankRef.current, attempt: emptyAttempt() };
          }
          if (current.departed) break;
        }
        if (current.departed) {
          const here = levels[indexRef.current]!;
          const before = current;
          const hand = handoffOf(here.exits[current.departed.exit]);
          if (hand) {
            current = {
              ...before,
              departed: null,
              cleared: true,
              notice: handoffNotice(hand.routeId, hand.levelId),
            };
            stateRef.current = current;
          } else {
            const arrival = arrive(levels, routeScenes, here, current.departed, current.body);
            if ("error" in arrival) {
              bankRef.current = { ...bankRef.current, attempt: emptyAttempt() };
              current = withQuestHeld(
                resetState(live, { ...before, departed: null }, arrival.error),
                bankRef.current.quests,
                here.id,
              );
            } else if (arrival.index === indexRef.current) {
              // Back into the same level: a soft re-entry keeps the run and its Borealis.
              current = reenterLevel(before, arrival.body, "Looped back in");
              stateRef.current = current;
            } else {
              const prev = before;
              const switched = switchLevel(arrival.index, (scene) =>
                enterLevel(scene, prev, arrival.body, `Entered ${levels[arrival.index]!.id}`),
              );
              // "fade" keeps this exit frame on screen until the veil is opaque.
              current =
                switched === "now"
                  ? stateRef.current!
                  : switched === "fade"
                    ? prev
                    : resetState(live, { ...before, departed: null });
            }
            // An entrance that must be caught is unplayable without the warp.
            if (!("error" in arrival) && arrival.mustCatch && !sessionRef.current.anachrometer) {
              dispatch({ type: "session", patch: { anachrometer: true } });
            }
          }
          accRef.current = 0;
        }
        if (current.warp) {
          const prevGems = current.borealis;
          current = tickBorealis(current, real, live.regionId);
          creditCollects(prevGems, current.borealis);
          if (warpStartRef.current === 0) warpStartRef.current = now;
        } else {
          warpStartRef.current = 0;
        }
        const ticked = tickQuests(bankRef.current.quests, questsRef.current, real);
        if (ticked.quests !== bankRef.current.quests) {
          bankRef.current = { ...bankRef.current, quests: ticked.quests };
        }
        if (ticked.regenerated.length > 0) {
          const levelId = levels[indexRef.current]!.id;
          current = restoreRegenerated(
            current,
            live.borealis,
            questByGemRef.current,
            levelId,
            ticked.regenerated,
          );
          const label = questsRef.current.get(ticked.regenerated[0]!)?.label;
          if (label) noteRef.current = `${label} is back. Try the order again.`;
        }
        if (completeOnCollectRef.current && collectedClear(current)) {
          current = { ...current, cleared: true, notice: null };
        }
        stateRef.current = current;
        const watcherLevel = levels[indexRef.current];
        const watcherSpots = watcherLevel?.watchers ?? [];
        const watcherView = watcherLevel?.view ?? "portrait";
        watcherMotionRef.current = stepWatchers(
          watcherSpots,
          watcherMotionRef.current,
          watcherDt,
          watcherLevel?.tempo,
          watcherView,
          worldClockRef.current,
          current.body,
          stealthRef.current.engaged,
        );
        const reach = hullRadii(live.regionId);
        const hullRadius = Math.max(reach.rx, reach.ry);
        const shotStep = stepWatcherShots(
          watcherSpots,
          watcherMotionRef.current,
          watcherShotsRef.current,
          watcherDt,
          watcherLevel?.tempo,
          watcherView,
          worldClockRef.current,
          watcherClockPrevRef.current,
          current.body,
          hullRadius,
        );
        watcherShotsRef.current = shotStep.shots;
        watcherClockPrevRef.current = worldClockRef.current;
        let watcherHits = shotStep.hits;
        const shipBody = current.body;
        const touching = watcherMotionRef.current.some((motion) =>
          watcherTouchesShip(motion, shipBody, watcherView, hullRadius),
        );
        if (touching && worldClockRef.current >= watcherTouchGraceRef.current) {
          watcherHits += 1;
          watcherTouchGraceRef.current = worldClockRef.current + WATCHER_TOUCH_GRACE;
        }
        if (watcherHits > 0) {
          current = { ...current, hardHits: current.hardHits + watcherHits };
          stateRef.current = current;
          setRunHull((hull) => Math.max(0, hull - watcherHits));
          playHullHit();
        }
        publishBankHud();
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
          worldClock: worldClockRef.current,
          shots: watcherShotsRef.current,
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
      if (e.shiftKey) {
        const prev = run;
        bankRef.current = emptyPlayBank();
        noteRef.current = null;
        sessionRef.current = { ...sessionRef.current, tonation: 0 };
        dispatch({ type: "session", patch: { tonation: 0 } });
        publishBankHud();
        if (indexRef.current !== startIndex) {
          setRunHull(sessionRef.current.hull);
          watcherShotsRef.current = [];
          watcherClockPrevRef.current = 0;
          watcherTouchGraceRef.current = 0;
          switchLevel(startIndex, (scene) => ({
            ...enterLevel(scene, prev, scene.start),
            resets: prev.resets + 1,
          }));
          return;
        }
      }
      const levelId = levels[indexRef.current]!.id;
      bankRef.current = { ...bankRef.current, attempt: emptyAttempt() };
      stateRef.current = withQuestHeld(resetState(live, run), bankRef.current.quests, levelId);
      pullRef.current = null;
      accRef.current = 0;
      worldClockRef.current = 0;
      watcherMotionRef.current = [];
      watcherShotsRef.current = [];
      watcherClockPrevRef.current = 0;
      watcherTouchGraceRef.current = 0;
      setRunHull(sessionRef.current.hull);
      syncTailMusicClock();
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
    if (regionFade.holding()) return;
    if (tailRadialOpenRef.current) return;
    if (e.button !== 0 || !scene || session.borealisTool) return;
    const cam = camRef.current;
    if (cam && cam.scene === scene && cameraZoomedOut(cam.state)) {
      camRef.current = { scene, state: recallCamera(cam.state) };
      return;
    }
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
  if (!scene) {
    return (
      <div className="flex h-full items-center justify-center text-sm text-zinc-400">
        This level cannot be played yet.
      </div>
    );
  }
  if (!state) return <div className="h-full bg-zinc-950" />;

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
  const hull = hullRadii(scene.regionId);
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
    ? {
        source: "container",
        id: quest.id,
        label: quest.label,
        pitches: quest.pitches,
        payout: quest.payout,
      }
    : levelInterval && intervalHudPitches(levelInterval)
      ? {
          source: "level",
          id: level.id,
          label: levelInterval.label,
          pitches: levelInterval.pitches,
          payout: levelInterval.payout,
        }
      : null;
  const regenSeconds =
    interval?.source === "container" ? (bankHud.regen[interval.id] ?? null) : null;
  const shownPulse =
    notePulse &&
    interval &&
    notePulse.pitches &&
    notePulse.pitches.length === interval.pitches.length &&
    notePulse.pitches.every((pitch, i) => pitch === interval.pitches[i])
      ? notePulse
      : null;

  return (
    <div
      className="notehead-page relative overflow-hidden"
      style={{ minHeight: 0, height: "100%", display: "block" }}
      data-testid="playtest"
      data-cleared={state.cleared}
      data-level-id={level.id}
    >
      <div className="notehead-region-stage">
      <svg
        ref={svgRef}
        data-testid="playtest-canvas"
        data-sky={skyTheme(level.sky).id}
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
        <rect
          x={outer.x0}
          y={outer.y0}
          width={outer.x1 - outer.x0}
          height={outer.y1 - outer.y0}
          fill={skyTheme(level.sky).top}
        />
        <LevelSky width={size.w} height={size.h} seedKey={level.id} skyId={level.sky} />

        <g pointerEvents="none">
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
                invert={skyTheme(level.sky).invert === true}
                testId={`play-void-${ledge.id}`}
              />
            );
          })}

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
            ) : ledge.kind === "void" ? null : (
              <line
                key={ledge.id}
                className={ledge.kind === "band" ? "notehead-band" : "notehead-tread"}
                x1={a.x}
                y1={a.y}
                x2={b.x}
                y2={b.y}
                strokeWidth={ledge.kind === "block" ? 3.4 : undefined}
              />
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

          {liveWatchers(
            level.watchers ?? [],
            level.tempo,
            level.view,
            frame?.worldClock ?? 0,
            state.body,
            watcherMotionRef.current,
            stealth.engaged,
          ).map(
            (w) => {
              const at = toSvg(w.x, w.y, scene.regionId);
              return (
                <WatcherMark
                  key={w.id}
                  x={at.x}
                  y={at.y}
                  facing={w.facing}
                  alert={w.alert}
                  testId={`play-watcher-${w.id}`}
                />
              );
            },
          )}

          <WatcherFlightShots shots={frame?.shots ?? []} regionId={scene.regionId} />

          {level.exits.map((exit) => {
            if (!exit.route?.trim() && levels.some((entry) => entry.id === exit.to && entry.hidden)) {
              return null;
            }
            const zone = preview.exitZones.find((z) => z.id === exit.id)?.zone ?? null;
            // A door to another level is never locked by Borealis.
            const lit = exitLit || exit.to !== undefined;
            return zone ? <ExitMark key={exit.id} zone={zone} lit={lit} /> : null;
          })}

          {state.warp && (
            <WarpBand
              cx={ship.x}
              cy={ship.y}
              rx={hull.rx}
              ry={hull.ry}
              regionId={scene.regionId}
              glow={
                lookFor(
                  state,
                  frame?.whole ?? 0,
                  stealth,
                  stealthClockRef.current,
                ).glow
              }
              testId="play-warp-band"
            />
          )}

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
            <ShipDissolve
              cx={ship.x}
              cy={ship.y}
              rx={hull.rx}
              ry={hull.ry}
              regionId={scene.regionId}
              testId="playtest-ship-dissolve"
            />
          ) : (
            <Ship
              cx={ship.x}
              cy={ship.y}
              rx={hull.rx}
              ry={hull.ry}
              look={lookFor(
                state,
                frame?.whole ?? 0,
                stealth,
                stealthClockRef.current,
              )}
              testId="playtest-ship"
              regionId={scene.regionId}
            />
          )}
          <WatcherAbsorbShots
            shots={frame?.shots ?? []}
            cx={ship.x}
            cy={ship.y}
            regionId={scene.regionId}
            rx={hull.rx}
            ry={hull.ry}
          />
        </g>
      </svg>
      <TailStick
        variant="overlay"
        open={tailRadialOpen}
        engaged={stealth.engaged}
        onLockOpen={openTailRadial}
        onClose={closeTailRadial}
        onArm={armTail}
        onEngage={engageTail}
      />
      <RegionFade phase={regionFade.phase} />
      </div>

      <PlayHud
        state={state}
        session={session}
        inRoute={levels.length > 1}
        interval={interval}
        bankNote={bankHud.note}
        regenSeconds={regenSeconds}
        stealth={stealth}
        armedTail={armedTail}
        hullNow={runHull}
        notePulse={shownPulse}
      />

      {state.cleared && (
        <div className="absolute inset-0 z-[3] flex items-center justify-center bg-zinc-950/70">
          <div className="rounded border border-emerald-400/60 bg-zinc-900 px-6 py-5 text-center text-zinc-100" data-testid="playtest-cleared">
            <div className="text-lg font-semibold text-emerald-200">{state.notice ?? "Level cleared"}</div>
            <div className="mt-1 font-mono text-xs text-zinc-400">
              {state.shots} shots · {state.hardHits} hard hits · {state.resets} resets
            </div>
            <div className="mt-4 flex justify-center gap-2">
              <button
                type="button"
                className="rounded border border-zinc-600 bg-zinc-800 px-3 py-1 text-sm hover:bg-zinc-700"
                onClick={() => {
                  setRunHull(session.hull);
                  if (index !== startIndex) {
                    switchLevel(startIndex, (scene) => createState(scene));
                    return;
                  }
                  const live = sceneRef.current;
                  if (live) {
                    stateRef.current = createState(live);
                    worldClockRef.current = 0;
                    watcherMotionRef.current = [];
                    watcherShotsRef.current = [];
                    watcherClockPrevRef.current = 0;
                    watcherTouchGraceRef.current = 0;
                    setRunHull(sessionRef.current.hull);
                    syncTailMusicClock();
                  }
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

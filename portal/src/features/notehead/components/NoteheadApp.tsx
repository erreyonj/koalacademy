"use client";

import {
  type PointerEvent as ReactPointerEvent,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { Info, Menu } from "lucide-react";
import { useIdleAttract } from "../hooks/useIdleAttract";
import { useIdleClass } from "../hooks/useIdleClass";
import { useSettings } from "../hooks/useSettings";
import { effectiveLevels, settingsStore } from "../modules/settings";
import { GameMenu } from "./menu/GameMenu";
import { resolveAsset } from "@/features/games/asset-preload";
import { useGameShell } from "@/features/games/GameFullscreenShell";
import { PullHint } from "./PullHint";
import { TailStick, type TailChoice } from "./TailStick";
import {
  canWarp,
  followWarpBand,
  WARP_BAND_ID,
  WARP_TIME_SCALE,
} from "../modules/anachrometer";
import {
  playBandBreak,
  playBorealisCollect,
  playHullBump,
  playHullHit,
  playNoteTail,
  playPitch,
  playSoftLanding,
  resume,
  setAimTone,
  setClimb,
  THEME_SRC,
  alignStealthMetronome,
  startAmbience,
  startAnachWarp,
  startStealthMetronome,
  stopAmbience,
  stopAnachWarp,
  stopStealthMetronome,
} from "../modules/audio";
import {
  type Borealis,
  borealisFromSpot,
  COLLECT_RADIUS,
  exitBandFor,
  mapBorealisTapRadius,
  spawnBorealis,
  magnetFor,
  stepBorealis,
} from "../modules/borealis";
import {
  type NoteTail,
  spawnNoteTail,
  stepNoteTail,
  TAIL_EIGHTH_ID,
} from "../modules/note-tail";
import { anachronDt, shipAvatar, watcherAvatar } from "../modules/avatar";
import {
  disengageStealth,
  idleStealth,
  stealthHud,
  stealthOpacity,
  stepStealth,
  toggleStealth,
  STEALTH_CAP,
  type StealthState,
} from "../modules/stealth";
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
} from "../modules/watchers";
import {
  chartShotSolid,
  previewSubstepSolid,
  resolveMasses,
} from "../modules/collide";
import {
  applyExitBarrierHit,
  applyLandingHit,
  applyRegionClearHeal,
  breachWipesTonation,
  clampHp,
  exitHealsHull,
  hullEnabled,
  isHardLanding,
  isSoftMassBump,
  maxHp,
} from "../modules/health";
import { clearanceBelow } from "../modules/momentum";
import { containAgainstOpenings } from "../modules/exit-zone";
import {
  type RouteMemory,
  aimModeFor,
  applyWarp,
  emptyRepair,
  emptyRouteMemory,
  evaluateSlingshot,
  guideY,
  liveLedges,
  markStorySeen,
  stepPolicyFor,
} from "../modules/progress";
import {
  type Aim,
  type Body,
  type DifficultyId,
  type Ledge,
  type PitchName,
  type ShipRepair,
  C_MAJOR,
  FIXED_DT,
  LAUNCH_SPACING,
  PROFILES,
  SHIP_R,
  WORLD_H,
  WORLD_W,
  aimFromPull,
  fromSvgPoint,
  hitsVoid,
  hullRadii,
  VOID_RESCUE_RANGE,
  voidHullGap,
  voidWarnRange,
  isDockableBand,
  isLandscapeRegion,
  isSlopedStep,
  launchVelocity,
  ledgeById,
  motionOf,
  pitchAtHeight,
  regionById,
  step,
  svgViewFor,
  worldFor,
} from "../modules/sim";
import {
  emptyIntervalHud,
  intervalHudView,
  intervalPulseCount,
  stepIntervalHud,
} from "../modules/interval-hud";
import {
  applyCollect,
  awardIfNew,
  emptyAttempt,
  emptyRouteTonation,
  intervalHudPitches,
  noteTailGateOk,
  spendTonation,
  TONATION_CAP,
  type IntervalAttempt,
  type RouteTonation,
  wipeTonation,
} from "../modules/tonation";
import type { FrameGesture, GesturePhase } from "../modules/view";
import { useThemeMusic } from "@/features/games/theme-music";
import {
  enterStoryReady,
  interruptsForEvent,
  openingGemMiss,
  type StoryEventId,
  type StoryInterrupt as StoryInterruptData,
} from "../modules/story";
import {
  CONTAINER_REGEN_S,
  gemKey,
  pendingZoneEnter,
  questChallenge,
  questsOf,
  storyZoneAt,
  zoneAt,
  zoneStoryKey,
  type ContainerQuest,
} from "../../levels/containers";
import { entranceOf } from "../../levels/playtest/runtime";
import {
  collectInQuest,
  collectedGemIds,
  emptyRouteQuests,
  questStateOf,
  questAwardKey,
  questIdsByGem,
  regenSecondsLeft,
  tickQuests,
  type RouteQuests,
} from "../modules/quests";
import { getRoute, DEFAULT_ROUTE_ID, type GameRoute } from "../routes/registry";
import { eventsFor, zoneEnterFor, zoneEnterWhen, type Slingshot } from "../routes/events";
import { STAIRS_VOID_STORY } from "../routes/events/tutorial";
import { WATCHERS_SPOTTED } from "../routes/events/watchers";
import { arrive, loopBack, matchDeparture, type Departure } from "../routes/runtime";
import { exitLeaves, switchRoute } from "../routes/switch";
import { IntervalHud } from "./IntervalHud";
import { NoteTailSpec } from "./NoteTailSpec";
import { markTutorialComplete } from "../modules/tutorial-progress";
import { LevelComplete } from "./LevelComplete";
import {
  buildLevelReport,
  emptyVisit,
  type LevelGoal,
  type LevelReport,
} from "../modules/level-report";
import { HullCueMark } from "./ExitZone";
import { RegionFade, useRegionFade } from "./RegionFade";
import { StartScreen } from "./StartScreen";
import { MapStick } from "./MapStick";
import { StoryInterrupt } from "./StoryInterrupt";
import { SvgNoteheadView } from "./SvgNoteheadView";
import "../notehead.css";

type Phase = GesturePhase;
type ScreenPhase = "start" | "play";

/** Slider starts here. The control still runs 0–1. */
const THEME_VOLUME = 0.6;
/** Slow-mo while the band snaps and the ship falls out through the floor gap. */
const BREAK_FALL_TIME_SCALE = 0.22;
/** Hull-breach shatter before GI / level restart. */
const HULL_BREACH_MS = 880;
/** Easy only: one scrape should not spend several hull points back to back. */
const EASY_HULL_GRACE_MS = 700;
/**
 * Dev chrome (level jump pills + under-stage helper text) — `next dev` only,
 * never in a production build. Set NEXT_PUBLIC_NOTEHEAD_LEVEL_SELECT=0 to
 * force-hide it in development too.
 */
const SHOW_DEV_CHROME =
  process.env.NODE_ENV === "development" &&
  process.env.NEXT_PUBLIC_NOTEHEAD_LEVEL_SELECT !== "0";

/** Repairs a place starts with (dev jumps): none at the origin, all after. */
function repairForPlace(placeId: string, origin: string): ShipRepair {
  return placeId === origin ? emptyRepair() : { anachrometer: true, tails: [] };
}

function hintForPlace(
  routeId: string,
  placeId: string,
  slingshot: Slingshot | undefined,
): string {
  if (slingshot) return slingshot.hint;
  const tonation = eventsFor(routeId, placeId).tonation;
  return tonation
    ? `Exit anytime — ${tonation.label} earns Tonation.`
    : "Pull a Frequency Band to launch — exit anytime.";
}

type JumpOpts = {
  skipStory?: boolean;
  enterBody?: Body;
  /** The entrance the ship arrives at, when an exit named one. */
  enterId?: string | null;
  /** Time scale applied once the jump lands (fall-in slow-mo), then cleared. */
  timeScale?: number;
  timeScaleFor?: number;
};

type JumpFn = (
  id: string,
  nextRepair?: ShipRepair,
  opts?: JumpOpts,
) => void;

/** Idle time before the pull hints turn white and flash. */
const PULL_HINT_IDLE_MS = 12_000;
/** Page taps on these are controls, not the start of a pull. */
const PAGE_CONTROL_SELECTOR =
  "button, input, a, .notehead-hud, .notehead-regions, .notehead-cutscene, .nh-menu, .nh-tail-spec, .nh-tail-stick, .nh-map-stick, .nh-planet-map, .nh-level-complete";

export function NoteheadApp() {
  const pageRef = useRef<HTMLDivElement>(null);
  const hostRef = useRef<HTMLDivElement>(null);
  const viewRef = useRef<SvgNoteheadView | null>(null);
  useIdleAttract(pageRef);
  useIdleClass(pageRef, "is-pull-idle", PULL_HINT_IDLE_MS);
  const jumpRef = useRef<JumpFn | null>(null);
  const cutsceneOpenRef = useRef(false);
  const interruptQueueRef = useRef<StoryInterruptData[]>([]);
  /** GI tips already shown on each level, so the info button can play them again. */
  const giReplayRef = useRef(new Map<string, StoryInterruptData[]>());
  const [giReplayVersion, setGiReplayVersion] = useState(0);
  const pendingAfterDismissRef = useRef<(() => void) | null>(null);
  const riseGateShownRef = useRef(false);
  /** The player has pulled a slingshot shot that has not landed yet. */
  const lessonShotRef = useRef(false);
  /** Level whose enter stories wait for the ship to finish arriving and seat. */
  const pendingEnterRef = useRef<string | null>(null);
  /** First Tonation bank GI — once per run (survives a Hard breach wipe). */
  const tonationTeachShownRef = useRef(false);
  const hullHitTeachShownRef = useRef(false);
  const hullBreachTeachShownRef = useRef(false);
  const openInterruptRef = useRef<(id: StoryEventId) => void>(() => {});
  const openEnterRef = useRef<(id: string) => void>(() => {});
  const openZoneRef = useRef<(zoneId: string) => void>(() => {});
  const [routeId, setRouteId] = useState(DEFAULT_ROUTE_ID);
  const gameRoute = getRoute(routeId);
  /** Borealis containers of the route: one quest per container id. */
  const questDefs = useMemo(() => questsOf(gameRoute.levels), [gameRoute]);
  const questByGem = useMemo(() => questIdsByGem(questDefs), [questDefs]);
  const routeRef = useRef(gameRoute);
  const questDefsRef = useRef(questDefs);
  const questByGemRef = useRef(questByGem);
  routeRef.current = gameRoute;
  questDefsRef.current = questDefs;
  questByGemRef.current = questByGem;
  const startBody = { ...gameRoute.scenes.get(gameRoute.origin)!.start };
  const placeRef = useRef<string>(gameRoute.origin);
  /** The entrance the ship last arrived at, when an exit named one. Null is the origin. */
  const enterIdRef = useRef<string | null>(null);
  /** The slingshot lesson has been broken through (or left): the level is plain. */
  const slingshotDoneRef = useRef(false);
  const repairRef = useRef<ShipRepair>(emptyRepair());
  const difficultyRef = useRef<DifficultyId>("easy");
  const phaseRef = useRef<Phase>(startBody.restingOn ? "idle" : "flight");
  const aimRef = useRef<Aim>({ power: 0, angle: 0 });
  const bodyRef = useRef<Body>(startBody);
  const visitedRef = useRef<string[]>([]);
  const crossedRef = useRef<PitchName[]>([]);
  const apexRef = useRef(startBody.y);
  const crossedGoalRef = useRef(false);
  const brokeBandRef = useRef(false);
  const bandBreakRef = useRef<{ x: number; y: number } | null>(null);
  /** Wall-clock end of the success aura. Flight keeps running while it plays. */
  const celebrateUntilRef = useRef(0);
  const shotPowerRef = useRef(0);
  const regionFade = useRegionFade();
  const regionFadeRef = useRef(regionFade);
  regionFadeRef.current = regionFade;
  const warpRef = useRef<Ledge | null>(null);
  /** Warp was opened by Easy void proximity, not by a press. Cleared once the player pulls. */
  const voidRescueRef = useRef(false);
  /** After a rescue launch, stay at full speed until the ship leaves the void's range. */
  const voidLaunchSuppressRef = useRef(false);
  const exitBandRef = useRef<Ledge | null>(null);
  const borealisRef = useRef<Borealis[]>([]);
  const noteTailRef = useRef<NoteTail | null>(null);
  const tonationRef = useRef<RouteTonation>(emptyRouteTonation());
  const attemptRef = useRef<IntervalAttempt>(emptyAttempt());
  /** Container quests: attempts, regen timers and collected gems, route-wide. */
  const questsRef = useRef<RouteQuests>(emptyRouteQuests());
  const healedRef = useRef<string[]>([]);
  const memoryRef = useRef<RouteMemory>(emptyRouteMemory());
  const hpRef = useRef(maxHp("easy"));
  /** Easy: wall-clock time before the next terrain hit can spend hull. */
  const hullGraceUntilRef = useRef(0);
  const stingRef = useRef(0);
  const timeScaleRef = useRef(1);
  const accRef = useRef(0);
  const commitSubstepRef = useRef<(() => void) | null>(null);
  const tRef = useRef(0);
  /**
   * Level clock for avatars that ignore the Anachrometer. A new shot zeroes
   * `tRef`; this one only zeroes when the level itself starts over.
   */
  const worldClockRef = useRef(0);
  const watcherMotionRef = useRef<WatcherMotion[]>([]);
  const watcherShotsRef = useRef<WatcherShot[]>([]);
  /** World clock at the previous watcher step, so a shot fires once per onset. */
  const watcherClockPrevRef = useRef(0);
  /** World clock before another body overlap can spend hull. */
  const watcherTouchGraceRef = useRef(0);
  const originX = useRef(0);
  const originY = useRef(0);
  const [placeId, setPlaceId] = useState<string>(gameRoute.origin);
  const [repair, setRepair] = useState<ShipRepair>(emptyRepair());
  const [difficulty, setDifficulty] = useState<DifficultyId>("easy");
  const [hp, setHp] = useState(maxHp("easy"));
  const [tonationValue, setTonationValue] = useState(0);
  const [attemptTick, setAttemptTick] = useState(0);
  /** The container the ship is inside, and the seconds before it regenerates after a failed attempt. */
  const [zoneHud, setZoneHud] = useState<{ id: string | null; regen: number | null }>({
    id: null,
    regen: null,
  });
  const zoneHudRef = useRef(zoneHud);
  const intervalMemRef = useRef(emptyIntervalHud());
  const [intervalView, setIntervalView] = useState(intervalHudView(intervalMemRef.current));
  const intervalViewRef = useRef(intervalView);
  intervalViewRef.current = intervalView;
  /** Leading notes of the current zone's interval that keep pulsing. */
  const pulseCountRef = useRef(0);
  const [pulseCount, setPulseCount] = useState(0);
  /** After the interval-direction GI, keep the display ring flashing until it is played. */
  const [intervalCue, setIntervalCue] = useState(false);
  const [hint, setHint] = useState(() =>
    hintForPlace(
      gameRoute.id,
      gameRoute.origin,
      eventsFor(gameRoute.id, gameRoute.origin).slingshot,
    ),
  );
  const [phase, setPhase] = useState<Phase>(phaseRef.current);
  const [screenPhase, setScreenPhase] = useState<ScreenPhase>("start");
  const screenPhaseRef = useRef<ScreenPhase>("start");
  const [activeInterrupt, setActiveInterrupt] =
    useState<StoryInterruptData | null>(null);
  /** The interval gate is up: flight, menu, and dismiss keys stay locked. */
  const intervalHoldRef = useRef(false);
  intervalHoldRef.current = activeInterrupt?.hold === "interval";
  const interruptHoldRef = useRef(activeInterrupt?.hold);
  interruptHoldRef.current = activeInterrupt?.hold;
  const activeInterruptRef = useRef(activeInterrupt);
  activeInterruptRef.current = activeInterrupt;
  const settings = useSettings();
  const levels = effectiveLevels(settings);
  const settingsRef = useRef(settings);
  settingsRef.current = settings;
  const shell = useGameShell();
  const [menuOpen, setMenuOpen] = useState(false);
  const menuOpenRef = useRef(false);
  const [tailRadialOpen, setTailRadialOpen] = useState(false);
  const [mapOpen, setMapOpen] = useState(false);
  const mapOpenRef = useRef(false);
  const [planetOpen, setPlanetOpen] = useState(false);
  const planetOpenRef = useRef(false);
  const tailRadialOpenRef = useRef(false);
  const [stealth, setStealth] = useState<StealthState>(idleStealth);
  /** Tail marked on the stick. A metered tail shows its meter before engage. */
  const [armedTail, setArmedTail] = useState<TailChoice | null>(null);
  const armedTailRef = useRef<TailChoice | null>(null);
  const stealthRef = useRef<StealthState>(idleStealth());
  /** Played-time clock for the cloak pulse; freezes while the sim is held. */
  const stealthClockRef = useRef(0);
  const [tailSpecOpen, setTailSpecOpen] = useState(false);
  const tailSpecOpenRef = useRef(false);
  const visitRef = useRef(emptyVisit(""));
  const goalsShownRef = useRef(new Set<string>());
  const levelCompleteRef = useRef<LevelReport | null>(null);
  const pendingCompleteRef = useRef<LevelReport | null>(null);
  const pendingTutorialNoticeRef = useRef(false);
  const [levelComplete, setLevelComplete] = useState<LevelReport | null>(null);
  const [tutorialNotice, setTutorialNotice] = useState(false);
  const closeTailSpecRef = useRef(() => {});
  /** A track the player loaded from their device. Lasts until they leave. */
  const [track, setTrack] = useState<{ src: string; title: string } | null>(
    null,
  );
  const music = useThemeMusic(
    track?.src ?? resolveAsset(THEME_SRC),
    false,
    THEME_VOLUME,
  );
  const themeFadeRef = useRef<number | null>(null);
  const themeFadingRef = useRef(false);

  // The loaded track is an object URL: free it when it is replaced or we leave.
  useEffect(() => {
    const src = track?.src;
    return () => {
      if (src) URL.revokeObjectURL(src);
    };
  }, [track]);

  /** 8th Tail click track is the bed. The theme stays paused until that tail is unarmed. */
  const tailMusicOnRef = useRef(false);
  /** World-clock time to start the click track. Null while it is not waiting. */
  const tailMusicAtRef = useRef<number | null>(null);

  // The mix is the source of truth for loudness (mute included), except while
  // a theme fade or the 8th Tail track is driving the bed.
  useEffect(() => {
    if (themeFadingRef.current || tailMusicOnRef.current) return;
    music.setVolume(levels.music);
  }, [levels.music, music.setVolume]);

  // The music toggle: off pauses, on plays once a run is under way.
  const musicOnSeenRef = useRef(settings.musicOn);
  useEffect(() => {
    if (musicOnSeenRef.current === settings.musicOn) return;
    musicOnSeenRef.current = settings.musicOn;
    if (!settings.musicOn) music.pause();
    else if (screenPhaseRef.current === "play" && !tailMusicOnRef.current) {
      music.resume();
    }
  }, [settings.musicOn, music.pause, music.resume]);

  // A new track starts as soon as it is loaded, if a run is under way.
  const trackSrcSeenRef = useRef(track?.src);
  useEffect(() => {
    if (trackSrcSeenRef.current === track?.src) return;
    trackSrcSeenRef.current = track?.src;
    if (
      settingsRef.current.musicOn &&
      screenPhaseRef.current === "play" &&
      !tailMusicOnRef.current
    ) {
      music.resume();
    }
  }, [track?.src, music.resume]);

  /** Start the theme on a play gesture, unless it is off or the player paused it. */
  const startMusic = () => {
    if (settingsRef.current.musicOn) music.start();
  };

  const clearThemeFade = () => {
    if (themeFadeRef.current !== null) {
      window.clearInterval(themeFadeRef.current);
      themeFadeRef.current = null;
    }
    themeFadingRef.current = false;
  };

  /** Drop the theme quickly when the 8th Tail track takes the bed. */
  const fadeThemeOut = () => {
    clearThemeFade();
    themeFadingRef.current = true;
    const start = effectiveLevels(settingsStore.get()).music;
    if (start <= 0) {
      music.pause();
      themeFadingRef.current = false;
      return;
    }
    const began = performance.now();
    const FADE_MS = 280;
    themeFadeRef.current = window.setInterval(() => {
      const t = Math.min(1, (performance.now() - began) / FADE_MS);
      music.setVolume(start * (1 - t));
      if (t >= 1) {
        clearThemeFade();
        music.pause();
        music.setVolume(0);
      }
    }, 16);
  };

  /** Bring the theme back after the 8th Tail is unarmed. */
  const fadeThemeIn = () => {
    clearThemeFade();
    if (!settingsRef.current.musicOn) return;
    themeFadingRef.current = true;
    music.setVolume(0);
    music.resume();
    const target = effectiveLevels(settingsStore.get()).music;
    if (target <= 0) {
      themeFadingRef.current = false;
      return;
    }
    const began = performance.now();
    const FADE_MS = 420;
    themeFadeRef.current = window.setInterval(() => {
      const t = Math.min(1, (performance.now() - began) / FADE_MS);
      music.setVolume(target * t);
      if (t >= 1) {
        clearThemeFade();
        music.setVolume(target);
      }
    }, 16);
  };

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

  const currentTempo = () =>
    resolveTempo(routeRef.current.scenes.get(placeRef.current)?.level.tempo);

  /** The click track takes over on a downbeat. Arming only schedules that. */
  const startTailMusic = () => {
    if (tailMusicOnRef.current) return;
    tailMusicOnRef.current = true;
    tailMusicAtRef.current = null;
    startStealthMetronome(currentTempo());
    fadeThemeOut();
  };
  const startTailMusicRef = useRef(startTailMusic);
  startTailMusicRef.current = startTailMusic;

  const armTail = (tail: TailChoice) => {
    armedTailRef.current = tail;
    setArmedTail(tail);
    if (tail === "eighth") {
      if (tailMusicOnRef.current || tailMusicAtRef.current !== null) return;
      tailMusicAtRef.current = nextDownbeat(
        worldClockRef.current,
        currentTempo(),
      );
      return;
    }
    tailMusicAtRef.current = null;
    if (!tailMusicOnRef.current) return;
    tailMusicOnRef.current = false;
    stopStealthMetronome();
    fadeThemeIn();
  };

  const openTailRadial = () => {
    if (tailRadialOpenRef.current) return;
    if (screenPhaseRef.current !== "play") return;
    const teaching = interruptHoldRef.current === "shifter";
    if (menuOpenRef.current) return;
    if (cutsceneOpenRef.current && !teaching) return;
    if (phaseRef.current === "pulling") return;
    tailRadialOpenRef.current = true;
    setTailRadialOpen(true);
    setClimb(null);
    setAimTone(null);
    if (teaching) dismissInterrupt();
  };

  const closeTailRadial = () => {
    const card = activeInterruptRef.current;
    if (card?.radial === "stay") {
      dismissInterrupt();
      return;
    }
    if (card?.hold === "eighth") {
      if (armedTailRef.current !== "eighth") return;
      tailRadialOpenRef.current = false;
      setTailRadialOpen(false);
      dismissInterrupt();
      return;
    }
    if (!tailRadialOpenRef.current) return;
    tailRadialOpenRef.current = false;
    setTailRadialOpen(false);
  };

  const closeLevelMap = () => {
    mapOpenRef.current = false;
    setMapOpen(false);
  };

  const closePlanetMap = () => {
    planetOpenRef.current = false;
    setPlanetOpen(false);
  };

  /** Drop a pull in progress so the map can hold the ship where it is. */
  const cancelPullForMap = () => {
    if (phaseRef.current !== "pulling") return;
    aimRef.current = { power: 0, angle: 0 };
    setAimTone(null);
    phaseRef.current = bodyRef.current.restingOn ? "idle" : "flight";
    setPhase(phaseRef.current);
  };

  const mapAvailable = () =>
    screenPhaseRef.current === "play" &&
    routeRef.current.id === "watchers" &&
    !cutsceneOpenRef.current &&
    !menuOpenRef.current &&
    !tailRadialOpenRef.current &&
    phaseRef.current !== "breach" &&
    phaseRef.current !== "dissolve" &&
    phaseRef.current !== "sparkle";

  const onMapTap = () => {
    if (planetOpenRef.current) return;
    const teaching = interruptHoldRef.current === "map";
    if (mapOpenRef.current && !teaching) {
      closeLevelMap();
      return;
    }
    if (!teaching && !mapAvailable()) return;
    if (teaching && (screenPhaseRef.current !== "play" || menuOpenRef.current)) return;
    if (!mapOpenRef.current) {
      cancelPullForMap();
      mapOpenRef.current = true;
      setMapOpen(true);
    }
    if (teaching) dismissInterrupt();
  };

  const onPlanetPull = () => {
    if (planetOpenRef.current || !mapAvailable()) return;
    cancelPullForMap();
    planetOpenRef.current = true;
    setPlanetOpen(true);
  };

  const engageTail = (tail: TailChoice) => {
    stealthClockRef.current = 0;
    resume();
    if (tail === "none") {
      if (stealthRef.current.engaged) publishStealth(disengageStealth(stealthRef.current));
      return;
    }
    const next = toggleStealth(stealthRef.current);
    publishStealth(next);
    if (interruptHoldRef.current === "stealth" && next.engaged) dismissInterrupt();
  };

  useEffect(() => () => clearThemeFade(), []);

  const publishStealthRef = useRef(publishStealth);
  publishStealthRef.current = publishStealth;

  useEffect(() => () => stopStealthMetronome(), []);

  const openMenu = () => {
    // A pull in progress is not interrupted.
    if (
      menuOpenRef.current ||
      tailSpecOpenRef.current ||
      tailRadialOpenRef.current ||
      levelCompleteRef.current ||
      phaseRef.current === "pulling"
    ) {
      return;
    }
    menuOpenRef.current = true;
    setMenuOpen(true);
    setClimb(null);
    setAimTone(null);
  };
  const closeMenu = () => {
    menuOpenRef.current = false;
    setMenuOpen(false);
  };
  const openTailSpec = () => {
    if (tailSpecOpenRef.current) return;
    tailSpecOpenRef.current = true;
    cutsceneOpenRef.current = true;
    setTailSpecOpen(true);
  };
  const openTailSpecRef = useRef(openTailSpec);
  openTailSpecRef.current = openTailSpec;
  const closeTailSpec = () => {
    if (!tailSpecOpenRef.current) return;
    tailSpecOpenRef.current = false;
    setTailSpecOpen(false);
    if (pendingCompleteRef.current) {
      pendingTutorialNoticeRef.current = true;
      const report = pendingCompleteRef.current;
      pendingCompleteRef.current = null;
      levelCompleteRef.current = report;
      cutsceneOpenRef.current = true;
      setLevelComplete(report);
      return;
    }
    cutsceneOpenRef.current = false;
    setTutorialNotice(true);
  };
  closeTailSpecRef.current = closeTailSpec;
  const closeLevelComplete = () => {
    if (!levelCompleteRef.current) return;
    levelCompleteRef.current = null;
    setLevelComplete(null);
    const next = pendingCompleteRef.current;
    if (next) {
      pendingCompleteRef.current = null;
      levelCompleteRef.current = next;
      cutsceneOpenRef.current = true;
      setLevelComplete(next);
      return;
    }
    cutsceneOpenRef.current = false;
    if (pendingTutorialNoticeRef.current) {
      pendingTutorialNoticeRef.current = false;
      setTutorialNotice(true);
    }
  };
  const queueLevelCompleteRef = useRef<(report: LevelReport) => void>(() => {});
  queueLevelCompleteRef.current = (report) => {
    if (
      levelCompleteRef.current ||
      tailSpecOpenRef.current ||
      cutsceneOpenRef.current
    ) {
      pendingCompleteRef.current = report;
      return;
    }
    levelCompleteRef.current = report;
    cutsceneOpenRef.current = true;
    setLevelComplete(report);
  };
  const toggleMenuRef = useRef(() => {});
  toggleMenuRef.current = () =>
    menuOpenRef.current ? closeMenu() : openMenu();

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== "Escape" || event.repeat) return;
      // Esc belongs to a dialog that is already open (Leave game?).
      if (document.querySelector("[role='alertdialog']")) return;
      if (tailSpecOpenRef.current || levelCompleteRef.current) return;
      if (intervalHoldRef.current) return;
      toggleMenuRef.current();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  useEffect(() => {
    if (!tutorialNotice) return;
    const timer = window.setTimeout(() => setTutorialNotice(false), 4200);
    return () => window.clearTimeout(timer);
  }, [tutorialNotice]);

  const loadTrack = (file: File) => {
    if (file.type && !file.type.startsWith("audio/")) return;
    const src = URL.createObjectURL(file);
    setTrack({ src, title: file.name.replace(/\.[^.]+$/, "") || "Your track" });
    // Loading a track means the player wants to hear it.
    if (!settingsRef.current.musicOn) settingsStore.update({ musicOn: true });
  };

  // Space atmosphere loops for the whole run, from Launch until the game closes.
  useEffect(() => {
    if (screenPhase !== "play") return;
    startAmbience();
    return stopAmbience;
  }, [screenPhase]);

  const beginRun = (id: DifficultyId) => {
    difficultyRef.current = id;
    setDifficulty(id);
    const cap = maxHp(id);
    hpRef.current = cap;
    setHp(cap);
    hullGraceUntilRef.current = 0;
    tonationRef.current = emptyRouteTonation();
    healedRef.current = [];
    memoryRef.current = emptyRouteMemory();
    attemptRef.current = emptyAttempt();
    questsRef.current = emptyRouteQuests();
    intervalMemRef.current = emptyIntervalHud();
    intervalViewRef.current = intervalHudView(intervalMemRef.current);
    setIntervalView(intervalViewRef.current);
    setIntervalCue(false);
    pulseCountRef.current = 0;
    setPulseCount(0);
    tonationTeachShownRef.current = false;
    giReplayRef.current = new Map();
    setGiReplayVersion(0);
    setTonationValue(0);
    screenPhaseRef.current = "play";
    setScreenPhase("play");
    resume();
    // Launch is a deliberate gesture: it also clears an earlier pause.
    if (settingsRef.current.musicOn) music.resume();
    // The enter animation plays first; the stories fire once the ship seats.
    memoryRef.current = markStorySeen(memoryRef.current, placeRef.current);
    pendingEnterRef.current = placeRef.current;
  };

  const rememberGi = (levelId: string, batch: readonly StoryInterruptData[]) => {
    const tips = batch.filter(
      (item) => item.kind === "gi" && !item.hold && item.radial !== "stay",
    );
    if (tips.length === 0) return;
    const prev = giReplayRef.current.get(levelId) ?? [];
    giReplayRef.current.set(levelId, [...prev, ...tips]);
    setGiReplayVersion((n) => n + 1);
  };

  const promoteInterrupt = (
    batch: readonly StoryInterruptData[],
    record = true,
  ) => {
    if (batch.length === 0) return;
    if (record) rememberGi(placeRef.current, batch);
    if (cutsceneOpenRef.current) {
      interruptQueueRef.current = [
        ...interruptQueueRef.current,
        ...batch,
      ];
      return;
    }
    const [first, ...rest] = batch;
    interruptQueueRef.current = rest;
    cutsceneOpenRef.current = true;
    setActiveInterrupt(first ?? null);
  };

  const openInterrupt = (eventId: StoryEventId) => {
    promoteInterrupt(interruptsForEvent(eventId));
  };
  openInterruptRef.current = openInterrupt;

  /** The slingshot lesson for the current level, while it is still live. */
  const slingshotNow = (): Slingshot | undefined =>
    slingshotDoneRef.current
      ? undefined
      : eventsFor(routeRef.current.id, placeRef.current).slingshot;

  /** The first authored band: the slingshot's band and guide anchor. */
  const slingshotBand = (): Ledge | undefined =>
    routeRef.current.scenes
      .get(placeRef.current)
      ?.ledges.find((ledge) => ledge.kind === "band");

  const enterStoriesFor = (id: string): readonly StoryEventId[] =>
    eventsFor(routeRef.current.id, id).enter ?? [];

  const openEnterStory = (id: string) => {
    const batch = enterStoriesFor(id).flatMap((eventId) => [
      ...interruptsForEvent(eventId),
    ]);
    promoteInterrupt(batch);
  };
  openEnterRef.current = openEnterStory;

  const openZoneStory = (zoneId: string) => {
    memoryRef.current = markStorySeen(memoryRef.current, zoneStoryKey(zoneId));
    const batch = zoneEnterFor(routeRef.current.id, zoneId).flatMap((eventId) => [
      ...interruptsForEvent(eventId),
    ]);
    promoteInterrupt(batch);
  };
  openZoneRef.current = openZoneStory;

  const replayLevelGi = () => {
    if (cutsceneOpenRef.current || menuOpenRef.current) return;
    const tips = giReplayRef.current.get(placeRef.current);
    if (!tips || tips.length === 0) return;
    promoteInterrupt(tips, false);
  };

  /** Show the zone's interval on the HUD so the gate can be tapped while the sim is paused. */
  const revealIntervalHud = () => {
    const scene = routeRef.current.scenes.get(placeRef.current);
    const level = scene?.level;
    const body = bodyRef.current;
    const container = level ? zoneAt(level, body) : null;
    let quest = container ? questDefsRef.current.get(container.id) : undefined;
    if (!quest && level) {
      const story = storyZoneAt(level, body);
      const gem = story
        ? level.borealis.find((entry) => storyZoneAt(level, entry)?.id === story.id)
        : undefined;
      const questId = gem
        ? questByGemRef.current.get(gemKey(placeRef.current, gem.id))
        : undefined;
      quest = questId ? questDefsRef.current.get(questId) : undefined;
    }
    const pitches = quest ? intervalHudPitches(questChallenge(quest)) : null;
    if (!pitches) return;
    intervalMemRef.current = stepIntervalHud(
      intervalMemRef.current,
      pitches,
      null,
      0,
    );
    const view = intervalHudView(intervalMemRef.current);
    intervalViewRef.current = view;
    setIntervalView(view);
    const hudId = quest?.id ?? null;
    if (hudId && zoneHudRef.current.id !== hudId) {
      zoneHudRef.current = { id: hudId, regen: null };
      setZoneHud(zoneHudRef.current);
    }
  };

  const dismissInterrupt = () => {
    // The stairs interval tip asks for a tap. Keep the ring on after the card closes.
    if (activeInterrupt?.accent === "interval" && !activeInterrupt.hold) {
      setIntervalCue(true);
    }
    if (activeInterrupt?.replenish === "stealth") {
      stealthClockRef.current = 0;
      publishStealth(idleStealth());
    }
    const next = interruptQueueRef.current[0];
    if (next) {
      interruptQueueRef.current = interruptQueueRef.current.slice(1);
      cutsceneOpenRef.current = true;
      if (next.hold === "interval") revealIntervalHud();
      setActiveInterrupt(next);
      return;
    }
    interruptQueueRef.current = [];
    cutsceneOpenRef.current = false;
    setActiveInterrupt(null);
    const pending = pendingAfterDismissRef.current;
    pendingAfterDismissRef.current = null;
    if (pending) {
      pending();
      return;
    }
    const report = pendingCompleteRef.current;
    if (report) {
      pendingCompleteRef.current = null;
      levelCompleteRef.current = report;
      cutsceneOpenRef.current = true;
      setLevelComplete(report);
    }
  };

  const zoneQuest = zoneHud.id ? (questDefs.get(zoneHud.id) ?? null) : null;
  // attemptTick forces a HUD refresh when collects change inside the rAF loop.
  void attemptTick;

  useEffect(() => {
    const host = hostRef.current;
    if (!host) return;
    // Read the live route on each access so a handoff can replace it without
    // restarting this loop. Hull and banked Tonation stay on their own refs.
    const gameRoute = new Proxy({} as GameRoute, {
      get(_target, prop) {
        if (typeof prop !== "string") return undefined;
        return routeRef.current[prop as keyof GameRoute];
      },
    }) as GameRoute;
    const view = new SvgNoteheadView();
    view.mount(host);
    viewRef.current = view;

    const setHull = (next: number) => {
      const prev = hpRef.current;
      const clamped = clampHp(next, difficultyRef.current);
      hpRef.current = clamped;
      setHp(clamped);
      if (clamped < prev) {
        visitRef.current.hits += 1;
        if (clamped <= 0) visitRef.current.breaches += 1;
      }
    };

    const syncTonationHud = () => {
      setTonationValue(tonationRef.current.value);
      setAttemptTick((n) => n + 1);
    };

    /** Hull tips — once per level visit, on first damage / first breach. */
    const teachHullDamage = (prev: number, next: number) => {
      const hull = eventsFor(gameRoute.id, placeRef.current).hull;
      if (!hull || next >= prev) return;
      if (hull.hit && !hullHitTeachShownRef.current) {
        hullHitTeachShownRef.current = true;
        openInterruptRef.current(hull.hit);
      }
      if (hull.breach && next <= 0 && !hullBreachTeachShownRef.current) {
        hullBreachTeachShownRef.current = true;
        openInterruptRef.current(hull.breach);
      }
    };

    /**
     * A void boundary: the notehead unravels into the boundary's grain, then
     * this level retries. Same restart as a hull breach (Hard wipes Tonation)
     * without the hull-teaching GI.
     */
    const handleVoid = () => {
      setHint("Void");
      stopAnachWarp();
      timeScaleRef.current = 1;
      warpRef.current = null;
      phaseRef.current = "dissolve";
      setPhase("dissolve");
      window.setTimeout(() => {
        if (breachWipesTonation(difficultyRef.current)) {
          tonationRef.current = wipeTonation();
          questsRef.current = emptyRouteQuests();
          healedRef.current = [];
          syncTonationHud();
        }
        jumpTo(placeRef.current, repairRef.current);
        setHull(maxHp(difficultyRef.current));
      }, HULL_BREACH_MS);
    };

    /**
     * At 0 HP: shatter the ship, then teach GIs (empty hull) or restart.
     * Teach is deferred so the destroy anim reads before the tip text.
     */
    const handleHullBreach = (prevHp: number, nextHp: number) => {
      setHint("Hull breached");
      stopAnachWarp();
      timeScaleRef.current = 1;
      warpRef.current = null;
      phaseRef.current = "breach";
      setPhase("breach");

      const restart = () => {
        if (breachWipesTonation(difficultyRef.current)) {
          tonationRef.current = wipeTonation();
          questsRef.current = emptyRouteQuests();
          healedRef.current = [];
          syncTonationHud();
        }
        jumpTo(placeRef.current, repairRef.current);
        setHull(maxHp(difficultyRef.current));
      };

      window.setTimeout(() => {
        teachHullDamage(prevHp, nextHp);
        if (
          eventsFor(gameRoute.id, placeRef.current).hull &&
          (cutsceneOpenRef.current || interruptQueueRef.current.length > 0)
        ) {
          // Keep 0 HP so the hull cue points at empty pips until dismiss.
          pendingAfterDismissRef.current = restart;
          return;
        }
        restart();
      }, HULL_BREACH_MS);
    };

    const jumpTo: JumpFn = (id, nextRepair, opts) => {
      const apply = () => {
      const prevId = placeRef.current;
      const events = eventsFor(gameRoute.id, id);
      const scene = gameRoute.scenes.get(id) ?? null;
      let repair = nextRepair ?? repairForPlace(id, gameRoute.origin);
      if (events.grant?.anachrometer && !repair.anachrometer) {
        repair = { ...repair, anachrometer: true };
      }
      placeRef.current = id;
      mapOpenRef.current = false;
      planetOpenRef.current = false;
      setMapOpen(false);
      setPlanetOpen(false);
      enterIdRef.current = opts?.enterId ?? null;
      repairRef.current = repair;
      visitRef.current = emptyVisit(id);
      goalsShownRef.current = new Set();
      if (levelCompleteRef.current) {
        levelCompleteRef.current = null;
        pendingCompleteRef.current = null;
        setLevelComplete(null);
      }
      bodyRef.current =
        opts?.enterBody ?? (scene ? { ...scene.start } : bodyRef.current);
      warpRef.current = null;
      voidRescueRef.current = false;
      voidLaunchSuppressRef.current = false;
      exitBandRef.current = null;
      // Gems a container quest already holds stay collected across levels.
      const held = collectedGemIds(questsRef.current, id);
      borealisRef.current = spawnBorealis(scene?.borealis ?? []).map((gem) =>
        held.has(gem.id) ? { ...gem, collected: true } : gem,
      );
      attemptRef.current = emptyAttempt();
      syncTonationHud();
      noteTailRef.current =
        events.noteTail && !repair.tails.includes("eighth")
          ? spawnNoteTail(events.noteTail)
          : null;
      timeScaleRef.current = 1;
      if (opts?.timeScale) {
        timeScaleRef.current = opts.timeScale;
        const ms = opts.timeScaleFor ?? 900;
        window.setTimeout(() => {
          if (placeRef.current === id) timeScaleRef.current = 1;
        }, ms);
      }
      accRef.current = 0;
      stopAnachWarp();
      aimRef.current = { power: 0, angle: 0 };
      visitedRef.current = [];
      crossedRef.current = [];
      apexRef.current = bodyRef.current.y;
      crossedGoalRef.current = false;
      brokeBandRef.current = false;
      bandBreakRef.current = null;
      celebrateUntilRef.current = 0;
      lessonShotRef.current = false;
      shotPowerRef.current = 0;
      tRef.current = 0;
      worldClockRef.current = 0;
      watcherMotionRef.current = [];
      watcherShotsRef.current = [];
      watcherClockPrevRef.current = 0;
      watcherTouchGraceRef.current = 0;
      if (tailMusicOnRef.current) {
        alignStealthMetronome(resolveTempo(scene?.level.tempo));
      } else if (tailMusicAtRef.current !== null) {
        tailMusicAtRef.current = 0;
      }
      setPlaceId(id);
      setRepair(repair);
      setHint(hintForPlace(gameRoute.id, id, slingshotNow()));
      setClimb(null);
      setAimTone(null);
      const nextPhase: Phase = bodyRef.current.restingOn ? "idle" : "flight";
      phaseRef.current = nextPhase;
      setPhase(nextPhase);
      // Same-level restart (hull breach) keeps teach flags and skips enter CM.
      if (id !== prevId) {
        riseGateShownRef.current = false;
        hullHitTeachShownRef.current = false;
        hullBreachTeachShownRef.current = false;
        // Drop any in-flight CM/GI from the previous level so sandbox jumps
        // (and soft returns) never leak dialogue into the next place.
        interruptQueueRef.current = [];
        cutsceneOpenRef.current = false;
        pendingAfterDismissRef.current = null;
        pendingEnterRef.current = null;
        setActiveInterrupt(null);
        if (tailSpecOpenRef.current) {
          tailSpecOpenRef.current = false;
          setTailSpecOpen(false);
        }
        if (levelCompleteRef.current) {
          levelCompleteRef.current = null;
          pendingCompleteRef.current = null;
          setLevelComplete(null);
        }
        const skip =
          opts?.skipStory || memoryRef.current.storySeen.includes(id);
        if (!skip) {
          memoryRef.current = markStorySeen(memoryRef.current, id);
          // After the arrival animation: see the loop.
          pendingEnterRef.current = id;
        }
      }
      };

      // Same level (breach, void, soft re-entry): no fade. A different level
      // fades the current picture out before this runs.
      if (id === placeRef.current) {
        regionFadeRef.current.cancel();
        apply();
        return;
      }
      regionFadeRef.current.play(apply);
    };
    jumpRef.current = jumpTo;

    /** Soft reverse travel into a prior level (skip enter CM when revisited). */
    const takeReturnRoute = (
      to: string,
      enterBody: Body,
      hint: string,
      slowMo = false,
      enterId: string | null = null,
    ) => {
      setHint(hint);
      phaseRef.current = "flight";
      setPhase("flight");
      jumpTo(to, repairRef.current, {
        skipStory: true,
        enterBody,
        enterId,
        timeScale: slowMo ? BREAK_FALL_TIME_SCALE : undefined,
        timeScaleFor: slowMo ? 900 : undefined,
      });
    };

    const seatLedges = () =>
      liveLedges(
        placeRef.current,
        warpRef.current,
        exitBandRef.current,
      );

    const slidingOnStep = () =>
      isSlopedStep(ledgeById(seatLedges(), bodyRef.current.restingOn));

    /** Idle rest on a Frequency Band — soft center dock (not Anachrometer warp). */
    const dockingOnBand = () => {
      if (phaseRef.current !== "idle") return false;
      if (warpRef.current) return false;
      return isDockableBand(
        ledgeById(seatLedges(), bodyRef.current.restingOn),
      );
    };

    /** No further level: hold, then rest. */
    const finishRoute = (hint: string) => {
      phaseRef.current = "sparkle";
      setPhase("sparkle");
      setHint(hint);
      window.setTimeout(() => {
        phaseRef.current = "idle";
        setPhase("idle");
        setHint("Route clear");
      }, 720);
    };

    /**
     * The ship left through an exit. Forward exits hold, then carry the
     * ship on; back exits drop it straight in; a same-level exit re-enters.
     */
    const takeDeparture = (departure: Departure): boolean => {
      const scene = gameRoute.scenes.get(placeRef.current);
      if (!scene) return false;
      const leaving = scene.level.exits[departure.exit];
      const eighthGathered = repairRef.current.tails.includes("eighth");
      const plan = exitLeaves(leaving, eighthGathered);
      if (plan.kind === "loop") {
        const arrival = loopBack(scene, plan.enter);
        if (arrival.kind !== "enter") {
          setHint(arrival.kind === "error" ? arrival.message : "Can't loop back in");
          return false;
        }
        bodyRef.current = arrival.body;
        enterIdRef.current = arrival.entrance;
        warpRef.current = null;
        accRef.current = 0;
        stopAnachWarp();
        timeScaleRef.current = 1;
        phaseRef.current = "flight";
        setPhase("flight");
        setHint("Looping back in…");
        return true;
      }
      if (plan.kind === "handoff") {
        slingshotDoneRef.current = true;
        const switched = switchRoute(
          plan.routeId,
          plan.levelId,
          plan.entranceId ?? undefined,
        );
        if ("error" in switched) {
          setHint(switched.error);
          return false;
        }
        const events = eventsFor(routeRef.current.id, placeRef.current);
        const firstIntervalClear = exitHealsHull({
          hasInterval: Boolean(events.tonation),
          intervalCleared:
            attemptRef.current.succeeded ||
            tonationRef.current.earnedLevelIds.includes(placeRef.current),
          alreadyHealed: healedRef.current.includes(placeRef.current),
        });
        if (firstIntervalClear) {
          healedRef.current = [...healedRef.current, placeRef.current];
          setHull(applyRegionClearHeal(hpRef.current, difficultyRef.current));
        }
        routeRef.current = switched.route;
        questDefsRef.current = questsOf(switched.route.levels);
        questByGemRef.current = questIdsByGem(questDefsRef.current);
        questsRef.current = emptyRouteQuests();
        setRouteId(switched.route.id);
        setHint("Through the exit");
        const departMs = events.departMs ?? 720;
        phaseRef.current = "sparkle";
        setPhase("sparkle");
        window.setTimeout(() => {
          jumpTo(switched.arrival.levelId, repairRef.current, {
            enterBody: switched.arrival.body,
            enterId: switched.arrival.entrance,
          });
        }, departMs);
        return true;
      }
      const lesson = slingshotNow();
      if (lesson) {
        const exit = scene.level.exits[departure.exit];
        const target = departure.to ? gameRoute.scenes.get(departure.to) : null;
        if (exit?.facing === "down") {
          if (brokeBandRef.current && target) {
            // Through the band and out the floor gap: crash into the target at
            // its authored Enter pose.
            slingshotDoneRef.current = true;
            jumpTo(target.id, repairRef.current, { enterBody: { ...target.start } });
            return true;
          }
          // Slid off the band without breaking it: start the lesson over.
          jumpTo(placeRef.current, repairRef.current);
          return true;
        }
        // Left upward or sideways instead: the lesson is over.
        slingshotDoneRef.current = true;
      }
      const arrival = arrive(gameRoute, scene, departure, bodyRef.current);
      if (arrival.kind === "error") {
        setHint(arrival.message);
        return false;
      }
      if (arrival.kind === "end") {
        finishRoute("Route clear");
        return true;
      }
      if (arrival.soft) {
        // Same level: keep Borealis and the Tonation attempt.
        bodyRef.current = arrival.body;
        enterIdRef.current = arrival.entrance;
        warpRef.current = null;
        accRef.current = 0;
        stopAnachWarp();
        timeScaleRef.current = 1;
        phaseRef.current = "flight";
        setPhase("flight");
        setHint("Looping back in…");
        return true;
      }
      if (!arrival.forward) {
        takeReturnRoute(
          arrival.levelId,
          arrival.body,
          arrival.fallIn ? "Falling back in…" : "Returning…",
          arrival.fallIn,
          arrival.entrance,
        );
        return true;
      }
      const events = eventsFor(gameRoute.id, placeRef.current);
      const firstIntervalClear = exitHealsHull({
        hasInterval: Boolean(events.tonation),
        intervalCleared:
          attemptRef.current.succeeded ||
          tonationRef.current.earnedLevelIds.includes(placeRef.current),
        alreadyHealed: healedRef.current.includes(placeRef.current),
      });
      if (firstIntervalClear) {
        healedRef.current = [...healedRef.current, placeRef.current];
        setHull(applyRegionClearHeal(hpRef.current, difficultyRef.current));
      }
      setHint("Through the exit");
      const departMs = events.departMs ?? 720;
      phaseRef.current = "sparkle";
      setPhase("sparkle");
      window.setTimeout(() => {
        jumpTo(arrival.levelId, repairRef.current, {
          enterBody: arrival.body,
          enterId: arrival.entrance,
        });
      }, departMs);
      return true;
    };

    /**
     * The ship has settled (or landed on a sloping tread). During the
     * slingshot lesson this is where a flight is judged; elsewhere it rests.
     */
    const settle = () => {
      if (slingshotNow()) {
        setHint(
          evaluateSlingshot({
            crossedGoal: crossedGoalRef.current,
            brokeBand: brokeBandRef.current,
          }).hint,
        );
      }
      // Sloped treads keep simulating (land → slide → bounce); don't freeze.
      // An active pull (incl. after air-warp contact) also stays live.
      if (
        phaseRef.current !== "pulling" &&
        bodyRef.current.restingOn &&
        !slidingOnStep()
      ) {
        phaseRef.current = "idle";
        setPhase("idle");
      }
    };

    const substepPose = (): { body: Body; warp: Ledge | null } => {
      const rem = accRef.current;
      if (
        rem <= 1e-6 ||
        cutsceneOpenRef.current ||
        screenPhaseRef.current !== "play"
      ) {
        return { body: bodyRef.current, warp: warpRef.current };
      }
      const pulling = phaseRef.current === "pulling";
      const airWarp = pulling && warpRef.current !== null;
      const pullInMotion =
        pulling &&
        (airWarp || !bodyRef.current.restingOn || slidingOnStep());
      const inMotion =
        phaseRef.current === "flight" ||
        pullInMotion ||
        slidingOnStep() ||
        dockingOnBand();
      if (!inMotion) {
        return { body: bodyRef.current, warp: warpRef.current };
      }
      const regionId = placeRef.current;
      const policy = stepPolicyFor(
        Boolean(slingshotNow()),
        crossedGoalRef.current,
      );
      if (dockingOnBand() && phaseRef.current === "idle") {
        const docked = step(
          bodyRef.current,
          seatLedges(),
          Math.min(rem, FIXED_DT),
          undefined,
          policy,
          motionOf(regionId),
        ).body;
        return { body: docked, warp: warpRef.current };
      }
      const ledges = liveLedges(
        regionId,
        // The rescue warp slows the ship; it must not become a floor.
        pulling || voidRescueRef.current ? null : warpRef.current,
        exitBandRef.current,
      );
      const openings = gameRoute.scenes.get(regionId)?.openings ?? [];
      const subBody = previewSubstepSolid(
        bodyRef.current,
        ledges,
        rem,
        regionId,
        openings,
        policy,
      );
      let subWarp = warpRef.current;
      if (subWarp) {
        if (
          pulling &&
          subBody.restingOn &&
          subBody.restingOn !== WARP_BAND_ID
        ) {
          subWarp = null;
        } else {
          subWarp = followWarpBand(subBody, subWarp.pitch);
        }
      }
      return { body: subBody, warp: subWarp };
    };

    commitSubstepRef.current = () => {
      if (accRef.current <= 1e-6) return;
      const pose = substepPose();
      bodyRef.current = pose.body;
      warpRef.current = pose.warp;
      tRef.current += Math.min(accRef.current, FIXED_DT);
      accRef.current = 0;
    };

    let lastChart: {
      key: string;
      value: ReturnType<typeof chartShotSolid>;
    } | null = null;

    const paint = () => {
      const regionId = placeRef.current;
      const { body: renderBody, warp: renderWarp } = substepPose();
      const sample = {
        t: tRef.current + Math.min(accRef.current, FIXED_DT),
        body: renderBody,
        crossedUp: crossedRef.current,
        apexPitch: pitchAtHeight(Math.max(apexRef.current, renderBody.y)),
      };
      const aiming =
        phaseRef.current === "pulling" && aimRef.current.power >= 0.08;
      const chartHome =
        renderBody.restingOn ?? (renderWarp ? WARP_BAND_ID : null);
      let chart: ReturnType<typeof chartShotSolid> | null = null;
      if (aiming) {
        const inset = PROFILES[difficultyRef.current].aimInset;
        const mode = aimModeFor(Boolean(slingshotNow()));
        const chartKey = `${regionId}|${chartHome ?? ""}|${Math.round(renderBody.x * 4)}|${Math.round(renderBody.y * 4)}|${Math.round(aimRef.current.power * 2000)}|${Math.round(aimRef.current.angle * 2000)}|${inset}|${mode}`;
        if (lastChart && lastChart.key === chartKey) {
          chart = lastChart.value;
        } else {
          const openings = gameRoute.scenes.get(regionId)?.openings;
          chart = chartShotSolid(
            regionId,
            chartHome ? { ...renderBody, restingOn: chartHome } : renderBody,
            aimRef.current,
            inset,
            mode,
            openings,
          );
          lastChart = { key: chartKey, value: chart };
        }
      }
      // Decay the red hit flash between paints.
      stingRef.current = Math.max(0, stingRef.current - 0.018);
      const live = liveLedges(
        regionId,
        renderWarp,
        exitBandRef.current,
      );
      const watcherLevel = gameRoute.scenes.get(regionId)?.level;
      const gesture: FrameGesture = {
        power: aimRef.current.power,
        angle: aimRef.current.angle,
        phase: phaseRef.current,
        visited: visitedRef.current,
        chart: chart?.points ?? [],
        chartApex: chart?.apex ?? null,
        warp: renderWarp,
        exitBand: exitBandRef.current,
        borealis: borealisRef.current,
        noteTail: noteTailRef.current,
        watchers: liveWatchers(
          watcherLevel?.watchers ?? [],
          watcherLevel?.tempo,
          watcherLevel?.view ?? "portrait",
          worldClockRef.current,
          renderBody,
          watcherMotionRef.current,
          stealthRef.current.engaged,
        ),
        shots: watcherShotsRef.current,
        bandBreak: bandBreakRef.current,
        guide: (() => {
          const lesson = slingshotNow();
          const band = slingshotBand();
          return lesson && band ? guideY(band, lesson.goal) : null;
        })(),
        clearance: clearanceBelow(renderBody, live),
        sting: stingRef.current,
        celebrate: performance.now() < celebrateUntilRef.current,
        shipTail: armedTailRef.current,
        stealth: stealthRef.current.engaged,
        stealthAlpha: stealthRef.current.engaged
          ? stealthOpacity(
              stealthClockRef.current,
              settingsRef.current.reduceMotion,
            )
          : 1,
        map: mapOpenRef.current,
        cueGem: (() => {
          if (activeInterruptRef.current?.cue !== "first-borealis") return undefined;
          const place = placeRef.current;
          const spots = gameRoute.scenes.get(place)?.level.borealis ?? [];
          for (const spot of spots) {
            const questId = questByGemRef.current.get(gemKey(place, spot.id));
            const quest = questId ? questDefsRef.current.get(questId) : undefined;
            const first = quest?.gems[0];
            if (first && first.levelId === place) return first.gemId;
          }
          return undefined;
        })(),
      };
      view.frame(sample, regionById(regionId), gesture);
    };

    const tickSim = () => {
      const place = placeRef.current;
      const lesson = slingshotNow();
      const lessonBand = slingshotBand();
      const regionId = place;
      const scene = gameRoute.scenes.get(place) ?? null;
      const events = eventsFor(gameRoute.id, place);
      const policy = stepPolicyFor(Boolean(lesson), crossedGoalRef.current);
      // Warp is visual + aim home only while the ship is still flying —
      // colliding with the transient band would kill mid-air aim.
      const ledges = liveLedges(
        regionId,
        phaseRef.current === "pulling" || voidRescueRef.current
          ? null
          : warpRef.current,
        exitBandRef.current,
      );
      const rising = bodyRef.current.vy > 0;
      const prevX = bodyRef.current.x;
      const prevY = bodyRef.current.y;
      const prevBottom = bodyRef.current.y - SHIP_R;
      const result = step(
        bodyRef.current,
        ledges,
        FIXED_DT,
        undefined,
        policy,
        motionOf(regionId),
      );
      bodyRef.current = result.body;
      // Flat ledge seats stay authoritative; sliding treads still need rock walls.
      const seat = ledgeById(ledges, bodyRef.current.restingOn);
      const solid =
        !bodyRef.current.restingOn || isSlopedStep(seat)
          ? resolveMasses(bodyRef.current, regionId)
          : { body: bodyRef.current, hit: false, massId: null, into: 0 };
      bodyRef.current = solid.body;
      const openings = scene?.openings ?? [];
      let exitBarrierHit = false;
      // Seal every edge except the level's exits.
      if (
        openings.length > 0 &&
        (!bodyRef.current.restingOn || isSlopedStep(seat))
      ) {
        const sealed = containAgainstOpenings(
          bodyRef.current,
          openings,
          worldFor(regionId),
        );
        bodyRef.current = sealed.body;
        exitBarrierHit = sealed.hit;
      }
      if (warpRef.current) {
        warpRef.current = followWarpBand(
          bodyRef.current,
          warpRef.current.pitch,
        );
      }
      if (hitsVoid({ x: prevX, y: prevY }, bodyRef.current, ledges)) {
        handleVoid();
        return;
      }

      tRef.current += FIXED_DT;
      if (bodyRef.current.y > apexRef.current) apexRef.current = bodyRef.current.y;

      if (lesson && lessonBand) {
        const goalY = guideY(lessonBand, lesson.goal);
        if (rising && prevY < goalY && bodyRef.current.y >= goalY) {
          crossedGoalRef.current = true;
        }
      }
      // Level GI: first rise past an authored height (e.g. the Anachrometer teach).
      if (
        events.riseGate &&
        !riseGateShownRef.current &&
        rising &&
        prevY < events.riseGate.y &&
        bodyRef.current.y >= events.riseGate.y
      ) {
        riseGateShownRef.current = true;
        openInterruptRef.current(events.riseGate.event);
      }
      // Climb ladder voice belongs to the slingshot lesson.
      if (rising && lesson && lessonBand) {
        for (let index = 0; index < C_MAJOR.pitches.length; index++) {
          const y = lessonBand.y + (index + 1) * LAUNCH_SPACING;
          const pitch = C_MAJOR.pitches[index];
          if (!pitch) continue;
          if (
            prevY < y &&
            bodyRef.current.y >= y &&
            !crossedRef.current.includes(pitch)
          ) {
            crossedRef.current = [...crossedRef.current, pitch];
            setClimb(pitch);
          }
        }
      }
      if (rising && bodyRef.current.vy <= 0) setClimb(null);

      if (
        lesson &&
        !result.landedId &&
        bodyRef.current.vy < 0 &&
        Math.abs(bodyRef.current.vy) > policy.breakSpeed
      ) {
        for (const ledge of ledges) {
          if (ledge.kind !== "band") continue;
          const withinX =
            bodyRef.current.x >= ledge.x0 && bodyRef.current.x <= ledge.x1;
          if (
            withinX &&
            prevBottom >= ledge.y &&
            bodyRef.current.y - SHIP_R < ledge.y
          ) {
            if (!brokeBandRef.current) {
              bandBreakRef.current = {
                x: bodyRef.current.x,
                y: ledge.y,
              };
              playBandBreak();
              if (crossedGoalRef.current) {
                // Slo-mo fall while the band break plays, out through the floor gap.
                timeScaleRef.current = BREAK_FALL_TIME_SCALE;
                setHint(lesson.clearHint);
              }
            }
            brokeBandRef.current = true;
          }
        }
      }

      // Exits: out the top / right, or a falling hull touching the floor gap.
      if (scene) {
        const departure = matchDeparture(scene, bodyRef.current);
        if (departure && takeDeparture(departure)) return;
      }

      const world = worldFor(regionId);
      if (
        bodyRef.current.y < -240 ||
        bodyRef.current.y > world.h + 240 ||
        bodyRef.current.x < -120 ||
        bodyRef.current.x > world.w + 120
      ) {
        if (openings.length > 0) {
          // Sealed frame: bounce back instead of losing the Borealis run.
          const bounced = containAgainstOpenings(
            bodyRef.current,
            openings,
            world,
          );
          bodyRef.current = bounced.body;
          if (bounced.hit) {
            const prev = hpRef.current;
            const next = applyExitBarrierHit(prev, difficultyRef.current);
            if (next !== prev) {
              stingRef.current = 1;
              playHullHit();
              setHull(next);
              if (next <= 0) {
                handleHullBreach(prev, next);
              } else {
                teachHullDamage(prev, next);
              }
            } else {
              playHullBump();
            }
          }
          return;
        }
        jumpTo(place, repairRef.current);
        return;
      }

      const landed = result.landedId
        ? ledgeById(ledges, result.landedId)
        : null;
      // Frequency Bands are always soft. Steps/blocks and rock walls share the
      // same hard-hit bar (LANDING_HIT_SPEED / MASS_HIT_SPEED). Exit barriers
      // use that gate too, and only deduct HP on Hard.
      const bandLand = landed?.kind === "band";
      const hardLand =
        Boolean(result.landedId) &&
        !bandLand &&
        isHardLanding(result.impactSpeed / motionOf(regionId).y);
      const terrainHit = hardLand || solid.hit;
      const softMassBump = isSoftMassBump(solid.into);
      const easyHullGrace =
        difficultyRef.current === "easy" &&
        performance.now() < hullGraceUntilRef.current;
      let hullDamaged = false;
      if (exitBarrierHit) {
        const prev = hpRef.current;
        const next = applyExitBarrierHit(prev, difficultyRef.current);
        if (next !== prev) {
          hullDamaged = true;
          stingRef.current = 1;
          playHullHit();
          setHull(next);
          if (next <= 0) {
            handleHullBreach(prev, next);
            return;
          }
          teachHullDamage(prev, next);
        }
      } else if (terrainHit && hullEnabled(difficultyRef.current) && !easyHullGrace) {
        const prev = hpRef.current;
        const next = applyLandingHit(prev, difficultyRef.current);
        stingRef.current = 1;
        if (next !== prev) {
          hullDamaged = true;
          if (difficultyRef.current === "easy") {
            hullGraceUntilRef.current = performance.now() + EASY_HULL_GRACE_MS;
          }
          playHullHit();
        }
        setHull(next);
        if (next <= 0) {
          handleHullBreach(prev, next);
          return;
        }
        if (next !== prev) teachHullDamage(prev, next);
      } else if (terrainHit && !easyHullGrace) {
        stingRef.current = 1;
      }

      // Frequency Band seats use the band landing. Rock, steps, and barriers
      // that do not cost hull use the bump.
      if (!hullDamaged && bandLand) {
        playSoftLanding();
      } else if (
        !hullDamaged &&
        !easyHullGrace &&
        (Boolean(result.landedId) ||
          softMassBump ||
          solid.hit ||
          exitBarrierHit)
      ) {
        playHullBump();
      }

      if (!result.landedId) {
        // Rock bump only — stay in flight.
        return;
      }

      if (!visitedRef.current.includes(result.landedId)) {
        visitedRef.current = [...visitedRef.current, result.landedId];
      }
      if (result.landedId === exitBandRef.current?.id) {
        setHint("Fly out through the exit");
      }

      // Soft tread land: stay in flight so slide + lip bounce keep running.
      if (isSlopedStep(landed) && bodyRef.current.restingOn) {
        settle();
        return;
      }

      if (!bodyRef.current.restingOn) {
        settle();
        return;
      }

      warpRef.current = null;
      timeScaleRef.current = 1;
      stopAnachWarp();
      settle();
      // Only after the player's own short pull, not the arrival landing.
      if (lesson && landed?.kind === "band") {
        const shot = lessonShotRef.current;
        lessonShotRef.current = false;
        if (shot && !crossedGoalRef.current) openInterruptRef.current(lesson.miss);
      }
    };

    // Size the scene from its wrap so the SVG fills the playfield
    // instead of collapsing to the viewBox intrinsic size.
    const wrap = host.parentElement;
    const observer = new ResizeObserver((entries) => {
      const rect = entries[0]?.contentRect;
      if (rect && rect.width > 0 && rect.height > 0) {
        view.resize(rect.width, rect.height);
      }
    });
    observer.observe(wrap ?? host);

    /** Paint the award the first time Tonation is banked, and teach it once. */
    const teachFirstTonation = (before: number) => {
      if (
        !tonationTeachShownRef.current &&
        tonationRef.current.value > before
      ) {
        tonationTeachShownRef.current = true;
        openInterruptRef.current("tonation-first");
      }
    };

    /** Pause on the score card once per goal. Hidden levels stay in the editor. */
    const offerGoal = (goal: LevelGoal, goalLabel: string) => {
      const place = placeRef.current;
      const scene = gameRoute.scenes.get(place);
      if (!scene || scene.level.hidden || scene.level.author !== "user") return;
      const key = `${goal}:${goalLabel}`;
      if (goalsShownRef.current.has(key)) return;
      goalsShownRef.current.add(key);
      const events = eventsFor(gameRoute.id, place);
      const visit = visitRef.current;
      queueLevelCompleteRef.current(
        buildLevelReport({
          visit: {
            ...visit,
            tailsGathered: [...visit.tailsGathered],
            tailSeconds: { ...visit.tailSeconds },
          },
          levelLabel: scene.level.id,
          goal,
          goalLabel,
          hull: hpRef.current,
          hullMax: maxHp(difficultyRef.current),
          hasInterval: Boolean(events.tonation) || goal !== "note-tail",
        }),
      );
    };

    /** One collected gem of a Borealis container: only that container's attempt moves. */
    const collectQuestGem = (
      quest: ContainerQuest,
      place: string,
      gem: Borealis,
    ) => {
      const fed = collectInQuest(
        questsRef.current,
        quest,
        place,
        gem.id,
        gem.pitch,
      );
      questsRef.current = fed.quests;
      syncTonationHud();
      if (fed.result === "fail") {
        visitRef.current.intervalFails += 1;
        setHint(
          `Out of order. ${quest.label} resets in ${CONTAINER_REGEN_S} s.`,
        );
        return;
      }
      if (fed.result !== "success") return;
      const before = tonationRef.current.value;
      tonationRef.current = awardIfNew(
        tonationRef.current,
        questAwardKey(quest.id),
        quest.payout,
      );
      syncTonationHud();
      teachFirstTonation(before);
      const scene = gameRoute.scenes.get(place);
      const planted = scene
        ? exitBandFor(gem, scene.logical, scene.ledges)
        : null;
      if (planted) exitBandRef.current = planted;
      setHint(`${quest.label} locked`);
      visitRef.current.intervalCleared = true;
      visitRef.current.tonation += Math.max(0, tonationRef.current.value - before);
      offerGoal("container", quest.label);
    };

    /**
     * Container regen timers (real time, like Borealis) and the zone the ship
     * is in. A failed container's Borealis come back when its timer runs out.
     */
    const tickQuestZones = (dt: number) => {
      const place = placeRef.current;
      if (questDefsRef.current.size > 0) {
        const ticked = tickQuests(questsRef.current, questDefsRef.current, dt);
        questsRef.current = ticked.quests;
        if (ticked.regenerated.length > 0) {
          const back = new Set(ticked.regenerated);
          const spots = gameRoute.scenes.get(place)?.borealis ?? [];
          borealisRef.current = borealisRef.current.map((gem) => {
            const id = questByGemRef.current.get(gemKey(place, gem.id));
            const spot = spots.find((entry) => entry.id === gem.id);
            return id && back.has(id) && spot && gem.collected
              ? borealisFromSpot(spot)
              : gem;
          });
          const label = questDefsRef.current.get(ticked.regenerated[0]!)?.label;
          if (label) setHint(`${label} is back. Try the order again.`);
          syncTonationHud();
        }
      }
      const level = gameRoute.scenes.get(place)?.level;
      const zone = level ? zoneAt(level, bodyRef.current) : null;
      const id = zone?.id ?? null;
      const regen = id ? regenSecondsLeft(questsRef.current, id) : null;
      const shown = zoneHudRef.current;
      if (shown.id !== id || shown.regen !== regen) {
        zoneHudRef.current = { id, regen };
        setZoneHud(zoneHudRef.current);
      }
      const quest = id ? questDefsRef.current.get(id) : undefined;
      const containerPitches = quest
        ? intervalHudPitches(questChallenge(quest))
        : null;
      const levelTonation = eventsFor(gameRoute.id, place).tonation;
      const fallbackPitches = levelTonation
        ? intervalHudPitches(levelTonation)
        : null;
      const nextMem = stepIntervalHud(
        intervalMemRef.current,
        containerPitches,
        fallbackPitches,
        dt,
      );
      intervalMemRef.current = nextMem;
      const nextView = intervalHudView(nextMem);
      const prev = intervalViewRef.current;
      if (
        prev.visible !== nextView.visible ||
        prev.pitches.length !== nextView.pitches.length ||
        prev.pitches.some((pitch, i) => pitch !== nextView.pitches[i])
      ) {
        intervalViewRef.current = nextView;
        setIntervalView(nextView);
      }
      // Pulse every note gathered in order while the ship is still in the zone.
      // Leaving clears it, even during the seconds the chip keeps the old text.
      const inContainer = Boolean(containerPitches && quest);
      const inLevelZone = Boolean(!inContainer && id && !nextMem.wasIn && fallbackPitches);
      const attempt = inContainer
        ? questStateOf(questsRef.current, quest!.id).attempt
        : inLevelZone
          ? attemptRef.current
          : null;
      const order = inContainer ? containerPitches! : inLevelZone ? fallbackPitches! : [];
      const nextPulse = attempt
        ? intervalPulseCount(order, attempt.collected, attempt.failed)
        : 0;
      if (pulseCountRef.current !== nextPulse) {
        pulseCountRef.current = nextPulse;
        setPulseCount(nextPulse);
      }
    };

    /** Whether the entrance the ship arrived at must be caught with a warp. */
    const arrivedMustCatch = (): boolean => {
      const scene = gameRoute.scenes.get(placeRef.current);
      if (!scene) return false;
      const entrance =
        entranceOf(scene, enterIdRef.current ?? undefined) ??
        scene.entrances[0];
      return Boolean(entrance?.mustCatch);
    };

    /**
     * A wrong opening gem on watchers_1 was just put back. Ignore it until
     * the ship leaves magnet range, so the lesson does not reopen every frame.
     */
    let orderTeachBlock: string | null = null;

    /** Borealis runs in real time — Anachrometer must not slow its magnet pull. */
    const tickBorealis = (dt: number) => {
      if (dt <= 0 || borealisRef.current.length === 0) return;
      if (borealisRef.current.every((gem) => gem.collected)) return;
      const magnet = magnetFor(placeRef.current);
      const borealisStep = stepBorealis(
        borealisRef.current,
        bodyRef.current,
        dt,
        magnet.range,
        magnet.speed,
      );
      borealisRef.current = borealisStep.list;
      const place = placeRef.current;
      if (orderTeachBlock) {
        const stillGrabbing = borealisStep.collected.some(
          (entry) => entry.id === orderTeachBlock,
        );
        const home = gameRoute.scenes
          .get(place)
          ?.level.borealis.find((entry) => entry.id === orderTeachBlock);
        const clear =
          !stillGrabbing &&
          (!home ||
            Math.hypot(bodyRef.current.x - home.x, bodyRef.current.y - home.y) >
              magnet.range);
        if (clear) orderTeachBlock = null;
      }
      if (!borealisStep.collected.length) return;
      const challenge = eventsFor(gameRoute.id, place).tonation ?? null;
      for (const gem of borealisStep.collected) {
        const questId = questByGemRef.current.get(gemKey(place, gem.id));
        const quest = questId ? questDefsRef.current.get(questId) : undefined;
        const first = quest?.gems[0] ?? null;
        if (
          openingGemMiss({
            levelId: place,
            first,
            alreadyCollected: quest
              ? questStateOf(questsRef.current, quest.id).attempt.collected.length
              : 0,
            gemId: gem.id,
          })
        ) {
          const spot = gameRoute.scenes
            .get(place)
            ?.level.borealis.find((entry) => entry.id === gem.id);
          if (spot) {
            borealisRef.current = borealisRef.current.map((entry) =>
              entry.id === gem.id ? borealisFromSpot(spot) : entry,
            );
          }
          playPitch(gem.pitch, 0.36);
          if (orderTeachBlock !== gem.id && !cutsceneOpenRef.current) {
            openInterruptRef.current("watchers-order");
          }
          orderTeachBlock = gem.id;
          continue;
        }
        visitRef.current.borealis += 1;
        playPitch(gem.pitch, 0.36);
        playBorealisCollect();
        if (!visitedRef.current.includes(gem.id)) {
          visitedRef.current = [...visitedRef.current, gem.id];
        }
        // A gem inside a container advances that container alone.
        if (quest) {
          collectQuestGem(quest, place, gem);
          continue;
        }
        if (!challenge) continue;
        const result = applyCollect(challenge, attemptRef.current, gem.pitch);
        attemptRef.current = result.attempt;
        syncTonationHud();
        if (result.kind === "fail") {
          visitRef.current.intervalFails += 1;
          setHint(
            "Out of order — no Tonation this visit. Leave and return to regen.",
          );
          continue;
        }
        if (result.kind === "success") {
          const before = tonationRef.current.value;
          tonationRef.current = awardIfNew(
            tonationRef.current,
            place,
            challenge.payout,
          );
          syncTonationHud();
          teachFirstTonation(before);
          const scene = gameRoute.scenes.get(place);
          const planted = scene
            ? exitBandFor(gem, scene.logical, scene.ledges)
            : null;
          if (planted) exitBandRef.current = planted;
          setHint("Interval locked — fly out through the exit");
          visitRef.current.intervalCleared = true;
          visitRef.current.tonation += Math.max(0, tonationRef.current.value - before);
          offerGoal("interval", challenge.label);
        }
      }
    };

    /** Note-Tail magnet / collect — gated by Tonation bank + hull. */
    const tickNoteTail = (dt: number) => {
      if (dt <= 0 || !noteTailRef.current || noteTailRef.current.collected) {
        return;
      }
      const gate = noteTailGateOk(
        tonationRef.current.value,
        hpRef.current,
        difficultyRef.current,
      );
      if (!gate.ok) {
        const dist = Math.hypot(
          bodyRef.current.x - noteTailRef.current.x,
          bodyRef.current.y - noteTailRef.current.y,
        );
        if (dist < COLLECT_RADIUS * 2 && gate.reason) {
          setHint(gate.reason);
        }
        return;
      }
      const tailMagnet = magnetFor(placeRef.current);
      const stepped = stepNoteTail(
        noteTailRef.current,
        bodyRef.current,
        dt,
        tailMagnet.range,
        tailMagnet.speed,
      );
      noteTailRef.current = stepped.tail;
      if (!stepped.collected) return;
      playNoteTail();
      if (routeRef.current.id === "keno-tutorial") markTutorialComplete();
      if (!visitedRef.current.includes(TAIL_EIGHTH_ID)) {
        visitedRef.current = [...visitedRef.current, TAIL_EIGHTH_ID];
      }
      const repair = repairRef.current;
      if (!repair.tails.includes("eighth")) {
        repairRef.current = { ...repair, tails: [...repair.tails, "eighth"] };
        setRepair(repairRef.current);
        openTailSpecRef.current();
      }
      if (!visitRef.current.tailsGathered.includes("eighth")) {
        visitRef.current.tailsGathered.push("eighth");
      }
      tonationRef.current = spendTonation(tonationRef.current);
      syncTonationHud();
      offerGoal("note-tail", "8th Note Tail");
      celebrateUntilRef.current = performance.now() + 900;
      setHint("Note-Tail recovered. Tonation empty.");
    };

    let raf = 0;
    let last = 0;
    accRef.current = 0;
    const loop = (ts: number) => {
      if (document.hidden) {
        last = 0;
        raf = window.requestAnimationFrame(loop);
        return;
      }
      if (!last) last = ts;
      const dt = Math.min(0.05, (ts - last) / 1000);
      last = ts;
      if (
        cutsceneOpenRef.current ||
        menuOpenRef.current ||
        tailRadialOpenRef.current ||
        mapOpenRef.current ||
        planetOpenRef.current
      ) {
        paint();
        raf = window.requestAnimationFrame(loop);
        return;
      }
      // Hold the world until the run begins, so the enter animation is seen.
      if (screenPhaseRef.current !== "play") {
        paint();
        raf = window.requestAnimationFrame(loop);
        return;
      }
      const equipped = repairRef.current.tails.at(-1) ?? "none";
      const visit = visitRef.current;
      visit.seconds += dt;
      visit.tailSeconds[equipped] = (visit.tailSeconds[equipped] ?? 0) + dt;
      // Region fade: the picture is leaving or the next one is still covered.
      // Keep painting so the veil has a scene under it, and don't open the
      // arrival story until the next level is actually on screen.
      if (regionFadeRef.current.holding()) {
        paint();
        raf = window.requestAnimationFrame(loop);
        return;
      }
      if (stealthRef.current.engaged || stealthRef.current.gauge < STEALTH_CAP) {
        if (stealthRef.current.engaged) stealthClockRef.current += dt;
        publishStealthRef.current(stepStealth(stealthRef.current, dt));
      }
      // Enter stories wait for the arrival to finish: the ship has seated.
      // A `mustCatch` Enter point never seats by itself, so its story opens in flight.
      if (
        enterStoryReady({
          pending: pendingEnterRef.current !== null,
          phase: phaseRef.current,
          seated: Boolean(bodyRef.current.restingOn),
          mustCatch: arrivedMustCatch(),
        })
      ) {
        const id = pendingEnterRef.current;
        pendingEnterRef.current = null;
        if (id) openEnterRef.current(id);
        if (cutsceneOpenRef.current) {
          paint();
          raf = window.requestAnimationFrame(loop);
          return;
        }
      }
      // A story zone plays once. The default opens the moment the ship is
      // inside it. `when: "seat"` waits until the ship sits down; a must-catch
      // arrival already inside that zone still opens in flight.
      {
        const scene = gameRoute.scenes.get(placeRef.current);
        const body = bodyRef.current;
        const zone = scene ? storyZoneAt(scene.level, body) : null;
        const seenKey = pendingZoneEnter({
          zoneId: zone?.id ?? null,
          hasEvents: zone ? zoneEnterFor(gameRoute.id, zone.id).length > 0 : false,
          seen: memoryRef.current.storySeen,
          seated: phaseRef.current === "idle" && Boolean(body.restingOn),
          mustCatchFlight: arrivedMustCatch() && phaseRef.current === "flight",
          when: zone ? zoneEnterWhen(gameRoute.id, zone.id) : "enter",
        });
        if (seenKey && zone) {
          openZoneRef.current(zone.id);
          if (cutsceneOpenRef.current) {
            paint();
            raf = window.requestAnimationFrame(loop);
            return;
          }
        }
      }
      // The first time any Watcher sees the ship on watchers_1. The loop is
      // already standing still during a cutscene and while the wheel is open,
      // so this cannot start underneath the arrival lesson.
      if (
        gameRoute.id === "watchers" &&
        placeRef.current === "watchers_1" &&
        !memoryRef.current.storySeen.includes(WATCHERS_SPOTTED)
      ) {
        const watcherLevel = gameRoute.scenes.get(placeRef.current)?.level;
        const spotted = liveWatchers(
          watcherLevel?.watchers ?? [],
          watcherLevel?.tempo,
          watcherLevel?.view ?? "portrait",
          worldClockRef.current,
          bodyRef.current,
          watcherMotionRef.current,
          stealthRef.current.engaged,
        ).some((watcher) => watcher.alert);
        if (spotted) {
          memoryRef.current = markStorySeen(memoryRef.current, WATCHERS_SPOTTED);
          openInterruptRef.current("watchers-spotted");
          if (cutsceneOpenRef.current) {
            paint();
            raf = window.requestAnimationFrame(loop);
            return;
          }
        }
      }
      // A rescue warp must not keep slowing the ship after it has landed.
      if (
        voidRescueRef.current &&
        phaseRef.current === "flight" &&
        bodyRef.current.restingOn
      ) {
        warpRef.current = null;
        timeScaleRef.current = 1;
        stopAnachWarp();
        voidRescueRef.current = false;
      }
      // The first void warning opens four drawn hulls before the rescue warp,
      // so there is time to turn. The matching GI is kept for info replay.
      if (
        placeRef.current === "stairs-zig" &&
        !memoryRef.current.storySeen.includes(STAIRS_VOID_STORY)
      ) {
        const gap = voidHullGap(
          bodyRef.current,
          gameRoute.scenes.get(placeRef.current)?.ledges ?? [],
        );
        if (gap !== null && gap <= voidWarnRange()) {
          memoryRef.current = markStorySeen(memoryRef.current, STAIRS_VOID_STORY);
          openInterruptRef.current("stairs-void-enter");
          rememberGi(placeRef.current, interruptsForEvent("stairs-void-tip"));
          if (cutsceneOpenRef.current) {
            paint();
            raf = window.requestAnimationFrame(loop);
            return;
          }
        }
      }
      // Easy: a void within range opens the Anachrometer on its own.
      // Leaving the range, before a pull, restores full-speed flight.
      if (
        difficultyRef.current === "easy" &&
        repairRef.current.anachrometer &&
        phaseRef.current === "flight" &&
        bodyRef.current.restingOn === null
      ) {
        const gap = voidHullGap(
          bodyRef.current,
          gameRoute.scenes.get(placeRef.current)?.ledges ?? [],
        );
        const close = gap !== null && gap <= VOID_RESCUE_RANGE;
        if (!close) voidLaunchSuppressRef.current = false;
        if (close && !warpRef.current && !voidLaunchSuppressRef.current) {
          const engaged = applyWarp(bodyRef.current);
          bodyRef.current = engaged.body;
          warpRef.current = engaged.warp;
          timeScaleRef.current = WARP_TIME_SCALE;
          startAnachWarp();
          visitRef.current.warps += 1;
          voidRescueRef.current = true;
          setHint("Void nearby — pull to turn");
        } else if (!close && voidRescueRef.current) {
          warpRef.current = null;
          timeScaleRef.current = 1;
          stopAnachWarp();
          voidRescueRef.current = false;
          setHint(hintForPlace(gameRoute.id, placeRef.current, slingshotNow()));
        }
      }
      // Real-time magnet / collect — not scaled by warp timeScale.
      tickBorealis(dt);
      tickQuestZones(dt);
      tickNoteTail(dt);
      const pulling = phaseRef.current === "pulling";
      const airWarp = pulling && warpRef.current !== null;
      // Keep physics while aiming in the air or on a sloping tread. Grounded
      // Frequency Band pulls stay visual-only so the ship doesn't fall through.
      const pullInMotion =
        pulling &&
        (airWarp ||
          !bodyRef.current.restingOn ||
          slidingOnStep());
      const sliding = slidingOnStep();
      const docking = dockingOnBand();
      if (
        phaseRef.current === "flight" ||
        pullInMotion ||
        sliding ||
        docking
      ) {
        accRef.current += anachronDt(dt, timeScaleRef.current, shipAvatar);
        let guard = 0;
        while (
          accRef.current >= FIXED_DT &&
          guard < 8 &&
          (phaseRef.current === "flight" ||
            slidingOnStep() ||
            dockingOnBand() ||
            (phaseRef.current === "pulling" &&
              (warpRef.current !== null ||
                !bodyRef.current.restingOn ||
                slidingOnStep())))
        ) {
          accRef.current -= FIXED_DT;
          guard += 1;
          if (dockingOnBand() && phaseRef.current === "idle") {
            // Idle dock only — no flight side effects.
            const ledges = seatLedges();
            const result = step(
              bodyRef.current,
              ledges,
              FIXED_DT,
              undefined,
              stepPolicyFor(Boolean(slingshotNow()), crossedGoalRef.current),
              motionOf(placeRef.current),
            );
            bodyRef.current = result.body;
          } else {
            tickSim();
          }
          // Touching a real surface while warping: drop the warp band / slow-mo
          // but keep the pull so aim, slide, and fall still apply.
          if (
            phaseRef.current === "pulling" &&
            warpRef.current &&
            bodyRef.current.restingOn &&
            bodyRef.current.restingOn !== WARP_BAND_ID
          ) {
            warpRef.current = null;
            timeScaleRef.current = 1;
            stopAnachWarp();
          }
        }
      } else {
        accRef.current = 0;
      }
      const watcherDt = anachronDt(dt, timeScaleRef.current, watcherAvatar);
      worldClockRef.current += watcherDt;
      const watcherLevelNow = routeRef.current.scenes.get(placeRef.current)?.level;
      const watcherSpots = watcherLevelNow?.watchers ?? [];
      const watcherView = watcherLevelNow?.view ?? "portrait";
      watcherMotionRef.current = stepWatchers(
        watcherSpots,
        watcherMotionRef.current,
        watcherDt,
        watcherLevelNow?.tempo,
        watcherView,
        worldClockRef.current,
        bodyRef.current,
        stealthRef.current.engaged,
      );
      const hull = hullRadii(placeRef.current);
      const hullRadius = Math.max(hull.rx, hull.ry);
      const shotStep = stepWatcherShots(
        watcherSpots,
        watcherMotionRef.current,
        watcherShotsRef.current,
        watcherDt,
        watcherLevelNow?.tempo,
        watcherView,
        worldClockRef.current,
        watcherClockPrevRef.current,
        bodyRef.current,
        hullRadius,
      );
      watcherShotsRef.current = shotStep.shots;
      watcherClockPrevRef.current = worldClockRef.current;
      let watcherHits = shotStep.hits;
      const touching =
        phaseRef.current !== "breach" &&
        phaseRef.current !== "dissolve" &&
        watcherMotionRef.current.some((motion) =>
          watcherTouchesShip(motion, bodyRef.current, watcherView, hullRadius),
        );
      if (touching && worldClockRef.current >= watcherTouchGraceRef.current) {
        watcherHits += 1;
        watcherTouchGraceRef.current = worldClockRef.current + WATCHER_TOUCH_GRACE;
      }
      if (
        watcherHits > 0 &&
        phaseRef.current !== "breach" &&
        phaseRef.current !== "dissolve" &&
        hullEnabled(difficultyRef.current)
      ) {
        const prevHp = hpRef.current;
        let nextHp = prevHp;
        for (let i = 0; i < watcherHits; i++) {
          nextHp = applyLandingHit(nextHp, difficultyRef.current);
        }
        if (nextHp !== prevHp) {
          stingRef.current = 1;
          playHullHit();
          setHull(nextHp);
          if (nextHp <= 0) handleHullBreach(prevHp, nextHp);
          else teachHullDamage(prevHp, nextHp);
        }
      }
      const tailMusicAt = tailMusicAtRef.current;
      if (tailMusicAt !== null && worldClockRef.current >= tailMusicAt) {
        startTailMusicRef.current();
      }
      paint();
      raf = window.requestAnimationFrame(loop);
    };
    raf = window.requestAnimationFrame(loop);

    const onHide = () => {
      if (document.hidden) {
        setClimb(null);
        setAimTone(null);
        stopAnachWarp();
      }
    };
    document.addEventListener("visibilitychange", onHide);

    return () => {
      window.cancelAnimationFrame(raf);
      observer.disconnect();
      document.removeEventListener("visibilitychange", onHide);
      setClimb(null);
      setAimTone(null);
      stopAnachWarp();
      view.unmount();
      viewRef.current = null;
      jumpRef.current = null;
      commitSubstepRef.current = null;
    };
  }, []);

  // The whole page is the touch surface: a thumb in the black gutter (or
  // anywhere off the frame) drags the ship exactly like one on the frame.
  // Geometry and pointer capture still belong to the scene element.
  const onPointerDown = (event: ReactPointerEvent<HTMLDivElement>) => {
    const host = hostRef.current;
    if (!host) return;
    if (
      event.target instanceof Element &&
      event.target.closest(PAGE_CONTROL_SELECTOR)
    ) {
      return;
    }
    if (screenPhaseRef.current !== "play") return;
    if (regionFadeRef.current.holding()) return;
    if (
      cutsceneOpenRef.current ||
      menuOpenRef.current ||
      tailRadialOpenRef.current
    ) {
      return;
    }
    if (phaseRef.current === "sparkle" || phaseRef.current === "breach" || phaseRef.current === "dissolve") return;
    if (planetOpenRef.current) return;
    // The idle overview is open. This tap only brings the camera back to the ship.
    // The level map stays out so a tap can preview Borealis instead.
    if (!mapOpenRef.current && viewRef.current?.zoomedOut()) {
      viewRef.current.recall();
      return;
    }
    resume();
    startMusic();
    // Tap a Borealis orb to preview its pitch (does not collect).
    if (
      phaseRef.current !== "pulling" &&
      borealisRef.current.some((gem) => !gem.collected)
    ) {
      const rect = host.getBoundingClientRect();
      const regionId = placeRef.current;
      const view = svgViewFor(regionId);
      // On a wide level the screen shows the camera's window, not the whole view.
      const win = viewRef.current?.cameraWindow() ?? {
        x: 0,
        y: 0,
        w: view.w,
        h: view.h,
      };
      const svgX = win.x + ((event.clientX - rect.left) / rect.width) * win.w;
      const svgY = win.y + ((event.clientY - rect.top) / rect.height) * win.h;
      const logical = fromSvgPoint(svgX, svgY, regionId);
      const map = mapOpenRef.current;
      const tapR = map ? mapBorealisTapRadius(regionId) : COLLECT_RADIUS * 1.8;
      let hit: Borealis | undefined;
      if (map) {
        let best = tapR;
        for (const gem of borealisRef.current) {
          if (gem.collected) continue;
          const dist = Math.hypot(gem.x - logical.x, gem.y - logical.y);
          if (dist > best) continue;
          best = dist;
          hit = gem;
        }
      } else {
        hit = borealisRef.current.find((gem) => {
          if (gem.collected) return false;
          return Math.hypot(gem.x - logical.x, gem.y - logical.y) <= tapR;
        });
      }
      if (hit) {
        playPitch(hit.pitch, 0.36);
        return;
      }
    }
    // Level map: the camera stays wide and the ship does not launch.
    if (mapOpenRef.current) return;
    // Easy already opened a warp for a nearby void: this press aims it.
    if (
      phaseRef.current === "flight" &&
      voidRescueRef.current &&
      warpRef.current
    ) {
      voidRescueRef.current = false;
      host.setPointerCapture(event.pointerId);
      originX.current = event.clientX;
      originY.current = event.clientY;
      aimRef.current = { power: 0, angle: 0 };
      phaseRef.current = "pulling";
      setPhase("pulling");
      setHint("Aim the next shot");
      return;
    }
    // Mid-flight press: warp a band under the ship and start the next pull
    // on this same gesture while the ship keeps moving.
    if (
      phaseRef.current === "flight" &&
      canWarp(
        repairRef.current.anachrometer,
        bodyRef.current.restingOn,
        warpRef.current !== null,
      )
    ) {
      commitSubstepRef.current?.();
      if (
        !canWarp(
          repairRef.current.anachrometer,
          bodyRef.current.restingOn,
          warpRef.current !== null,
        )
      ) {
        return;
      }
      const engaged = applyWarp(bodyRef.current);
      bodyRef.current = engaged.body;
      warpRef.current = engaged.warp;
      timeScaleRef.current = WARP_TIME_SCALE;
      startAnachWarp();
      visitRef.current.warps += 1;
      host.setPointerCapture(event.pointerId);
      originX.current = event.clientX;
      originY.current = event.clientY;
      aimRef.current = { power: 0, angle: 0 };
      phaseRef.current = "pulling";
      setPhase("pulling");
      setHint("Aim the next shot");
      return;
    }
    if (phaseRef.current === "flight") return;
    host.setPointerCapture(event.pointerId);
    originX.current = event.clientX;
    originY.current = event.clientY;
    aimRef.current = { power: 0, angle: 0 };
    phaseRef.current = "pulling";
    setPhase("pulling");
  };

  const onPointerMove = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (cutsceneOpenRef.current || mapOpenRef.current || planetOpenRef.current) return;
    if (phaseRef.current !== "pulling") return;
    const host = hostRef.current;
    if (!host) return;
    const rect = host.getBoundingClientRect();
    const pullX = (event.clientX - originX.current) * (WORLD_W / rect.width);
    const pullY = -(event.clientY - originY.current) * (WORLD_H / rect.height);
    const home =
      bodyRef.current.restingOn ??
      (warpRef.current ? WARP_BAND_ID : "");
    aimRef.current = aimFromPull(
      placeRef.current,
      home,
      pullX,
      pullY,
      PROFILES[difficultyRef.current].aimInset,
      aimModeFor(Boolean(slingshotNow())),
    );
    setAimTone(aimRef.current.power);
  };

  const onPointerUp = (event: ReactPointerEvent<HTMLDivElement>) => {
    const host = hostRef.current;
    if (host?.hasPointerCapture(event.pointerId)) {
      host.releasePointerCapture(event.pointerId);
    }

    if (
      (mapOpenRef.current || planetOpenRef.current) &&
      phaseRef.current === "pulling"
    ) {
      cancelPullForMap();
      return;
    }
    // Still resolve an in-flight pull if the GI/CM opened mid-gesture.
    if (cutsceneOpenRef.current && phaseRef.current !== "pulling") return;
    if (phaseRef.current !== "pulling") return;
    const aim = aimRef.current;
    aimRef.current = { power: 0, angle: 0 };
    setAimTone(null);
    const airWarp = warpRef.current !== null;
    if (airWarp || !bodyRef.current.restingOn) {
      commitSubstepRef.current?.();
    }
    const launchAirWarp = warpRef.current !== null;
    if (aim.power < 0.08) {
      if (launchAirWarp) {
        // Cancel warp; keep current velocity and resume flight.
        warpRef.current = null;
        timeScaleRef.current = 1;
        stopAnachWarp();
        phaseRef.current = "flight";
        setPhase("flight");
        setHint(hintForPlace(gameRoute.id, placeRef.current, slingshotNow()));
        return;
      }
      phaseRef.current = "idle";
      setPhase("idle");
      setHint(hintForPlace(gameRoute.id, placeRef.current, slingshotNow()));
      return;
    }
    const home =
      bodyRef.current.restingOn ?? (launchAirWarp ? WARP_BAND_ID : "");
    const velocity = launchVelocity(
      placeRef.current,
      home,
      aim,
      PROFILES[difficultyRef.current].aimInset,
      aimModeFor(Boolean(slingshotNow())),
    );
    // New shot replaces current velocity from the live pose.
    bodyRef.current = { ...bodyRef.current, ...velocity, restingOn: null };
    visitRef.current.launches += 1;
    warpRef.current = null;
    voidRescueRef.current = false;
    voidLaunchSuppressRef.current = true;
    timeScaleRef.current = 1;
    stopAnachWarp();
    shotPowerRef.current = aim.power;
    crossedRef.current = [];
    if (slingshotNow()) {
      lessonShotRef.current = true;
      visitedRef.current = [];
      crossedGoalRef.current = false;
      brokeBandRef.current = false;
      bandBreakRef.current = null;
    }
    apexRef.current = bodyRef.current.y;
    tRef.current = 0;
    phaseRef.current = "flight";
    setPhase("flight");
    setHint("Flying…");
  };

  // The page element is only as big as its layout box; a thumb can land in
  // browser chrome margins or outside it entirely. Catch every press on the
  // window that the page itself did not see and route it through the same
  // handler. (Capture on the scene element then carries the drag.)
  const pressRef = useRef(onPointerDown);
  pressRef.current = onPointerDown;
  useEffect(() => {
    const onWindowDown = (event: PointerEvent) => {
      const page = pageRef.current;
      if (!page || !(event.target instanceof Node)) return;
      if (page.contains(event.target)) return; // React already handled it
      if (
        event.target instanceof Element &&
        event.target.closest(
          "button, input, a, [role='dialog'], [role='alertdialog']",
        )
      ) {
        return;
      }
      if (
        document.querySelector(
          "[role='alertdialog'], [role='dialog'][data-state='open']",
        )
      ) {
        return;
      }
      pressRef.current(event as unknown as ReactPointerEvent<HTMLDivElement>);
    };
    window.addEventListener("pointerdown", onWindowDown);
    return () => window.removeEventListener("pointerdown", onWindowDown);
  }, []);

  const stealthMeter = stealthHud(armedTail, stealth);

  return (
    <div
      ref={pageRef}
      className="notehead-page"
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={onPointerUp}
      onPointerCancel={onPointerUp}
      data-testid="notehead-stage"
      data-orientation={
        isLandscapeRegion(placeId) ? "landscape" : "portrait"
      }
      data-place={placeId}
    >
      {SHOW_DEV_CHROME ? (
        <nav className="notehead-regions" aria-label="Levels">
          {gameRoute.levels.map((level) => level.id).map(
            (id) => (
              <button
                key={id}
                type="button"
                className={placeId === id ? "is-on" : ""}
                aria-pressed={placeId === id}
                data-testid={`place-${id}`}
                onClick={() => jumpRef.current?.(id)}
              >
                {id}
              </button>
            ),
          )}
        </nav>
      ) : null}
      <div className="notehead-stage" data-phase={phase} data-screen={screenPhase}>
        {screenPhase === "start" ? (
          <StartScreen
            difficulty={difficulty}
            onDifficulty={(id) => {
              difficultyRef.current = id;
              setDifficulty(id);
              const cap = maxHp(id);
              hpRef.current = cap;
              setHp(cap);
            }}
            onBegin={beginRun}
          />
        ) : null}
        <div className="notehead-hud">
          <div
            className={`notehead-tonation${activeInterrupt?.accent === "tonation" ? " is-gi-pulse" : ""}`}
            role="meter"
            aria-label="Tonation"
            aria-valuemin={0}
            aria-valuemax={TONATION_CAP}
            aria-valuenow={tonationValue}
            data-testid="tonation-bar"
            data-idle-flash=""
          >
            <span>tonation</span>
            <div className="notehead-tonation-track">
              <div
                className="notehead-tonation-fill"
                style={{
                  width: `${(tonationValue / TONATION_CAP) * 100}%`,
                }}
              />
            </div>
          </div>
          {stealthMeter !== null && (
            <div
              className="notehead-stealth"
              role="meter"
              aria-label="Stealth"
              aria-valuemin={0}
              aria-valuemax={STEALTH_CAP}
              aria-valuenow={Math.round(stealthMeter)}
              data-testid="stealth-bar"
            >
              <span>stealth</span>
              <div className="notehead-stealth-track">
                <div
                  className="notehead-stealth-fill"
                  style={{
                    width: `${(stealthMeter / STEALTH_CAP) * 100}%`,
                  }}
                />
              </div>
            </div>
          )}
          {hullEnabled(difficulty) && (
            <div
              className={`notehead-hull${activeInterrupt?.accent === "hull" ? " is-gi-pulse" : ""}`}
              role="meter"
              aria-label="Hull"
              aria-valuemin={0}
              aria-valuemax={maxHp(difficulty)}
              aria-valuenow={hp}
              data-testid="hull-bar"
              data-idle-flash=""
            >
              <span>hull</span>
              <div className="notehead-hull-pips">
                {Array.from({ length: maxHp(difficulty) }, (_, index) => (
                  <span
                    key={index}
                    className={
                      index < hp
                        ? "notehead-hull-pip is-on"
                        : "notehead-hull-pip"
                    }
                  />
                ))}
              </div>
              <HullCueMark lit={activeInterrupt?.accent === "hull"} />
            </div>
          )}
          {intervalView.visible ? (
            <IntervalHud
              pitches={intervalView.pitches}
              regen={zoneQuest ? zoneHud.regen : null}
              pulseCount={pulseCount}
              accent={
                activeInterrupt?.accent === "interval" ||
                activeInterrupt?.hold === "interval" ||
                intervalCue ||
                mapOpen
              }
              onPlay={(pitches) => {
                const gating = activeInterrupt?.hold === "interval";
                setIntervalCue(false);
                resume();
                startMusic();
                pitches.forEach((pitch, index) => {
                  window.setTimeout(() => playPitch(pitch), index * 280);
                });
                if (gating) dismissInterrupt();
              }}
            />
          ) : null}
        </div>
        <div className="notehead-scene-wrap">
          <div
            className="notehead-scene"
            ref={hostRef}
          />
          {screenPhase === "play" && routeId === "watchers" ? (
            <MapStick
              open={mapOpen}
              pulse={activeInterrupt?.hold === "map"}
              onTap={onMapTap}
              onPullDown={onPlanetPull}
            />
          ) : null}
          {screenPhase !== "start" && repair.tails.includes("eighth") ? (
            <TailStick
              variant="gutter"
              open={tailRadialOpen}
              engaged={stealth.engaged}
              onLockOpen={openTailRadial}
              onClose={closeTailRadial}
              onArm={armTail}
              onEngage={engageTail}
            />
          ) : null}
          {screenPhase !== "start" && settings.pullHints ? (
            <>
              {repair.tails.includes("eighth") ? null : (
                <PullHint side="left" variant="gutter" />
              )}
              <PullHint side="right" variant="gutter" />
              <PullHint variant="center" />
            </>
          ) : null}
          <RegionFade phase={regionFade.phase} />
          {planetOpen ? (
            <div
              className="nh-planet-map"
              role="dialog"
              aria-modal="true"
              aria-label="Planet map"
              data-testid="planet-map"
              onPointerDown={(event) => {
                event.stopPropagation();
              }}
            >
              <div className="nh-planet-map-card">
                <p className="nh-planet-map-title">Planet map</p>
                <p className="nh-planet-map-copy">This chart is still being drawn.</p>
                <button type="button" onClick={closePlanetMap}>
                  Close
                </button>
              </div>
            </div>
          ) : null}
          {activeInterrupt ? (
            <StoryInterrupt
              interrupt={activeInterrupt}
              onDismiss={dismissInterrupt}
            />
          ) : null}
          <button
            type="button"
            className="nh-menu-gear"
            aria-label="Open menu"
            aria-haspopup="dialog"
            data-testid="menu-open"
            onClick={openMenu}
          >
            <Menu size={18} strokeWidth={2.2} aria-hidden="true" />
          </button>
          {giReplayVersion > 0 &&
          (giReplayRef.current.get(placeId)?.length ?? 0) > 0 ? (
            <button
              type="button"
              className="nh-gi-replay"
              aria-label="Show this level's tips again"
              data-testid="gi-replay"
              onClick={replayLevelGi}
            >
              <Info size={18} strokeWidth={2.2} aria-hidden="true" />
            </button>
          ) : null}
        </div>
        {SHOW_DEV_CHROME ? (
          <p className="notehead-hint" data-testid="notehead-hint">
            {hint}
          </p>
        ) : null}
      </div>
      {tailSpecOpen ? <NoteTailSpec onClose={closeTailSpec} /> : null}
      {levelComplete ? (
        <LevelComplete report={levelComplete} onClose={closeLevelComplete} />
      ) : null}
      {tutorialNotice ? (
        <p
          className="notehead-tutorial-notice"
          data-testid="tutorial-complete"
          role="status"
        >
          Tutorial complete. Feel free to explore.
        </p>
      ) : null}
      {menuOpen ? (
        <GameMenu
          settings={settings}
          onChange={(patch) => settingsStore.update(patch)}
          onReset={() => settingsStore.reset()}
          onClose={closeMenu}
          run={{
            started: screenPhase === "play",
            level: placeId,
            difficulty,
            tonation: tonationValue,
            tonationCap: TONATION_CAP,
            hull: hullEnabled(difficulty) ? { now: hp, max: maxHp(difficulty) } : null,
          }}
          music={{
            title: track?.title ?? "spectral.transistor",
            defaultTitle: "spectral.transistor",
            playing: music.playing,
            custom: track !== null,
            onToggle: () => {
              if (!settings.musicOn) settingsStore.update({ musicOn: true });
              else music.toggle();
            },
            onLoad: loadTrack,
            onResetTrack: () => setTrack(null),
          }}
          onQuit={shell ? shell.requestExit : undefined}
        />
      ) : null}
    </div>
  );
}

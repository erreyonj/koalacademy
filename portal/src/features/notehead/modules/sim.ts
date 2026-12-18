/**
 * Notehead sim. Logical space is portrait 900×1600, origin bottom-left, +y up.
 * Portrait regions use 200×360 y-down art; landscape levels use 554×308 art,
 * both mapped into the same logical world. Route levels register their data
 * in `regions.ts`; "launch" is the one built-in region.
 */
import { regionData } from "./regions";

export const WORLD_W = 900;
export const WORLD_H = 1600;
export const FIXED_DT = 1 / 60;

export interface SvgViewSize {
  w: number;
  h: number;
}

/** Portrait art frame shared by the launch site and every portrait level. */
export const PORTRAIT_VIEW: SvgViewSize = { w: 200, h: 360 };
/**
 * Landscape content frame, same 1.8 ratio as the mocks. Sized so one view
 * unit is about the same pixels as in portrait (the landscape stage is about
 * 2.8x wider than the portrait one, so it holds about 2.8x the units). Anything
 * drawn in view units (ship, band, strokes, gems) then reads at the same size
 * in both orientations. The on-screen camera shows exactly this frame
 * (see {@link LANDSCAPE_CAMERA}).
 */
export const LANDSCAPE_VIEW: SvgViewSize = { w: 554, h: 308 };
/**
 * A wide level is {@link WIDE_SCALE} times the landscape frame in each
 * direction (four times the area). The on-screen camera is still one landscape
 * frame. The logical world is isotropic and larger than that frame, sized so
 * the collision hull is a circle the size of the enter marker
 * ({@link HULL_VIEW_R}). Portrait and landscape keep their own scales.
 */
export const WIDE_SCALE = 2;
export const WIDE_VIEW: SvgViewSize = {
  w: LANDSCAPE_VIEW.w * WIDE_SCALE,
  h: LANDSCAPE_VIEW.h * WIDE_SCALE,
};
/**
 * Landscape render scale. 1 shows the authored frame edge to edge, like
 * portrait. Below 1 would zoom out and add a sky gutter around the level,
 * which also throws off pointer mapping and the editor's frame.
 */
export const LANDSCAPE_CAMERA = 1;

/** Outer SVG view + content origin for the landscape zoomed-out camera. */
export function landscapeCameraFrame(content: SvgViewSize = LANDSCAPE_VIEW): {
  content: SvgViewSize;
  view: SvgViewSize;
  ox: number;
  oy: number;
} {
  const view = { w: content.w / LANDSCAPE_CAMERA, h: content.h / LANDSCAPE_CAMERA };
  return {
    content,
    view,
    ox: (view.w - content.w) / 2,
    oy: (view.h - content.h) / 2,
  };
}

const SVG_W = PORTRAIT_VIEW.w;
const SVG_H = PORTRAIT_VIEW.h;
const SX = WORLD_W / SVG_W;
const SY = WORLD_H / SVG_H;

/** Logical points per view unit for a region. Wide uses one scale on both axes. */
function scalesFor(regionId: RegionId): { sx: number; sy: number } {
  const view = svgViewFor(regionId);
  const world = worldFor(regionId);
  return { sx: world.w / view.w, sy: world.h / view.h };
}

export const SHIP_R = 7 * SY;
/**
 * Enter-marker radius in view units. The wide collision hull is this circle.
 * The drawn ship is the pill {@link WIDE_HULL_W} by {@link WIDE_HULL_H}.
 */
export const HULL_VIEW_R = 3.4;
/** Drawn wide pill, in view units. */
export const WIDE_HULL_W = 11.5;
export const WIDE_HULL_H = 9;
/** Logical points per view unit on a wide level. The same number on x and y. */
export const WIDE_LOGICAL = SHIP_R / HULL_VIEW_R;
/**
 * How close a ship's center may come to a void line before it is destroyed.
 * Half the drawn wide pill ({@link WIDE_HULL_W}), so a ship resting on the
 * near grain is caught.
 */
export const VOID_HIT_RADIUS = WIDE_LOGICAL * (WIDE_HULL_W / 2);
export const GRAVITY = 700 * SY;
/**
 * The aim guide always reaches the apex, then keeps going this far (path
 * length, in ship lengths of 2 × `SHIP_R`) while it fades to nothing. The
 * preview simulates only that far instead of the whole flight.
 */
export const CHART_SHIP_LENGTHS = 8;
export const CHART_FADE_LENGTH = CHART_SHIP_LENGTHS * 2 * SHIP_R;

/** True once a preview has passed its apex and run the full fade length. */
export function chartFaded(
  vy: number,
  length: number,
  apexLength: number,
  /** Wide stretches logical length; pass {@link WIDE_REMAP}.y so the fade stays the same on screen. */
  lengthScale = 1,
): boolean {
  return vy <= 0 && length - apexLength >= CHART_FADE_LENGTH * lengthScale;
}
const LAND_EPS = 0.75 * SY;
/**
 * Fall faster than this and bands no longer catch (logical |vy|).
 * Tuned so a return from the launch guide breaks through, while a short hop still seats.
 */
export const BREAK_SPEED = 380 * SY;
/**
 * Fall speed into a step/block that costs hull.
 * ≈ freefall from ~6 ship radii (~3 diameters). Short hops onto adjacent
 * treads stay free; long drops still sting.
 */
export const LANDING_HIT_SPEED = 240 * SY;
/**
 * Speed into a rock face / sealed exit wall that costs hull.
 * Matches {@link LANDING_HIT_SPEED} so a short hop (aim power ≲ 0.35) into a
 * wall stays free, while committed slams still tax HP. Softer contacts still
 * resolve and can play the soft-landing cue via {@link MASS_BUMP_SPEED}.
 */
export const MASS_HIT_SPEED = LANDING_HIT_SPEED;
/**
 * Inward speed that counts as an audible wall bump (no HP). Below this the
 * resolve may still push the ship out of rock without a soft-landing cue.
 */
export const MASS_BUMP_SPEED = 25 * SY;
/** Gentle −x kick when seating on a sloping tread. */
export const SLIDE_SPEED = 80 * SX;
/** Extra −x acceleration while seated on a sloping tread. */
export const SLIDE_ACCEL = 200 * SX;
/** Tread slope: higher toward +x (wall), slides toward open sky (−x). */
export const STAIR_SLOPE = 0.32;
/**
 * Coulomb traction against rock and the frame floor. Each contact brakes the
 * ship along the surface by `FRICTION_MU` × the speed the surface just took
 * out of it, so a hard landing skids less than a gentle one, a ship resting on
 * flat ground loses `FRICTION_MU × gravity` per second, and a slope steeper
 * than `atan(FRICTION_MU)` still slides (gravity beats traction).
 */
export const FRICTION_MU = 0.18;
/** Surfaces facing less upward than this (walls, ceilings) give no traction. */
export const TRACTION_MIN_NY = 0.2;

/**
 * Velocity after a ground contact. `vx` / `vy` are already stripped of the
 * speed into the surface; `pressed` is that stripped (positive) normal speed.
 * (`nx`, `ny`) is the unit surface normal, +y up.
 */
export function applyTraction(
  vx: number,
  vy: number,
  nx: number,
  ny: number,
  pressed: number,
): { vx: number; vy: number } {
  if (ny < TRACTION_MIN_NY || pressed <= 0) return { vx, vy };
  // Signed speed along the surface tangent (ny, -nx).
  const along = vx * ny - vy * nx;
  const slowed = Math.max(0, Math.abs(along) - FRICTION_MU * pressed);
  const next = Math.sign(along) * slowed;
  return { vx: next * ny, vy: -next * nx };
}

/** Soft spring that docks the ship to a Frequency Band's center. */
export const DOCK_STIFF = 14;
/** Velocity damping while docking on a band. */
export const DOCK_DAMP = 7;
/** Settle threshold (logical px / speed). */
export const DOCK_EPS = 1.2;

export type PitchName =
  `${"A" | "B" | "C" | "D" | "E" | "F" | "G"}${"" | "#" | "b"}${number}`;

export type DifficultyId = "easy" | "medium" | "hard";
/**
 * "launch" (the opening slingshot), "landscape" (a plain landscape frame the
 * editor uses), or the id of a level registered from a route file.
 */
export type RegionId = string;

export const LAUNCH_REGION = "launch";
export const LANDSCAPE_REGION = "landscape";
/** The editor's plain wide frame (a landscape world {@link WIDE_SCALE}x the frame). */
export const WIDE_REGION = "wide";

/** A wide region: a landscape world bigger than the frame, seen through a camera. */
export function isWideRegion(regionId: RegionId): boolean {
  return regionId === WIDE_REGION || regionData(regionId)?.view === "wide";
}

/** Landscape or wide. Both use the landscape frame shape and aim cone. */
export function isLandscapeRegion(regionId: RegionId): boolean {
  return (
    regionId === LANDSCAPE_REGION ||
    isWideRegion(regionId) ||
    regionData(regionId)?.view === "landscape"
  );
}

export function svgViewFor(regionId: RegionId): SvgViewSize {
  if (isWideRegion(regionId)) return WIDE_VIEW;
  return isLandscapeRegion(regionId) ? LANDSCAPE_VIEW : PORTRAIT_VIEW;
}

/** The logical extent of a region. Wide is the view times {@link WIDE_LOGICAL}. */
export interface WorldSize {
  w: number;
  h: number;
}

export const FRAME_WORLD: WorldSize = { w: WORLD_W, h: WORLD_H };

const WIDE_WORLD: WorldSize = {
  w: WIDE_VIEW.w * WIDE_LOGICAL,
  h: WIDE_VIEW.h * WIDE_LOGICAL,
};

/**
 * The wide world used to share landscape's unequal scales. Multiply stored
 * logical x by `x` and y by `y` to land on the same view point in the
 * isotropic world. Velocities use the same factors, so on-screen speed holds.
 */
const OLD_WIDE_SX = (WORLD_W * WIDE_SCALE) / WIDE_VIEW.w;
const OLD_WIDE_SY = (WORLD_H * WIDE_SCALE) / WIDE_VIEW.h;
export const WIDE_REMAP = {
  x: WIDE_LOGICAL / OLD_WIDE_SX,
  y: WIDE_LOGICAL / OLD_WIDE_SY,
};

export interface MotionScale {
  x: number;
  y: number;
}

const UNIT_MOTION: MotionScale = { x: 1, y: 1 };

/** Portrait and landscape stay at 1. Wide stretches motion so the picture moves as before. */
export function motionOf(regionId: RegionId): MotionScale {
  return isWideRegion(regionId) ? WIDE_REMAP : UNIT_MOTION;
}

/**
 * Drawn hull. Portrait and landscape keep the notehead art. Wide is a pill
 * {@link WIDE_HULL_W} across and {@link WIDE_HULL_H} tall.
 */
export function hullRadii(regionId: RegionId): { rx: number; ry: number } {
  if (!isWideRegion(regionId)) return { rx: 8, ry: 6 };
  return { rx: WIDE_HULL_W / 2, ry: WIDE_HULL_H / 2 };
}

/** Drawn hull in logical units. Rock collision uses this, so a gap the art cannot fit blocks the ship. */
export function hullLogicalRadii(regionId: RegionId): { rx: number; ry: number } {
  const view = svgViewFor(regionId);
  const world = worldFor(regionId);
  const hull = hullRadii(regionId);
  return {
    rx: hull.rx * (world.w / view.w),
    ry: hull.ry * (world.h / view.h),
  };
}

/** The world of a level view kind, for code that holds a scene rather than a region id. */
export function worldOfView(view: "portrait" | "landscape" | "wide"): WorldSize {
  return view === "wide" ? WIDE_WORLD : FRAME_WORLD;
}

export function worldFor(regionId: RegionId): WorldSize {
  return isWideRegion(regionId) ? WIDE_WORLD : FRAME_WORLD;
}
export type LedgeKind = "band" | "step" | "block" | "void";

/**
 * Which way a void's grain travels. Set by the stroke that drew it, in
 * logical space (+y up): +x points down, −x up, +y right, −y left.
 */
export type VoidFlow = "down" | "up" | "right" | "left";

export const VOID_FLOWS: readonly VoidFlow[] = ["down", "up", "right", "left"];

/** Flow of a void stroke. `vertical` is a band standing on constant x. */
export function voidFlowOf(dx: number, dy: number, vertical: boolean): VoidFlow | undefined {
  if (vertical) {
    if (dy === 0) return undefined;
    return dy > 0 ? "right" : "left";
  }
  if (dx === 0) return undefined;
  return dx > 0 ? "down" : "up";
}

/** Logical unit step (+y up) the grain travels for a stored flow. */
export function voidFlowStep(flow: VoidFlow): { x: number; y: number } {
  switch (flow) {
    case "down":
      return { x: 0, y: -1 };
    case "up":
      return { x: 0, y: 1 };
    case "right":
      return { x: 1, y: 0 };
    case "left":
      return { x: -1, y: 0 };
  }
}

/**
 * A y-down view point on the side `flow` travels, measured from the band's
 * midpoint. Without a flow, the ribbon keeps the old aim (the frame centre).
 */
export function voidInwardPoint(
  midX: number,
  midY: number,
  flow: VoidFlow | undefined,
  map: (x: number, y: number) => { x: number; y: number },
  fallbackX: number,
  fallbackY: number,
): { x: number; y: number } {
  if (!flow) return { x: fallbackX, y: fallbackY };
  const step = voidFlowStep(flow);
  const origin = map(0, 0);
  const tip = map(step.x, step.y);
  return { x: midX + tip.x - origin.x, y: midY + tip.y - origin.y };
}

export interface Scale {
  id: string;
  pitches: readonly PitchName[];
}

export interface DifficultyProfile {
  id: DifficultyId;
  apexWindowDegrees: number;
  splitSkills: boolean;
  /** Radians shaved off each side of the aim cone. */
  aimInset: number;
  /** Hull hit points at full. */
  maxHp: number;
}

/** Power is 0..1. Angle is radians from straight up. Positive aims to +x. */
export interface Aim {
  power: number;
  angle: number;
}

export interface AimCone {
  min: number;
  max: number;
}

export interface Region {
  id: RegionId;
  label: string;
  scaleId: string;
  goalPitch: PitchName;
}

export interface Ledge {
  id: string;
  x0: number;
  x1: number;
  /** Top surface at mid-x, +y up. */
  y: number;
  pitch: PitchName;
  kind: LedgeKind;
  /** Rise over run (+y up). Steps use a small slope so the ship slides off. */
  slope?: number;
  /**
   * Vertical void only. When both are set, the boundary is the segment
   * `x = x0` from `y0` to `y1` (`x1` stays equal to `x0`). Absent on a
   * horizontal ledge.
   */
  y0?: number;
  y1?: number;
  /**
   * Void only. Which way the grain travels, from the stroke that drew the
   * band. Absent voids still dissolve toward the middle of the frame.
   */
  flow?: VoidFlow;
}

/** Landing rules for one `step` call. */
export interface StepPolicy {
  /** Skip landing on bands while falling faster than this (logical |vy|). */
  breakSpeed: number;
  /** When true, bands can catch even above breakSpeed. */
  catchBands: boolean;
}

export const DEFAULT_STEP_POLICY: StepPolicy = {
  breakSpeed: BREAK_SPEED,
  catchBands: false,
};

export interface Body {
  x: number;
  y: number;
  vx: number;
  /** +y is up. */
  vy: number;
  restingOn: string | null;
}

export interface ShotSample {
  t: number;
  body: Body;
  /** Pitches whose heights were crossed while rising, in order. */
  crossedUp: PitchName[];
  apexPitch: PitchName | null;
}

export interface ShotResult {
  regionId: RegionId;
  apexPitch: PitchName | null;
  landedOn: string | null;
  visited: readonly string[];
  pitchOk: boolean;
  landingOk: boolean;
  cleared: boolean;
}

export interface ShipRepair {
  anachrometer: boolean;
  tails: readonly string[];
}

export interface NoteheadWorldState {
  regionId: RegionId;
  repair: ShipRepair;
}

export const C_MAJOR: Scale = {
  id: "c-major",
  pitches: ["C4", "D4", "E4", "F4", "G4", "A4", "B4", "C5"],
};

export const PROFILES: Record<DifficultyId, DifficultyProfile> = {
  easy: {
    id: "easy",
    apexWindowDegrees: 1,
    splitSkills: false,
    aimInset: 0,
    maxHp: 10,
  },
  medium: {
    id: "medium",
    apexWindowDegrees: 0,
    splitSkills: false,
    aimInset: 0.08,
    maxHp: 8,
  },
  hard: {
    id: "hard",
    apexWindowDegrees: 0,
    splitSkills: true,
    aimInset: 0.22,
    maxHp: 5,
  },
};

/** Drag this far in logical pixels for a full-power shot. */
export const PULL_REACH = 380;
/**
 * Speed at power 1 for an aimed shot. Range and apex height scale with speed²,
 * so this (2800 × √0.85) puts a full-power shot 15% shorter than it was.
 */
export const AIM_SPEED = 2580;

export const REGIONS: readonly Region[] = [
  { id: "launch", label: "Launch", scaleId: C_MAJOR.id, goalPitch: "G4" },
];

export const LAUNCH_BAND: Ledge = {
  id: "launch-band",
  x0: 180,
  x1: 720,
  y: 220,
  pitch: "C4",
  kind: "band",
};

/** Body-height of scale degree i above the launch band. */
export const LAUNCH_SPACING = 140;
const LAUNCH_RISE_MAX = LAUNCH_SPACING * 8.8;

/** Surface height of a ledge at logical x (+y up). */
/** A void standing on a constant x, spanning y0 to y1. */
export function isVerticalVoid(ledge: {
  kind: string;
  y0?: number;
  y1?: number;
}): ledge is { kind: "void"; y0: number; y1: number } {
  return (
    ledge.kind === "void" &&
    typeof ledge.y0 === "number" &&
    typeof ledge.y1 === "number" &&
    Number.isFinite(ledge.y0) &&
    Number.isFinite(ledge.y1) &&
    ledge.y0 !== ledge.y1
  );
}

/** Both ends of a ledge. A vertical void stands on `x0`; everything else uses its slope. */
export function ledgeEnds(ledge: Ledge): [{ x: number; y: number }, { x: number; y: number }] {
  if (isVerticalVoid(ledge)) {
    return [
      { x: ledge.x0, y: ledge.y0 },
      { x: ledge.x0, y: ledge.y1 },
    ];
  }
  return [
    { x: ledge.x0, y: ledgeYAt(ledge, ledge.x0) },
    { x: ledge.x1, y: ledgeYAt(ledge, ledge.x1) },
  ];
}

export function ledgeYAt(ledge: Ledge, x: number): number {
  const mid = (ledge.x0 + ledge.x1) / 2;
  return ledge.y + (ledge.slope ?? 0) * (x - mid);
}

export function isSlopedStep(ledge: Ledge | null | undefined): boolean {
  return Boolean(ledge && ledge.kind === "step" && (ledge.slope ?? 0) !== 0);
}

export const LAUNCH_LEDGES: readonly Ledge[] = [LAUNCH_BAND];

export function createWorld(): NoteheadWorldState {
  return {
    regionId: "launch",
    repair: { anachrometer: false, tails: [] },
  };
}

export function regionById(id: RegionId): Region {
  const region = REGIONS.find((entry) => entry.id === id);
  if (region) return region;
  // A route level (or the editor's plain landscape frame): no goal pitch.
  if (regionData(id) || id === LANDSCAPE_REGION || id === WIDE_REGION) {
    return { id, label: id, scaleId: C_MAJOR.id, goalPitch: "G4" };
  }
  throw new Error(`Unknown region ${id}`);
}

export function ledgesFor(id: RegionId): readonly Ledge[] {
  if (id === "launch") return LAUNCH_LEDGES;
  return regionData(id)?.ledges ?? [];
}

export function ledgeById(
  ledges: readonly Ledge[],
  id: string | null,
): Ledge | null {
  if (!id) return null;
  return ledges.find((ledge) => ledge.id === id) ?? null;
}

export function restOn(ledge: Ledge, x?: number): Body {
  const mid = (ledge.x0 + ledge.x1) / 2;
  return {
    x: x ?? mid,
    y: ledge.y + SHIP_R,
    vx: 0,
    vy: 0,
    restingOn: ledge.id,
  };
}

export function restBody(regionId: RegionId): Body {
  if (regionId === "launch") return restOn(LAUNCH_BAND);
  const data = regionData(regionId);
  const first = data?.ledges[0];
  if (first) return restOn(first);
  return data ? { ...data.start } : restOn(LAUNCH_BAND);
}

/**
 * How pulls resolve.
 * `vertical` — the slingshot lesson: straight up only.
 * `free` — a cone of angles (every route level).
 */
export type AimMode = "vertical" | "free";

/** Legal aim. Vertical launch has no cone; free launch uses a wide fan. */
export function aimCone(
  regionId: RegionId,
  restingId: string,
  mode: AimMode = regionId === "launch" ? "vertical" : "free",
): AimCone | null {
  if (mode === "vertical") return null;
  if (regionId === "launch") return { min: -0.95, max: 0.95 };
  // Route levels: one cone per frame shape, the same the editor playtest uses.
  if (isLandscapeRegion(regionId)) return { min: -1.0, max: 1.0 };
  return { min: -0.95, max: 0.95 };
}

export function clampAim(
  aim: Aim,
  regionId: RegionId,
  restingId: string,
  inset = 0,
  mode: AimMode = regionId === "launch" ? "vertical" : "free",
): Aim {
  const power = Math.max(0, Math.min(1, aim.power));
  const cone = aimCone(regionId, restingId, mode);
  if (!cone) return { power, angle: 0 };
  const min = cone.min + inset;
  const max = cone.max - inset;
  const lo = Math.min(min, max);
  const hi = Math.max(min, max);
  return {
    power,
    angle: Math.max(lo, Math.min(hi, aim.angle)),
  };
}

/**
 * `pullX`/`pullY` are the drag in logical space (+y up).
 * The shot flies opposite that drag. Vertical launch ignores sideways drag.
 */
export function aimFromPull(
  regionId: RegionId,
  restingId: string,
  pullX: number,
  pullY: number,
  inset = 0,
  mode: AimMode = regionId === "launch" ? "vertical" : "free",
): Aim {
  // Pull arrives in the region's logical space. Wide's space is stretched, so
  // measure the drag in the old units before turning it into power and angle.
  const motion = motionOf(regionId);
  const px = pullX / motion.x;
  const py = pullY / motion.y;
  if (mode === "vertical") {
    const down = Math.max(0, -py);
    return { power: Math.min(1, down / PULL_REACH), angle: 0 };
  }
  const power = Math.min(1, Math.hypot(px, py) / PULL_REACH);
  const angle = Math.atan2(-px, -py);
  return clampAim({ power, angle }, regionId, restingId, inset, mode);
}

export function launchVelocity(
  regionId: RegionId,
  restingId: string,
  aim: Aim,
  inset = 0,
  mode: AimMode = regionId === "launch" ? "vertical" : "free",
): { vx: number; vy: number } {
  const clamped = clampAim(aim, regionId, restingId, inset, mode);
  const motion = motionOf(regionId);
  if (mode === "vertical") {
    return {
      vx: 0,
      vy: Math.sqrt(2 * GRAVITY * LAUNCH_RISE_MAX) * clamped.power * motion.y,
    };
  }
  const speed = AIM_SPEED * clamped.power;
  return {
    vx: Math.sin(clamped.angle) * speed * motion.x,
    vy: Math.cos(clamped.angle) * speed * motion.y,
  };
}

/** Pull that puts the launch apex on scale degree `index` (0 = C4). */
export function pullForLaunchDegree(index: number): number {
  const degreeY = LAUNCH_BAND.y + (index + 1) * LAUNCH_SPACING;
  const rise = degreeY - (LAUNCH_BAND.y + SHIP_R);
  return Math.sqrt(Math.max(0, rise) / LAUNCH_RISE_MAX);
}

export function pitchIndex(pitch: PitchName | null): number {
  if (!pitch) return -1;
  return C_MAJOR.pitches.indexOf(pitch);
}

export function pitchAtHeight(y: number): PitchName | null {
  const index = Math.round((y - LAUNCH_BAND.y) / LAUNCH_SPACING) - 1;
  if (index < 0) return null;
  return C_MAJOR.pitches[Math.min(C_MAJOR.pitches.length - 1, index)] ?? null;
}

function degreeMarks(): { pitch: PitchName; y: number }[] {
  return C_MAJOR.pitches.map((pitch, index) => ({
    pitch,
    y: LAUNCH_BAND.y + (index + 1) * LAUNCH_SPACING,
  }));
}

function mayCatch(ledge: Ledge, fallSpeed: number, policy: StepPolicy): boolean {
  // A void boundary destroys; it never seats the ship.
  if (ledge.kind === "void") return false;
  if (ledge.kind !== "band") return true;
  if (policy.catchBands) return true;
  return fallSpeed <= policy.breakSpeed;
}

/**
 * Soft magnetic dock: ease the ship to the band mid-x while seated.
 * Not used for Anachrometer warp bands (those track the ship mid-flight).
 */
export function dockOnBand(
  body: Body,
  ledge: Ledge,
  dt: number,
): Body {
  const frame = Math.min(dt, FIXED_DT);
  const mid = (ledge.x0 + ledge.x1) / 2;
  const dx = mid - body.x;
  if (Math.abs(dx) <= DOCK_EPS && Math.abs(body.vx) <= DOCK_EPS * 4) {
    return {
      x: mid,
      y: ledgeYAt(ledge, mid) + SHIP_R,
      vx: 0,
      vy: 0,
      restingOn: ledge.id,
    };
  }
  const ax = dx * DOCK_STIFF - body.vx * DOCK_DAMP;
  const vx = body.vx + ax * frame;
  const x = Math.max(ledge.x0, Math.min(ledge.x1, body.x + vx * frame));
  return {
    x,
    y: ledgeYAt(ledge, x) + SHIP_R,
    vx,
    vy: 0,
    restingOn: ledge.id,
  };
}

export function isDockableBand(ledge: Ledge | null | undefined): boolean {
  return Boolean(ledge && ledge.kind === "band" && ledge.id !== "warp-band");
}

/**
 * Slide along a sloping tread: stay seated, ease toward open sky, then drip
 * off the lip without a trampoline bounce. +x into the wall is killed.
 */
function slideOnStep(
  body: Body,
  ledge: Ledge,
  dt: number,
  motion: MotionScale,
): { body: Body; landedId: string | null; impactSpeed: number } {
  const frame = Math.min(dt, FIXED_DT);
  const slideAccel = SLIDE_ACCEL * motion.x;
  const slideSpeed = SLIDE_SPEED * motion.x;
  const vx = Math.min(body.vx, 0) - slideAccel * frame;
  const nextX = body.x + vx * frame;
  if (nextX < ledge.x0 - motion.x || nextX > ledge.x1 + motion.x) {
    const lipX = Math.max(ledge.x0, Math.min(ledge.x1, nextX));
    const surface = ledgeYAt(ledge, lipX);
    // Leave grounded: keep slide speed, fall under gravity — no upward hop.
    return {
      body: {
        x: nextX,
        y: surface + SHIP_R,
        vx: Math.min(vx, -slideSpeed),
        vy: 0,
        restingOn: null,
      },
      landedId: null,
      impactSpeed: 0,
    };
  }
  return {
    body: {
      x: nextX,
      y: ledgeYAt(ledge, nextX) + SHIP_R,
      vx,
      vy: 0,
      restingOn: ledge.id,
    },
    landedId: null,
    impactSpeed: 0,
  };
}

/**
 * One flight frame. Lands only while falling. The highest crossed ledge wins.
 * Sloped steps always seat, then slide off toward open sky.
 * `impactSpeed` is the fall speed at contact (0 when not landing).
 */
export function step(
  body: Body,
  ledges: readonly Ledge[],
  dt: number,
  gravity = GRAVITY,
  policy: StepPolicy = DEFAULT_STEP_POLICY,
  motion: MotionScale = UNIT_MOTION,
): { body: Body; landedId: string | null; impactSpeed: number } {
  if (dt <= 0) return { body, landedId: null, impactSpeed: 0 };

  const scaled: StepPolicy =
    motion.y === 1 ? policy : { ...policy, breakSpeed: policy.breakSpeed * motion.y };
  const gy = gravity * motion.y;
  const landEps = LAND_EPS * motion.y;
  const slideSpeed = SLIDE_SPEED * motion.x;

  if (body.restingOn) {
    const seat = ledgeById(ledges, body.restingOn);
    if (!seat) return { body, landedId: null, impactSpeed: 0 };
    if (isSlopedStep(seat)) return slideOnStep(body, seat, dt, motion);
    if (isDockableBand(seat)) {
      return {
        body: dockOnBand(body, seat, dt),
        landedId: null,
        impactSpeed: 0,
      };
    }
    return { body, landedId: null, impactSpeed: 0 };
  }

  const frame = Math.min(dt, FIXED_DT);
  const vy = body.vy - gy * frame;
  const nextX = body.x + body.vx * frame;
  const nextY = body.y + vy * frame;
  const fallSpeed = Math.max(0, -vy);

  if (vy < 0) {
    const prevBottom = body.y - SHIP_R;
    const nextBottom = nextY - SHIP_R;
    let hit: Ledge | null = null;
    for (const ledge of ledges) {
      if (!mayCatch(ledge, fallSpeed, scaled)) continue;
      const surface = ledgeYAt(ledge, nextX);
      const withinX = nextX >= ledge.x0 && nextX <= ledge.x1;
      const crossed =
        prevBottom >= surface - landEps && nextBottom <= surface;
      if (!withinX || !crossed) continue;
      const surfaceY = ledgeYAt(ledge, nextX);
      const hitY = hit ? ledgeYAt(hit, nextX) : -Infinity;
      // Prefer Frequency Bands when tied so exit/warp seats stay soft.
      if (
        !hit ||
        surfaceY > hitY + 1e-6 ||
        (Math.abs(surfaceY - hitY) <= 1e-6 &&
          ledge.kind === "band" &&
          hit.kind !== "band")
      ) {
        hit = ledge;
      }
    }
    if (hit) {
      const surface = ledgeYAt(hit, nextX);
      if (isSlopedStep(hit)) {
        // Always land. Kill fall energy; start a gentle slide toward open sky.
        return {
          body: {
            x: nextX,
            y: surface + SHIP_R,
            vx: Math.min(body.vx, 0) * 0.35 - slideSpeed,
            vy: 0,
            restingOn: hit.id,
          },
          landedId: hit.id,
          impactSpeed: fallSpeed,
        };
      }
      return {
        body: {
          x: nextX,
          y: surface + SHIP_R,
          // Keep a little horizontal speed so the center-dock eases in.
          vx: isDockableBand(hit) ? body.vx * 0.2 : 0,
          vy: 0,
          restingOn: hit.id,
        },
        landedId: hit.id,
        impactSpeed: fallSpeed,
      };
    }
  }

  return {
    body: { x: nextX, y: nextY, vx: body.vx, vy, restingOn: null },
    landedId: null,
    impactSpeed: 0,
  };
}

function clamp01(t: number): number {
  return t < 0 ? 0 : t > 1 ? 1 : t;
}

/** Shortest distance between segments AB and CD. */
function segmentDistance(
  ax: number,
  ay: number,
  bx: number,
  by: number,
  cx: number,
  cy: number,
  dx: number,
  dy: number,
): number {
  const rx = bx - ax;
  const ry = by - ay;
  const sx = dx - cx;
  const sy = dy - cy;
  const qx = ax - cx;
  const qy = ay - cy;
  const rr = rx * rx + ry * ry;
  const ss = sx * sx + sy * sy;
  const rs = rx * sx + ry * sy;
  const qr = qx * rx + qy * ry;
  const qs = qx * sx + qy * sy;
  const den = rr * ss - rs * rs;
  let t = den > 1e-8 && rr > 1e-8 ? clamp01((rs * qs - ss * qr) / den) : 0;
  const u = ss > 1e-8 ? clamp01((rs * t + qs) / ss) : 0;
  t = rr > 1e-8 ? clamp01((rs * u - qr) / rr) : 0;
  return Math.hypot(ax + t * rx - (cx + u * sx), ay + t * ry - (cy + u * sy));
}

/**
 * True when the ship, moving from `prev` to `next`, touches a void boundary.
 * The test uses the center path widened by {@link VOID_HIT_RADIUS}, so a fast
 * frame cannot tunnel through the line.
 */
export function hitsVoid(
  prev: Pick<Body, "x" | "y">,
  next: Pick<Body, "x" | "y">,
  ledges: readonly Ledge[],
): boolean {
  for (const ledge of ledges) {
    if (ledge.kind !== "void") continue;
    const [a, b] = ledgeEnds(ledge);
    const near = segmentDistance(
      prev.x,
      prev.y,
      next.x,
      next.y,
      a.x,
      a.y,
      b.x,
      b.y,
    );
    if (near <= VOID_HIT_RADIUS) return true;
  }
  return false;
}

/**
 * Easy void rescue: auto-engage the Anachrometer when the hull is this close
 * to a void boundary (logical units). Farther out, flight is unchanged.
 */
export const VOID_RESCUE_RANGE = 357;

/**
 * The first void warning fires this many drawn hulls before the rescue warp,
 * so the captain's line lands while there is still room to turn.
 */
export const VOID_WARN_HULLS = 4;

/** Logical gap at which the stairs-zig void CM opens. Rescue stays at {@link VOID_RESCUE_RANGE}. */
export function voidWarnRange(): number {
  return VOID_RESCUE_RANGE + VOID_WARN_HULLS * WIDE_HULL_H * WIDE_LOGICAL;
}

/**
 * Distance from the ship hull to the nearest void segment.
 * Null when the level has no voids. Negative once the hull has crossed the line.
 */
export function voidHullGap(
  body: Pick<Body, "x" | "y">,
  ledges: readonly Ledge[],
): number | null {
  let best: number | null = null;
  for (const ledge of ledges) {
    if (ledge.kind !== "void") continue;
    const [a, b] = ledgeEnds(ledge);
    const gap =
      segmentDistance(body.x, body.y, body.x, body.y, a.x, a.y, b.x, b.y) -
      SHIP_R;
    best = best === null ? gap : Math.min(best, gap);
  }
  return best;
}

function outOfBounds(body: Body, world: WorldSize = FRAME_WORLD): boolean {
  const wide = world.w === WIDE_WORLD.w && world.h === WIDE_WORLD.h;
  const ox = 120 * (wide ? WIDE_REMAP.x : 1);
  const oy = 240 * (wide ? WIDE_REMAP.y : 1);
  return body.y < -oy || body.y > world.h + oy || body.x < -ox || body.x > world.w + ox;
}

export function resolveShot(
  region: Region,
  profile: DifficultyProfile,
  partial: {
    apexPitch: PitchName | null;
    landedOn: string | null;
    visited: readonly string[];
  },
): ShotResult {
  const goal = pitchIndex(region.goalPitch);
  const apex = pitchIndex(partial.apexPitch);

  if (region.id === "launch") {
    const pitchOk =
      apex >= 0 && Math.abs(apex - goal) <= profile.apexWindowDegrees;
    const landingOk = partial.landedOn === LAUNCH_BAND.id;
    return {
      regionId: region.id,
      apexPitch: partial.apexPitch,
      landedOn: partial.landedOn,
      visited: partial.visited,
      pitchOk,
      landingOk,
      cleared: pitchOk && landingOk,
    };
  }

  // Route levels have no apex or landing goal of their own.
  return {
    regionId: region.id,
    apexPitch: partial.apexPitch,
    landedOn: partial.landedOn,
    visited: partial.visited,
    pitchOk: true,
    landingOk: partial.landedOn !== null,
    cleared: partial.landedOn !== null,
  };
}

/**
 * Fly a pull until rest or out of bounds.
 * Defaults to catching bands so legacy apex / notch checks still land.
 * Route play passes a policy with `catchBands: false` for break-through.
 */
export function flyShot(
  regionId: RegionId,
  profile: DifficultyProfile,
  aim: Aim | number,
  restingId?: string,
  policy: StepPolicy = { breakSpeed: BREAK_SPEED, catchBands: true },
): ShotResult & { crossedUp: readonly PitchName[]; body: Body } {
  const region = regionById(regionId);
  const ledges = ledgesFor(regionId);
  let body = restBody(regionId);
  const home = body.restingOn ?? restingId ?? "";
  const shot: Aim = typeof aim === "number" ? { power: aim, angle: 0 } : aim;
  const velocity = launchVelocity(
    regionId,
    restingId ?? home,
    shot,
    profile.aimInset,
  );
  body = { ...body, ...velocity, restingOn: null };

  const crossed: PitchName[] = [];
  const visited: string[] = [];
  let apexY = body.y;
  let landedOn: string | null = null;
  const marks = degreeMarks();

  const motion = motionOf(regionId);
  for (let frame = 0; frame < 1500 && !landedOn; frame++) {
    const rising = body.vy > 0;
    const prevY = body.y;
    const result = step(body, ledges, FIXED_DT, GRAVITY, policy, motion);
    body = result.body;
    if (body.y > apexY) apexY = body.y;
    if (rising) {
      for (const mark of marks) {
        if (prevY < mark.y && body.y >= mark.y && !crossed.includes(mark.pitch)) {
          crossed.push(mark.pitch);
        }
      }
    }
    if (outOfBounds(body, worldFor(regionId))) break;
    if (result.landedId && !visited.includes(result.landedId)) {
      visited.push(result.landedId);
    }
    // Keep simulating while seated on a sloping tread (land → slide → bounce).
    if (isSlopedStep(ledgeById(ledges, body.restingOn))) continue;
    if (!result.landedId) continue;
    if (!body.restingOn) continue;
    landedOn = result.landedId;
  }

  const resolved = resolveShot(region, profile, {
    apexPitch: pitchAtHeight(apexY),
    landedOn,
    visited,
  });
  return { ...resolved, crossedUp: crossed, body };
}

export interface ShotChart {
  points: { x: number; y: number }[];
  apex: { x: number; y: number } | null;
  landedOn: string | null;
}

/**
 * The flight `launchVelocity` would produce from `body`. The preview draws
 * this. It does not change the live shot.
 */
export function chartShot(
  regionId: RegionId,
  body: Body,
  aim: Aim,
  inset = 0,
  mode: AimMode = regionId === "launch" ? "vertical" : "free",
): ShotChart {
  const home = body.restingOn ?? "";
  const velocity = launchVelocity(regionId, home, aim, inset, mode);
  let current: Body = { ...body, ...velocity, restingOn: null };
  const ledges = ledgesFor(regionId);
  const points = [{ x: body.x, y: body.y }];
  let apex: { x: number; y: number } | null = { x: current.x, y: current.y };
  let landedOn: string | null = null;

  let length = 0;
  let apexLength = 0;

  const motion = motionOf(regionId);
  for (let frame = 0; frame < 1500 && !landedOn; frame++) {
    const prevX = current.x;
    const prevY = current.y;
    const result = step(current, ledges, FIXED_DT, GRAVITY, {
      breakSpeed: BREAK_SPEED,
      catchBands: true,
    }, motion);
    current = result.body;
    if (frame % 2 === 0) points.push({ x: current.x, y: current.y });
    length += Math.hypot(current.x - prevX, current.y - prevY);
    if (!apex || current.y >= apex.y) {
      apex = { x: current.x, y: current.y };
      apexLength = length;
    }
    if (chartFaded(current.vy, length, apexLength, motion.y)) {
      points.push({ x: current.x, y: current.y });
      break;
    }
    if (outOfBounds(current, worldFor(regionId))) break;
    if (isSlopedStep(ledgeById(ledges, current.restingOn))) continue;
    if (!result.landedId) continue;
    points.push({ x: current.x, y: current.y });
    if (!current.restingOn) continue;
    landedOn = result.landedId;
  }

  return { points, apex, landedOn };
}

export function toSvg(
  x: number,
  y: number,
  regionId: RegionId = "launch",
): { x: number; y: number } {
  const view = svgViewFor(regionId);
  const { sx, sy } = scalesFor(regionId);
  return { x: x / sx, y: view.h - y / sy };
}

/** View-space point (+y down) → logical (+y up). */
export function fromSvgPoint(
  x: number,
  y: number,
  regionId: RegionId = "launch",
): { x: number; y: number } {
  const view = svgViewFor(regionId);
  const { sx, sy } = scalesFor(regionId);
  return { x: x * sx, y: (view.h - y) * sy };
}

/** @deprecated Prefer svgViewFor(regionId). Portrait default for older call sites. */
export const SVG_VIEW = PORTRAIT_VIEW;

/**
 * The viewfinder. A wide level is a landscape world bigger than the frame the
 * player sees. The frame is a window onto it that follows the ship, and when
 * the ship has been seated and still for a beat it eases out to show the whole
 * level, then eases back in on the next tap. That tap only recalls the
 * camera; a later one can launch.
 *
 * Pure view state. Physics never reads it. All numbers are view units of the
 * wide level (the same units the ship, bands and gems are drawn in), so the
 * window at `span = FRAME_SPAN` is exactly the frame a landscape level shows.
 */
import { LANDSCAPE_VIEW, type SvgViewSize } from "./sim";

/** Window width when following the ship: one landscape frame. */
export const FRAME_SPAN = LANDSCAPE_VIEW.w;

/**
 * Past this multiple of the follow frame, a tap only zooms back in.
 * A pull from the overview maps a small finger move onto a long shot.
 */
const ZOOMED_OUT = 1.08;

/** Seated and still this long (s) before the camera pulls back to the whole level. */
export const IDLE_OVERVIEW_S = 2.4;

/** Exponential ease rates (per second). The zoom is slower than the follow. */
const FOLLOW_RATE = 4.5;
const ZOOM_RATE = 2.4;

/** A ship that moves this far (view units) in one frame was teleported (respawn, new level): snap. */
const TELEPORT = 120;

export interface CameraState {
  /** Window centre, view units. */
  cx: number;
  cy: number;
  /** Window width, view units. FRAME_SPAN (following) up to the world width (whole level). */
  span: number;
  /** Seconds the ship has been seated and calm. */
  idle: number;
  /** The ship's view position last frame, to spot a teleport. */
  sx: number;
  sy: number;
}

export interface CameraWindow {
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface CameraInput {
  /** The wide level's view size (the whole world). */
  world: SvgViewSize;
  /** The ship, view units. */
  ship: { x: number; y: number };
  /** Resting on a band, not pulling, no flight. */
  calm: boolean;
  dt: number;
  /** Reduced motion: no easing, the window goes where it is headed. */
  still?: boolean;
  /**
   * Hold the whole level in frame. The window does not follow the ship,
   * and the idle timer stays at zero so releasing the pin eases back in.
   */
  pinned?: boolean;
}

function clamp(n: number, lo: number, hi: number): number {
  return Math.min(hi, Math.max(lo, n));
}

/** Window height for a width. The world and the frame share one aspect. */
export function heightFor(world: SvgViewSize, span: number): number {
  return (span * world.h) / world.w;
}

/** Keep the span in range and the window inside the world. */
export function clampCamera(camera: CameraState, world: SvgViewSize): CameraState {
  const span = clamp(camera.span, Math.min(FRAME_SPAN, world.w), world.w);
  const halfW = span / 2;
  const halfH = heightFor(world, span) / 2;
  return {
    ...camera,
    span,
    cx: clamp(camera.cx, halfW, world.w - halfW),
    cy: clamp(camera.cy, halfH, world.h - halfH),
  };
}

/** The camera a level starts with: already on the ship, no slide in. */
export function cameraStart(world: SvgViewSize, ship: { x: number; y: number }): CameraState {
  return followCamera(world, ship);
}

/** Where a following camera sits for a ship: centred on it, kept inside the world. */
export function followCamera(world: SvgViewSize, ship: { x: number; y: number }): CameraState {
  return clampCamera({ cx: ship.x, cy: ship.y, span: FRAME_SPAN, idle: 0, sx: ship.x, sy: ship.y }, world);
}

/** True when the window is wide enough that a tap would launch blind. */
export function cameraZoomedOut(camera: CameraState): boolean {
  return camera.span > FRAME_SPAN * ZOOMED_OUT;
}

/** Drop the idle overview so the next steps ease back onto the ship. */
export function recallCamera(camera: CameraState): CameraState {
  return { ...camera, idle: 0 };
}

export function windowOf(camera: CameraState, world: SvgViewSize): CameraWindow {
  const c = clampCamera(camera, world);
  const h = heightFor(world, c.span);
  return { x: c.cx - c.span / 2, y: c.cy - h / 2, w: c.span, h };
}

/** What the camera is easing toward right now. */
export function cameraTarget(
  world: SvgViewSize,
  ship: { x: number; y: number },
  overview: boolean,
): CameraState {
  if (overview) {
    return { cx: world.w / 2, cy: world.h / 2, span: world.w, idle: 0, sx: ship.x, sy: ship.y };
  }
  return followCamera(world, ship);
}

export function stepCamera(camera: CameraState, input: CameraInput): CameraState {
  const { world, ship, calm, dt } = input;
  const pinned = input.pinned === true;
  const idle = pinned ? 0 : calm ? camera.idle + dt : 0;
  const overview = pinned || idle >= IDLE_OVERVIEW_S;
  const target = cameraTarget(world, ship, overview);

  const teleported = Math.hypot(ship.x - camera.sx, ship.y - camera.sy) > TELEPORT;
  if (teleported && !pinned) return { ...followCamera(world, ship), idle: 0 };
  if (input.still) return { ...target, idle, sx: ship.x, sy: ship.y };

  const follow = 1 - Math.exp(-FOLLOW_RATE * dt);
  const zoom = 1 - Math.exp(-ZOOM_RATE * dt);
  return clampCamera(
    {
      cx: camera.cx + (target.cx - camera.cx) * follow,
      cy: camera.cy + (target.cy - camera.cy) * follow,
      span: camera.span + (target.span - camera.span) * zoom,
      idle,
      sx: ship.x,
      sy: ship.y,
    },
    world,
  );
}

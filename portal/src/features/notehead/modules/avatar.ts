/**
 * Occupants of a level. A subclass must declare `considerAnachromy`.
 * `true` means this avatar shares the ship's Anachrometer clock: warp
 * slow-mo and a new shot both move it. `false` means it keeps the level
 * clock, which a warp does not slow and a shot does not reset.
 *
 * Enemies, bosses, and allies extend this the same way. Omitting the
 * property is a type error.
 */
export abstract class NoteheadAvatar {
  abstract readonly considerAnachromy: boolean;
}

/** The hull. Warp time is the ship's time. */
export class ShipAvatar extends NoteheadAvatar {
  readonly considerAnachromy = true;
}

/** Watchers turn on the area tempo, not on the warp. */
export class WatcherAvatar extends NoteheadAvatar {
  readonly considerAnachromy = false;
}

export const shipAvatar = new ShipAvatar();
export const watcherAvatar = new WatcherAvatar();

/**
 * Seconds this avatar should advance for one real frame.
 * `warpScale` is the ship's current time scale (1, or the Anachrometer's).
 */
export function anachronDt(realDt: number, warpScale: number, avatar: NoteheadAvatar): number {
  return avatar.considerAnachromy ? realDt * warpScale : realDt;
}

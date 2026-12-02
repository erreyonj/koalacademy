/**
 * Player settings for Notehead. One small store, saved to this device.
 *
 * Plain module state (not React state) on purpose: the game's art renders in
 * its own React root, and the audio module has no React at all, so both read
 * the same store directly. React reads it through `useSettings`.
 */

export interface NoteheadSettings {
  /** Silences music, effects and ambience without losing their own settings. */
  muteAll: boolean;

  musicOn: boolean;
  /** 0..1. */
  musicVolume: number;
  sfxOn: boolean;
  /** 0..1. */
  sfxVolume: number;
  /** The looping space hum under the run. */
  ambienceOn: boolean;
  /** The glass ticks and glitch that type out Captain and game messages. */
  typingTicks: boolean;

  /** The looping nebula video behind each level. Off falls back to a plain sky. */
  videoSky: boolean;
  /** Snaps the camera, freezes the sky video and the ship trail, skips attract flashes. */
  reduceMotion: boolean;
  /** After a rest, a wide level's camera pulls back to show the whole level. */
  idleOverview: boolean;
  /** The thumb guides and "pull" label while playing. */
  pullHints: boolean;
}

export const DEFAULT_SETTINGS: NoteheadSettings = {
  muteAll: false,
  musicOn: true,
  musicVolume: 0.6,
  sfxOn: true,
  sfxVolume: 1,
  ambienceOn: true,
  typingTicks: true,
  videoSky: true,
  reduceMotion: false,
  idleOverview: true,
  pullHints: true,
};

export const SETTINGS_KEY = "notehead.settings.v1";

const FLAGS = [
  "muteAll",
  "musicOn",
  "sfxOn",
  "ambienceOn",
  "typingTicks",
  "videoSky",
  "reduceMotion",
  "idleOverview",
  "pullHints",
] as const;

const LEVELS = ["musicVolume", "sfxVolume"] as const;

function clamp01(n: number): number {
  return Math.min(1, Math.max(0, n));
}

/** Any stored value in, a complete valid settings object out. Unknown or bad fields fall back. */
export function sanitizeSettings(raw: unknown): NoteheadSettings {
  const next: NoteheadSettings = { ...DEFAULT_SETTINGS };
  if (typeof raw !== "object" || raw === null) return next;
  const source = raw as Record<string, unknown>;
  for (const key of FLAGS) {
    const value = source[key];
    if (typeof value === "boolean") next[key] = value;
  }
  for (const key of LEVELS) {
    const value = source[key];
    if (typeof value === "number" && Number.isFinite(value)) {
      next[key] = clamp01(value);
    }
  }
  return next;
}

/** What each channel should actually sound like once mute and toggles are applied. */
export interface EffectiveLevels {
  /** 0..1 music gain. The track itself plays or pauses on `musicOn`. */
  music: number;
  /** 0..1 gain for every sound effect. */
  sfx: number;
  /** 0 or 1. */
  ambience: number;
  typing: boolean;
}

export function effectiveLevels(settings: NoteheadSettings): EffectiveLevels {
  const sfx = settings.muteAll || !settings.sfxOn ? 0 : settings.sfxVolume;
  return {
    music: settings.muteAll ? 0 : settings.musicVolume,
    sfx,
    ambience: settings.muteAll || !settings.ambienceOn ? 0 : 1,
    typing: sfx > 0 && settings.typingTicks,
  };
}

type StorageLike = Pick<Storage, "getItem" | "setItem" | "removeItem">;

export interface SettingsStore {
  get(): NoteheadSettings;
  update(patch: Partial<NoteheadSettings>): void;
  reset(): void;
  subscribe(listener: () => void): () => void;
}

/** A store over any storage. The game uses one over `localStorage`; tests pass a fake. */
export function createSettingsStore(
  storage: () => StorageLike | null,
): SettingsStore {
  let current: NoteheadSettings | null = null;
  const listeners = new Set<() => void>();

  const read = (): NoteheadSettings => {
    try {
      const text = storage()?.getItem(SETTINGS_KEY);
      return text ? sanitizeSettings(JSON.parse(text)) : { ...DEFAULT_SETTINGS };
    } catch {
      return { ...DEFAULT_SETTINGS };
    }
  };

  const write = (settings: NoteheadSettings) => {
    try {
      storage()?.setItem(SETTINGS_KEY, JSON.stringify(settings));
    } catch {
      // Private mode or a full disk: the settings still hold for this session.
    }
  };

  const set = (next: NoteheadSettings) => {
    current = next;
    write(next);
    for (const listener of listeners) listener();
  };

  const get = (): NoteheadSettings => {
    if (!current) current = read();
    return current;
  };

  return {
    get,
    update(patch) {
      const base = get();
      const next = sanitizeSettings({ ...base, ...patch });
      if (LEVELS.every((k) => next[k] === base[k]) && FLAGS.every((k) => next[k] === base[k])) {
        return;
      }
      set(next);
    },
    reset() {
      set({ ...DEFAULT_SETTINGS });
    },
    subscribe(listener) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
  };
}

/** The game's store, saved in this browser. */
export const settingsStore: SettingsStore = createSettingsStore(() =>
  typeof window === "undefined" ? null : window.localStorage,
);

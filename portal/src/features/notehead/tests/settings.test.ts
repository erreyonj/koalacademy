import { describe, expect, it, vi } from "vitest";
import {
  DEFAULT_SETTINGS,
  SETTINGS_KEY,
  createSettingsStore,
  effectiveLevels,
  sanitizeSettings,
} from "../modules/settings";

function fakeStorage(initial?: string) {
  const data = new Map<string, string>();
  if (initial !== undefined) data.set(SETTINGS_KEY, initial);
  return {
    data,
    getItem: (key: string) => data.get(key) ?? null,
    setItem: (key: string, value: string) => void data.set(key, value),
    removeItem: (key: string) => void data.delete(key),
  };
}

describe("sanitizeSettings", () => {
  it("fills every field from defaults when nothing valid is stored", () => {
    expect(sanitizeSettings(undefined)).toEqual(DEFAULT_SETTINGS);
    expect(sanitizeSettings(null)).toEqual(DEFAULT_SETTINGS);
    expect(sanitizeSettings("loud")).toEqual(DEFAULT_SETTINGS);
  });

  it("keeps valid fields and ignores wrong types and unknown keys", () => {
    const out = sanitizeSettings({
      musicOn: false,
      sfxOn: "no",
      musicVolume: 0.25,
      sfxVolume: "max",
      cheats: true,
    });
    expect(out.musicOn).toBe(false);
    expect(out.sfxOn).toBe(DEFAULT_SETTINGS.sfxOn);
    expect(out.musicVolume).toBe(0.25);
    expect(out.sfxVolume).toBe(DEFAULT_SETTINGS.sfxVolume);
    expect("cheats" in out).toBe(false);
  });

  it("clamps levels into 0..1 and drops non-finite numbers", () => {
    expect(sanitizeSettings({ musicVolume: 4 }).musicVolume).toBe(1);
    expect(sanitizeSettings({ musicVolume: -2 }).musicVolume).toBe(0);
    expect(sanitizeSettings({ sfxVolume: NaN }).sfxVolume).toBe(
      DEFAULT_SETTINGS.sfxVolume,
    );
  });
});

describe("effectiveLevels", () => {
  it("passes the levels through when nothing is muted", () => {
    const levels = effectiveLevels({ ...DEFAULT_SETTINGS, musicVolume: 0.4 });
    expect(levels).toEqual({ music: 0.4, sfx: 1, ambience: 1, typing: true });
  });

  it("silences effects, ambience and typing when sound effects are off", () => {
    const levels = effectiveLevels({ ...DEFAULT_SETTINGS, sfxOn: false });
    expect(levels.sfx).toBe(0);
    expect(levels.typing).toBe(false);
    expect(levels.ambience).toBe(1);
  });

  it("silences typing when the effects slider is at zero", () => {
    expect(
      effectiveLevels({ ...DEFAULT_SETTINGS, sfxVolume: 0 }).typing,
    ).toBe(false);
  });

  it("mutes everything with muteAll", () => {
    expect(effectiveLevels({ ...DEFAULT_SETTINGS, muteAll: true })).toEqual({
      music: 0,
      sfx: 0,
      ambience: 0,
      typing: false,
    });
  });

  it("silences ambience on its own switch", () => {
    expect(
      effectiveLevels({ ...DEFAULT_SETTINGS, ambienceOn: false }).ambience,
    ).toBe(0);
  });
});

describe("createSettingsStore", () => {
  it("starts from defaults and saves changes", () => {
    const storage = fakeStorage();
    const store = createSettingsStore(() => storage);
    expect(store.get()).toEqual(DEFAULT_SETTINGS);
    store.update({ musicOn: false, sfxVolume: 0.5 });
    expect(store.get().musicOn).toBe(false);
    expect(JSON.parse(storage.data.get(SETTINGS_KEY)!)).toMatchObject({
      musicOn: false,
      sfxVolume: 0.5,
    });
  });

  it("loads what an earlier visit saved", () => {
    const storage = fakeStorage(JSON.stringify({ videoSky: false }));
    const store = createSettingsStore(() => storage);
    expect(store.get().videoSky).toBe(false);
    expect(store.get().musicOn).toBe(true);
  });

  it("survives corrupt storage", () => {
    const store = createSettingsStore(() => fakeStorage("{not json"));
    expect(store.get()).toEqual(DEFAULT_SETTINGS);
  });

  it("works with no storage at all", () => {
    const store = createSettingsStore(() => null);
    store.update({ reduceMotion: true });
    expect(store.get().reduceMotion).toBe(true);
  });

  it("keeps a stable snapshot until something changes", () => {
    const store = createSettingsStore(() => fakeStorage());
    const first = store.get();
    expect(store.get()).toBe(first);
    store.update({ musicOn: first.musicOn });
    expect(store.get()).toBe(first);
  });

  it("clamps a bad update", () => {
    const store = createSettingsStore(() => fakeStorage());
    store.update({ musicVolume: 9 });
    expect(store.get().musicVolume).toBe(1);
  });

  it("notifies subscribers on change and not after they leave", () => {
    const store = createSettingsStore(() => fakeStorage());
    const listener = vi.fn();
    const off = store.subscribe(listener);
    store.update({ pullHints: false });
    expect(listener).toHaveBeenCalledTimes(1);
    store.update({ pullHints: false });
    expect(listener).toHaveBeenCalledTimes(1);
    off();
    store.update({ pullHints: true });
    expect(listener).toHaveBeenCalledTimes(1);
  });

  it("resets to defaults", () => {
    const storage = fakeStorage();
    const store = createSettingsStore(() => storage);
    store.update({ muteAll: true, musicVolume: 0.1 });
    store.reset();
    expect(store.get()).toEqual(DEFAULT_SETTINGS);
    expect(JSON.parse(storage.data.get(SETTINGS_KEY)!)).toEqual(
      DEFAULT_SETTINGS,
    );
  });
});

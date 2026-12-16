/**
 * Notehead voices. Discrete pitches for landings and the goal tap.
 * One oscillator glides to each scale degree while the ship is rising.
 * Aim pull ticks are one high click while the trajectory extends.
 */

import { resolveAsset } from "../../games/asset-preload";
import { effectiveLevels, settingsStore } from "./settings";
import { DEFAULT_TEMPO } from "./watchers";

let audioCtx: AudioContext | null = null;
let climbOsc: OscillatorNode | null = null;
let climbGain: GainNode | null = null;

/** Below this power the aim clicks stay silent. */
const AIM_MIN_POWER = 0.05;
/** Click interval (ms) at light / full extension while casting further. */
const AIM_INTERVAL_SLOW = 120;
const AIM_INTERVAL_FAST = 58;
/** Ignore micro jitter smaller than this as "not casting further". */
const AIM_EXTEND_EPS = 0.004;
/** Stop ticks if extension stalls this long (ms). */
const AIM_STALL_MS = 48;

let aimPower = 0;
let aimLastClickMs = 0;
let aimLastExtendMs = 0;
let aimRaf = 0;

function context(): AudioContext | null {
  if (typeof window === "undefined") return null;
  const Ctor =
    window.AudioContext ??
    (window as unknown as { webkitAudioContext?: typeof AudioContext })
      .webkitAudioContext;
  if (!Ctor) return null;
  if (!audioCtx) audioCtx = new Ctor();
  return audioCtx;
}

/**
 * Every effect that goes through Web Audio ends here, so the player's sound
 * effects level and mute apply to all of it, including loops already running.
 */
let sfxBus: GainNode | null = null;

function sfxScale(): number {
  return effectiveLevels(settingsStore.get()).sfx;
}

function sfxOut(ctx: AudioContext): AudioNode {
  if (!sfxBus || sfxBus.context !== ctx) {
    sfxBus = ctx.createGain();
    sfxBus.gain.value = sfxScale();
    sfxBus.connect(ctx.destination);
  }
  return sfxBus;
}

function noteToHz(note: string): number | null {
  const match = /^([A-G])([#b]?)(\d)$/.exec(note);
  if (!match) return null;
  const semitone: Record<string, number> = {
    C: 0,
    D: 2,
    E: 4,
    F: 5,
    G: 7,
    A: 9,
    B: 11,
  };
  const offset = semitone[match[1]];
  if (offset === undefined) return null;
  const accidental = match[2] === "#" ? 1 : match[2] === "b" ? -1 : 0;
  const midi = (Number(match[3]) + 1) * 12 + offset + accidental;
  return 440 * 2 ** ((midi - 69) / 12);
}

export function resume(): void {
  const ctx = context();
  if (ctx?.state === "suspended") void ctx.resume();
}

/** Large-room hum: the vacuum-of-space bed under the whole run. */
const AMBIENCE_SRC = new URL(
  "../assets/audio/sfx/stock/BRS_Roomtone_Large_Hum_Calm.mp3",
  import.meta.url,
).href;
/** The file is quiet (mean about -39 dB), so this sits well under the music. */
const AMBIENCE_VOLUME = 0.5;
let ambienceAudio: HTMLAudioElement | null = null;
/** The run wants the hum. The player's settings can still hold it off. */
let ambienceWanted = false;

function syncAmbience(): void {
  if (typeof window === "undefined") return;
  const level = effectiveLevels(settingsStore.get()).ambience;
  if (!ambienceWanted || level === 0) {
    ambienceAudio?.pause();
    return;
  }
  if (!ambienceAudio) {
    ambienceAudio = new Audio(resolveAsset(AMBIENCE_SRC));
    ambienceAudio.loop = true;
    ambienceAudio.preload = "auto";
  }
  ambienceAudio.volume = AMBIENCE_VOLUME * level;
  if (!ambienceAudio.paused) return;
  void ambienceAudio.play().catch(() => {
    /* autoplay / gesture gates — ignore */
  });
}

/** Loop the space atmosphere. Call from a gesture; safe to call twice. */
export function startAmbience(): void {
  ambienceWanted = true;
  syncAmbience();
}

export function stopAmbience(): void {
  ambienceWanted = false;
  syncAmbience();
}

/**
 * 8th Tail metronome: a 115 BPM loop stretched to the level tempo. Lives on
 * the music channel so mute / music-off / volume cover it with the theme.
 */
const STEALTH_METRONOME_SRC = new URL(
  "../assets/audio/music/8thTail-metronome-loop-115.wav",
  import.meta.url,
).href;
const STEALTH_METRONOME_BPM = 115;
const STEALTH_METRONOME_VOLUME = 0.55;
let stealthMetronome: HTMLAudioElement | null = null;
let stealthMetronomeWanted = false;
let stealthMetronomeTempo = DEFAULT_TEMPO;

function musicScale(): number {
  const settings = settingsStore.get();
  if (settings.muteAll || !settings.musicOn) return 0;
  return settings.musicVolume;
}

function syncStealthMetronome(): void {
  if (typeof window === "undefined") return;
  const level = musicScale();
  if (!stealthMetronomeWanted || level === 0) {
    stealthMetronome?.pause();
    return;
  }
  if (!stealthMetronome) {
    stealthMetronome = new Audio(resolveAsset(STEALTH_METRONOME_SRC));
    stealthMetronome.loop = true;
    stealthMetronome.preload = "auto";
  }
  const bpm = Math.max(stealthMetronomeTempo, DEFAULT_TEMPO);
  stealthMetronome.playbackRate = bpm / STEALTH_METRONOME_BPM;
  stealthMetronome.volume = Math.min(1, STEALTH_METRONOME_VOLUME * level);
  if (!stealthMetronome.paused) return;
  resume();
  void stealthMetronome.play().catch(() => {
    /* autoplay / gesture gates — ignore */
  });
}

/** Loop the 8th Tail click track at the level BPM. Safe to call twice. */
export function startStealthMetronome(tempo: number): void {
  stealthMetronomeWanted = true;
  stealthMetronomeTempo = tempo >= DEFAULT_TEMPO ? tempo : DEFAULT_TEMPO;
  syncStealthMetronome();
}

/** Keep the click track in time when the ship changes levels. */
export function setStealthMetronomeTempo(tempo: number): void {
  stealthMetronomeTempo = tempo >= DEFAULT_TEMPO ? tempo : DEFAULT_TEMPO;
  if (stealthMetronome) {
    stealthMetronome.playbackRate =
      stealthMetronomeTempo / STEALTH_METRONOME_BPM;
  }
}

/**
 * Put the click loop back on its first beat and match the level tempo.
 * Call when the world clock restarts at 0, so the track and the level share a downbeat.
 */
export function alignStealthMetronome(tempo: number): void {
  stealthMetronomeTempo = tempo >= DEFAULT_TEMPO ? tempo : DEFAULT_TEMPO;
  if (!stealthMetronome) return;
  stealthMetronome.playbackRate = stealthMetronomeTempo / STEALTH_METRONOME_BPM;
  try {
    stealthMetronome.currentTime = 0;
  } catch {
    // Ignore seek errors before the buffer is ready.
  }
  if (stealthMetronomeWanted) syncStealthMetronome();
}

export function stopStealthMetronome(): void {
  stealthMetronomeWanted = false;
  stealthMetronome?.pause();
}

// Settings changes reach sounds that are already playing.
if (typeof window !== "undefined") {
  settingsStore.subscribe(() => {
    if (sfxBus) sfxBus.gain.value = sfxScale();
    syncAmbience();
    syncStealthMetronome();
  });
}

const clipAudio = new Map<string, HTMLAudioElement>();

/** Restart a short sample. One element per file, so a repeat cuts the last play. */
function playClip(src: string, volume: number): void {
  resume();
  if (typeof window === "undefined") return;
  const scale = sfxScale();
  if (scale === 0) return;
  let audio = clipAudio.get(src);
  if (!audio) {
    audio = new Audio(resolveAsset(src));
    audio.preload = "auto";
    clipAudio.set(src, audio);
  }
  audio.volume = Math.min(1, volume * scale);
  try {
    audio.currentTime = 0;
  } catch {
    // Ignore seek errors before the buffer is ready.
  }
  void audio.play().catch(() => {
    /* autoplay / gesture gates — ignore */
  });
}

const HULL_HIT_SRCS = [
  new URL("../assets/audio/sfx/generated/menu/ui-carousel-v1.wav", import.meta.url).href,
  new URL("../assets/audio/sfx/generated/menu/ui-carousel-v2.wav", import.meta.url).href,
] as const;
/** Both carousel takes, played together when the hull loses HP. */
const HULL_HIT_VOLUME = 0.65;

const HULL_BUMP_SRC = new URL(
  "../assets/audio/sfx/generated/hull/hull-bump-v2.wav",
  import.meta.url,
).href;
/** Terrain, step, and barrier contact that does not cost hull. */
const HULL_BUMP_VOLUME = 0.57375;

const BAND_BREAK_SRC = new URL(
  "../assets/audio/sfx/generated/flight/band-break-v2.wav",
  import.meta.url,
).href;
/** Gain for the slingshot lesson's first Frequency Band snap. */
const BAND_BREAK_VOLUME = 0.33;

/** The glassy snap when the slingshot lesson first breaks its band. */
export function playBandBreak(): void {
  playClip(BAND_BREAK_SRC, BAND_BREAK_VOLUME);
}

/** Sting when the ship strikes hard enough to lose HP. */
export function playHullHit(): void {
  for (const src of HULL_HIT_SRCS) playClip(src, HULL_HIT_VOLUME);
}

/** Soft contact that does not cost hull: rock, steps, exit barriers. */
export function playHullBump(): void {
  playClip(HULL_BUMP_SRC, HULL_BUMP_VOLUME);
}

const SOFT_LANDING_SRC = new URL(
  "../assets/audio/sfx/generated/flight/land-band-v1.wav",
  import.meta.url,
).href;
/** Seat on a Frequency Band. */
const SOFT_LANDING_VOLUME = 0.8;

/** Soft seat when the ship lands on a Frequency Band. */
export function playSoftLanding(): void {
  playClip(SOFT_LANDING_SRC, SOFT_LANDING_VOLUME);
}

const BOREALIS_COLLECT_SRC = new URL(
  "../assets/audio/sfx/generated/items/borealis-collect-v1.wav",
  import.meta.url,
).href;
/** Sparkle under the pitched sine when a Borealis is gathered. */
const BOREALIS_VOLUME = 0.1;

/** Sparkle under the pitched sine when a Borealis is gathered. */
export function playBorealisCollect(): void {
  playClip(BOREALIS_COLLECT_SRC, BOREALIS_VOLUME);
}

const ANACH_REBOOT_STOCK_SRC = new URL(
  "../assets/audio/sfx/stock/RU_TF_fx_reboot.wav",
  import.meta.url,
).href;
const ANACH_REPAIR_SRCS = [
  new URL("../assets/audio/sfx/generated/items/anach-reboot-v1.wav", import.meta.url).href,
  ANACH_REBOOT_STOCK_SRC,
] as const;
/** Generated reboot and its stock counterpart, played together. */
const ANACH_REPAIR_VOLUME = 0.65;

/** Reboot sting when the Captain finishes repairing the Anachrometer. */
export function playAnachRepair(): void {
  for (const src of ANACH_REPAIR_SRCS) playClip(src, ANACH_REPAIR_VOLUME);
}

/** Stock reboot sting when a Note-Tail is gathered. */
export function playNoteTail(): void {
  playClip(ANACH_REBOOT_STOCK_SRC, ANACH_REPAIR_VOLUME);
}

const ANACH_ENGAGE_SRC = new URL(
  "../assets/audio/sfx/stock/anach-warp-sound-loopable.wav",
  import.meta.url,
).href;
const ANACH_ENGAGE_VOLUME = 0.25;
const ANACH_RELEASE_SRC = new URL(
  "../assets/audio/sfx/generated/flight/anach-release-v2.wav",
  import.meta.url,
).href;
const ANACH_RELEASE_VOLUME = 0.2;
const ANACH_WARP_SRC = new URL(
  "../assets/audio/sfx/generated/flight/anach-hum-v2.wav",
  import.meta.url,
).href;
/** Sustained warp hum while the Anachrometer is held. */
const ANACH_WARP_VOLUME = 0.3;
/** The hum file is already a seamless loop, so it plays from the start. */
const ANACH_WARP_LOOP_START = 0;
const ANACH_WARP_FADE_OUT = 0.09;

let anachWarpBuffer: AudioBuffer | null = null;
let anachWarpLoading: Promise<AudioBuffer | null> | null = null;
let anachWarpSource: AudioBufferSourceNode | null = null;
let anachWarpGain: GainNode | null = null;
let anachWarpWanted = false;

async function loadAnachWarpBuffer(
  ctx: AudioContext,
): Promise<AudioBuffer | null> {
  if (anachWarpBuffer) return anachWarpBuffer;
  if (!anachWarpLoading) {
    anachWarpLoading = fetch(resolveAsset(ANACH_WARP_SRC))
      .then((res) => res.arrayBuffer())
      .then((raw) => ctx.decodeAudioData(raw.slice(0)))
      .then((buffer) => {
        anachWarpBuffer = buffer;
        return buffer;
      })
      .catch(() => {
        anachWarpLoading = null;
        return null;
      });
  }
  return anachWarpLoading;
}

function haltAnachWarpNodes(ctx: AudioContext | null): void {
  const gain = anachWarpGain;
  const source = anachWarpSource;
  anachWarpGain = null;
  anachWarpSource = null;
  if (!gain && !source) return;
  const now = ctx?.currentTime ?? 0;
  try {
    if (gain && ctx) {
      gain.gain.cancelScheduledValues(now);
      gain.gain.setValueAtTime(0.0001, now);
    }
    source?.stop(now);
  } catch {
    // already stopped
  }
  try {
    source?.disconnect();
    gain?.disconnect();
  } catch {
    // already disconnected
  }
}

function armAnachWarp(ctx: AudioContext, buffer: AudioBuffer): void {
  if (!anachWarpWanted) return;
  haltAnachWarpNodes(ctx);
  const now = ctx.currentTime;
  const gain = ctx.createGain();
  gain.gain.setValueAtTime(0.0001, now);
  gain.gain.exponentialRampToValueAtTime(ANACH_WARP_VOLUME, now + 0.02);
  gain.connect(sfxOut(ctx));

  const source = ctx.createBufferSource();
  source.buffer = buffer;
  source.loop = true;
  const loopStart = Math.min(
    ANACH_WARP_LOOP_START,
    Math.max(0, buffer.duration - 0.05),
  );
  source.loopStart = loopStart;
  source.loopEnd = buffer.duration;
  source.connect(gain);
  source.start(now, loopStart);
  anachWarpGain = gain;
  anachWarpSource = source;
}

/**
 * Engage the Anachrometer: a one-shot attack, then the hum loops until
 * `stopAnachWarp`.
 */
export function startAnachWarp(): void {
  if (typeof window === "undefined") return;
  anachWarpWanted = true;
  playClip(ANACH_ENGAGE_SRC, ANACH_ENGAGE_VOLUME);
  const ctx = context();
  if (!ctx) return;
  if (ctx.state === "suspended") void ctx.resume();

  if (anachWarpBuffer) {
    armAnachWarp(ctx, anachWarpBuffer);
    return;
  }
  void loadAnachWarpBuffer(ctx).then((buffer) => {
    if (buffer && anachWarpWanted) armAnachWarp(ctx, buffer);
  });
}

/** Release the Anachrometer: fade the hum and play the spring-back. */
export function stopAnachWarp(): void {
  const wasHeld =
    anachWarpWanted || anachWarpGain !== null || anachWarpSource !== null;
  anachWarpWanted = false;
  if (wasHeld) playClip(ANACH_RELEASE_SRC, ANACH_RELEASE_VOLUME);
  const ctx = context();
  const gain = anachWarpGain;
  const source = anachWarpSource;
  if (!gain && !source) return;
  anachWarpGain = null;
  anachWarpSource = null;
  const now = ctx?.currentTime ?? 0;
  try {
    if (gain && ctx) {
      const level = Math.max(gain.gain.value, 0.0001);
      gain.gain.cancelScheduledValues(now);
      gain.gain.setValueAtTime(level, now);
      gain.gain.exponentialRampToValueAtTime(
        0.0001,
        now + ANACH_WARP_FADE_OUT,
      );
    }
    source?.stop(now + ANACH_WARP_FADE_OUT + 0.02);
  } catch {
    // already stopped
  }
  window.setTimeout(() => {
    try {
      source?.disconnect();
      gain?.disconnect();
    } catch {
      // already disconnected
    }
  }, (ANACH_WARP_FADE_OUT + 0.05) * 1000);
}

/** Peak of the Borealis / interval sine. Borealis passes twice this. */
const PITCH_PEAK = 0.18;

export function playPitch(pitch: string, peak = PITCH_PEAK): void {
  const ctx = context();
  const hz = noteToHz(pitch);
  if (!ctx || !hz) return;
  const now = ctx.currentTime;
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.type = "sine";
  osc.frequency.setValueAtTime(hz, now);
  gain.gain.setValueAtTime(0.0001, now);
  gain.gain.exponentialRampToValueAtTime(peak, now + 0.015);
  gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.42);
  osc.connect(gain).connect(sfxOut(ctx));
  osc.start(now);
  osc.stop(now + 0.46);
}

const TYPE_TICK_SRCS = [
  new URL("../assets/audio/sfx/generated/menu/cm-tick-a-v1.wav", import.meta.url).href,
  new URL("../assets/audio/sfx/generated/menu/cm-tick-b-v1.wav", import.meta.url).href,
  new URL("../assets/audio/sfx/generated/menu/cm-tick-c-v1.wav", import.meta.url).href,
] as const;
/** Per-character glass tick, under the original glitch slice. */
const TYPE_TICK_VOLUME = 0.12;
let typeTickBuffers: AudioBuffer[] | null = null;
let typeTickLoading: Promise<AudioBuffer[] | null> | null = null;
let typeTickCursor = 0;

const TYPE_GLITCH_SRCS = [
  "/assets/notehead/sfx/ESM_Sci-fi_Device_or_Item_Noise_5_Computing_Glitch_Morph_Mechanism_Texture_Futuristic.wav",
  "/assets/notehead/sfx/ESM_Scifi_Loading_Screen_Loop_27_Sci_Fi_Glitch_Morph_Mechanism_Texture_Futuristic.wav",
] as const;
/** Original CM glitch slice, layered with the quieter glass ticks. */
const TYPE_GLITCH_VOLUME = 0.4;
const TYPE_GLITCH_DUR = 0.055;
let typeGlitchBuffers: AudioBuffer[] | null = null;
let typeGlitchLoading: Promise<AudioBuffer[] | null> | null = null;

async function loadTypeTickBuffers(
  ctx: AudioContext,
): Promise<AudioBuffer[] | null> {
  if (typeTickBuffers) return typeTickBuffers;
  if (!typeTickLoading) {
    typeTickLoading = Promise.all(
      TYPE_TICK_SRCS.map(async (src) => {
        const res = await fetch(resolveAsset(src));
        const raw = await res.arrayBuffer();
        return ctx.decodeAudioData(raw.slice(0));
      }),
    )
      .then((buffers) => {
        typeTickBuffers = buffers;
        return buffers;
      })
      .catch(() => {
        typeTickLoading = null;
        return null;
      });
  }
  return typeTickLoading;
}

async function loadTypeGlitchBuffers(
  ctx: AudioContext,
): Promise<AudioBuffer[] | null> {
  if (typeGlitchBuffers) return typeGlitchBuffers;
  if (!typeGlitchLoading) {
    typeGlitchLoading = Promise.all(
      TYPE_GLITCH_SRCS.map(async (src) => {
        const res = await fetch(resolveAsset(src));
        const raw = await res.arrayBuffer();
        return ctx.decodeAudioData(raw.slice(0));
      }),
    )
      .then((buffers) => {
        typeGlitchBuffers = buffers;
        return buffers;
      })
      .catch(() => {
        typeGlitchLoading = null;
        return null;
      });
  }
  return typeGlitchLoading;
}

/** The original stock glitch texture, as before the Eleven pass. */
const IDLE_FLASH_SRC = TYPE_GLITCH_SRCS[0];
/** Gain for the idle HUD flash attract cue, 15% under the previous 0.16. */
const IDLE_FLASH_VOLUME = 0.136;

/** Glitch texture while the idle chrome flash marches across the HUD. */
export function playIdleFlash(): void {
  playClip(IDLE_FLASH_SRC, IDLE_FLASH_VOLUME);
}

/** Cut the idle flash cue when the attract ends or the player moves. */
export function stopIdleFlash(): void {
  const audio = clipAudio.get(IDLE_FLASH_SRC);
  if (!audio) return;
  audio.pause();
  try {
    audio.currentTime = 0;
  } catch {
    // Ignore seek errors before the buffer is ready.
  }
}

/**
 * CM typewriter tick. A short random slice of the original glitch textures
 * plays with a rotating glass tick, so a line doesn't machine-gun one sample.
 */
export function playTypeTick(): void {
  if (!effectiveLevels(settingsStore.get()).typing) return;
  const ctx = context();
  if (!ctx) return;
  if (ctx.state === "suspended") void ctx.resume();

  const playTick = (buffers: AudioBuffer[]) => {
    if (buffers.length === 0) return;
    const buffer = buffers[typeTickCursor % buffers.length]!;
    typeTickCursor += 1;
    const now = ctx.currentTime;
    const src = ctx.createBufferSource();
    const gain = ctx.createGain();
    src.buffer = buffer;
    gain.gain.setValueAtTime(TYPE_TICK_VOLUME, now);
    src.connect(gain).connect(sfxOut(ctx));
    src.start(now);
  };

  const playGlitch = (buffers: AudioBuffer[]) => {
    if (buffers.length === 0) return;
    const buffer = buffers[Math.floor(Math.random() * buffers.length)]!;
    const maxOffset = Math.max(0, buffer.duration - TYPE_GLITCH_DUR);
    const offset = Math.random() * maxOffset;
    const now = ctx.currentTime;
    const src = ctx.createBufferSource();
    const gain = ctx.createGain();
    src.buffer = buffer;
    gain.gain.setValueAtTime(TYPE_GLITCH_VOLUME, now);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + TYPE_GLITCH_DUR);
    src.connect(gain).connect(sfxOut(ctx));
    src.start(now, offset, TYPE_GLITCH_DUR);
  };

  if (typeTickBuffers) playTick(typeTickBuffers);
  else {
    void loadTypeTickBuffers(ctx).then((buffers) => {
      if (buffers) playTick(buffers);
    });
  }

  if (typeGlitchBuffers) playGlitch(typeGlitchBuffers);
  else {
    void loadTypeGlitchBuffers(ctx).then((buffers) => {
      if (buffers) playGlitch(buffers);
    });
  }
}

function aimIntervalMs(power: number): number {
  const t = Math.min(1, Math.max(0, power));
  const shaped = t * t * 0.45 + t * 0.55;
  return AIM_INTERVAL_SLOW + (AIM_INTERVAL_FAST - AIM_INTERVAL_SLOW) * shaped;
}

const AIM_TICK_SRC = new URL(
  "../assets/audio/sfx/generated/flight/aim-tick-a-v1.wav",
  import.meta.url,
).href;
/** A little faster than the raw take, so the high tick reads as a dry reel click. */
const AIM_TICK_RATE = 1.28;
/** Full-extension gain. Shorter pulls scale down from here. */
const AIM_TICK_VOLUME = 0.25;
let aimTickBuffer: AudioBuffer | null = null;
let aimTickLoading: Promise<AudioBuffer | null> | null = null;

async function loadAimTickBuffer(
  ctx: AudioContext,
): Promise<AudioBuffer | null> {
  if (aimTickBuffer) return aimTickBuffer;
  if (!aimTickLoading) {
    aimTickLoading = fetch(resolveAsset(AIM_TICK_SRC))
      .then((res) => res.arrayBuffer())
      .then((raw) => ctx.decodeAudioData(raw.slice(0)))
      .then((buffer) => {
        aimTickBuffer = buffer;
        return buffer;
      })
      .catch(() => {
        aimTickLoading = null;
        return null;
      });
  }
  return aimTickLoading;
}

/** The high aim tick, a little fast. Louder as the chart extends. */
function playAimClick(ctx: AudioContext, power: number): void {
  const play = (buffer: AudioBuffer) => {
    const now = ctx.currentTime;
    const level = AIM_TICK_VOLUME * (0.4 + 0.6 * Math.min(1, power));
    const src = ctx.createBufferSource();
    const gain = ctx.createGain();
    src.buffer = buffer;
    src.playbackRate.value = AIM_TICK_RATE;
    gain.gain.setValueAtTime(level, now);
    src.connect(gain).connect(sfxOut(ctx));
    src.start(now);
  };
  if (aimTickBuffer) {
    play(aimTickBuffer);
    return;
  }
  void loadAimTickBuffer(ctx).then((buffer) => {
    if (buffer && aimPower >= AIM_MIN_POWER) play(buffer);
  });
}

function silenceAimLoop(): void {
  aimLastExtendMs = 0;
  if (aimRaf) {
    window.cancelAnimationFrame(aimRaf);
    aimRaf = 0;
  }
}

function stopAimClicks(): void {
  aimPower = 0;
  silenceAimLoop();
}

function aimLoop(stamp: number): void {
  aimRaf = 0;
  if (aimPower < AIM_MIN_POWER || stamp - aimLastExtendMs > AIM_STALL_MS) {
    silenceAimLoop();
    return;
  }
  const ctx = context();
  if (!ctx) {
    silenceAimLoop();
    return;
  }
  const gap = aimIntervalMs(aimPower);
  if (stamp - aimLastClickMs >= gap) {
    playAimClick(ctx, aimPower);
    aimLastClickMs = stamp;
  }
  aimRaf = window.requestAnimationFrame(aimLoop);
}

/**
 * Aim pull cue. The high reel click only while the trajectory is casting
 * further; rate and level scale with extension. Holding still or retracting
 * stops. Pass null to stop. The same high click is used in the air and
 * from a Frequency Band.
 */
export function setAimTone(power: number | null): void {
  if (power === null || power < AIM_MIN_POWER) {
    stopAimClicks();
    return;
  }
  const next = Math.min(1, power);
  const now = performance.now();
  const extending = next > aimPower + AIM_EXTEND_EPS;
  aimPower = next;
  if (!extending) {
    silenceAimLoop();
    return;
  }

  aimLastExtendMs = now;
  if (!aimRaf) {
    const ctx = context();
    if (ctx) {
      playAimClick(ctx, aimPower);
      aimLastClickMs = now;
    }
    aimRaf = window.requestAnimationFrame(aimLoop);
  }
}

/** Glide the climb voice to `pitch`, or stop it when `pitch` is null. */
export function setClimb(pitch: string | null): void {
  const ctx = context();
  if (!ctx) return;
  if (!pitch) {
    if (climbGain) {
      const now = ctx.currentTime;
      climbGain.gain.cancelScheduledValues(now);
      climbGain.gain.setValueAtTime(Math.max(climbGain.gain.value, 0.0001), now);
      climbGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.08);
    }
    const osc = climbOsc;
    window.setTimeout(() => {
      try {
        osc?.stop();
      } catch {
        // already stopped
      }
      if (climbOsc === osc) {
        climbOsc = null;
        climbGain = null;
      }
    }, 120);
    return;
  }
  const hz = noteToHz(pitch);
  if (!hz) return;
  const now = ctx.currentTime;
  if (!climbOsc || !climbGain) {
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = "sine";
    osc.frequency.setValueAtTime(hz, now);
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.exponentialRampToValueAtTime(0.12, now + 0.03);
    osc.connect(gain).connect(sfxOut(ctx));
    osc.start(now);
    climbOsc = osc;
    climbGain = gain;
    return;
  }
  climbOsc.frequency.cancelScheduledValues(now);
  climbOsc.frequency.linearRampToValueAtTime(hz, now + 0.06);
}

/** The looping theme under every run. */
export const THEME_SRC = new URL(
  "../assets/audio/music/spectral-transistor.mp3",
  import.meta.url,
).href;

/**
 * Everything the game plays besides the theme, for the boot
 * screen to download up front. `group` is the checklist heading.
 */
export const AUDIO_PRELOAD: readonly {
  id: string;
  label: string;
  group: "Atmosphere" | "Sound effects";
  src: string;
}[] = [
  { id: "ambience", label: "Space atmosphere", group: "Atmosphere", src: AMBIENCE_SRC },
  ...HULL_HIT_SRCS.map((src, i) => ({ id: `hull-hit-${i}`, label: "Hull hit", group: "Sound effects" as const, src })),
  { id: "hull-bump", label: "Terrain bump", group: "Sound effects", src: HULL_BUMP_SRC },
  { id: "land", label: "Soft landing", group: "Sound effects", src: SOFT_LANDING_SRC },
  { id: "band-break", label: "Frequency Band break", group: "Sound effects", src: BAND_BREAK_SRC },
  { id: "borealis", label: "Borealis collect", group: "Sound effects", src: BOREALIS_COLLECT_SRC },
  ...ANACH_REPAIR_SRCS.map((src, i) => ({ id: `anach-repair-${i}`, label: "Anachrometer repair", group: "Sound effects" as const, src })),
  { id: "note-tail", label: "Note-Tail collect", group: "Sound effects", src: ANACH_REBOOT_STOCK_SRC },
  { id: "anach-engage", label: "Anachrometer engage", group: "Sound effects", src: ANACH_ENGAGE_SRC },
  { id: "anach-release", label: "Anachrometer release", group: "Sound effects", src: ANACH_RELEASE_SRC },
  { id: "anach-warp", label: "Anachrometer hum", group: "Sound effects", src: ANACH_WARP_SRC },
  ...TYPE_TICK_SRCS.map((src, i) => ({ id: `type-tick-${i}`, label: "Text tick", group: "Sound effects" as const, src })),
  ...TYPE_GLITCH_SRCS.map((src, i) => ({ id: `type-glitch-${i}`, label: "Text glitch", group: "Sound effects" as const, src })),
  { id: "aim-tick", label: "Aim tick", group: "Sound effects", src: AIM_TICK_SRC },
];

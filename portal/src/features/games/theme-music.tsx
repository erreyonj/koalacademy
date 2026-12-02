"use client";

import { Pause, Play, Volume1, Volume2, VolumeX } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";

const DEFAULT_VOLUME = 0.45;
const DUCK_RATIO = 0.25;

/**
 * Looping background theme. Browsers block autoplay, so `start` must be called
 * from a user gesture. `ducked` lowers the theme while other notes play back.
 */
export function useThemeMusic(
  src: string,
  ducked: boolean,
  initialVolume = DEFAULT_VOLUME,
) {
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const userPausedRef = useRef(false);
  const [playing, setPlaying] = useState(false);
  const [volume, setVolume] = useState(initialVolume);

  useEffect(() => {
    const audio = new Audio(src);
    audio.loop = true;
    audio.preload = "auto";
    // A new track starts stopped, whatever the last one was doing.
    setPlaying(false);
    const onPlay = () => setPlaying(true);
    const onPause = () => setPlaying(false);
    audio.addEventListener("play", onPlay);
    audio.addEventListener("pause", onPause);
    audioRef.current = audio;
    return () => {
      audio.pause();
      audio.removeEventListener("play", onPlay);
      audio.removeEventListener("pause", onPause);
      audioRef.current = null;
    };
  }, [src]);

  useEffect(() => {
    const audio = audioRef.current;
    if (audio) audio.volume = ducked ? volume * DUCK_RATIO : volume;
  }, [volume, ducked, src]);

  const play = useCallback(() => {
    audioRef.current?.play().catch(() => setPlaying(false));
  }, []);

  /** Starts the theme on first gameplay gesture unless the player paused it. */
  const start = useCallback(() => {
    if (!userPausedRef.current) play();
  }, [play]);

  const toggle = useCallback(() => {
    const audio = audioRef.current;
    if (!audio) return;
    if (audio.paused) {
      userPausedRef.current = false;
      play();
    } else {
      userPausedRef.current = true;
      audio.pause();
    }
  }, [play]);

  /** Play and clear the player's pause. Safe to call when already playing. */
  const resume = useCallback(() => {
    userPausedRef.current = false;
    play();
  }, [play]);

  /** Pause and keep it paused until `resume`. Safe to call when already paused. */
  const pause = useCallback(() => {
    userPausedRef.current = true;
    audioRef.current?.pause();
  }, []);

  return { playing, volume, setVolume, start, toggle, resume, pause };
}

interface MusicTransportProps {
  title: string;
  /** CSS class stem, e.g. `obs-music` or `sd-music`. */
  classPrefix: string;
  playing: boolean;
  volume: number;
  onToggle: () => void;
  onVolume: (volume: number) => void;
}

export function MusicTransport({
  title,
  classPrefix,
  playing,
  volume,
  onToggle,
  onVolume,
}: MusicTransportProps) {
  const VolumeIcon = volume === 0 ? VolumeX : volume < 0.5 ? Volume1 : Volume2;
  return (
    <div className={classPrefix} data-testid="music-transport">
      <button
        type="button"
        className={`${classPrefix}-play`}
        data-testid="music-toggle"
        aria-pressed={playing}
        aria-label={playing ? "Pause theme music" : "Play theme music"}
        onClick={onToggle}
      >
        {playing ? (
          <Pause size={16} strokeWidth={2.6} aria-hidden="true" />
        ) : (
          <Play size={16} strokeWidth={2.6} aria-hidden="true" />
        )}
      </button>
      <span className={`${classPrefix}-title`}>{title}</span>
      <label className={`${classPrefix}-volume`}>
        <VolumeIcon size={16} strokeWidth={2.4} aria-hidden="true" />
        <input
          type="range"
          min={0}
          max={1}
          step={0.05}
          value={volume}
          data-testid="music-volume"
          aria-label="Theme music volume"
          onChange={(event) => onVolume(Number(event.target.value))}
        />
      </label>
    </div>
  );
}

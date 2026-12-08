"use client";

import { useRef } from "react";
import { Pause, Play, Upload } from "lucide-react";
import { playSoftLanding } from "../../modules/audio";
import type { NoteheadSettings } from "../../modules/settings";
import type { DifficultyId } from "../../modules/sim";
import {
  MenuButton,
  MenuCheck,
  MenuGroup,
  MenuReadout,
  MenuSlider,
} from "./MenuControls";

export interface RunSummary {
  /** The player has launched. False on the start screen. */
  started: boolean;
  level: string;
  difficulty: DifficultyId;
  tonation: number;
  tonationCap: number;
  /** Null when the difficulty has no hull. */
  hull: { now: number; max: number } | null;
}

export interface MusicSummary {
  title: string;
  defaultTitle: string;
  playing: boolean;
  /** A track the player loaded from this device is playing. */
  custom: boolean;
  onToggle: () => void;
  onLoad: (file: File) => void;
  onResetTrack: () => void;
}

export interface PanelProps {
  settings: NoteheadSettings;
  onChange: (patch: Partial<NoteheadSettings>) => void;
}

const DIFFICULTY_LABEL: Record<DifficultyId, string> = {
  easy: "Easy",
  medium: "Medium",
  hard: "Hard",
};

export function GamePanel({
  run,
  onResume,
}: {
  run: RunSummary;
  onResume: () => void;
}) {
  return (
    <>
      <MenuGroup title="Run">
        {run.started ? (
          <dl className="nh-menu-readouts">
            <MenuReadout label="Level" value={run.level} />
            <MenuReadout
              label="Difficulty"
              value={DIFFICULTY_LABEL[run.difficulty]}
            />
            <MenuReadout
              label="Tonation"
              value={`${run.tonation} / ${run.tonationCap}`}
            />
            <MenuReadout
              label="Hull"
              value={run.hull ? `${run.hull.now} / ${run.hull.max}` : "Not used"}
            />
          </dl>
        ) : (
          <p className="nh-menu-note">
            No run in progress. Pick a difficulty and launch from the start
            screen.
          </p>
        )}
      </MenuGroup>
      <MenuGroup title="Actions">
        <div className="nh-menu-actions">
          <MenuButton tone="primary" onClick={onResume} testId="menu-resume">
            {run.started ? "Resume" : "Close menu"}
          </MenuButton>
          <MenuButton soon>Restart level</MenuButton>
          <MenuButton soon>Change difficulty</MenuButton>
        </div>
        <p className="nh-menu-note">
          Difficulty is set at launch for now, so a run stays fair.
        </p>
      </MenuGroup>
    </>
  );
}

export function MixPanel({ settings, onChange }: PanelProps) {
  const muted = settings.muteAll;
  return (
    <>
      <MenuGroup title="Master">
        <MenuCheck
          label="Mute all sound"
          hint="Silences music, effects and ambience. Your levels are kept."
          checked={settings.muteAll}
          onChange={(muteAll) => onChange({ muteAll })}
          testId="menu-check-muteAll"
        />
      </MenuGroup>
      <MenuGroup title="Music">
        <MenuCheck
          label="Music"
          checked={settings.musicOn}
          disabled={muted}
          onChange={(musicOn) => onChange({ musicOn })}
          testId="menu-check-musicOn"
        />
        <MenuSlider
          label="Music volume"
          value={settings.musicVolume}
          disabled={muted || !settings.musicOn}
          onChange={(musicVolume) => onChange({ musicVolume })}
          testId="menu-slider-music"
        />
      </MenuGroup>
      <MenuGroup title="Effects">
        <MenuCheck
          label="Sound effects"
          hint="Landings, hull hits, Borealis, the Anachrometer."
          checked={settings.sfxOn}
          disabled={muted}
          onChange={(sfxOn) => onChange({ sfxOn })}
          testId="menu-check-sfxOn"
        />
        <MenuSlider
          label="Effects volume"
          value={settings.sfxVolume}
          disabled={muted || !settings.sfxOn}
          onChange={(sfxVolume) => onChange({ sfxVolume })}
          onCommit={playSoftLanding}
          testId="menu-slider-sfx"
        />
        <MenuCheck
          label="Typing ticks"
          hint="The glass ticks as Captain and ship messages type out."
          checked={settings.typingTicks}
          disabled={muted || !settings.sfxOn}
          onChange={(typingTicks) => onChange({ typingTicks })}
          testId="menu-check-typingTicks"
        />
        <MenuCheck
          label="Space ambience"
          hint="The low hum of empty space under the run."
          checked={settings.ambienceOn}
          disabled={muted}
          onChange={(ambienceOn) => onChange({ ambienceOn })}
          testId="menu-check-ambienceOn"
        />
      </MenuGroup>
    </>
  );
}

export function MusicPanel({
  settings,
  music,
}: {
  settings: NoteheadSettings;
  music: MusicSummary;
}) {
  const fileRef = useRef<HTMLInputElement>(null);
  const playing = music.playing && settings.musicOn;
  return (
    <>
      <MenuGroup title="Now playing">
        <div className="nh-menu-track">
          <button
            type="button"
            className="nh-menu-track-play"
            aria-label={playing ? "Pause music" : "Play music"}
            aria-pressed={playing}
            data-testid="menu-music-toggle"
            onClick={music.onToggle}
          >
            {playing ? (
              <Pause size={16} strokeWidth={2.6} aria-hidden="true" />
            ) : (
              <Play size={16} strokeWidth={2.6} aria-hidden="true" />
            )}
          </button>
          <div className="nh-menu-track-text">
            <span className="nh-menu-track-title" data-testid="menu-track-title">
              {music.title}
            </span>
            <span className="nh-menu-hint">
              {music.custom ? "Loaded from this device" : "Notehead theme"}
            </span>
          </div>
        </div>
      </MenuGroup>
      <MenuGroup title="Load music">
        <p className="nh-menu-note">
          Play a track from your device instead of the theme. It loops, and it
          stays on this device. Nothing is uploaded. It lasts until you leave
          the game.
        </p>
        <div className="nh-menu-actions">
          <MenuButton
            tone="primary"
            onClick={() => fileRef.current?.click()}
            testId="menu-music-load"
          >
            <Upload size={14} strokeWidth={2.4} aria-hidden="true" />
            Load a track…
          </MenuButton>
          {music.custom ? (
            <MenuButton onClick={music.onResetTrack} testId="menu-music-reset">
              Back to {music.defaultTitle}
            </MenuButton>
          ) : null}
        </div>
        <input
          ref={fileRef}
          type="file"
          accept="audio/*"
          className="nh-menu-file"
          tabIndex={-1}
          aria-hidden="true"
          data-testid="menu-music-file"
          onChange={(event) => {
            const file = event.target.files?.[0];
            event.target.value = "";
            if (file) music.onLoad(file);
          }}
        />
      </MenuGroup>
    </>
  );
}

export function DisplayPanel({ settings, onChange }: PanelProps) {
  return (
    <>
      <MenuGroup title="Picture">
        <MenuCheck
          label="Video background"
          hint="The looping nebula behind each level. Turn it off on a slow device."
          checked={settings.videoSky}
          onChange={(videoSky) => onChange({ videoSky })}
          testId="menu-check-videoSky"
        />
        <MenuCheck
          label="Reduce motion"
          hint="Snaps the camera, freezes the sky and the ship trail, and skips idle flashes."
          checked={settings.reduceMotion}
          onChange={(reduceMotion) => onChange({ reduceMotion })}
          testId="menu-check-reduceMotion"
        />
        <MenuCheck label="Brightness boost" checked={false} soon onChange={() => {}} />
      </MenuGroup>
      <MenuGroup title="Camera">
        <MenuCheck
          label="Zoom out when idle"
          hint="After a moment at rest, a large level pulls back to show all of it."
          checked={settings.idleOverview}
          onChange={(idleOverview) => onChange({ idleOverview })}
          testId="menu-check-idleOverview"
        />
      </MenuGroup>
      <MenuGroup title="Guides">
        <MenuCheck
          label="Pull hints"
          hint="The thumb guides and the word “pull” at the screen edge."
          checked={settings.pullHints}
          onChange={(pullHints) => onChange({ pullHints })}
          testId="menu-check-pullHints"
        />
      </MenuGroup>
    </>
  );
}

const BINDINGS: readonly { action: string; how: string }[] = [
  { action: "Aim", how: "Press and drag back from the ship" },
  { action: "Launch", how: "Let go" },
  { action: "Cancel a pull", how: "Drag back to the ship, then let go" },
  { action: "Anachrometer", how: "Press while flying (once repaired)" },
  { action: "Preview a Borealis", how: "Tap it" },
  { action: "Menu", how: "Esc, or the gear in the corner" },
  { action: "Tips", how: "The info mark opposite the gear" },
];

export function ControlsPanel() {
  return (
    <>
      <MenuGroup title="Bindings">
        <dl className="nh-menu-bindings">
          {BINDINGS.map((binding) => (
            <div key={binding.action} className="nh-menu-binding">
              <dt>{binding.action}</dt>
              <dd>{binding.how}</dd>
            </div>
          ))}
        </dl>
      </MenuGroup>
      <MenuGroup title="Handedness">
        <MenuCheck
          label="Left-handed layout"
          hint="Move the pull guide and menu to the other side."
          checked={false}
          soon
          onChange={() => {}}
        />
      </MenuGroup>
    </>
  );
}

export function AboutPanel({ onReset }: { onReset: () => void }) {
  return (
    <>
      <MenuGroup title="Notehead">
        <p className="nh-menu-note">
          You are the Captain of the Notehead. Slingshot off Frequency Bands,
          gather Borealis, and find the missing Note-Tails.
        </p>
        <dl className="nh-menu-readouts">
          <MenuReadout label="Music" value="spectral.transistor" />
          <MenuReadout label="Part of" value="Koalacademy" />
        </dl>
      </MenuGroup>
      <MenuGroup title="Settings">
        <p className="nh-menu-note">
          These settings are saved on this device only.
        </p>
        <div className="nh-menu-actions">
          <MenuButton onClick={onReset} testId="menu-reset">
            Reset to defaults
          </MenuButton>
        </div>
      </MenuGroup>
    </>
  );
}

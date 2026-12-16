"use client";

import { TONATION_CAP, HULL_MAX, type PlaySession } from "../store";
import type { PitchName } from "../types";
import {
  STEALTH_CAP,
  stealthHud,
  type StealthState,
} from "../../notehead/modules/stealth";
import { useNotePulse, type NotePulse } from "../../notehead/components/IntervalHud";
import type { PlaytestState } from "./runtime";

/** The interval the HUD asks for, and where it comes from. */
export interface PlayInterval {
  /** A Borealis container the ship is inside, or the level's own interval. */
  source: "container" | "level";
  /** The container id, or the level id. */
  id: string;
  label: string;
  pitches: readonly PitchName[];
  /** Tonation this interval banks on a correct clear. 0 banks nothing. */
  payout: number;
}

export type WarpBadge = "off" | "ready" | "warping";

export function warpBadge(state: PlaytestState, session: PlaySession): WarpBadge {
  if (state.warp) return "warping";
  return session.anachrometer ? "ready" : "off";
}

/** One line of guidance for what the next input does. */
export function statusLine(state: PlaytestState, session: PlaySession): string {
  if (state.notice) return state.notice;
  if (session.borealisTool) {
    return "Borealis cursor: click to add, click a gem to select, double-click to remove.";
  }
  if (state.warp) return "Warping. Pull and release to launch, or tap to let go.";
  if (state.body.restingOn) return "Drag back and release to launch.";
  return session.anachrometer ? "In flight. Press to warp." : "In flight.";
}

/**
 * The game's HUD, driven by the playtest. Tonation is the session bank:
 * collecting fills it with the game's rules, and the toolbar can still set it.
 * Hull starts as the session value. A playtest run can pass `hullNow` so a
 * hit drops a pip without writing that back to the saved session.
 */
export function PlayHud({
  state,
  session,
  inRoute = false,
  interval = null,
  bankNote = null,
  regenSeconds = null,
  stealth = null,
  armedTail = null,
  hullNow,
  notePulse = null,
}: {
  state: PlaytestState;
  session: PlaySession;
  /** What the game's interval HUD would show where the ship is now. */
  interval?: PlayInterval | null;
  /** The last collect: progress, a bank, or why the bar did not move. */
  bankNote?: string | null;
  /** Seconds until the container under the ship regenerates. */
  regenSeconds?: number | null;
  /** True when more than one level is in play, so Shift+R restarts the route. */
  inRoute?: boolean;
  /** 8th Tail cloak gauge, when the stick has engaged it. */
  stealth?: StealthState | null;
  /** Tail marked on the stick. A metered tail shows its meter before engage. */
  armedTail?: string | null;
  /** Pips for this run. Absent uses the session hull. */
  hullNow?: number;
  /** The note just gathered in order, when it belongs to the interval on screen. */
  notePulse?: NotePulse | null;
}) {
  const badge = warpBadge(state, session);
  const shownPulseId = useNotePulse(notePulse);
  const stealthMeter = stealth ? stealthHud(armedTail, stealth) : null;
  const hullShown = hullNow ?? session.hull;
  return (
    <div
      className="pointer-events-none absolute left-3 top-3 z-[2] max-w-[calc(100%-1.5rem)] rounded bg-zinc-950/80 px-3 py-2"
      data-testid="play-hud"
    >
      <div
        className="notehead-hud"
        style={{ margin: 0, padding: 0, justifyContent: "flex-start" }}
      >
        <div
          className="notehead-tonation"
          role="meter"
          aria-label="Tonation"
          aria-valuemin={0}
          aria-valuemax={TONATION_CAP}
          aria-valuenow={session.tonation}
          data-testid="play-hud-tonation"
        >
          <span>tonation</span>
          <div className="notehead-tonation-track">
            <div
              className="notehead-tonation-fill"
              style={{ width: `${(session.tonation / TONATION_CAP) * 100}%` }}
            />
          </div>
        </div>
        {stealthMeter !== null ? (
          <div
            className="notehead-stealth"
            role="meter"
            aria-label="Stealth"
            aria-valuemin={0}
            aria-valuemax={STEALTH_CAP}
            aria-valuenow={Math.round(stealthMeter)}
            data-testid="play-hud-stealth"
          >
            <span>stealth</span>
            <div className="notehead-stealth-track">
              <div
                className="notehead-stealth-fill"
                style={{ width: `${(stealthMeter / STEALTH_CAP) * 100}%` }}
              />
            </div>
          </div>
        ) : null}
        <div
          className="notehead-hull"
          role="meter"
          aria-label="Hull"
          aria-valuemin={0}
          aria-valuemax={HULL_MAX}
          aria-valuenow={hullShown}
          data-testid="play-hud-hull"
        >
          <span>hull</span>
          <div className="notehead-hull-pips">
            {Array.from({ length: HULL_MAX }, (_, index) => (
              <span
                key={index}
                className={
                  index < hullShown
                    ? "notehead-hull-pip is-on"
                    : "notehead-hull-pip"
                }
              />
            ))}
          </div>
        </div>
        <span
          className="notehead-tonation"
          data-testid="play-hud-warp"
          data-badge={badge}
          style={{ opacity: badge === "off" ? 0.45 : 1 }}
        >
          anachrometer {badge}
        </span>
      </div>
      <div
        className="mt-2 font-mono text-[0.72rem] tracking-wide text-zinc-300"
        data-testid="playtest-hud"
      >
        Borealis {state.collected}/{state.total} · shots {state.shots} · hard hits{" "}
        {state.hardHits} · resets {state.resets}
      </div>
      <div
        className="mt-1 font-mono text-[0.72rem] tracking-wide text-zinc-300"
        data-testid="play-hud-interval"
        data-source={interval?.source ?? "none"}
        data-interval-id={interval?.id ?? ""}
        data-payout={interval?.payout ?? ""}
      >
        {interval ? (
          <>
            interval:{" "}
            {interval.pitches.length > 0
              ? interval.pitches.map((pitch, index) => {
                  const pulsing =
                    notePulse != null &&
                    notePulse.id === shownPulseId &&
                    notePulse.index === index &&
                    notePulse.pitch === pitch;
                  return (
                    <span key={pulsing ? `pulse-${notePulse.id}` : `${pitch}-${index}`}>
                      {index > 0 ? " → " : null}
                      <span
                        className={`notehead-interval-note${pulsing ? " is-note-pulse" : ""}`}
                        data-note-pulse={pulsing ? "true" : undefined}
                      >
                        {pitch}
                      </span>
                    </span>
                  );
                })
              : "no Borealis inside"}{" "}
            <span className="text-zinc-500">
              ({interval.label}, pays {interval.payout}
              {regenSeconds != null ? `, resets in ${regenSeconds}s` : ""}
              {", "}
              {interval.source === "container" ? `container ${interval.id}` : "level"})
            </span>
          </>
        ) : (
          <span className="text-zinc-500">interval: none here</span>
        )}
      </div>
      {bankNote ? (
        <div className="mt-1 font-mono text-[0.72rem] text-zinc-200" data-testid="play-hud-bank">
          {bankNote}
        </div>
      ) : null}
      <div className="mt-1 text-xs text-zinc-400" data-testid="play-hud-status">
        {statusLine(state, session)}
      </div>
      <div className="mt-1 text-xs text-zinc-500">
        R restarts{inRoute ? " the level, Shift+R the route" : ""}. Esc or P returns to the editor.
      </div>
    </div>
  );
}

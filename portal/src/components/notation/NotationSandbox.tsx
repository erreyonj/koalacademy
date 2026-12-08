"use client";

import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { Info } from "lucide-react";
import {
  AlertDialog,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import {
  DropdownMenu,
  DropdownMenuCheckboxItem,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
  COMMON_MAJOR_KEYS,
  COMMON_MINOR_KEYS,
  familyFromKey,
  keyFromTonicLetter,
  parseKeyName,
  remapScoreToKey,
  setKeyMode,
  stepKey,
  withKey,
  type KeyMode,
} from "@/lib/notation/key";
import { playNote, resumePiano } from "@/components/keys-lite/piano";
import { ALL_WORDS } from "@/features/staff-decode/words";
import {
  NOTE_LETTERS,
  PALETTES,
  swatchesFor,
  type PaletteId,
} from "@/lib/notation/noteColors";
import { emptyScore, eventBeats } from "@/lib/notation/parse";
import { PRESETS } from "@/lib/notation/presets";
import {
  placeNote,
  placeRest,
  removeEvent,
  removeUnlockedEvents,
  replaceEvent,
  replaceWithNote,
  retuneNote,
  setClef,
  setTime,
} from "@/lib/notation/score";
import { lockedEventKeys } from "@/lib/notation/solveLock";
import {
  emptyScoreForSpellingLetters,
  pickRandomLetters,
  pickSpellingWord,
  scoreFromSpellingLetters,
} from "@/lib/notation/spellingGenerate";
import type {
  AccidentalFamily,
  Clef,
  CursorMode,
  Duration,
  ScoreExcerpt,
  TimeSignature,
} from "@/lib/notation/types";
import { scrollSandbox } from "@/lib/notation/sandboxScroll";
import { downloadPng, downloadSvg } from "./download";
import { NotationStaff } from "./NotationStaff";
import { NoteSpelling, spellLetters } from "./NoteSpelling";

const PLAYBACK_BPM = 90;
const CHALLENGE_MINUTES = [1, 5, 10] as const;

function formatChallengeClock(ms: number): string {
  const total = Math.max(0, Math.ceil(ms / 1000));
  const minutes = Math.floor(total / 60);
  const seconds = total % 60;
  return `${minutes}:${seconds.toString().padStart(2, "0")}`;
}

function sleep(ms: number) {
  return new Promise<void>((resolve) => {
    window.setTimeout(resolve, ms);
  });
}

const DURATIONS: { id: Duration; label: string }[] = [
  { id: "w", label: "Whole" },
  { id: "h", label: "Half" },
  { id: "q", label: "Quarter" },
  { id: "8", label: "Eighth" },
];

const TIMES: TimeSignature[] = ["4/4", "3/4", "6/8"];

const CURSORS: { id: CursorMode; label: string }[] = [
  { id: "note", label: "Note" },
  { id: "rest", label: "Rest" },
  { id: "key", label: "Key" },
  { id: "erase", label: "Erase" },
];

type ActivityMode = "off" | "spelling" | "solve";

const ACTIVITIES: { id: ActivityMode; label: string }[] = [
  { id: "off", label: "Load…" },
  { id: "spelling", label: "Spelling" },
  { id: "solve", label: "Solve" },
];

function keyDisplayName(key: string): string {
  const parsed = parseKeyName(key);
  return parsed.mode === "major"
    ? `${parsed.tonic} major`
    : `${parsed.tonic} minor`;
}

function StaffFrame({ hint, children }: { hint: string; children: ReactNode }) {
  const frameRef = useRef<HTMLDivElement>(null);
  const popRef = useRef<HTMLParagraphElement>(null);
  const [open, setOpen] = useState(false);
  const [place, setPlace] = useState<{ top: number; right: number } | null>(null);

  useEffect(() => {
    if (!open) return;
    function update() {
      const frame = frameRef.current;
      if (!frame) return;
      const rect = frame.getBoundingClientRect();
      setPlace({
        top: rect.bottom + 8,
        right: Math.max(12, window.innerWidth - rect.right),
      });
    }
    update();
    const scroller = document.getElementById("main");
    scroller?.addEventListener("scroll", update, { passive: true });
    window.addEventListener("resize", update);
    function onKey(event: KeyboardEvent) {
      if (event.key === "Escape") setOpen(false);
    }
    function onPointerDown(event: PointerEvent) {
      const target = event.target;
      if (!(target instanceof Node)) return;
      if (frameRef.current?.contains(target) || popRef.current?.contains(target)) return;
      setOpen(false);
    }
    document.addEventListener("keydown", onKey);
    document.addEventListener("pointerdown", onPointerDown);
    return () => {
      scroller?.removeEventListener("scroll", update);
      window.removeEventListener("resize", update);
      document.removeEventListener("keydown", onKey);
      document.removeEventListener("pointerdown", onPointerDown);
    };
  }, [open]);

  return (
    <div className="notation-staff-frame" ref={frameRef}>
      {children}
      <button
        type="button"
        className="notation-staff-info"
        aria-label="Staff notes"
        aria-expanded={open}
        aria-controls="notation-staff-notes"
        onClick={() => setOpen((current) => !current)}
      >
        <Info size={16} strokeWidth={2.4} aria-hidden="true" />
      </button>
      {open && place
        ? createPortal(
            <p
              ref={popRef}
              id="notation-staff-notes"
              className="notation-staff-info-pop"
              role="note"
              style={{ top: place.top, right: place.right }}
            >
              {hint}
            </p>,
            document.body,
          )
        : null}
    </div>
  );
}

function Control({
  eyebrow,
  children,
}: {
  eyebrow: string;
  children: ReactNode;
}) {
  return (
    <div className="notation-control">
      <p className="eyebrow">{eyebrow}</p>
      {children}
    </div>
  );
}

export function NotationSandbox({ initial }: { initial?: ScoreExcerpt }) {
  const hostRef = useRef<HTMLDivElement>(null);
  const playGenRef = useRef(0);
  const [score, setScore] = useState<ScoreExcerpt>(initial ?? emptyScore());
  const [cursor, setCursor] = useState<CursorMode>("note");
  const [duration, setDuration] = useState<Duration>("q");
  const [family, setFamily] = useState<AccidentalFamily>(familyFromKey(score.key));
  const [activity, setActivity] = useState<ActivityMode>("off");
  const [playing, setPlaying] = useState(false);
  const [playHighlight, setPlayHighlight] = useState<{
    measureIndex: number;
    eventIndex: number;
  } | null>(null);
  const [colorizeOn, setColorizeOn] = useState(false);
  const [paletteId, setPaletteId] = useState<PaletteId>("roygbiv");
  const [solveTarget, setSolveTarget] = useState<string | null>(null);
  const [autoGenerate, setAutoGenerate] = useState(true);
  const [challengeOpen, setChallengeOpen] = useState(false);
  const [challengeEndsAt, setChallengeEndsAt] = useState<number | null>(null);
  const [challengeLeftMs, setChallengeLeftMs] = useState<number | null>(null);
  const [challengeScore, setChallengeScore] = useState(0);
  const lastGeneratedWordRef = useRef<string | null>(null);
  const generateKindRef = useRef<"word" | "random">("word");
  const autoGenerateRef = useRef(true);
  const challengeActiveRef = useRef(false);
  const challengeEndsAtRef = useRef<number | null>(null);
  const activityRef = useRef(activity);
  const generateSpellingRef = useRef<(kind: "word" | "random") => void>(() => {});
  const solveCelebratedRef = useRef(false);
  autoGenerateRef.current = autoGenerate;
  activityRef.current = activity;
  const lastSystemsRef = useRef<{ wrap: boolean; count: number } | null>(null);

  /**
   * Page scroll only follows the staff when a second bar is stacked underneath
   * (scroll down to it) or removed again (scroll back to the controls + bar 1).
   */
  function handleStaffRender({
    systemCount,
    wrapSystems,
  }: {
    systemCount: number;
    wrapSystems: boolean;
  }) {
    const prev = lastSystemsRef.current;
    lastSystemsRef.current = { wrap: wrapSystems, count: systemCount };
    // First draw, or an activity switch changed the layout mode: re-baseline only.
    if (!prev || prev.wrap !== wrapSystems) return;
    const grew = prev.count < 2 && systemCount >= 2;
    const shrank = prev.count >= 2 && systemCount < 2;
    if (!grew && !shrank) return;
    const kind = grew ? "bottom" : "top";
    requestAnimationFrame(() => {
      const sandbox = hostRef.current;
      const main = document.getElementById("main");
      if (sandbox && main) scrollSandbox(kind, main, sandbox);
    });
  }

  const parsed = useMemo(() => parseKeyName(score.key), [score.key]);
  const cursorLabel =
    CURSORS.find((item) => item.id === cursor)?.label ?? "Note";
  const activityLabel =
    ACTIVITIES.find((item) => item.id === activity)?.label ?? "Load…";
  const durationDisabled = cursor === "erase" || cursor === "key";
  const spellingOn = activity === "spelling";
  const solveOn = activity === "solve";
  const durationChoices = solveOn
    ? DURATIONS.filter((item) => item.id !== "q")
    : DURATIONS;
  const durationLabel =
    durationChoices.find((item) => item.id === duration)?.label ??
    DURATIONS.find((item) => item.id === duration)?.label ??
    "Eighth";
  const wordActivity = spellingOn || solveOn;
  const wordTonic = useMemo(() => {
    if (spellingOn) return spellLetters(score)[0] ?? "C";
    if (solveOn) {
      const letter = (solveTarget ?? "").toUpperCase().replace(/[^A-G]/g, "")[0];
      return letter ?? "C";
    }
    return null;
  }, [spellingOn, solveOn, score, solveTarget]);
  const hasNotes = score.measures.some((measure) =>
    measure.events.some((event) => event.kind === "note"),
  );
  const solveSolved = useMemo(() => {
    if (!solveOn || !solveTarget) return false;
    const target = solveTarget.toUpperCase().replace(/[^A-G]/g, "");
    if (target.length === 0) return false;
    return spellLetters(score).join("") === target;
  }, [solveOn, solveTarget, score]);
  const lockedKeys = useMemo(
    () => (solveOn && solveTarget ? lockedEventKeys(score, solveTarget) : new Set<string>()),
    [solveOn, solveTarget, score],
  );

  function eventIsLocked(measureIndex: number, eventIndex: number) {
    return lockedKeys.has(`${measureIndex}:${eventIndex}`);
  }

  useEffect(() => {
    if (solveOn && duration === "q") setDuration("8");
  }, [solveOn, duration]);

  useEffect(() => {
    if (!wordActivity) return;
    setCursor((current) => (current === "key" ? "note" : current));
  }, [wordActivity]);

  useEffect(() => {
    if (!wordActivity || !wordTonic) return;
    const next = keyFromTonicLetter(wordTonic, parsed.mode);
    if (parseKeyName(score.key).name === parseKeyName(next).name) return;
    setScore((current) => remapScoreToKey(current, next));
    setFamily(familyFromKey(next));
  }, [wordActivity, wordTonic, parsed.mode, score.key]);

  useEffect(() => {
    return () => {
      playGenRef.current += 1;
    };
  }, []);

  function applyKey(next: string) {
    if (wordActivity) return;
    setScore((current) => withKey(current, next));
    setFamily(familyFromKey(next));
  }

  function applyMode(mode: KeyMode) {
    if (wordActivity) {
      const next = keyFromTonicLetter(wordTonic ?? "C", mode);
      setScore((current) => remapScoreToKey(current, next));
      setFamily(familyFromKey(next));
      return;
    }
    applyKey(setKeyMode(score.key, mode));
  }

  function handleStaffClick(naturalPitch: string) {
    if (cursor === "note") {
      setScore((current) => placeNote(current, naturalPitch, duration));
    } else if (cursor === "rest") {
      setScore((current) => placeRest(current, duration));
    }
  }

  function handleEventClick(measureIndex: number, eventIndex: number, naturalPitch: string) {
    if (eventIsLocked(measureIndex, eventIndex)) return;
    if (cursor === "erase") {
      setScore((current) => removeEvent(current, measureIndex, eventIndex));
      return;
    }
    if (cursor === "note") {
      setScore((current) =>
        replaceWithNote(current, measureIndex, eventIndex, naturalPitch, duration),
      );
    } else if (cursor === "rest") {
      setScore((current) =>
        replaceEvent(current, measureIndex, eventIndex, { kind: "rest", duration }),
      );
    }
  }

  function handleKeyArea(action: "add" | "remove") {
    if (wordActivity) return;
    applyKey(stepKey(score.key, action, family));
  }

  function pickGeneratedLetters(kind: "word" | "random") {
    const letters =
      kind === "word"
        ? pickSpellingWord(ALL_WORDS, lastGeneratedWordRef.current ?? undefined)
        : pickRandomLetters();
    if (kind === "word") lastGeneratedWordRef.current = letters;
    return letters;
  }

  function clearChallenge() {
    challengeActiveRef.current = false;
    challengeEndsAtRef.current = null;
    setChallengeEndsAt(null);
    setChallengeLeftMs(null);
    setChallengeScore(0);
  }

  function generateSpelling(kind: "word" | "random") {
    generateKindRef.current = kind;
    if (!challengeActiveRef.current && challengeLeftMs != null) clearChallenge();
    stopPlayback();
    const letters = pickGeneratedLetters(kind);
    setDuration(solveOn ? "8" : "q");
    if (solveOn) {
      solveCelebratedRef.current = false;
      setSolveTarget(letters.toUpperCase());
      const next = emptyScoreForSpellingLetters(score, letters, parsed.mode);
      setScore(next);
      setFamily(familyFromKey(next.key));
      return;
    }
    const next = scoreFromSpellingLetters(score, letters, parsed.mode, "q");
    setScore(next);
    setFamily(familyFromKey(next.key));
  }

  function beginChallenge(minutes: number) {
    setChallengeOpen(false);
    setActivity("solve");
    setDuration("8");
    challengeActiveRef.current = true;
    setChallengeScore(0);
    const ends = Date.now() + minutes * 60_000;
    challengeEndsAtRef.current = ends;
    setChallengeEndsAt(ends);
    setChallengeLeftMs(minutes * 60_000);
    const letters = pickGeneratedLetters("word");
    generateKindRef.current = "word";
    stopPlayback();
    solveCelebratedRef.current = false;
    setSolveTarget(letters.toUpperCase());
    const next = emptyScoreForSpellingLetters(score, letters, parsed.mode);
    setScore(next);
    setFamily(familyFromKey(next.key));
  }

  function downloadStaff(kind: "svg" | "png") {
    const staff = hostRef.current?.querySelector<HTMLElement>(".notation-staff");
    if (!staff) return;
    const fileName = `${score.key}-${score.clef}-${score.time}`;
    if (kind === "svg") downloadSvg(staff, fileName);
    else void downloadPng(staff, fileName);
  }

  function stopPlayback() {
    playGenRef.current += 1;
    setPlaying(false);
    setPlayHighlight(null);
  }

  async function startPlayback(excerpt: ScoreExcerpt): Promise<boolean> {
    const playable = excerpt.measures.some((measure) =>
      measure.events.some((event) => event.kind === "note"),
    );
    if (!playable) return false;
    resumePiano();
    const gen = ++playGenRef.current;
    setPlaying(true);
    const beatMs = 60_000 / PLAYBACK_BPM;
    for (let measureIndex = 0; measureIndex < excerpt.measures.length; measureIndex += 1) {
      const measure = excerpt.measures[measureIndex];
      for (let eventIndex = 0; eventIndex < measure.events.length; eventIndex += 1) {
        if (gen !== playGenRef.current) return false;
        const event = measure.events[eventIndex];
        const holdMs = Math.max(eventBeats(event) * beatMs, 80);
        if (event.kind === "note") {
          setPlayHighlight({ measureIndex, eventIndex });
          playNote(event.pitch);
        } else {
          setPlayHighlight(null);
        }
        await sleep(holdMs);
      }
    }
    if (gen !== playGenRef.current) return false;
    setPlayHighlight(null);
    setPlaying(false);
    return true;
  }

  async function playStaff() {
    if (playing) {
      stopPlayback();
      return;
    }
    await startPlayback(score);
  }

  useEffect(() => {
    if (!solveOn || !solveSolved) {
      solveCelebratedRef.current = false;
      return;
    }
    if (solveCelebratedRef.current) return;
    solveCelebratedRef.current = true;
    if (
      challengeActiveRef.current &&
      (challengeEndsAtRef.current == null || Date.now() < challengeEndsAtRef.current)
    ) {
      setChallengeScore((count) => count + 1);
    }
    const excerpt = score;
    void (async () => {
      const finished = await startPlayback(excerpt);
      if (!finished || activityRef.current !== "solve") return;
      const ends = challengeEndsAtRef.current;
      if (challengeActiveRef.current && ends != null && Date.now() < ends) {
        generateSpellingRef.current("word");
        return;
      }
      if (!autoGenerateRef.current || challengeActiveRef.current) return;
      generateSpellingRef.current(generateKindRef.current);
    })();
  }, [solveOn, solveSolved, score]);

  useEffect(() => {
    if (challengeEndsAt == null) return;
    function tick() {
      const ends = challengeEndsAtRef.current;
      if (ends == null) return;
      const left = ends - Date.now();
      if (left <= 0) {
        challengeActiveRef.current = false;
        challengeEndsAtRef.current = null;
        playGenRef.current += 1;
        setPlaying(false);
        setPlayHighlight(null);
        setChallengeLeftMs(0);
        setChallengeEndsAt(null);
        return;
      }
      setChallengeLeftMs(left);
    }
    tick();
    const id = window.setInterval(tick, 200);
    return () => window.clearInterval(id);
  }, [challengeEndsAt]);

  generateSpellingRef.current = generateSpelling;

  return (
    <div
      className={`notation-sandbox cursor-${cursor}`}
      data-testid="notation-sandbox"
      ref={hostRef}
    >
      <div className="deck-screen">
        <span className="lcd">
          {score.clef} · {score.key} · {score.time} · {cursor}
        </span>
        {challengeLeftMs != null ? (
          <span className="lcd notation-lcd-time" aria-live="polite">
            {challengeLeftMs > 0
              ? formatChallengeClock(challengeLeftMs)
              : `${challengeScore} ${challengeScore === 1 ? "word" : "words"}`}
          </span>
        ) : null}
      </div>

      <div className="notation-controls tools-buttons" role="toolbar" aria-label="Staff settings">
        <div className="notation-controls-main">
          <Control eyebrow="Activity">
            <DropdownMenu>
              <DropdownMenuTrigger className="tools-button">
                {activityLabel}
              </DropdownMenuTrigger>
              <DropdownMenuContent side="bottom" align="start" className="notation-menu">
                <DropdownMenuRadioGroup
                  value={activity}
                  onValueChange={(value) => {
                    const next = value as ActivityMode;
                    setActivity(next);
                    if (next === "solve") setDuration("8");
                    else {
                      setSolveTarget(null);
                      clearChallenge();
                    }
                  }}
                >
                  <DropdownMenuRadioItem value="spelling">Spelling</DropdownMenuRadioItem>
                  <DropdownMenuRadioItem value="solve">Solve</DropdownMenuRadioItem>
                  <DropdownMenuRadioItem value="off">Off</DropdownMenuRadioItem>
                </DropdownMenuRadioGroup>
              </DropdownMenuContent>
            </DropdownMenu>
          </Control>

          <Control eyebrow="Clef">
            <DropdownMenu>
              <DropdownMenuTrigger className="tools-button">
                {score.clef === "treble" ? "Treble" : "Bass"}
              </DropdownMenuTrigger>
              <DropdownMenuContent side="bottom" align="start" className="notation-menu">
                <DropdownMenuRadioGroup
                  value={score.clef}
                  onValueChange={(value) =>
                    setScore((current) => setClef(current, value as Clef))
                  }
                >
                  <DropdownMenuRadioItem value="treble">Treble</DropdownMenuRadioItem>
                  <DropdownMenuRadioItem value="bass">Bass</DropdownMenuRadioItem>
                </DropdownMenuRadioGroup>
              </DropdownMenuContent>
            </DropdownMenu>
          </Control>

          {!wordActivity ? (
            <Control eyebrow="Key">
              <DropdownMenu>
                <DropdownMenuTrigger className="tools-button">
                  {keyDisplayName(score.key)}
                </DropdownMenuTrigger>
                <DropdownMenuContent side="bottom" align="start" className="notation-menu">
                  <DropdownMenuLabel>Major</DropdownMenuLabel>
                  <DropdownMenuRadioGroup value={score.key} onValueChange={applyKey}>
                    {COMMON_MAJOR_KEYS.map((key) => (
                      <DropdownMenuRadioItem key={key} value={key}>
                        {key} major
                      </DropdownMenuRadioItem>
                    ))}
                  </DropdownMenuRadioGroup>
                  <DropdownMenuSeparator />
                  <DropdownMenuLabel>Minor</DropdownMenuLabel>
                  <DropdownMenuRadioGroup value={score.key} onValueChange={applyKey}>
                    {COMMON_MINOR_KEYS.map((key) => (
                      <DropdownMenuRadioItem key={key} value={key}>
                        {key.slice(0, -1)} minor
                      </DropdownMenuRadioItem>
                    ))}
                  </DropdownMenuRadioGroup>
                </DropdownMenuContent>
              </DropdownMenu>
            </Control>
          ) : null}

          <Control eyebrow="Mode">
            <DropdownMenu>
              <DropdownMenuTrigger className="tools-button">
                {parsed.mode === "major" ? "Major" : "Minor"}
              </DropdownMenuTrigger>
              <DropdownMenuContent side="bottom" align="start" className="notation-menu">
                <DropdownMenuRadioGroup
                  value={parsed.mode}
                  onValueChange={(value) => applyMode(value as KeyMode)}
                >
                  <DropdownMenuRadioItem value="major">Major</DropdownMenuRadioItem>
                  <DropdownMenuRadioItem value="minor">Minor</DropdownMenuRadioItem>
                </DropdownMenuRadioGroup>
              </DropdownMenuContent>
            </DropdownMenu>
          </Control>

          {wordActivity ? (
            <Control eyebrow="Colorize">
              <DropdownMenu>
                <DropdownMenuTrigger className="tools-button">
                  {colorizeOn ? "On" : "Off"}
                </DropdownMenuTrigger>
                <DropdownMenuContent side="bottom" align="start" className="notation-menu">
                  <DropdownMenuCheckboxItem
                    checked={colorizeOn}
                    onCheckedChange={(checked) => setColorizeOn(checked === true)}
                    onSelect={(event) => event.preventDefault()}
                  >
                    Colorize
                  </DropdownMenuCheckboxItem>
                  <DropdownMenuSeparator />
                  <DropdownMenuLabel>Palette</DropdownMenuLabel>
                  <DropdownMenuRadioGroup
                    value={paletteId}
                    onValueChange={(value) => setPaletteId(value as PaletteId)}
                  >
                    {PALETTES.map((palette) => (
                      <DropdownMenuRadioItem
                        key={palette.id}
                        value={palette.id}
                        className="notation-palette-item"
                        onSelect={(event) => event.preventDefault()}
                      >
                        <span className="notation-palette-label">{palette.label}</span>
                        <span className="notation-palette-swatches" aria-hidden="true">
                          {swatchesFor(palette.id).map((hex, index) => (
                            <span
                              key={`${palette.id}-${NOTE_LETTERS[index]}`}
                              className="notation-palette-swatch"
                              style={{ background: hex }}
                              title={NOTE_LETTERS[index]}
                            />
                          ))}
                        </span>
                      </DropdownMenuRadioItem>
                    ))}
                  </DropdownMenuRadioGroup>
                </DropdownMenuContent>
              </DropdownMenu>
            </Control>
          ) : null}

          {!wordActivity ? (
            <Control eyebrow="Accidentals">
              <DropdownMenu>
                <DropdownMenuTrigger className="tools-button">
                  {family === "sharp" ? "Sharps" : "Flats"}
                </DropdownMenuTrigger>
                <DropdownMenuContent side="bottom" align="start" className="notation-menu">
                  <DropdownMenuRadioGroup
                    value={family}
                    onValueChange={(value) => setFamily(value as AccidentalFamily)}
                  >
                    <DropdownMenuRadioItem value="sharp">Sharps</DropdownMenuRadioItem>
                    <DropdownMenuRadioItem value="flat">Flats</DropdownMenuRadioItem>
                  </DropdownMenuRadioGroup>
                </DropdownMenuContent>
              </DropdownMenu>
            </Control>
          ) : null}

          {!wordActivity ? (
            <Control eyebrow="Time">
              <DropdownMenu>
                <DropdownMenuTrigger className="tools-button">{score.time}</DropdownMenuTrigger>
                <DropdownMenuContent side="bottom" align="start" className="notation-menu">
                  <DropdownMenuRadioGroup
                    value={score.time}
                    onValueChange={(value) =>
                      setScore((current) => setTime(current, value as TimeSignature))
                    }
                  >
                    {TIMES.map((time) => (
                      <DropdownMenuRadioItem key={time} value={time}>
                        {time}
                      </DropdownMenuRadioItem>
                    ))}
                  </DropdownMenuRadioGroup>
                </DropdownMenuContent>
              </DropdownMenu>
            </Control>
          ) : null}

          <Control eyebrow="Cursor">
            <DropdownMenu>
              <DropdownMenuTrigger className="tools-button">
                {cursorLabel}
              </DropdownMenuTrigger>
              <DropdownMenuContent side="bottom" align="start" className="notation-menu">
                <DropdownMenuRadioGroup
                  value={cursor}
                  onValueChange={(value) => {
                    if (wordActivity && value === "key") return;
                    setCursor(value as CursorMode);
                  }}
                >
                  {CURSORS.filter((item) => !(wordActivity && item.id === "key")).map(
                    (item) => (
                      <DropdownMenuRadioItem key={item.id} value={item.id}>
                        {item.label}
                      </DropdownMenuRadioItem>
                    ),
                  )}
                </DropdownMenuRadioGroup>
              </DropdownMenuContent>
            </DropdownMenu>
          </Control>

          <Control eyebrow="Duration">
            <DropdownMenu>
              <DropdownMenuTrigger className="tools-button" disabled={durationDisabled}>
                {durationLabel}
              </DropdownMenuTrigger>
              <DropdownMenuContent side="bottom" align="start" className="notation-menu">
                <DropdownMenuRadioGroup
                  value={duration}
                  onValueChange={(value) => setDuration(value as Duration)}
                >
                  {durationChoices.map((item) => (
                    <DropdownMenuRadioItem key={item.id} value={item.id}>
                      {item.label}
                    </DropdownMenuRadioItem>
                  ))}
                </DropdownMenuRadioGroup>
              </DropdownMenuContent>
            </DropdownMenu>
          </Control>

          {wordActivity ? (
            <Control eyebrow="Generate">
              <DropdownMenu>
                <DropdownMenuTrigger className="tools-button">Generate</DropdownMenuTrigger>
                <DropdownMenuContent side="bottom" align="start" className="notation-menu">
                  <DropdownMenuItem onSelect={() => generateSpelling("word")}>
                    Word
                  </DropdownMenuItem>
                  <DropdownMenuItem onSelect={() => generateSpelling("random")}>
                    Random
                  </DropdownMenuItem>
                  <DropdownMenuItem onSelect={() => setChallengeOpen(true)}>
                    Challenge
                  </DropdownMenuItem>
                  {solveOn ? (
                    <>
                      <DropdownMenuSeparator />
                      <DropdownMenuCheckboxItem
                        checked={autoGenerate}
                        onCheckedChange={(checked) => setAutoGenerate(checked === true)}
                        onSelect={(event) => event.preventDefault()}
                      >
                        Auto
                      </DropdownMenuCheckboxItem>
                    </>
                  ) : null}
                </DropdownMenuContent>
              </DropdownMenu>
            </Control>
          ) : null}
        </div>

        <div className="notation-controls-end">
          <Control eyebrow="Play">
            <button
              type="button"
              className="tools-button"
              disabled={!playing && !hasNotes}
              aria-pressed={playing}
              onClick={() => {
                void playStaff();
              }}
            >
              {playing ? "Stop" : "Play"}
            </button>
          </Control>

          {wordActivity ? (
            <Control eyebrow="Erase">
              <button
                type="button"
                className="tools-button"
                onClick={() => {
                  stopPlayback();
                  setScore((current) =>
                    solveOn ? removeUnlockedEvents(current, lockedKeys) : emptyScore(current),
                  );
                }}
              >
                Erase
              </button>
            </Control>
          ) : (
            <Control eyebrow="Preset">
              <DropdownMenu>
                <DropdownMenuTrigger className="tools-button">Load…</DropdownMenuTrigger>
                <DropdownMenuContent side="bottom" align="start" className="notation-menu">
                  {PRESETS.map((preset) => (
                    <DropdownMenuItem
                      key={preset.id}
                      onSelect={() => {
                        stopPlayback();
                        setScore(structuredClone(preset.score));
                        setFamily(familyFromKey(preset.score.key));
                      }}
                    >
                      {preset.label}
                    </DropdownMenuItem>
                  ))}
                </DropdownMenuContent>
              </DropdownMenu>
            </Control>
          )}

          <Control eyebrow="Export">
            <DropdownMenu>
              <DropdownMenuTrigger className="tools-button">Download</DropdownMenuTrigger>
              <DropdownMenuContent side="bottom" align="start" className="notation-menu">
                {!wordActivity ? (
                  <>
                    <DropdownMenuItem
                      onSelect={() => setScore((current) => emptyScore(current))}
                    >
                      Clear notes
                    </DropdownMenuItem>
                    <DropdownMenuSeparator />
                  </>
                ) : null}
                <DropdownMenuItem onSelect={() => downloadStaff("svg")}>
                  SVG
                </DropdownMenuItem>
                <DropdownMenuItem onSelect={() => downloadStaff("png")}>
                  PNG
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          </Control>
        </div>
      </div>

      <div className={`notation-stage${wordActivity ? " has-spelling" : ""}`}>
        <div className="notation-stage-main">
          <StaffFrame
            hint={
              solveOn
                ? "Generate a word, then place matching notes on the staff. Drag an unlocked note to the right line or space. A correct note locks and stays put. Double-click a wrong note to erase it. Auto plays the tones, then brings another Word or Random — pick that before you finish. Turn Auto off to stay on the solved staff. Challenge times how many words you can solve in 1, 5, or 10 minutes. The first letter sets the tonic for Mode."
                : spellingOn
                  ? "Place notes to spell a word (F–E–E–D → FEED). The first letter sets the tonic for Mode; key accidentals apply automatically. Double-click a note to erase it."
                  : "Click the right of the key signature to add an accidental, the left to remove one. Double-click a note or rest to erase it."
            }
          >
          <NotationStaff
            score={score}
            interactive
            wrapSystems={wordActivity}
            scale={wordActivity ? 1.85 : 1.3}
            compact={wordActivity}
            highlight={wordActivity && colorizeOn ? playHighlight : null}
            colorize={wordActivity && colorizeOn}
            paletteId={paletteId}
            label="Editable staff"
            onRender={handleStaffRender}
            onStaffClick={(click) => handleStaffClick(click.pitch)}
            pitchDrag={solveOn && cursor === "note"}
            immediateErase={solveOn && cursor === "erase"}
            isEventLocked={
              solveOn
                ? (hit) => eventIsLocked(hit.measureIndex, hit.eventIndex)
                : undefined
            }
            onEventPitchDrop={(hit, pitch) => {
              if (eventIsLocked(hit.measureIndex, hit.eventIndex)) return;
              setScore((current) =>
                retuneNote(current, hit.measureIndex, hit.eventIndex, pitch),
              );
            }}
            onEventClick={(hit, pitch) =>
              handleEventClick(hit.measureIndex, hit.eventIndex, pitch)
            }
            onEventDoubleClick={(hit) => {
              if (eventIsLocked(hit.measureIndex, hit.eventIndex)) return;
              setScore((current) =>
                removeEvent(current, hit.measureIndex, hit.eventIndex),
              );
            }}
            onKeyAreaClick={(click) => {
              if (wordActivity) return;
              if (cursor === "key" || cursor === "note" || cursor === "rest") {
                handleKeyArea(click.action);
              }
            }}
          />
          </StaffFrame>
        </div>
        {spellingOn ? <NoteSpelling score={score} variant="spelling" /> : null}
        {solveOn ? (
          <NoteSpelling score={score} variant="solve" target={solveTarget ?? undefined} />
        ) : null}
      </div>

      <AlertDialog open={challengeOpen} onOpenChange={setChallengeOpen}>
        <AlertDialogContent className="notation-challenge">
          <AlertDialogHeader>
            <AlertDialogTitle>Challenge</AlertDialogTitle>
            <AlertDialogDescription>
              How many words can you solve before the clock runs out?
            </AlertDialogDescription>
          </AlertDialogHeader>
          <div className="notation-challenge-times">
            {CHALLENGE_MINUTES.map((minutes) => (
              <button
                key={minutes}
                type="button"
                className="tools-button"
                onClick={() => beginChallenge(minutes)}
              >
                {minutes}m
              </button>
            ))}
          </div>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}

/**
 * The score card for one visit to a public level. The sim fills a tally;
 * this builds the rows and the Note-Tail hero. Abilities can be added later
 * without changing the screen.
 */

export type TailKind =
  | "none"
  | "eighth"
  | "quarter"
  | "half"
  | "sixteenth"
  | "pulse";

/** What finishing this level means. Null when the level has no public goal. */
export type LevelGoal = "interval" | "note-tail" | "container";

export interface LevelVisit {
  levelId: string;
  seconds: number;
  launches: number;
  warps: number;
  hits: number;
  breaches: number;
  /** Tonation banked during this visit. */
  tonation: number;
  borealis: number;
  intervalCleared: boolean;
  /** Failed order attempts, interval or container. */
  intervalFails: number;
  tailsGathered: string[];
  /** Seconds flown with each tail. "none" is the bare Notehead. */
  tailSeconds: Record<string, number>;
}

export interface LevelReportInput {
  visit: LevelVisit;
  levelLabel: string;
  goal: LevelGoal;
  /** Interval name, container name, or the Note-Tail. */
  goalLabel: string;
  hull: number;
  hullMax: number;
  /** The level asked for an interval, so the row is shown even if it is still open. */
  hasInterval: boolean;
}

export interface ReportRow {
  id: string;
  label: string;
  value: string;
}

export interface TailHero {
  kind: string;
  name: string;
  /** How long that tail was on the ship. */
  seconds: number;
  detail: string;
}

export interface LevelReport {
  levelId: string;
  levelLabel: string;
  goal: LevelGoal;
  goalLabel: string;
  rows: ReportRow[];
  hero: TailHero;
}

const TAIL_NAMES: Record<string, string> = {
  none: "Bare Notehead",
  eighth: "8th Note Tail",
  quarter: "Quarter Note Tail",
  half: "Half Note Tail",
  sixteenth: "16th Note Tail",
  pulse: "Pulse Tail",
};

export function emptyVisit(levelId: string): LevelVisit {
  return {
    levelId,
    seconds: 0,
    launches: 0,
    warps: 0,
    hits: 0,
    breaches: 0,
    tonation: 0,
    borealis: 0,
    intervalCleared: false,
    intervalFails: 0,
    tailsGathered: [],
    tailSeconds: {},
  };
}

/** Clock for the card: `1:05`. */
export function formatVisitClock(seconds: number): string {
  const whole = Math.max(0, Math.round(seconds));
  const minutes = Math.floor(whole / 60);
  const rest = whole % 60;
  return `${minutes}:${rest.toString().padStart(2, "0")}`;
}

export function tailName(kind: string): string {
  return TAIL_NAMES[kind] ?? kind;
}

/**
 * The tail worn the longest. A real tail wins a tie with the bare hull.
 * No time recorded yet still reports the bare Notehead.
 */
export function mostUsedTail(seconds: Readonly<Record<string, number>>): {
  kind: string;
  seconds: number;
} {
  let kind = "none";
  let best = seconds.none ?? 0;
  for (const [id, value] of Object.entries(seconds)) {
    if (id === "none") continue;
    if (value > best || (value === best && value > 0 && kind === "none")) {
      kind = id;
      best = value;
    }
  }
  return { kind, seconds: best };
}

export function buildLevelReport(input: LevelReportInput): LevelReport {
  const { visit } = input;
  const heroTail = mostUsedTail(visit.tailSeconds);
  const rows: ReportRow[] = [
    { id: "time", label: "Time", value: formatVisitClock(visit.seconds) },
    { id: "launches", label: "Launches", value: String(visit.launches) },
    { id: "warps", label: "Warps", value: String(visit.warps) },
    {
      id: "hull",
      label: "Hull",
      value: `${input.hull} / ${input.hullMax}`,
    },
    { id: "hits", label: "Hits", value: String(visit.hits) },
  ];
  if (visit.breaches > 0) {
    rows.push({
      id: "breaches",
      label: "Breaches",
      value: String(visit.breaches),
    });
  }
  rows.push(
    {
      id: "tonation",
      label: "Tonation",
      value: visit.tonation > 0 ? `+${visit.tonation}` : "0",
    },
    { id: "borealis", label: "Borealis", value: String(visit.borealis) },
  );
  if (input.hasInterval || input.goal === "interval" || input.goal === "container") {
    rows.push({
      id: "interval",
      label: "Interval",
      value: visit.intervalCleared ? "Cleared" : "Open",
    });
  }
  if (visit.intervalFails > 0) {
    rows.push({
      id: "interval-fails",
      label: "Out of order",
      value: String(visit.intervalFails),
    });
  }
  if (visit.tailsGathered.length > 0 || input.goal === "note-tail") {
    rows.push({
      id: "tails",
      label: "Note-Tails",
      value:
        visit.tailsGathered.length > 0
          ? visit.tailsGathered.map(tailName).join(", ")
          : "None",
    });
  }

  const bare = heroTail.kind === "none";
  return {
    levelId: visit.levelId,
    levelLabel: input.levelLabel,
    goal: input.goal,
    goalLabel: input.goalLabel,
    rows,
    hero: {
      kind: heroTail.kind,
      name: tailName(heroTail.kind),
      seconds: heroTail.seconds,
      detail: bare
        ? "The Notehead flew this level without a tail."
        : `Equipped ${formatVisitClock(heroTail.seconds)}`,
    },
  };
}

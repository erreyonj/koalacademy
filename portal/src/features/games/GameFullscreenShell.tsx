"use client";

import { LayoutDashboard } from "lucide-react";
import { useRouter } from "next/navigation";
import {
  createContext,
  useContext,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from "react";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import type { PreloadSnapshot } from "./asset-preload";

export const GAME_INIT_MS = 2500;
/** A real load never flashes by: the boot screen shows at least this long. */
export const GAME_BOOT_MIN_MS = 900;
/** Held after a load so a failed file is visible before the game starts. */
const GAME_BOOT_FAILED_MS = 1800;
const GAMES_PATH = "/toolkit/games/";

interface GameShell {
  /** Opens the same "Leave game?" confirmation as the corner button. */
  requestExit: () => void;
}

const GameShellContext = createContext<GameShell | null>(null);

/** A game's way to ask the shell to leave. Null when rendered outside a shell. */
export function useGameShell(): GameShell | null {
  return useContext(GameShellContext);
}

interface GameFullscreenShellProps {
  title: string;
  /** Short status line under the progress bar while booting. */
  bootLabel: string;
  theme: "observatory" | "vault" | "notehead";
  /** What happens to the player's run if they leave now. */
  exitNote: string;
  /**
   * Real asset loading. When set, the boot screen tracks `run`'s progress and
   * starts the game once it resolves, instead of timing a fixed delay.
   */
  preload?: GamePreload;
  children: ReactNode;
}

export interface GamePreload {
  /** Checklist headings, in the order they are listed. */
  groups: readonly string[];
  run: (onUpdate: (snapshot: PreloadSnapshot) => void) => Promise<PreloadSnapshot>;
}

function groupProgress(snapshot: PreloadSnapshot | null, group: string) {
  const items = snapshot?.items.filter((item) => item.group === group) ?? [];
  const finished = items.filter(
    (item) => item.state === "done" || item.state === "failed",
  ).length;
  const failed = items.filter((item) => item.state === "failed").length;
  const active = items.some((item) => item.state === "loading");
  return {
    count: items.length,
    finished,
    failed,
    state:
      items.length > 0 && finished === items.length
        ? failed > 0
          ? "failed"
          : "done"
        : active || finished > 0
          ? "loading"
          : "pending",
  } as const;
}

/**
 * Boots a toolkit game behind a short initializing screen, then takes over the
 * viewport (site header, sidebar, and footer hidden) until the player exits.
 */
export function GameFullscreenShell({
  title,
  bootLabel,
  theme,
  exitNote,
  preload,
  children,
}: GameFullscreenShellProps) {
  const router = useRouter();
  const [ready, setReady] = useState(false);
  const [exitOpen, setExitOpen] = useState(false);
  const [snapshot, setSnapshot] = useState<PreloadSnapshot | null>(null);
  const preloadRef = useRef(preload);

  useEffect(() => {
    const load = preloadRef.current;
    if (!load) {
      const timer = window.setTimeout(() => setReady(true), GAME_INIT_MS);
      return () => window.clearTimeout(timer);
    }
    let cancelled = false;
    let timer = 0;
    const started = performance.now();
    load
      .run((next) => {
        if (!cancelled) setSnapshot(next);
      })
      .catch(() => null)
      .then((final) => {
        if (cancelled) return;
        const failed = final?.items.some((item) => item.state === "failed");
        const hold = Math.max(
          GAME_BOOT_MIN_MS - (performance.now() - started),
          failed ? GAME_BOOT_FAILED_MS : 0,
          0,
        );
        timer = window.setTimeout(() => setReady(true), hold);
      });
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, []);

  useEffect(() => {
    if (!ready) return;
    const root = document.documentElement;
    root.dataset.gameFullscreen = "true";
    return () => {
      delete root.dataset.gameFullscreen;
    };
  }, [ready]);

  const handleExit = () => {
    delete document.documentElement.dataset.gameFullscreen;
    router.push(GAMES_PATH);
  };

  if (!ready) {
    const percent = Math.round((snapshot?.fraction ?? 0) * 100);
    const failedNames =
      snapshot?.items.filter((item) => item.state === "failed").map((i) => i.label) ?? [];
    return (
      <div
        className={`game-boot game-boot--${theme}`}
        role="status"
        aria-live="polite"
        data-testid="game-initializing"
      >
        <span className="game-boot-title">{title}</span>
        <span className="game-boot-label">
          {preload ? "Loading assets" : "Initializing"}
        </span>
        {preload ? (
          <>
            <span
              className="game-boot-bar"
              role="progressbar"
              aria-label="Loading assets"
              aria-valuemin={0}
              aria-valuemax={100}
              aria-valuenow={percent}
            >
              <span
                className="game-boot-bar-fill game-boot-bar-fill--live"
                style={{ transform: `scaleX(${percent / 100})` }}
              />
            </span>
            <span className="game-boot-percent" data-testid="game-boot-percent">
              {percent}%
            </span>
            <ul className="game-boot-list" data-testid="game-boot-list">
              {preload.groups.map((group) => {
                const progress = groupProgress(snapshot, group);
                return (
                  <li
                    key={group}
                    className="game-boot-item"
                    data-state={progress.state}
                  >
                    <span className="game-boot-dot" aria-hidden="true" />
                    <span className="game-boot-item-name">{group}</span>
                    <span className="game-boot-item-count">
                      {progress.finished}/{progress.count}
                    </span>
                  </li>
                );
              })}
            </ul>
            <span className="game-boot-sub">
              {failedNames.length > 0
                ? `Starting without: ${failedNames.join(", ")}`
                : bootLabel}
            </span>
          </>
        ) : (
          <>
            <span className="game-boot-bar" aria-hidden="true">
              <span
                className="game-boot-bar-fill"
                style={{ animationDuration: `${GAME_INIT_MS}ms` }}
              />
            </span>
            <span className="game-boot-sub">{bootLabel}</span>
          </>
        )}
      </div>
    );
  }

  return (
    <div className="game-fullscreen" data-testid="game-fullscreen">
      <GameShellContext.Provider value={{ requestExit: () => setExitOpen(true) }}>
        {children}
      </GameShellContext.Provider>

      <button
        type="button"
        className="game-exit-btn"
        aria-label="Leave game"
        data-testid="game-exit-btn"
        onClick={() => setExitOpen(true)}
      >
        <LayoutDashboard size={20} strokeWidth={2.2} aria-hidden="true" />
      </button>

      <AlertDialog open={exitOpen} onOpenChange={setExitOpen}>
        <AlertDialogContent data-testid="game-exit-modal">
          <AlertDialogHeader>
            <AlertDialogTitle>Leave {title}?</AlertDialogTitle>
            <AlertDialogDescription>{exitNote}</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel data-testid="game-exit-cancel">
              Keep playing
            </AlertDialogCancel>
            <AlertDialogAction
              data-testid="game-exit-confirm"
              onClick={handleExit}
            >
              Back to Games
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}

"use client";

import {
  useEffect,
  useRef,
  useState,
  type KeyboardEvent as ReactKeyboardEvent,
  type PointerEvent as ReactPointerEvent,
} from "react";
import {
  Gamepad2,
  Hand,
  Info,
  LogOut,
  Monitor,
  Volume2,
  X,
  type LucideIcon,
} from "lucide-react";
import "../../notehead-menu.css";
import type { NoteheadSettings } from "../../modules/settings";
import {
  AboutPanel,
  DisplayPanel,
  GamePanel,
  MixPanel,
  MusicPanel,
  type MusicSummary,
  type RunSummary,
} from "./MenuPanels";

export type MenuSectionId =
  | "game"
  | "audio-mix"
  | "audio-music"
  | "display"
  | "about";

interface MenuItem {
  id: string;
  label: string;
  icon: LucideIcon;
  /** The section a top-level item opens. Items with children open their first child. */
  section?: MenuSectionId;
  children?: readonly { id: MenuSectionId; label: string }[];
  /** Shown, but it does not open a page. The game already handles this. */
  soon?: boolean;
}

/** The sidebar. One level of children, shown while their parent is open. */
const MENU: readonly MenuItem[] = [
  { id: "game", label: "Game", icon: Gamepad2, section: "game" },
  {
    id: "audio",
    label: "Audio",
    icon: Volume2,
    children: [
      { id: "audio-mix", label: "Mix" },
      { id: "audio-music", label: "Music" },
    ],
  },
  { id: "display", label: "Display", icon: Monitor, section: "display" },
  { id: "controls", label: "Controls", icon: Hand, soon: true },
  { id: "about", label: "About", icon: Info, section: "about" },
];

const TITLES: Record<MenuSectionId, string> = {
  game: "Game",
  "audio-mix": "Audio · Mix",
  "audio-music": "Audio · Music",
  display: "Display",
  about: "About",
};

/** Every section in sidebar order, for arrow-key travel. */
const ORDER: readonly MenuSectionId[] = MENU.flatMap((item) =>
  item.soon
    ? []
    : item.children
      ? item.children.map((child) => child.id)
      : [item.section!],
);

function parentOf(section: MenuSectionId): string {
  return (
    MENU.find((item) => item.children?.some((child) => child.id === section))
      ?.id ??
    MENU.find((item) => item.section === section)?.id ??
    section
  );
}

const FOCUSABLE =
  'button:not([disabled]), input:not([disabled]):not([tabindex="-1"]), [href], [tabindex]:not([tabindex="-1"])';

interface GameMenuProps {
  settings: NoteheadSettings;
  onChange: (patch: Partial<NoteheadSettings>) => void;
  onReset: () => void;
  onClose: () => void;
  run: RunSummary;
  music: MusicSummary;
  /** Absent when the game is not inside a shell that can leave. */
  onQuit?: () => void;
  initialSection?: MenuSectionId;
}

/**
 * The in-game menu: a glass window over a dimmed, blurred copy of the game,
 * with a sidebar for the submenus. The game is paused while it is open (the
 * parent does that, and it also closes the menu on Esc).
 */
export function GameMenu({
  settings,
  onChange,
  onReset,
  onClose,
  run,
  music,
  onQuit,
  initialSection = "game",
}: GameMenuProps) {
  const [section, setSection] = useState<MenuSectionId>(initialSection);
  const windowRef = useRef<HTMLDivElement>(null);
  const navRef = useRef<HTMLElement>(null);

  // Focus moves into the menu, and back to where it was when the menu closes.
  useEffect(() => {
    const before = document.activeElement;
    windowRef.current?.focus();
    return () => {
      if (before instanceof HTMLElement) before.focus();
    };
  }, []);

  const onKeyDown = (event: ReactKeyboardEvent<HTMLDivElement>) => {
    // Esc is handled by the parent, which owns open and close.
    if (event.key !== "Tab") return;
    // Keep Tab inside the window.
    const nodes = Array.from(
      windowRef.current?.querySelectorAll<HTMLElement>(FOCUSABLE) ?? [],
    ).filter((el) => el.getClientRects().length > 0);
    if (nodes.length === 0) return;
    const first = nodes[0]!;
    const last = nodes[nodes.length - 1]!;
    const active = document.activeElement;
    if (event.shiftKey && (active === first || active === windowRef.current)) {
      event.preventDefault();
      last.focus();
    } else if (!event.shiftKey && active === last) {
      event.preventDefault();
      first.focus();
    }
  };

  const onNavKeyDown = (event: ReactKeyboardEvent<HTMLElement>) => {
    if (event.key !== "ArrowDown" && event.key !== "ArrowUp") return;
    event.preventDefault();
    const at = ORDER.indexOf(section);
    const next =
      ORDER[(at + (event.key === "ArrowDown" ? 1 : -1) + ORDER.length) % ORDER.length]!;
    setSection(next);
    // Keep focus on the button for the section we moved to.
    requestAnimationFrame(() => {
      navRef.current
        ?.querySelector<HTMLElement>(`[data-section="${next}"]`)
        ?.focus();
    });
  };

  // The menu sits over the game. A press on it must never start a pull.
  const stop = (event: ReactPointerEvent<HTMLDivElement>) =>
    event.stopPropagation();

  const openParent = parentOf(section);

  return (
    <div
      className="nh-menu"
      data-testid="game-menu"
      onPointerDown={stop}
      onPointerMove={stop}
      onPointerUp={stop}
      onKeyDown={onKeyDown}
    >
      <div className="nh-menu-scrim" aria-hidden="true" onClick={onClose} />
      <div
        ref={windowRef}
        className="nh-menu-window"
        role="dialog"
        aria-modal="true"
        aria-label="Notehead menu"
        tabIndex={-1}
      >
        <span className="nh-menu-corner" data-corner="tl" aria-hidden="true" />
        <span className="nh-menu-corner" data-corner="tr" aria-hidden="true" />
        <span className="nh-menu-corner" data-corner="bl" aria-hidden="true" />
        <span className="nh-menu-corner" data-corner="br" aria-hidden="true" />

        <header className="nh-menu-header">
          <div className="nh-menu-heading">
            <span className="nh-eyebrow">System</span>
            <h2 className="nh-menu-title">Notehead</h2>
          </div>
          <button
            type="button"
            className="nh-menu-close"
            aria-label="Close menu"
            data-testid="menu-close"
            onClick={onClose}
          >
            <X size={18} strokeWidth={2.4} aria-hidden="true" />
          </button>
        </header>

        <div className="nh-menu-body">
          <nav
            ref={navRef}
            className="nh-menu-nav"
            aria-label="Menu sections"
            onKeyDown={onNavKeyDown}
          >
            <ul className="nh-menu-nav-list">
              {MENU.map((item) => {
                const Icon = item.icon;
                const open = openParent === item.id;
                const target = item.section ?? item.children?.[0]?.id;
                return (
                  <li key={item.id}>
                    <button
                      type="button"
                      className="nh-menu-nav-item"
                      data-open={open ? "true" : undefined}
                      data-section={item.section}
                      data-soon={item.soon ? "true" : undefined}
                      data-testid={`menu-nav-${item.id}`}
                      disabled={item.soon}
                      aria-current={
                        item.section && section === item.section
                          ? "page"
                          : undefined
                      }
                      aria-expanded={item.children ? open : undefined}
                      onClick={() => {
                        if (!target) return;
                        setSection(open && item.children ? section : target);
                      }}
                    >
                      <Icon size={16} strokeWidth={2.2} aria-hidden="true" />
                      <span>{item.label}</span>
                      {item.soon ? <span className="nh-menu-tag">Soon</span> : null}
                    </button>
                    {item.children && open ? (
                      <ul className="nh-menu-subnav">
                        {item.children.map((child) => (
                          <li key={child.id}>
                            <button
                              type="button"
                              className="nh-menu-subnav-item"
                              data-section={child.id}
                              data-testid={`menu-nav-${child.id}`}
                              aria-current={section === child.id ? "page" : undefined}
                              onClick={() => setSection(child.id)}
                            >
                              {child.label}
                            </button>
                          </li>
                        ))}
                      </ul>
                    ) : null}
                  </li>
                );
              })}
            </ul>
            {onQuit ? (
              <button
                type="button"
                className="nh-menu-quit"
                data-testid="menu-quit"
                onClick={onQuit}
              >
                <LogOut size={16} strokeWidth={2.2} aria-hidden="true" />
                <span>Quit game</span>
              </button>
            ) : null}
          </nav>

          <section
            key={section}
            className="nh-menu-panel"
            aria-label={TITLES[section]}
            data-testid={`menu-panel-${section}`}
          >
            <h2 className="nh-menu-panel-title">{TITLES[section]}</h2>
            {section === "game" ? <GamePanel run={run} /> : null}
            {section === "audio-mix" ? (
              <MixPanel settings={settings} onChange={onChange} />
            ) : null}
            {section === "audio-music" ? (
              <MusicPanel settings={settings} music={music} />
            ) : null}
            {section === "display" ? (
              <DisplayPanel settings={settings} onChange={onChange} />
            ) : null}
            {section === "about" ? <AboutPanel onReset={onReset} /> : null}
          </section>
        </div>
      </div>
    </div>
  );
}

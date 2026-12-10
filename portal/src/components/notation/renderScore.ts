import {
  Accidental,
  BarlineType,
  Beam,
  Dot,
  Formatter,
  Renderer,
  Stave,
  StaveNote,
  Tuplet,
  Voice,
  VoiceMode,
} from "vexflow/bravura";
import VexFlow from "vexflow/bravura";
import { keyImpliesAccidental, parseKeyName, splitPitch } from "@/lib/notation/key";
import { colorForPitch, type PaletteId } from "@/lib/notation/noteColors";
import { voiceTime } from "@/lib/notation/parse";
import type { Clef, ScoreExcerpt, ScoreEvent } from "@/lib/notation/types";

export type HitEvent = {
  measureIndex: number;
  eventIndex: number;
  x: number;
  y: number;
  w: number;
  h: number;
};

/** Which score event is “now playing” (notehead flash). */
export type PlayHighlight = {
  measureIndex: number;
  eventIndex: number;
};

export type RenderedStave = {
  measureIndex: number;
  stave: Stave;
  noteStartX: number;
  x: number;
  y: number;
  width: number;
  height: number;
};

export type RenderResult = {
  staves: RenderedStave[];
  events: HitEvent[];
  /** Stacked staff rows drawn (1 unless wrapSystems pushed a bar underneath). */
  systemCount: number;
};

let fontsReady: Promise<void> | null = null;

/**
 * Wait for same-origin Bravura/Academico (@font-face in globals.css).
 * Do not call VexFlow.loadFonts() — that hits cdn.jsdelivr.net and is blocked
 * by Netlify CSP (font-src 'self' data:).
 */
export function ensureFonts(): Promise<void> {
  if (!fontsReady) {
    fontsReady = (async () => {
      if (typeof document !== "undefined" && document.fonts?.load) {
        await Promise.all([
          document.fonts.load("16px Bravura"),
          document.fonts.load("16px Academico"),
        ]);
      }
      VexFlow.setFonts("Bravura", "Academico");
    })();
  }
  return fontsReady;
}

function restKey(clef: Clef): string {
  return clef === "bass" ? "d/3" : "b/4";
}

function toVexKey(pitch: string): string {
  const { letter, accidental, octave } = splitPitch(pitch);
  return `${letter.toLowerCase()}${accidental ?? ""}/${octave}`;
}

function toStaveNote(
  event: ScoreEvent,
  clef: Clef,
  key: string,
  options: {
    highlighted?: boolean;
    colorize?: boolean;
    paletteId?: PaletteId;
  } = {},
): StaveNote {
  const { highlighted = false, colorize = false, paletteId = "roygbiv" } = options;
  const dots = event.dots === 1 ? 1 : 0;
  if (event.kind === "rest") {
    const rest = new StaveNote({
      keys: [restKey(clef)],
      duration: `${event.duration}r`,
      dots,
      clef,
    });
    if (dots) Dot.buildAndAttach([rest], { all: true });
    return rest;
  }
  const vexKey = event.notehead === "x" ? `${toVexKey(event.pitch)}/x` : toVexKey(event.pitch);
  const note = new StaveNote({
    keys: [vexKey],
    duration: event.duration,
    dots,
    clef,
    autoStem: true,
  });
  if (dots) Dot.buildAndAttach([note], { all: true });
  const { letter, accidental } = splitPitch(event.pitch);
  if (accidental && !keyImpliesAccidental(key, letter, accidental)) {
    note.addModifier(new Accidental(accidental), 0);
  } else if (!accidental && !keyImpliesAccidental(key, letter, null)) {
    note.addModifier(new Accidental("n"), 0);
  }
  if (colorize && highlighted) {
    const pitchColor = colorForPitch(event.pitch, paletteId);
    note.setKeyStyle(0, {
      fillStyle: pitchColor,
      strokeStyle: pitchColor,
      shadowColor: pitchColor,
      shadowBlur: 10,
    });
    note.setStemStyle({ strokeStyle: pitchColor });
    note.setFlagStyle({ fillStyle: pitchColor, strokeStyle: pitchColor });
  }
  return note;
}

function tupletBrackets(events: ScoreEvent[], tickables: StaveNote[]): Tuplet[] {
  const tuplets: Tuplet[] = [];
  let i = 0;
  while (i < events.length) {
    if (events[i].tuplet !== "3:2") {
      i += 1;
      continue;
    }
    const start = i;
    while (i < events.length && events[i].tuplet === "3:2") i += 1;
    const group = tickables.slice(start, i);
    if (group.length >= 2) {
      tuplets.push(
        new Tuplet(group, { numNotes: group.length, notesOccupied: 2, ratioed: false }),
      );
    }
  }
  return tuplets;
}

function vexKeySpec(key: string): string {
  return parseKeyName(key).name;
}

function systemGroups(measureCount: number, wrapSystems: boolean): number[][] {
  const indexes = Array.from({ length: measureCount }, (_, i) => i);
  if (!wrapSystems || measureCount <= 1) return [indexes];
  const systems: number[][] = [[0]];
  for (let i = 1; i < measureCount; ) {
    const row = [i];
    i += 1;
    if (i < measureCount) {
      row.push(i);
      i += 1;
    }
    systems.push(row);
  }
  return systems;
}

export type RenderOptions = {
  /** First bar on its own row; remaining bars wrap two per row. */
  wrapSystems?: boolean;
  /** Top padding before the first system (default 28). */
  systemTop?: number;
  /** Vertical room per system (default 150). */
  systemHeight?: number;
  /** Flash this event’s notehead during playback. */
  highlight?: PlayHighlight | null;
  /** When true, playback highlight uses the palette color. */
  colorize?: boolean;
  /** Active absolute-pitch palette. */
  paletteId?: PaletteId;
};

const SYSTEM_TOP = 28;
const SYSTEM_HEIGHT = 150;

export async function renderScore(
  container: HTMLDivElement,
  score: ScoreExcerpt,
  width: number,
  options: RenderOptions = {},
): Promise<RenderResult> {
  await ensureFonts();
  container.innerHTML = "";

  const wrapSystems = options.wrapSystems ?? false;
  const systemTop = options.systemTop ?? SYSTEM_TOP;
  const systemHeight = options.systemHeight ?? SYSTEM_HEIGHT;
  const highlight = options.highlight ?? null;
  const colorize = options.colorize ?? false;
  const paletteId = options.paletteId ?? "roygbiv";
  const measures = score.measures.length > 0 ? score.measures : [{ events: [] }];
  const groups = systemGroups(measures.length, wrapSystems);
  const height = systemTop + systemHeight * groups.length;
  const renderer = new Renderer(container, Renderer.Backends.SVG);
  renderer.resize(Math.max(width, 240), height);
  const ctx = renderer.getContext();

  const padding = 8;
  const inner = Math.max(width - padding * 2, 200);
  const staves: RenderedStave[] = [];
  const events: HitEvent[] = [];

  groups.forEach((group, systemIndex) => {
    const y = systemTop + systemIndex * systemHeight;
    // Clef / key / time only on the first system of a piece.
    const leadPad = systemIndex === 0 ? 52 : 8;
    const even = Math.max(Math.floor((inner - leadPad) / group.length), 120);
    let x = padding;

    group.forEach((measureIndex, slot) => {
      const measureWidth = slot === 0 ? even + leadPad : even;
      const stave = new Stave(x, y, measureWidth);
      if (slot === 0 && systemIndex === 0) {
        stave
          .addClef(score.clef)
          .addKeySignature(vexKeySpec(score.key))
          .addTimeSignature(score.time);
      }
      if (measureIndex === measures.length - 1) {
        stave.setEndBarType(BarlineType.END);
      }
      stave.setContext(ctx).draw();

      staves.push({
        measureIndex,
        stave,
        noteStartX: stave.getNoteStartX(),
        x: stave.getX(),
        y: stave.getY(),
        width: stave.getWidth(),
        height: stave.getBottomY() - stave.getY(),
      });

      const measureEvents = measures[measureIndex].events;
      if (measureEvents.length > 0) {
        const tickables = measureEvents.map((event, eventIndex) =>
          toStaveNote(event, score.clef, score.key, {
            highlighted:
              highlight != null &&
              highlight.measureIndex === measureIndex &&
              highlight.eventIndex === eventIndex &&
              event.kind === "note",
            colorize,
            paletteId,
          }),
        );
        const tuplets = tupletBrackets(measureEvents, tickables);
        const voice = new Voice(voiceTime(score.time)).setMode(VoiceMode.SOFT);
        voice.addTickables(tickables);
        new Formatter().joinVoices([voice]).formatToStave([voice], stave);
        let beams: Beam[] = [];
        try {
          beams = Beam.generateBeams(tickables);
        } catch {
          // Incomplete or mixed rhythms can refuse a beam; notes still draw.
        }
        // Tint the beam on the sounding note when Colorize is on.
        if (colorize && highlight != null && highlight.measureIndex === measureIndex) {
          const activeEvent = measureEvents[highlight.eventIndex];
          const active = tickables[highlight.eventIndex];
          if (active && activeEvent?.kind === "note") {
            const color = colorForPitch(activeEvent.pitch, paletteId);
            for (const beam of beams) {
              if (beam.getNotes().includes(active)) {
                beam.setStyle({ fillStyle: color, strokeStyle: color });
              }
            }
          }
        }
        voice.draw(ctx, stave);
        const handY = stave.getBottomLineY() + 42;
        ctx.save();
        ctx.setFont("Academico", 16, "bold");
        ctx.setFillStyle("#111");
        measureEvents.forEach((event, eventIndex) => {
          if (event.kind !== "note" || !event.hand) return;
          const note = tickables[eventIndex];
          const label = event.hand;
          const width = ctx.measureText(label).width;
          const center = note.getAbsoluteX() + note.getGlyphWidth() / 2;
          ctx.fillText(label, center - width / 2, handY);
        });
        ctx.restore();
        for (const beam of beams) {
          beam.setContext(ctx).drawWithStyle();
          const fill = beam.getStyle()?.fillStyle;
          const id = beam.getAttribute("id");
          if (!fill || !id) continue;
          // VexFlow prefixes element ids with "vf-" on the SVG node.
          container.querySelectorAll(`#vf-${id} > path`).forEach((node) => {
            node.setAttribute("fill", fill);
          });
        }
        for (const tuplet of tuplets) tuplet.setContext(ctx).draw();

        tickables.forEach((note, eventIndex) => {
          const box = note.getBoundingBox();
          const source = measureEvents[eventIndex];
          const bottom =
            source?.kind === "note" && source.hand
              ? Math.max(box.getY() + box.getH(), handY + 4)
              : box.getY() + box.getH();
          events.push({
            measureIndex,
            eventIndex,
            x: box.getX(),
            y: box.getY(),
            w: Math.max(box.getW(), 12),
            h: Math.max(bottom - box.getY(), 12),
          });
        });
      }

      x += measureWidth;
    });
  });

  const svg = container.querySelector("svg");
  if (svg) {
    svg.setAttribute("xmlns", "http://www.w3.org/2000/svg");
    svg.setAttribute("role", "img");
    // Let CSS size the SVG (width: 100%; height: auto) so callers can zoom
    // by rendering at a smaller logical width.
    svg.style.width = "100%";
    svg.style.height = "auto";
    if (!svg.querySelector("[data-bg]")) {
      const bg = document.createElementNS("http://www.w3.org/2000/svg", "rect");
      bg.setAttribute("data-bg", "true");
      bg.setAttribute("width", "100%");
      bg.setAttribute("height", "100%");
      bg.setAttribute("fill", "white");
      svg.insertBefore(bg, svg.firstChild);
    }
  }

  return { staves, events, systemCount: groups.length };
}

export function clientToSvg(svg: SVGSVGElement, clientX: number, clientY: number): { x: number; y: number } {
  const ctm = svg.getScreenCTM();
  if (!ctm) return { x: clientX, y: clientY };
  const point = svg.createSVGPoint();
  point.x = clientX;
  point.y = clientY;
  const mapped = point.matrixTransform(ctm.inverse());
  return { x: mapped.x, y: mapped.y };
}

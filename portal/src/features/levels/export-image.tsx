"use client";

/**
 * Level image export. The level is drawn once into a detached, clean SVG (no
 * handles, grid, labels or video sky) using the same components the game and
 * editor use, then copied out with its computed styles and images inlined so
 * the file stands alone. SVG is saved as is; PNG rasterizes that SVG.
 */
import { flushSync } from "react-dom";
import { createRoot } from "react-dom/client";
import { Band } from "../notehead/components/Band";
import { BorealisMark } from "../notehead/components/Borealis";
import { TerrainMass } from "../notehead/components/TerrainMass";
import { WatcherMark } from "../notehead/components/WatcherMark";
import { skyTheme } from "../notehead/modules/sky-bgs";
import { previewLevel } from "./adapter";
import { bandEndsView, toView, viewSizeOf } from "./geometry";
import { imageFileName, imageScale, type ImageFormat } from "./model";
import type { LevelFile, Layers } from "./types";

export interface ImageOptions {
  /** Leave the sky gradient out so only the drawn level remains. */
  transparent: boolean;
  /** Only layers that are visible in the editor are drawn. */
  layers: Layers;
}

const NS = "http://www.w3.org/2000/svg";
const GRADIENT_ID = "nh-export-sky";
const CLIP_ID = "nh-export-frame";

/** Computed properties copied onto each element so the file needs no stylesheet. */
const STYLE_PROPS = [
  "fill",
  "fill-opacity",
  "fill-rule",
  "stroke",
  "stroke-width",
  "stroke-opacity",
  "stroke-linecap",
  "stroke-linejoin",
  "stroke-dasharray",
  "stroke-dashoffset",
  "stroke-miterlimit",
  "opacity",
  "filter",
  "mix-blend-mode",
  "stop-color",
  "stop-opacity",
  "paint-order",
  "visibility",
] as const;

function Artwork({ level, options }: { level: LevelFile; options: ImageOptions }) {
  const { layers } = options;
  const view = level.view;
  const size = viewSizeOf(view);
  const preview = previewLevel(level, { ticks: true });
  return (
    <svg
      xmlns={NS}
      xmlnsXlink="http://www.w3.org/1999/xlink"
      data-sky={skyTheme(level.sky).id}
      viewBox={`0 0 ${size.w} ${size.h}`}
      width={size.w}
      height={size.h}
    >
      <defs>
        <linearGradient id={GRADIENT_ID} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor={skyTheme(level.sky).top} />
          <stop offset="1" stopColor={skyTheme(level.sky).bottom} />
        </linearGradient>
        <clipPath id={CLIP_ID}>
          <rect x={0} y={0} width={size.w} height={size.h} />
        </clipPath>
      </defs>
      {!options.transparent && (
        <rect x={0} y={0} width={size.w} height={size.h} fill={`url(#${GRADIENT_ID})`} />
      )}
      <g clipPath={`url(#${CLIP_ID})`}>
        {layers.band.visible &&
          preview.ledges.map((ledge) => {
            if (ledge.kind !== "void") return null;
            const [a, b] = bandEndsView(view, ledge);
            return (
              <line
                key={ledge.id}
                className="notehead-void"
                x1={a.x}
                y1={a.y}
                x2={b.x}
                y2={b.y}
              />
            );
          })}
        {layers.terrain.visible &&
          preview.masses.map((mass) => (
            <TerrainMass key={mass.id} mass={mass} style={level.terrainStyle} scope="export" />
          ))}
        {layers.band.visible &&
          preview.ledges.map((ledge) => {
            if (ledge.kind === "void") return null;
            const [a, b] = bandEndsView(view, ledge);
            const flat = ledge.kind === "band" && !ledge.slope;
            return flat ? (
              <Band key={ledge.id} x0={a.x} x1={b.x} y={a.y} sag={{ x: 0, y: 0 }} testId={ledge.id} />
            ) : (
              <line
                key={ledge.id}
                className={ledge.kind === "band" ? "notehead-band" : "notehead-tread"}
                x1={a.x}
                y1={a.y}
                x2={b.x}
                y2={b.y}
                strokeWidth={ledge.kind === "block" ? 3.4 : undefined}
              />
            );
          })}
        {layers.borealis.visible &&
          preview.borealis.map((gem) => (
            <BorealisMark
              key={gem.id}
              x={gem.x}
              y={gem.y}
              pitch={gem.pitch}
              collected={false}
              regionId={preview.regionId}
              testId={gem.id}
            />
          ))}
        {layers.enemies.visible &&
          (level.watchers ?? []).map((w) => {
            const at = toView(view, w);
            return (
              <WatcherMark
                key={w.id}
                x={at.x}
                y={at.y}
                facing={w.facing}
                testId={w.id}
              />
            );
          })}
      </g>
    </svg>
  );
}

function dataUrlOf(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(reader.error ?? new Error("could not read image"));
    reader.readAsDataURL(blob);
  });
}

/** Copy computed styles from the live tree onto a structural clone of it. */
function inlineStyles(live: Element, copy: Element): void {
  const computed = getComputedStyle(live);
  const target = (copy as SVGElement).style;
  for (const prop of STYLE_PROPS) {
    const value = computed.getPropertyValue(prop);
    if (value) target.setProperty(prop, value);
  }
  for (let index = 0; index < live.children.length; index++) {
    const child = copy.children[index];
    if (child) inlineStyles(live.children[index]!, child);
  }
}

/** Replace linked images with data URLs; a standalone SVG cannot fetch them. */
async function embedImages(root: SVGSVGElement): Promise<void> {
  const images = Array.from(root.querySelectorAll("image"));
  await Promise.all(
    images.map(async (image) => {
      const href = image.getAttribute("href") ?? image.getAttributeNS("http://www.w3.org/1999/xlink", "href");
      if (!href || href.startsWith("data:")) return;
      const response = await fetch(href);
      if (!response.ok) throw new Error(`could not load ${href}`);
      image.setAttribute("href", await dataUrlOf(await response.blob()));
    }),
  );
}

/** Draw the level in a throwaway root inside `host` (which supplies the game's CSS variables). */
async function buildSvg(host: HTMLElement, level: LevelFile, options: ImageOptions): Promise<SVGSVGElement> {
  const holder = document.createElement("div");
  holder.setAttribute("aria-hidden", "true");
  holder.style.cssText =
    "position:absolute;left:-100000px;top:0;width:0;height:0;overflow:hidden;pointer-events:none;";
  // Animations would sample mid-flight values, so freeze everything first.
  const freeze = document.createElement("style");
  freeze.textContent = "* { animation: none !important; transition: none !important; }";
  holder.appendChild(freeze);
  const mount = document.createElement("div");
  holder.appendChild(mount);
  host.appendChild(holder);
  const root = createRoot(mount);
  try {
    flushSync(() => root.render(<Artwork level={level} options={options} />));
    const live = mount.querySelector("svg");
    if (!live) throw new Error("export drawing did not render");
    const copy = live.cloneNode(true) as SVGSVGElement;
    inlineStyles(live, copy);
    await embedImages(copy);
    return copy;
  } finally {
    root.unmount();
    holder.remove();
  }
}

function serialize(svg: SVGSVGElement): string {
  return `<?xml version="1.0" encoding="UTF-8"?>\n${new XMLSerializer().serializeToString(svg)}`;
}

function save(name: string, blob: Blob): void {
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = name;
  document.body.appendChild(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(url);
}

function rasterize(text: string, width: number, height: number): Promise<Blob> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => {
      const canvas = document.createElement("canvas");
      canvas.width = width;
      canvas.height = height;
      const ctx = canvas.getContext("2d");
      if (!ctx) {
        reject(new Error("canvas is not available"));
        return;
      }
      ctx.drawImage(img, 0, 0, width, height);
      canvas.toBlob(
        (blob) => (blob ? resolve(blob) : reject(new Error("could not encode the PNG"))),
        "image/png",
      );
    };
    img.onerror = () => reject(new Error("could not draw the SVG"));
    img.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(text)}`;
  });
}

/**
 * Download the level as a PNG or SVG reference image of its playable frame.
 * `host` is any element inside the editor's `.notehead-page`. Returns the file name.
 */
export async function downloadLevelImage(
  host: HTMLElement,
  level: LevelFile,
  format: ImageFormat,
  options: ImageOptions,
): Promise<string> {
  const svg = await buildSvg(host, level, options);
  const text = serialize(svg);
  const name = imageFileName(level, format);
  if (format === "svg") {
    save(name, new Blob([text], { type: "image/svg+xml" }));
    return name;
  }
  const size = viewSizeOf(level.view);
  const scale = imageScale(size);
  save(name, await rasterize(text, Math.round(size.w * scale), Math.round(size.h * scale)));
  return name;
}

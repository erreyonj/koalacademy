"use client";

import { createRoot, type Root } from "react-dom/client";
import { wholePulseAmount } from "../modules/anachrometer";
import {
  REST_GLOW,
  easeGlow,
  glowTarget,
  trailStrength,
  type ShipGlow,
} from "../modules/momentum";
import {
  WIDE_SCALE,
  isWideRegion,
  svgViewFor,
  toSvg,
  type Ledge,
  type Region,
  type ShotSample,
} from "../modules/sim";
import {
  cameraZoomedOut,
  followCamera,
  recallCamera,
  stepCamera,
  windowOf,
  type CameraState,
  type CameraWindow,
} from "../modules/camera";
import { settingsStore } from "../modules/settings";
import type { FrameGesture, NoteheadView } from "../modules/view";
import { LevelArt } from "./LevelArt";
import type { ShipLook } from "./Ship";

function SceneArt({
  sample,
  region,
  gesture,
  look,
  warp,
}: {
  sample: ShotSample;
  region: Region;
  gesture: FrameGesture;
  look: ShipLook;
  warp: Ledge | null;
}) {
  return (
    <LevelArt
      regionId={region.id}
      body={sample.body}
      gesture={gesture}
      look={look}
      warp={warp}
    />
  );
}

/** How fast the hull settles back to black when warp ends. */
const WHOLE_RELEASE_RATE = 14;

function frameSignature(
  sample: ShotSample,
  region: Region,
  gesture: FrameGesture,
  glow: ShipGlow,
  whole: number,
): string {
  let gems = "";
  for (let i = 0; i < gesture.borealis.length; i++) {
    const g = gesture.borealis[i]!;
    gems += g.collected
      ? "1;"
      : `${g.x.toFixed(1)},${g.y.toFixed(1)};`;
  }
  const tail = gesture.noteTail
    ? gesture.noteTail.collected
      ? "1"
      : `${gesture.noteTail.x.toFixed(1)},${gesture.noteTail.y.toFixed(1)}`
    : "";
  let watchers = "";
  for (let i = 0; i < gesture.watchers.length; i++) {
    const w = gesture.watchers[i]!;
    watchers += `${w.id}:${w.facing}${w.alert ? "!" : ""};`;
  }
  let shots = "";
  for (let i = 0; i < gesture.shots.length; i++) {
    const shot = gesture.shots[i]!;
    shots += `${shot.id}:${shot.phase}:${shot.x.toFixed(1)},${shot.y.toFixed(1)};`;
  }
  const warp = gesture.warp
    ? `${gesture.warp.x0.toFixed(1)},${gesture.warp.x1.toFixed(1)},${gesture.warp.y.toFixed(1)}`
    : "";
  const exit = gesture.exitBand
    ? `${gesture.exitBand.id},${gesture.exitBand.y.toFixed(1)}`
    : "";
  const pull =
    gesture.phase === "pulling"
      ? `${gesture.power.toFixed(4)},${gesture.angle.toFixed(4)},${gesture.chart.length}`
      : "";
  const brk = gesture.bandBreak
    ? `${gesture.bandBreak.x.toFixed(1)},${gesture.bandBreak.y.toFixed(1)}`
    : "";
  return `${region.id}|${gesture.phase}|${gesture.map ? "map" : ""}|${gesture.celebrate ? "c" : ""}|${gesture.shipTail ?? ""}|${gesture.stealth ? `s${gesture.stealthAlpha.toFixed(2)}` : ""}|${gesture.cueGem ?? ""}|${sample.body.x.toFixed(2)},${sample.body.y.toFixed(2)},${sample.body.restingOn ?? ""}|${pull}|${warp}|${exit}|${gesture.guide ?? ""}|${brk}|${gems}|${tail}|${watchers}|${shots}|${whole.toFixed(3)}|${glow.angle.toFixed(3)},${glow.lift.toFixed(3)},${glow.energy.toFixed(3)},${glow.warn.toFixed(3)},${glow.sting.toFixed(3)}`;
}

/** SVG adapter for NoteheadView. The sim never imports this module. */
export class SvgNoteheadView implements NoteheadView {
  private root: Root | null = null;
  private host: HTMLElement | null = null;
  private mountEl: HTMLDivElement | null = null;
  /** Set when unmount is requested so late rAF paints skip render. */
  private dead = false;
  /** Eased between frames here, so the rim glides when React re-renders the scene. */
  private glow: ShipGlow = REST_GLOW;
  /** 0..1 whole-note bleach / hole amount. */
  private whole = 0;
  /** Wall-clock start of the current warp pulse cycle. */
  private warpPulseAt = 0;
  private wasWarping = false;
  private lastFrame = 0;
  private still = false;
  /** The system's reduce-motion setting. The player's own is read per frame. */
  private systemStill = false;
  private lastSig: string | null = null;
  private lastChartRef: readonly { x: number; y: number }[] | null = null;
  /** The viewfinder on a wide level. Owned here, never by the sim. */
  private camera: CameraState | null = null;
  private cameraRegion: string | null = null;
  private cameraWindow_: CameraWindow | null = null;
  private worldEl: HTMLElement | null = null;
  /** Sky depth groups inside the world. Shifted by less than the rock so they lag. */
  private skyLayers: SVGGElement[] | null = null;

  /** The part of the wide world on screen, in view units, or null on a plain frame. */
  cameraWindow(): CameraWindow | null {
    return this.cameraWindow_;
  }

  /** The idle overview is open, so a tap should zoom in rather than launch. */
  zoomedOut(): boolean {
    return this.camera !== null && cameraZoomedOut(this.camera);
  }

  /** Start easing back to the ship. The ship stays seated. */
  recall(): void {
    if (!this.camera) return;
    this.camera = recallCamera(this.camera);
  }

  /**
   * Ease the camera toward the ship (or out to the whole level once the ship
   * has sat still) and write its transform onto the world layer. Direct DOM,
   * so a camera move costs no React render.
   */
  private moveCamera(
    sample: ShotSample,
    region: Region,
    gesture: FrameGesture,
    dt: number,
  ): void {
    if (!isWideRegion(region.id)) {
      this.camera = null;
      this.cameraRegion = null;
      this.cameraWindow_ = null;
      this.worldEl = null;
      this.skyLayers = null;
      return;
    }
    const world = svgViewFor(region.id);
    const ship = toSvg(sample.body.x, sample.body.y, region.id);
    if (!this.camera || this.cameraRegion !== region.id) {
      this.camera = followCamera(world, ship);
      this.cameraRegion = region.id;
    } else {
      this.camera = stepCamera(this.camera, {
        world,
        ship,
        calm:
          gesture.phase === "idle" &&
          sample.body.restingOn !== null &&
          settingsStore.get().idleOverview,
        dt,
        still: this.still,
        pinned: gesture.map === true,
      });
    }
    const win = windowOf(this.camera, world);
    this.cameraWindow_ = win;
    if (!this.worldEl?.isConnected) {
      this.worldEl = this.mountEl?.querySelector<HTMLElement>(".notehead-world") ?? null;
      this.skyLayers = null;
    }
    const el = this.worldEl;
    if (!el) return;
    const zoom = world.w / win.w / WIDE_SCALE;
    const tx = -(win.x / world.w) * 100;
    const ty = -(win.y / world.h) * 100;
    el.style.transform = `scale(${zoom.toFixed(5)}) translate(${tx.toFixed(4)}%, ${ty.toFixed(4)}%)`;
    el.dataset.cam = "1";
    if (!this.skyLayers?.length) {
      this.skyLayers = [...el.querySelectorAll<SVGGElement>(".notehead-sky-depth")];
    }
    for (const layer of this.skyLayers) {
      const depth = Number(layer.dataset.depth ?? "1");
      const lag = 1 - depth;
      layer.setAttribute(
        "transform",
        `translate(${(win.x * lag).toFixed(2)} ${(win.y * lag).toFixed(2)})`,
      );
    }
  }

  mount(host: HTMLElement): void {
    this.dead = false;
    this.host = host;
    this.lastSig = null;
    this.lastChartRef = null;
    this.camera = null;
    this.cameraRegion = null;
    this.cameraWindow_ = null;
    this.worldEl = null;
    this.skyLayers = null;
    const mountEl = document.createElement("div");
    mountEl.style.width = "100%";
    mountEl.style.height = "100%";
    host.replaceChildren(mountEl);
    this.mountEl = mountEl;
    this.root = createRoot(mountEl);
    this.systemStill = window.matchMedia(
      "(prefers-reduced-motion: reduce)",
    ).matches;
    this.still = this.systemStill || settingsStore.get().reduceMotion;
  }

  resize(_width: number, _height: number): void {
    if (!this.host) return;
    // Fill the wrap via CSS. Pixel locks from a prior region (e.g. a wide landscape level)
    // were sticking after beat jumps and shoving portrait stages off-center.
    this.host.style.width = "100%";
    this.host.style.height = "100%";
  }

  frame(sample: ShotSample, region: Region, gesture: FrameGesture): void {
    if (this.dead || !this.root) return;
    const now = performance.now() / 1000;
    const dt = this.lastFrame ? Math.min(0.05, now - this.lastFrame) : 0;
    this.lastFrame = now;
    this.still = this.systemStill || settingsStore.get().reduceMotion;
    this.glow = easeGlow(
      this.glow,
      glowTarget(sample.body, gesture, this.glow.angle),
      dt,
    );
    this.moveCamera(sample, region, gesture, dt);
    const warping = gesture.warp !== null;
    if (warping && !this.wasWarping) {
      this.warpPulseAt = now;
    }
    this.wasWarping = warping;

    if (this.still) {
      // Reduced motion: one soft mid bleach while held, not a strobe.
      this.whole = warping ? 0.55 : 0;
    } else if (warping) {
      this.whole = wholePulseAmount(now - this.warpPulseAt);
    } else if (dt > 0 && this.whole > 0.001) {
      const toward = 1 - Math.exp(-WHOLE_RELEASE_RATE * dt);
      this.whole += (0 - this.whole) * toward;
      if (this.whole < 0.002) this.whole = 0;
    } else {
      this.whole = 0;
    }

    const trailAnimated = !this.still && trailStrength(this.glow.energy) > 0.01;
    const stealthPulse = gesture.stealth && !this.still;
    if (!trailAnimated && !stealthPulse) {
      const sig = frameSignature(sample, region, gesture, this.glow, this.whole);
      const sameChart =
        gesture.chart === this.lastChartRef ||
        (gesture.chart.length === 0 && (this.lastChartRef?.length ?? 0) === 0);
      if (sig === this.lastSig && sameChart) {
        return;
      }
      this.lastSig = sig;
      this.lastChartRef = gesture.chart;
    } else {
      this.lastSig = null;
      this.lastChartRef = gesture.chart;
    }

    this.root?.render(
      <SceneArt
        sample={sample}
        region={region}
        gesture={gesture}
        look={{
          glow: this.glow,
          clock: now,
          still: this.still,
          whole: this.whole,
          stealthAlpha: gesture.stealth ? gesture.stealthAlpha : undefined,
          tail: gesture.shipTail === "eighth" ? "eighth" : null,
        }}
        warp={gesture.warp}
      />,
    );
  }

  unmount(): void {
    // Defer so we never sync-unmount a createRoot while React is still
    // rendering the parent (Strict Mode remount / beat-jump setState).
    this.dead = true;
    const root = this.root;
    const mountEl = this.mountEl;
    this.root = null;
    this.mountEl = null;
    this.host = null;
    this.lastSig = null;
    this.lastChartRef = null;
    if (!root) return;
    queueMicrotask(() => {
      root.unmount();
      mountEl?.remove();
    });
  }
}

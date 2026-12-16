import { createElement } from "react";
import {
  distance,
  findBorealis,
  findContainerBody,
  findContainerSegment,
  findContainerVertex,
  toView,
} from "../geometry";
import {
  CONTAINER_MIN_POINTS,
  addBorealis,
  addContainer,
  containerByKey,
  nextContainerKey,
  nextId,
  patchContainer,
} from "../model";
import { cancelDrag, continueDrag, finishDrag, startDrag } from "./gestures";
import { dot, group, label, polyline } from "./svg";
import type { EditorTool, ToolCtx } from "./types";
import type { PitchName, Pt } from "../types";

const ZONE = "#8fe3c0";

/** Pitches the tool will still place, in order. Null when the set is closed. */
function nextSequencePitch(
  have: readonly { pitch: string }[],
  sequence: readonly PitchName[],
): PitchName | null {
  if (have.length >= sequence.length) return null;
  const used = new Set(have.map((gem) => gem.pitch));
  return sequence.find((pitch) => !used.has(pitch)) ?? null;
}

function sequenceOf(ctx: ToolCtx): readonly PitchName[] | null {
  const sequence = ctx.state.options.borealis.sequence;
  return sequence && sequence.length > 0 ? sequence : null;
}

function drawing(ctx: ToolCtx): boolean {
  return !sequenceOf(ctx) && ctx.state.options.borealis.mode === "draw";
}

/** The container outline in progress, if this tool owns the draft. */
function zoneDraft(ctx: ToolCtx): Pt[] | null {
  const draft = ctx.state.draft;
  return draft && draft.kind === "container" ? draft.points : null;
}

function viewGap(ctx: ToolCtx, a: Pt, b: Pt): number {
  return distance(toView(ctx.level.view, a), toView(ctx.level.view, b));
}

function closesRing(ctx: ToolCtx, at: Pt): boolean {
  const points = zoneDraft(ctx);
  if (!points || points.length < CONTAINER_MIN_POINTS) return false;
  return viewGap(ctx, at, points[0]!) <= Math.max(ctx.tolerance * 1.5, 4);
}

/**
 * Next `container-N` id that no zone anywhere in the route uses, so a new
 * zone never joins another quest by accident. Sharing an id is a choice made
 * in the inspector.
 */
function freshContainerId(ctx: ToolCtx): string {
  const used = [...ctx.state.library, ctx.level].flatMap((level) =>
    (level.containers ?? []).map((zone) => ({ id: zone.id })),
  );
  return nextId("container", used);
}

/** Finish the outline as a new container. One undo step. */
function commitZone(ctx: ToolCtx): void {
  const points = zoneDraft(ctx);
  if (!points || points.length < CONTAINER_MIN_POINTS) return;
  const key = nextContainerKey(ctx.level);
  const id = freshContainerId(ctx);
  ctx.dispatch({
    type: "edit",
    level: addContainer(ctx.level, {
      key,
      id,
      name: `Container ${id.slice(id.lastIndexOf("-") + 1)}`,
      points,
    }),
  });
  ctx.dispatch({ type: "select", selection: { kind: "container", id: key } });
  ctx.dispatch({ type: "draft", draft: null });
}

function drawPointerDown(ctx: ToolCtx, p: Pt): void {
  const at = ctx.snap(p);
  const points = zoneDraft(ctx);

  if (points) {
    if (closesRing(ctx, at)) {
      commitZone(ctx);
      return;
    }
    const last = points[points.length - 1];
    if (last && viewGap(ctx, last, at) < 0.5) return;
    ctx.dispatch({ type: "draft", draft: { kind: "container", points: [...points, at] } });
    return;
  }

  const vertex = findContainerVertex(ctx.level, p, ctx.tolerance);
  if (vertex) {
    startDrag(ctx, vertex, p);
    return;
  }
  const seg = findContainerSegment(ctx.level, p, ctx.tolerance);
  if (seg && seg.kind === "container-segment") {
    // A click on an edge adds a corner there and drags it.
    const zone = containerByKey(ctx.level, seg.id);
    if (!zone) return;
    const index = seg.index + 1;
    const next = [...zone.points];
    next.splice(index, 0, ctx.snap(seg.at));
    ctx.dispatch({
      type: "edit",
      live: true,
      level: patchContainer(ctx.level, seg.id, { points: next }),
    });
    ctx.dispatch({
      type: "select",
      selection: { kind: "container", id: seg.id, vertex: index },
    });
    ctx.dispatch({
      type: "gesture",
      gesture: { kind: "container-vertex", id: seg.id, index },
    });
    return;
  }
  // Containers never overlap, so a press inside one moves it instead of starting another.
  const body = findContainerBody(ctx.level, p);
  if (body) {
    startDrag(ctx, body, p);
    return;
  }
  ctx.dispatch({ type: "draft", draft: { kind: "container", points: [at] } });
}

/**
 * Borealis: energy collectibles, and the containers that group them. One
 * tool, two modes (press R again to flip).
 *
 * Place mode: click places the next gem in goal order, with the pitch chosen
 * in the tool options. Height means nothing. Drag a gem to move it; Shift-drag
 * it onto another gem to reorder the chain.
 *
 * Draw mode: click adds a corner of a container outline; click the first
 * corner or press Enter to close it. With no outline in progress, drag a
 * corner to move it, click an edge to add a corner, or drag inside a
 * container to move the whole zone.
 */
export const borealisTool: EditorTool = {
  id: "borealis",
  label: "Borealis",
  hotkey: "r",
  cursor: "crosshair",

  onPointerDown(ctx, p) {
    if (!ctx.canEdit("borealis")) return;
    if (drawing(ctx)) {
      drawPointerDown(ctx, p);
      return;
    }
    const hit = findBorealis(ctx.level, p, ctx.tolerance);
    if (hit) {
      startDrag(ctx, hit, p);
      return;
    }
    const sequence = sequenceOf(ctx);
    const pitch = sequence
      ? nextSequencePitch(ctx.level.borealis, sequence)
      : ctx.state.options.borealis.pitch;
    if (!pitch) return;
    const at = ctx.snap(p);
    const id = nextId("gem", ctx.level.borealis);
    ctx.dispatch({
      type: "edit",
      level: addBorealis(ctx.level, {
        id,
        x: at.x,
        y: at.y,
        pitch,
      }),
    });
    ctx.dispatch({ type: "select", selection: { kind: "borealis", id } });
  },

  onPointerMove(ctx, p) {
    continueDrag(ctx, p);
  },

  onPointerUp(ctx, p) {
    finishDrag(ctx, p);
  },

  onKey(ctx, e) {
    const points = zoneDraft(ctx);
    if (points) {
      if (e.key === "Enter") {
        commitZone(ctx);
        return true;
      }
      if (e.key === "Backspace") {
        const next = points.slice(0, -1);
        ctx.dispatch({
          type: "draft",
          draft: next.length > 0 ? { kind: "container", points: next } : null,
        });
        return true;
      }
    }
    if (sequenceOf(ctx) && e.key.toLowerCase() === "r" && !e.altKey) return true;
    if (e.key.toLowerCase() !== "r" || e.altKey) return false;
    if (points) ctx.dispatch({ type: "draft", draft: null });
    cancelDrag(ctx);
    ctx.dispatch({
      type: "options",
      options: {
        ...ctx.state.options,
        borealis: { ...ctx.state.options.borealis, mode: drawing(ctx) ? "place" : "draw" },
      },
    });
    return true;
  },

  ghost(ctx) {
    const { hover, gesture } = ctx.state;
    if (!hover || gesture) return null;
    const at = ctx.snap(hover);
    const v = toView(ctx.level.view, at);

    if (drawing(ctx)) {
      const points = zoneDraft(ctx);
      if (!points) return group(dot("tip", v, { r: 1.8, color: ZONE }));
      const pts = points.map((pt) => toView(ctx.level.view, pt));
      const closable = closesRing(ctx, at);
      return group(
        polyline("line", pts, { dashed: false, color: ZONE }),
        polyline("rubber", [pts[pts.length - 1]!, v], { color: ZONE }),
        ...(pts.length >= 2 ? [polyline("close", [v, pts[0]!], { color: ZONE, width: 0.6 })] : []),
        ...pts.map((pt, i) =>
          dot(`v${i}`, pt, {
            r: i === 0 && closable ? 3.6 : 2,
            color: i === 0 && closable ? "#ffe27a" : ZONE,
          }),
        ),
        dot("tip", v, { r: 1.6, filled: false, color: ZONE }),
        createElement("title", { key: "title" }, "Enter to finish, click first point to close"),
      );
    }

    const sequence = sequenceOf(ctx);
    const pitch = sequence
      ? nextSequencePitch(ctx.level.borealis, sequence)
      : ctx.state.options.borealis.pitch;
    const note = pitch
      ? `${ctx.level.borealis.length + 1} · ${sequence ? pitch.replace(/[0-9]/g, "") : pitch}`
      : `${sequence?.length ?? 0} orbs`;
    return group(
      dot("ring", v, { r: 5, filled: false }),
      dot("core", v, { r: 1.4 }),
      label("n", { x: v.x, y: v.y - 8 }, note),
    );
  },

  cancel(ctx) {
    cancelDrag(ctx);
    // The outline in progress belongs to this tool alone: drop it on Esc and on a switch.
    if (zoneDraft(ctx)) ctx.dispatch({ type: "draft", draft: null });
  },
};

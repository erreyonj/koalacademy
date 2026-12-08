import { createElement } from "react";
import {
  distance,
  findStoryBody,
  findStorySegment,
  findStoryVertex,
  toView,
} from "../geometry";
import {
  CONTAINER_MIN_POINTS,
  addStoryZone,
  nextId,
  nextStoryKey,
  patchStoryZone,
  storyZoneByKey,
} from "../model";
import { cancelDrag, continueDrag, finishDrag, startDrag } from "./gestures";
import { dot, group, polyline } from "./svg";
import type { EditorTool, ToolCtx } from "./types";
import type { Pt } from "../types";

const STORY = "#c9b6ff";

/** The story-zone outline in progress, if this tool owns the draft. */
function zoneDraft(ctx: ToolCtx): Pt[] | null {
  const draft = ctx.state.draft;
  return draft && draft.kind === "zone" ? draft.points : null;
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
 * Next `zone-N` id that no story zone anywhere in the route uses. That id is
 * what `zoneEnter` is keyed by, so a fresh zone never shares one by accident.
 */
function freshZoneId(ctx: ToolCtx): string {
  const used = [...ctx.state.library, ctx.level].flatMap((level) =>
    (level.zones ?? []).map((zone) => ({ id: zone.id })),
  );
  return nextId("zone", used);
}

/** Finish the outline as a new story zone. One undo step. */
function commitZone(ctx: ToolCtx): void {
  const points = zoneDraft(ctx);
  if (!points || points.length < CONTAINER_MIN_POINTS) return;
  const key = nextStoryKey(ctx.level);
  const id = freshZoneId(ctx);
  ctx.dispatch({
    type: "edit",
    level: addStoryZone(ctx.level, {
      key,
      id,
      name: `Zone ${id.slice(id.lastIndexOf("-") + 1)}`,
      points,
    }),
  });
  ctx.dispatch({ type: "select", selection: { kind: "zone", id: key } });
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
    ctx.dispatch({ type: "draft", draft: { kind: "zone", points: [...points, at] } });
    return;
  }

  const vertex = findStoryVertex(ctx.level, p, ctx.tolerance);
  if (vertex) {
    startDrag(ctx, vertex, p);
    return;
  }
  const seg = findStorySegment(ctx.level, p, ctx.tolerance);
  if (seg && seg.kind === "story-segment") {
    const zone = storyZoneByKey(ctx.level, seg.id);
    if (!zone) return;
    const index = seg.index + 1;
    const next = [...zone.points];
    next.splice(index, 0, ctx.snap(seg.at));
    ctx.dispatch({
      type: "edit",
      live: true,
      level: patchStoryZone(ctx.level, seg.id, { points: next }),
    });
    ctx.dispatch({
      type: "select",
      selection: { kind: "zone", id: seg.id, vertex: index },
    });
    ctx.dispatch({
      type: "gesture",
      gesture: { kind: "story-vertex", id: seg.id, index },
    });
    return;
  }
  // Story zones never overlap each other, so a press inside one moves it.
  const body = findStoryBody(ctx.level, p);
  if (body) {
    startDrag(ctx, body, p);
    return;
  }
  ctx.dispatch({ type: "draft", draft: { kind: "zone", points: [at] } });
}

/**
 * Story zones. Click adds a corner; click the first corner or press Enter to
 * close it. With no outline in progress, drag a corner to move it, click an
 * edge to add a corner, or drag inside a zone to move the whole outline.
 * The id is the key into the route's `zoneEnter` table.
 */
export const zonesTool: EditorTool = {
  id: "zones",
  label: "Zones",
  hotkey: "z",
  cursor: "crosshair",

  onPointerDown(ctx, p) {
    if (!ctx.canEdit("zones")) return;
    drawPointerDown(ctx, p);
  },

  onPointerMove(ctx, p) {
    continueDrag(ctx, p);
  },

  onPointerUp(ctx, p) {
    finishDrag(ctx, p);
  },

  onKey(ctx, e) {
    const points = zoneDraft(ctx);
    if (!points) return false;
    if (e.key === "Enter") {
      commitZone(ctx);
      return true;
    }
    if (e.key === "Backspace") {
      const next = points.slice(0, -1);
      ctx.dispatch({
        type: "draft",
        draft: next.length > 0 ? { kind: "zone", points: next } : null,
      });
      return true;
    }
    return false;
  },

  ghost(ctx) {
    const { hover, gesture } = ctx.state;
    if (!hover || gesture) return null;
    const at = ctx.snap(hover);
    const v = toView(ctx.level.view, at);
    const points = zoneDraft(ctx);
    if (!points) return group(dot("tip", v, { r: 1.8, color: STORY }));
    const pts = points.map((pt) => toView(ctx.level.view, pt));
    const closable = closesRing(ctx, at);
    return group(
      polyline("line", pts, { dashed: false, color: STORY }),
      polyline("rubber", [pts[pts.length - 1]!, v], { color: STORY }),
      ...(pts.length >= 2 ? [polyline("close", [v, pts[0]!], { color: STORY, width: 0.6 })] : []),
      ...pts.map((pt, i) =>
        dot(`v${i}`, pt, {
          r: i === 0 && closable ? 3.6 : 2,
          color: i === 0 && closable ? "#ffe27a" : STORY,
        }),
      ),
      dot("tip", v, { r: 1.6, filled: false, color: STORY }),
      createElement("title", { key: "title" }, "Enter to finish, click first point to close"),
    );
  },

  cancel(ctx) {
    cancelDrag(ctx);
    if (zoneDraft(ctx)) ctx.dispatch({ type: "draft", draft: null });
  },
};

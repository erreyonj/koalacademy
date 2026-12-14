import { createElement } from "react";
import { WatcherMark } from "../../notehead/components/WatcherMark";
import { findWatcher, toView } from "../geometry";
import { addWatcher, nextId } from "../model";
import { cancelDrag, continueDrag, finishDrag, startDrag } from "./gestures";
import type { EditorTool } from "./types";

/**
 * Watcher stamp: click empty ground to place a sentry facing up, click an
 * existing one to drag it. Armed from the Enemies sidebar, not the Tools list.
 */
export const watcherTool: EditorTool = {
  id: "watcher",
  label: "Watcher",
  hotkey: "",
  cursor: "crosshair",

  onPointerDown(ctx, p) {
    if (!ctx.canEdit("enemies")) return;
    const hit = findWatcher(ctx.level, p, ctx.tolerance);
    if (hit) {
      startDrag(ctx, hit, p);
      return;
    }
    const at = ctx.snap(p);
    const id = nextId("watcher", ctx.level.watchers ?? []);
    ctx.dispatch({
      type: "edit",
      level: addWatcher(ctx.level, { id, x: at.x, y: at.y, facing: 0 }),
    });
    ctx.dispatch({ type: "select", selection: { kind: "watcher", id } });
  },

  onPointerMove(ctx, p) {
    continueDrag(ctx, p);
  },

  onPointerUp(ctx, p) {
    finishDrag(ctx, p);
  },

  ghost(ctx) {
    const { hover, gesture } = ctx.state;
    if (!hover || gesture) return null;
    const at = ctx.snap(hover);
    const v = toView(ctx.level.view, at);
    return createElement(WatcherMark, {
      key: "watcher-ghost",
      x: v.x,
      y: v.y,
      facing: 0,
      showCone: true,
      testId: "watcher-ghost",
    });
  },

  cancel(ctx) {
    cancelDrag(ctx);
  },
};

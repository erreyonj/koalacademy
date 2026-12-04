/**
 * Boot-time asset loading for games. Each file is downloaded in full, with
 * byte progress, into a blob the game then plays from. Anything that was
 * preloaded starts instantly; anything that was not (or failed) falls back to
 * its normal URL, so a missing preload never breaks a game.
 */

export type PreloadKind = "video" | "audio" | "file";

export interface PreloadItem {
  /** Stable id for the checklist row. */
  id: string;
  label: string;
  /** Checklist heading this file counts toward, e.g. "Sky video". */
  group: string;
  src: string;
  kind: PreloadKind;
}

export type PreloadState = "pending" | "loading" | "done" | "failed";

export interface PreloadStatus extends PreloadItem {
  state: PreloadState;
  loaded: number;
  /** Bytes expected. 0 until the response headers arrive. */
  total: number;
}

export interface PreloadSnapshot {
  items: readonly PreloadStatus[];
  /** 0–1 across every file, weighted by size. */
  fraction: number;
  /** Every file has finished, loaded or failed. */
  done: boolean;
}

export interface PreloadOptions {
  /** Give up on a file when no bytes arrive for this long. */
  stallMs?: number;
  /** Files downloading at once. */
  concurrency?: number;
}

const DEFAULT_STALL_MS = 15_000;
const DEFAULT_CONCURRENCY = 4;
/** Stand-in size for a file whose length the server has not reported yet. */
const GUESS_BYTES = 1_000_000;
/** How long a freshly loaded video gets to decode its first frame. */
const VIDEO_WARM_MS = 4_000;

interface Entry {
  src: string;
  state: PreloadState;
  loaded: number;
  total: number;
  url: string | null;
  promise: Promise<void> | null;
  listeners: Set<() => void>;
}

const entries = new Map<string, Entry>();

/** The preloaded copy of `src` when there is one, else `src` itself. */
export function resolveAsset(src: string): string {
  return entries.get(src)?.url ?? src;
}

function entryFor(src: string): Entry {
  let entry = entries.get(src);
  if (!entry) {
    entry = {
      src,
      state: "pending",
      loaded: 0,
      total: 0,
      url: null,
      promise: null,
      listeners: new Set(),
    };
    entries.set(src, entry);
  }
  return entry;
}

function notify(entry: Entry): void {
  for (const listener of entry.listeners) listener();
}

async function download(entry: Entry, stallMs: number): Promise<Blob> {
  const controller = new AbortController();
  let timer = 0;
  const arm = () => {
    window.clearTimeout(timer);
    timer = window.setTimeout(() => controller.abort(), stallMs);
  };
  arm();
  try {
    const res = await fetch(entry.src, { signal: controller.signal });
    if (!res.ok) throw new Error(`${res.status} ${entry.src}`);
    entry.total = Number(res.headers.get("content-length")) || 0;
    notify(entry);
    const type = res.headers.get("content-type") ?? "";
    if (!res.body) {
      const blob = await res.blob();
      entry.loaded = entry.total = blob.size;
      return blob;
    }
    const reader = res.body.getReader();
    const chunks: Uint8Array<ArrayBuffer>[] = [];
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      arm();
      chunks.push(value as Uint8Array<ArrayBuffer>);
      entry.loaded += value.byteLength;
      if (entry.loaded > entry.total) entry.total = entry.loaded;
      notify(entry);
    }
    return new Blob(chunks, { type });
  } finally {
    window.clearTimeout(timer);
  }
}

/** Let a video decode its first frame so it paints the moment it is shown. */
function warmVideo(url: string): Promise<void> {
  return new Promise((resolve) => {
    const video = document.createElement("video");
    let settled = false;
    const finish = () => {
      if (settled) return;
      settled = true;
      window.clearTimeout(timer);
      video.removeAttribute("src");
      video.load();
      resolve();
    };
    const timer = window.setTimeout(finish, VIDEO_WARM_MS);
    video.muted = true;
    video.preload = "auto";
    video.addEventListener("loadeddata", finish, { once: true });
    video.addEventListener("error", finish, { once: true });
    video.src = url;
    video.load();
  });
}

function load(item: PreloadItem, stallMs: number): Promise<void> {
  const entry = entryFor(item.src);
  if (entry.state === "done") return Promise.resolve();
  if (entry.promise) return entry.promise;
  entry.state = "loading";
  entry.promise = (async () => {
    try {
      const blob = await download(entry, stallMs);
      entry.url = URL.createObjectURL(blob);
      if (item.kind === "video") await warmVideo(entry.url);
      entry.state = "done";
    } catch {
      entry.state = "failed";
      entry.url = null;
      // A failed file may be retried on the next boot.
      entry.promise = null;
    }
    notify(entry);
  })();
  return entry.promise;
}

function snapshot(items: readonly PreloadItem[]): PreloadSnapshot {
  const statuses = items.map<PreloadStatus>((item) => {
    const entry = entryFor(item.src);
    return {
      ...item,
      state: entry.state,
      loaded: entry.loaded,
      total: entry.total,
    };
  });
  let have = 0;
  let want = 0;
  for (const status of statuses) {
    const total = Math.max(status.total, status.loaded, GUESS_BYTES);
    want += total;
    const finished = status.state === "done" || status.state === "failed";
    have += finished ? total : Math.min(status.loaded, total);
  }
  return {
    items: statuses,
    fraction: want === 0 ? 1 : Math.min(1, have / want),
    done: statuses.every((s) => s.state === "done" || s.state === "failed"),
  };
}

/**
 * Download every item, reporting progress as bytes arrive. Resolves when all
 * have loaded or failed. Safe to call twice (React strict mode): a file in
 * flight is shared, and a file already loaded is skipped.
 */
export function preloadAssets(
  items: readonly PreloadItem[],
  onUpdate: (snapshot: PreloadSnapshot) => void,
  options: PreloadOptions = {},
): Promise<PreloadSnapshot> {
  if (typeof window === "undefined") {
    return Promise.resolve(snapshot(items));
  }
  const stallMs = options.stallMs ?? DEFAULT_STALL_MS;
  const concurrency = Math.max(1, options.concurrency ?? DEFAULT_CONCURRENCY);
  const unique = items.filter(
    (item, index) => items.findIndex((o) => o.src === item.src) === index,
  );

  const emit = () => onUpdate(snapshot(unique));
  const watched = unique.map((item) => entryFor(item.src));
  for (const entry of watched) entry.listeners.add(emit);
  emit();

  // Callers list the big files (video, music) first so they start first.
  const queue = unique;
  let cursor = 0;
  const worker = async () => {
    while (cursor < queue.length) {
      const item = queue[cursor++]!;
      await load(item, stallMs);
    }
  };

  return Promise.all(
    Array.from({ length: Math.min(concurrency, queue.length) }, worker),
  ).then(() => {
    for (const entry of watched) entry.listeners.delete(emit);
    const final = snapshot(unique);
    onUpdate(final);
    return final;
  });
}

/** Test seam: forget everything that was preloaded. */
export function resetAssetPreload(): void {
  for (const entry of entries.values()) {
    if (entry.url) URL.revokeObjectURL(entry.url);
  }
  entries.clear();
}

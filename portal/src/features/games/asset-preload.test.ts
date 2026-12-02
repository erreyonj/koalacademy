import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  preloadAssets,
  resetAssetPreload,
  resolveAsset,
  type PreloadItem,
  type PreloadSnapshot,
} from "./asset-preload";

function streamOf(parts: number[]): ReadableStream<Uint8Array> {
  return new ReadableStream({
    start(controller) {
      for (const size of parts) controller.enqueue(new Uint8Array(size));
      controller.close();
    },
  });
}

function item(id: string, kind: PreloadItem["kind"] = "audio"): PreloadItem {
  return { id, label: id, group: "Sound effects", src: `/a/${id}.wav`, kind };
}

describe("asset preload", () => {
  let objectUrls = 0;

  beforeEach(() => {
    objectUrls = 0;
    // The preloader only needs timers from `window`; node has no DOM.
    vi.stubGlobal("window", globalThis);
    vi.spyOn(URL, "createObjectURL").mockImplementation(
      () => `blob:test/${++objectUrls}`,
    );
    vi.spyOn(URL, "revokeObjectURL").mockImplementation(() => {});
  });

  afterEach(() => {
    resetAssetPreload();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it("downloads every file, reports rising progress, and hands out local copies", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async (src: string) => {
        const sizes = src.includes("big") ? [400, 400, 400] : [100];
        const total = sizes.reduce((a, b) => a + b, 0);
        return new Response(streamOf(sizes), {
          headers: { "content-length": String(total), "content-type": "audio/wav" },
        });
      }),
    );
    const seen: number[] = [];
    const final = await preloadAssets(
      [item("big"), item("small")],
      (snap) => seen.push(snap.fraction),
    );
    expect(final.done).toBe(true);
    expect(final.fraction).toBe(1);
    expect(final.items.every((i) => i.state === "done")).toBe(true);
    for (let i = 1; i < seen.length; i++) {
      expect(seen[i]!).toBeGreaterThanOrEqual(seen[i - 1]! - 1e-9);
    }
    expect(seen[0]).toBeLessThan(1);
    expect(resolveAsset("/a/big.wav")).toMatch(/^blob:/);
    expect(resolveAsset("/a/small.wav")).toMatch(/^blob:/);
    expect(resolveAsset("/a/never-loaded.wav")).toBe("/a/never-loaded.wav");
  });

  it("marks a failed file, still finishes, and falls back to the original URL", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async (src: string) =>
        src.includes("bad")
          ? new Response("nope", { status: 404 })
          : new Response(streamOf([50]), { headers: { "content-length": "50" } }),
      ),
    );
    let last: PreloadSnapshot | null = null;
    const final = await preloadAssets([item("bad"), item("good")], (s) => {
      last = s;
    });
    expect(final.done).toBe(true);
    expect(final.items.find((i) => i.id === "bad")?.state).toBe("failed");
    expect(final.items.find((i) => i.id === "good")?.state).toBe("done");
    expect(last!.fraction).toBe(1);
    expect(resolveAsset("/a/bad.wav")).toBe("/a/bad.wav");
  });

  it("shares a file already in flight and skips one already loaded", async () => {
    const fetchMock = vi.fn(
      async () =>
        new Response(streamOf([10]), { headers: { "content-length": "10" } }),
    );
    vi.stubGlobal("fetch", fetchMock);
    const items = [item("one")];
    await Promise.all([
      preloadAssets(items, () => {}),
      preloadAssets(items, () => {}),
    ]);
    await preloadAssets(items, () => {});
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("gives up on a file that stops sending bytes", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(
        (_src: string, init?: RequestInit) =>
          new Promise<Response>((_, reject) => {
            init?.signal?.addEventListener("abort", () =>
              reject(new DOMException("aborted", "AbortError")),
            );
          }),
      ),
    );
    const final = await preloadAssets([item("stuck")], () => {}, { stallMs: 20 });
    expect(final.items[0]!.state).toBe("failed");
    expect(final.done).toBe(true);
  });
});

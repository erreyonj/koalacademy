"use client";

import Link from "next/link";
import { button } from "./fields";

/** Pinned under the right sidebar. The workshop leaves for Notehead; the full editor waits. */
export function EditorExit({ live }: { live: boolean }) {
  const className = `${button} w-full`;
  if (live) {
    return (
      <div className="shrink-0 border-t border-zinc-800 p-3">
        <Link href="/tools/games/notehead/" className={className} data-testid="workshop-exit">
          Exit
        </Link>
      </div>
    );
  }
  return (
    <div className="shrink-0 border-t border-zinc-800 p-3">
      <button type="button" className={className} disabled data-testid="editor-exit">
        Exit
      </button>
      <p className="mt-1 text-[10px] leading-snug text-zinc-500">Pending full editor release.</p>
    </div>
  );
}

"use client";

import { useRouter } from "next/navigation";
import { button } from "./fields";

/** Pinned under the right sidebar. The workshop leaves for Notehead; the full editor waits. */
export function EditorExit({ live, onLeave }: { live: boolean; onLeave?: () => void }) {
  const router = useRouter();
  const className = `${button} w-full`;
  if (live) {
    return (
      <div className="shrink-0 border-t border-zinc-800 p-3">
        <button
          type="button"
          className={className}
          data-testid="workshop-exit"
          onClick={() => {
            onLeave?.();
            router.push("/tools/games/notehead/");
          }}
        >
          Exit
        </button>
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

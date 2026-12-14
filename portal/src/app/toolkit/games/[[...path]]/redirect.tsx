"use client";

import { Suspense, useEffect } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";

function GamesRedirect() {
  const router = useRouter();
  const pathname = usePathname();
  const search = useSearchParams();

  useEffect(() => {
    const next = pathname.replace(/^\/toolkit\/games\/?/, "/tools/games/");
    const href = next.endsWith("/") ? next : `${next}/`;
    const qs = search.toString();
    router.replace(qs ? `${href}?${qs}` : href);
  }, [pathname, router, search]);

  return null;
}

/** Old games URLs. The pages live under /tools/games/. */
export function LegacyGamesRedirect() {
  return (
    <Suspense fallback={null}>
      <GamesRedirect />
    </Suspense>
  );
}

"use client";

import { Suspense, useEffect } from "react";
import { useRouter, useSearchParams } from "next/navigation";

function GlossaryRedirect() {
  const router = useRouter();
  const search = useSearchParams();

  useEffect(() => {
    const qs = search.toString();
    router.replace(qs ? `/tools/glossary/?${qs}` : "/tools/glossary/");
  }, [router, search]);

  return null;
}

/** Old glossary URL. The page lives at /tools/glossary/. */
export default function LegacyGlossaryPage() {
  return (
    <Suspense fallback={null}>
      <GlossaryRedirect />
    </Suspense>
  );
}

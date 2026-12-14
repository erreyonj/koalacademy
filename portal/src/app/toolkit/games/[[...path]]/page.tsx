import { LegacyGamesRedirect } from "./redirect";

export const dynamicParams = false;

/** Every former /toolkit/games path, so the static export still has a page to redirect. */
export function generateStaticParams() {
  return [
    { path: [] },
    { path: ["notehead"] },
    { path: ["notehead", "levels"] },
    { path: ["koalastronomer"] },
    { path: ["staff-decode"] },
    { path: ["salad-bowl"] },
  ];
}

export default function LegacyGamesPage() {
  return <LegacyGamesRedirect />;
}

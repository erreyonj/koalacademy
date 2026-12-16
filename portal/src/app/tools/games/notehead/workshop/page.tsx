import type { Metadata } from "next";
import { WorkshopApp } from "@/features/levels/components/WorkshopApp";

export const metadata: Metadata = {
  title: "Notehead level workshop",
  robots: { index: false, follow: false },
};

/** Student level workshop. Included in the static export. */
export default function NoteheadWorkshopPage() {
  return <WorkshopApp />;
}

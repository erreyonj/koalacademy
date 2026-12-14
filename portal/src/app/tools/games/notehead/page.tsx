import type { Metadata } from "next";
import { NoteheadGame } from "@/features/notehead/components/NoteheadGame";

export const metadata: Metadata = {
  title: "Notehead",
  description:
    "Calibrate a notehead ship by slingshotting it to a goal pitch at the apex of its flight.",
};

export default function NoteheadPage() {
  return <NoteheadGame />;
}

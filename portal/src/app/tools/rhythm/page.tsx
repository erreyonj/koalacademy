import type { Metadata } from "next";
import Link from "next/link";
import { GlassScreen } from "@/components/GlassScreen";
import { LedText } from "@/components/LedText";
import { RhythmSandbox } from "@/components/notation/RhythmSandbox";

export const metadata: Metadata = {
  title: "Rhythm sandbox",
  description:
    "Pick a time signature and bar count, then generate a random 1–4 bar rhythm for drills and worksheets.",
};

export default function RhythmToolPage() {
  return (
    <div className="notation-page">
      <GlassScreen>
          <LedText as="p" className="eyebrow" text="Skills · Rhythm" />
          <LedText as="h1" className="page-title" text="Rhythm sandbox" />
          <LedText
            as="p"
            className="page-lede"
            text="Choose a meter and how many bars, then generate. Each beat rolls a quarter, two eighths, or a rest — the same cells NOTATE and BMT.4 drill on paper."
          />
      </GlassScreen>

      <div className="section">
        <div className="wrap">
          <RhythmSandbox />
          <p>
            <Link className="back-link" href="/toolkit/">
              ← Toolkit
            </Link>
          </p>
        </div>
      </div>
    </div>
  );
}

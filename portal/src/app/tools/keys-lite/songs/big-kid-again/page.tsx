import type { Metadata } from "next";
import Link from "next/link";
import { GlassScreen } from "@/components/GlassScreen";
import { LedText } from "@/components/LedText";
import { SongPlayer } from "@/components/keys-lite/SongPlayer";
import {
  BIG_KID_AGAIN,
  BIG_KID_AGAIN_LV2,
} from "@/components/keys-lite/songs/big-kid-again";

export const metadata: Metadata = {
  title: "Big Kid Again",
  description:
    "Big Kid Again chords in C. Left hand plays the bottom note; right hand holds the notes above.",
};

export default function BigKidAgainSongPage() {
  return (
    <div className="scale-hand-page">
      <GlassScreen>
        <LedText as="p" className="eyebrow" text="Toolkit · Keys.lite · Songs" />
        <LedText as="h1" className="page-title" text="Big Kid Again" />
        <LedText
          as="p"
          className="page-lede"
          text="Chord loop in C at 76. Left hand plays the bottom note — thumb on every bass note, finger 2 on the low F. Right hand holds the notes above. Follow the scrolling staff, then match both hands on the piano below."
        />
      </GlassScreen>

      <div className="section">
        <div className="wrap">
          <SongPlayer score={BIG_KID_AGAIN} advanced={BIG_KID_AGAIN_LV2} />
          <p>
            <Link className="back-link" href="/tools/keys-lite/songs/">
              ← Songs
            </Link>
          </p>
        </div>
      </div>
    </div>
  );
}

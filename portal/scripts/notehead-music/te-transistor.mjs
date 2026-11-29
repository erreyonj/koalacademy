/**
 * Generate the Notehead soundtrack piece "te-transistor" via the Music API.
 *
 *   node --env-file=../.env scripts/notehead-music/te-transistor.mjs
 *
 * The free-tier API key returns 402 (paid_plan_required). The shipped take
 * was generated in Creative Studio instead; see te-transistor.plan.json.
 * The key is read from ELEVENLABS_API_KEY and is never logged.
 */
import { ElevenLabsClient } from "@elevenlabs/elevenlabs-js";
import { spawnSync } from "node:child_process";
import { mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const RAW_DIR = path.join(HERE, "raw");
const OUT_WAV = path.resolve(
  HERE,
  "../../src/features/notehead/assets/archive/music/notehead-te-transistor.wav",
);
const PLAN_PATH = path.join(HERE, "te-transistor.plan.json");
const RAW_MP3 = path.join(RAW_DIR, "te-transistor.mp3");

const PROMPT = [
  'Instrumental soundtrack titled "te-transistor" for a quiet sci-fi game in D major.',
  "Almost sanitary: sparse atmospheric synths, dry mix, very low reverb, no wash, no hall.",
  "Leads are analog-digital hybrid synths with a gliding R&B portamento attack, still technical and precise.",
  "Pads make miniature swells then cut sharply to extended low hums, like an electron gaining speed then making a sharp turn on a transistor.",
  "No drums, no percussion, no vocals, no choir, no lyrics, no distortion, no alarm.",
  "Slow, therapeutic, clinical, spacious through silence rather than reverb.",
].join(" ");

const COMPOSITION_PLAN = {
  chunks: [
    {
      text: "[Intro]\ninstrumental only. Single dry synth tone glides in, almost sanitary, very little reverb. Empty space between notes.",
      durationMs: 24000,
      positiveStyles: [
        "sparse electronic",
        "dry mix",
        "low reverb",
        "analog synth",
        "R&B portamento",
        "technical ambient",
        "D major",
        "instrumental",
      ],
      negativeStyles: [
        "vocals",
        "lyrics",
        "choir",
        "drums",
        "lush reverb",
        "distortion",
        "orchestral",
        "pop",
      ],
      contextAdherence: "high",
    },
    {
      text: "[Swell-cut]\ninstrumental. A miniature pad swell rises then cuts to an extended low transistor hum. Electron gaining speed, then a sharp turn.",
      durationMs: 28000,
      positiveStyles: [
        "pad swell",
        "abrupt cut",
        "low hum",
        "dry synth",
        "circuit",
      ],
      negativeStyles: ["big reverb", "drums", "vocals"],
      contextAdherence: "high",
    },
    {
      text: "[Glide]\ninstrumental. Technical synth melody with gliding R&B attack, sanitary and precise, D major, still sparse.",
      durationMs: 36000,
      positiveStyles: ["portamento lead", "R&B glide", "technical", "sparse"],
      negativeStyles: ["busy", "vocals", "drums"],
      contextAdherence: "high",
    },
    {
      text: "[Transistor]\ninstrumental. Repeat the electron-gaining-speed swell, then a sharper turn into a long low hum. Dry, clinical, almost no tail.",
      durationMs: 32000,
      positiveStyles: ["transistor", "low hum", "sharp turn", "dry"],
      negativeStyles: ["cinematic swell", "vocals"],
      contextAdherence: "high",
    },
    {
      text: "[Return]\ninstrumental. Sparse gliding fragments over the hum bed. Silence as space. Fade on a dry low D hum, no reverb wash.",
      durationMs: 30000,
      positiveStyles: ["sparse", "fade", "low D", "dry"],
      negativeStyles: ["big ending", "choir", "drums"],
      contextAdherence: "high",
    },
  ],
};

async function toBuffer(stream) {
  const chunks = [];
  for await (const chunk of stream) chunks.push(Buffer.from(chunk));
  return Buffer.concat(chunks);
}

async function main() {
  if (!process.env.ELEVENLABS_API_KEY) {
    throw new Error("ELEVENLABS_API_KEY missing. Run with --env-file=../.env");
  }
  mkdirSync(RAW_DIR, { recursive: true });
  writeFileSync(PLAN_PATH, `${JSON.stringify({ prompt: PROMPT, compositionPlan: COMPOSITION_PLAN }, null, 2)}\n`);

  const client = new ElevenLabsClient();
  process.stdout.write("compose te-transistor (150s, music_v2, instrumental plan) ... ");
  const audio = await client.music.compose({
    compositionPlan: COMPOSITION_PLAN,
    modelId: "music_v2",
    outputFormat: "mp3_48000_192",
  });
  writeFileSync(RAW_MP3, await toBuffer(audio));
  console.log("ok");

  const ffmpeg = spawnSync(
    "ffmpeg",
    [
      "-y",
      "-i",
      RAW_MP3,
      "-ac",
      "2",
      "-ar",
      "48000",
      "-c:a",
      "pcm_s24le",
      OUT_WAV,
    ],
    { encoding: "utf8" },
  );
  if (ffmpeg.status !== 0) {
    throw new Error(ffmpeg.stderr || "ffmpeg failed");
  }
  console.log(`wrote ${OUT_WAV}`);
}

main().catch((error) => {
  const status = error?.statusCode ?? error?.status;
  console.error(status ? `API ${status}` : error.message || error);
  process.exit(1);
});

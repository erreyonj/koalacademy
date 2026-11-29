/**
 * Generate Notehead SFX takes with ElevenLabs text-to-sound-effects.
 *
 *   node --env-file=../.env scripts/notehead-sfx/generate.mjs --category menu
 *   node --env-file=../.env scripts/notehead-sfx/generate.mjs --only hull-hit --force
 *   node --env-file=../.env scripts/notehead-sfx/generate.mjs --credits
 *
 * The key is read from ELEVENLABS_API_KEY by the SDK and is never logged.
 * Raw mp3 takes go to scripts/notehead-sfx/raw (gitignored). Existing takes
 * are skipped unless --force is passed.
 */
import { ElevenLabsClient } from "@elevenlabs/elevenlabs-js";
import { existsSync, mkdirSync, writeFileSync } from "node:fs";
import {
  RAW_DIR,
  loadManifest,
  parseArgs,
  rawPath,
  selectCues,
} from "./lib.mjs";

async function toBuffer(stream) {
  const chunks = [];
  for await (const chunk of stream) chunks.push(Buffer.from(chunk));
  return Buffer.concat(chunks);
}

async function printCredits(client) {
  try {
    const sub = await client.user.subscription.get();
    const used = sub.characterCount;
    const limit = sub.characterLimit;
    console.log(
      `credits: ${used} used of ${limit} (${limit - used} remaining), tier ${sub.tier}`,
    );
  } catch (error) {
    console.log(
      `credits: unavailable (${error?.statusCode ?? "error"}); key may lack user_read`,
    );
  }
}

async function main() {
  if (!process.env.ELEVENLABS_API_KEY) {
    throw new Error("ELEVENLABS_API_KEY missing. Run with --env-file=../.env");
  }
  const args = parseArgs(process.argv.slice(2));
  const client = new ElevenLabsClient();
  if (args.credits) {
    await printCredits(client);
    return;
  }

  const manifest = loadManifest();
  const cues = selectCues(manifest, args);
  mkdirSync(RAW_DIR, { recursive: true });

  let made = 0;
  let skipped = 0;
  for (const cue of cues) {
    const text = `${manifest.stylePrefix} ${cue.prompt}`;
    for (let take = 1; take <= cue.takes; take += 1) {
      const file = rawPath(cue.id, take);
      if (existsSync(file) && !args.force) {
        skipped += 1;
        continue;
      }
      process.stdout.write(`gen ${cue.id}-v${take} (${cue.duration}s) ... `);
      try {
        const audio = await client.textToSoundEffects.convert({
          text,
          durationSeconds: cue.duration,
          promptInfluence: cue.promptInfluence,
          loop: cue.loop,
          outputFormat: "mp3_44100_128",
        });
        writeFileSync(file, await toBuffer(audio));
        made += 1;
        console.log("ok");
      } catch (error) {
        console.log(`FAILED ${error?.statusCode ?? ""} ${error?.message ?? ""}`);
        if (error?.statusCode === 401 || error?.statusCode === 429) {
          throw error;
        }
      }
    }
  }
  console.log(`done: ${made} generated, ${skipped} skipped`);
}

main().catch((error) => {
  console.error(error?.message ?? error);
  process.exit(1);
});

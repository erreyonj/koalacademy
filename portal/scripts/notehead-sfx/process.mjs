/**
 * Post-process raw ElevenLabs takes into game-ready WAVs.
 *
 *   node scripts/notehead-sfx/process.mjs --category menu
 *   node scripts/notehead-sfx/process.mjs            (everything with a raw take)
 *
 * Per take: strip leading silence (non-loops), trim micro ticks, short fade
 * in/out, peak-normalize to the cue's peakDb, then 16-bit 44.1 kHz WAV.
 * Loops get a head/tail crossfade so the seam is continuous. Measured
 * loudness lands in assets/audio/sfx/generated/report.json for the cue sheet.
 */
import { spawnSync } from "node:child_process";
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import os from "node:os";
import path from "node:path";
import {
  REPORT_PATH,
  loadManifest,
  outPath,
  parseArgs,
  rawPath,
  selectCues,
} from "./lib.mjs";

function ffmpeg(args) {
  const res = spawnSync("ffmpeg", ["-hide_banner", "-nostats", "-y", ...args], {
    encoding: "utf8",
  });
  if (res.status !== 0) {
    throw new Error(`ffmpeg failed: ${res.stderr.split("\n").slice(-6).join("\n")}`);
  }
  return res.stderr;
}

function duration(file) {
  const res = spawnSync(
    "ffprobe",
    ["-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", file],
    { encoding: "utf8" },
  );
  return Number(res.stdout.trim());
}

function maxVolume(file) {
  const log = ffmpeg(["-i", file, "-af", "volumedetect", "-f", "null", "-"]);
  const match = /max_volume:\s*(-?[\d.]+) dB/.exec(log);
  return match ? Number(match[1]) : 0;
}

function loudness(file) {
  const log = ffmpeg([
    "-i",
    file,
    "-af",
    "ebur128=peak=true",
    "-f",
    "null",
    "-",
  ]);
  const summary = log.slice(log.lastIndexOf("Summary:"));
  const lufs = /I:\s+(-?[\d.]+) LUFS/.exec(summary);
  const peak = /Peak:\s+(-?[\d.]+) dBFS/.exec(summary);
  return {
    lufs: lufs ? Number(lufs[1]) : -70,
    peakDb: peak ? Number(peak[1]) : 0,
  };
}

function suggestedGain(measured, target) {
  // Short clips fall under the 400 ms gate (-70 LUFS); use peak instead.
  const gainDb =
    measured.lufs > -60
      ? target - measured.lufs
      : target + 6 - measured.peakDb;
  return Math.min(1, Math.max(0.05, 10 ** (gainDb / 20)));
}

function processTake(cue, take, manifest, tmp) {
  const raw = rawPath(cue.id, take);
  const stageA = path.join(tmp, "a.wav");
  const stageB = path.join(tmp, "b.wav");
  const out = outPath(cue, take);
  mkdirSync(path.dirname(out), { recursive: true });

  // 1. Strip leading silence (not for loops) and trim micro ticks.
  const filters = [];
  if (!cue.loop) {
    filters.push(
      `silenceremove=start_periods=1:start_threshold=${cue.silenceFloorDb}dB:start_silence=0.004`,
    );
  }
  filters.push("asetpts=PTS-STARTPTS");
  if (cue.trimMs) filters.push(`atrim=end=${cue.trimMs / 1000}`, "asetpts=PTS-STARTPTS");
  ffmpeg(["-i", raw, "-af", filters.join(","), "-ar", "44100", stageA]);

  const total = duration(stageA);
  let working = stageA;

  if (cue.loop) {
    // 2a. Seamless loop: crossfade the tail into the head.
    const x = Math.min(manifest.defaults.loopCrossfadeSec, total / 3);
    ffmpeg([
      "-i",
      stageA,
      "-filter_complex",
      [
        `[0:a]atrim=0:${x},asetpts=PTS-STARTPTS[h]`,
        `[0:a]atrim=${total - x}:${total},asetpts=PTS-STARTPTS[t]`,
        `[0:a]atrim=${x}:${total - x},asetpts=PTS-STARTPTS[m]`,
        `[t][h]acrossfade=d=${x}:c1=tri:c2=tri[xf]`,
        "[xf][m]concat=n=2:v=0:a=1[out]",
      ].join(";"),
      "-map",
      "[out]",
      stageB,
    ]);
    working = stageB;
  } else {
    // 2b. Tiny fade-in against clicks, fade-out on the tail.
    const fade = Math.min(cue.fadeMs / 1000, total / 2);
    ffmpeg([
      "-i",
      stageA,
      "-af",
      `afade=t=in:d=0.002,afade=t=out:st=${Math.max(0, total - fade)}:d=${fade}`,
      stageB,
    ]);
    working = stageB;
  }

  // 3. Peak normalize and write the final WAV.
  const gain = cue.peakDb - maxVolume(working);
  ffmpeg([
    "-i",
    working,
    "-af",
    `volume=${gain.toFixed(2)}dB`,
    "-ar",
    "44100",
    "-c:a",
    "pcm_s16le",
    out,
  ]);

  const measured = loudness(out);
  return {
    id: cue.id,
    take,
    category: cue.category,
    file: path.relative(path.dirname(REPORT_PATH), out),
    seconds: Number(duration(out).toFixed(3)),
    loop: cue.loop,
    lufs: measured.lufs,
    peakDb: measured.peakDb,
    suggestedGain: Number(
      suggestedGain(measured, manifest.calibration.targetEffectiveLufs).toFixed(2),
    ),
  };
}

function main() {
  const args = parseArgs(process.argv.slice(2));
  const manifest = loadManifest();
  const cues = selectCues(manifest, args);
  const report = existsSync(REPORT_PATH)
    ? JSON.parse(readFileSync(REPORT_PATH, "utf8"))
    : { clips: [] };
  const tmp = mkdtempSync(path.join(os.tmpdir(), "nh-sfx-"));

  let done = 0;
  try {
    for (const cue of cues) {
      for (let take = 1; take <= cue.takes; take += 1) {
        if (!existsSync(rawPath(cue.id, take))) continue;
        const row = processTake(cue, take, manifest, tmp);
        report.clips = report.clips.filter(
          (clip) => !(clip.id === row.id && clip.take === row.take),
        );
        report.clips.push(row);
        done += 1;
        console.log(
          `${row.id}-v${take}: ${row.seconds}s  ${row.lufs} LUFS  peak ${row.peakDb} dB  gain~${row.suggestedGain}`,
        );
      }
    }
  } finally {
    rmSync(tmp, { recursive: true, force: true });
  }
  report.clips.sort((a, b) => a.id.localeCompare(b.id) || a.take - b.take);
  mkdirSync(path.dirname(REPORT_PATH), { recursive: true });
  writeFileSync(REPORT_PATH, `${JSON.stringify(report, null, 2)}\n`);
  console.log(`processed ${done} takes`);
}

main();

/**
 * Spot-check processed WAV takes (no dependencies).
 *
 *   node scripts/notehead-sfx/verify.mjs
 *
 * Per take: lead silence (ms to first sample above -40 dBFS), trim length vs
 * the manifest, loop seam (jump between last and first sample relative to the
 * typical sample-to-sample step), and a pitch-center check (share of spectral
 * energy on D major scale pitch classes, plus the dominant pitch class).
 * Results are merged into assets/audio/sfx/generated/report.json.
 */
import { readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { OUT_DIR, REPORT_PATH, loadManifest } from "./lib.mjs";

const PITCH_NAMES = ["C", "C#", "D", "D#", "E", "F", "F#", "G", "G#", "A", "A#", "B"];
const D_MAJOR = new Set([1, 2, 4, 6, 7, 9, 11]);
const FRAME = 8192;

function readWav(file) {
  const buf = readFileSync(file);
  let channels = 1;
  let rate = 44100;
  let bits = 16;
  let pos = 12;
  let data = null;
  while (pos + 8 <= buf.length) {
    const id = buf.toString("ascii", pos, pos + 4);
    const size = buf.readUInt32LE(pos + 4);
    if (id === "fmt ") {
      channels = buf.readUInt16LE(pos + 10);
      rate = buf.readUInt32LE(pos + 12);
      bits = buf.readUInt16LE(pos + 22);
    } else if (id === "data") {
      data = buf.subarray(pos + 8, pos + 8 + size);
      break;
    }
    pos += 8 + size + (size % 2);
  }
  if (!data || bits !== 16) throw new Error(`unsupported wav: ${file}`);
  const frames = Math.floor(data.length / (2 * channels));
  const mono = new Float64Array(frames);
  for (let i = 0; i < frames; i += 1) {
    let sum = 0;
    for (let c = 0; c < channels; c += 1) {
      sum += data.readInt16LE((i * channels + c) * 2) / 32768;
    }
    mono[i] = sum / channels;
  }
  return { mono, rate };
}

function fft(re, im) {
  const n = re.length;
  for (let i = 1, j = 0; i < n; i += 1) {
    let bit = n >> 1;
    for (; j & bit; bit >>= 1) j ^= bit;
    j ^= bit;
    if (i < j) {
      [re[i], re[j]] = [re[j], re[i]];
      [im[i], im[j]] = [im[j], im[i]];
    }
  }
  for (let len = 2; len <= n; len <<= 1) {
    const ang = (-2 * Math.PI) / len;
    const wr = Math.cos(ang);
    const wi = Math.sin(ang);
    for (let i = 0; i < n; i += len) {
      let cr = 1;
      let ci = 0;
      for (let k = 0; k < len / 2; k += 1) {
        const a = i + k;
        const b = a + len / 2;
        const tr = re[b] * cr - im[b] * ci;
        const ti = re[b] * ci + im[b] * cr;
        re[b] = re[a] - tr;
        im[b] = im[a] - ti;
        re[a] += tr;
        im[a] += ti;
        const nr = cr * wr - ci * wi;
        ci = cr * wi + ci * wr;
        cr = nr;
      }
    }
  }
}

function pitchCenter(mono, rate) {
  const chroma = new Float64Array(12);
  const hop = FRAME / 2;
  const window = new Float64Array(FRAME);
  for (let i = 0; i < FRAME; i += 1) {
    window[i] = 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / (FRAME - 1));
  }
  const starts = [];
  for (let s = 0; s + 1 < mono.length + hop; s += hop) starts.push(s);
  for (const start of starts) {
    const re = new Float64Array(FRAME);
    const im = new Float64Array(FRAME);
    for (let i = 0; i < FRAME; i += 1) re[i] = (mono[start + i] ?? 0) * window[i];
    fft(re, im);
    for (let bin = 1; bin < FRAME / 2; bin += 1) {
      const hz = (bin * rate) / FRAME;
      if (hz < 90 || hz > 3000) continue;
      const midi = 69 + 12 * Math.log2(hz / 440);
      const pc = ((Math.round(midi) % 12) + 12) % 12;
      chroma[pc] += re[bin] * re[bin] + im[bin] * im[bin];
    }
  }
  const total = chroma.reduce((a, b) => a + b, 0) || 1;
  let inScale = 0;
  let top = 0;
  chroma.forEach((value, pc) => {
    if (D_MAJOR.has(pc)) inScale += value;
    if (value > chroma[top]) top = pc;
  });
  return { scaleFit: inScale / total, topPitch: PITCH_NAMES[top] };
}

function check(clip, cue) {
  const file = path.join(OUT_DIR, clip.file);
  const { mono, rate } = readWav(file);
  const threshold = 10 ** (-40 / 20);
  let lead = mono.findIndex((v) => Math.abs(v) > threshold);
  if (lead < 0) lead = mono.length;
  const leadMs = (lead / rate) * 1000;

  let seamRatio = null;
  if (clip.loop) {
    let step = 0;
    for (let i = 1; i < mono.length; i += 1) step += Math.abs(mono[i] - mono[i - 1]);
    step /= mono.length - 1;
    const jump = Math.abs(mono[0] - mono[mono.length - 1]);
    seamRatio = step > 0 ? jump / step : 0;
  }

  const { scaleFit, topPitch } = pitchCenter(mono, rate);
  const issues = [];
  if (!clip.loop && leadMs > 15) issues.push(`lead ${leadMs.toFixed(0)}ms`);
  if (seamRatio !== null && seamRatio > 4) issues.push(`seam ${seamRatio.toFixed(1)}x`);
  if (cue.trimMs && Math.abs(clip.seconds * 1000 - cue.trimMs) > 6) {
    issues.push(`trim ${Math.round(clip.seconds * 1000)}ms vs ${cue.trimMs}`);
  }
  return {
    leadMs: Number(leadMs.toFixed(1)),
    seamRatio: seamRatio === null ? null : Number(seamRatio.toFixed(2)),
    scaleFit: Number(scaleFit.toFixed(2)),
    topPitch,
    issues,
  };
}

const manifest = loadManifest();
const cues = new Map(manifest.cues.map((cue) => [cue.id, cue]));
const report = JSON.parse(readFileSync(REPORT_PATH, "utf8"));
let flagged = 0;
for (const clip of report.clips) {
  const result = check(clip, cues.get(clip.id));
  Object.assign(clip, { check: result });
  const note = result.issues.length ? `  !! ${result.issues.join(", ")}` : "";
  if (result.issues.length) flagged += 1;
  console.log(
    `${clip.id}-v${clip.take}: lead ${result.leadMs}ms  fit ${result.scaleFit}  top ${result.topPitch}` +
      (result.seamRatio !== null ? `  seam ${result.seamRatio}x` : "") +
      note,
  );
}
writeFileSync(REPORT_PATH, `${JSON.stringify(report, null, 2)}\n`);
console.log(`checked ${report.clips.length} takes, ${flagged} flagged`);

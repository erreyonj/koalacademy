import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

export const HERE = path.dirname(fileURLToPath(import.meta.url));
export const RAW_DIR = path.join(HERE, "raw");
export const OUT_DIR = path.resolve(
  HERE,
  "../../src/features/notehead/assets/audio/sfx/generated",
);
export const REPORT_PATH = path.join(OUT_DIR, "report.json");

export function loadManifest() {
  const manifest = JSON.parse(
    readFileSync(path.join(HERE, "manifest.json"), "utf8"),
  );
  const cues = manifest.cues.map((cue) => ({
    ...manifest.defaults,
    ...cue,
    loop: Boolean(cue.loop),
  }));
  return { ...manifest, cues };
}

/** --category a,b  --only id1,id2  --force  --credits */
export function parseArgs(argv) {
  const args = { category: null, only: null, force: false, credits: false };
  for (let i = 0; i < argv.length; i += 1) {
    const flag = argv[i];
    if (flag === "--force") args.force = true;
    else if (flag === "--credits") args.credits = true;
    else if (flag === "--category") args.category = argv[++i].split(",");
    else if (flag === "--only") args.only = argv[++i].split(",");
  }
  return args;
}

export function selectCues(manifest, args) {
  return manifest.cues.filter((cue) => {
    if (args.category && !args.category.includes(cue.category)) return false;
    if (args.only && !args.only.includes(cue.id)) return false;
    return true;
  });
}

export function rawPath(id, take) {
  return path.join(RAW_DIR, `${id}-v${take}.mp3`);
}

export function outPath(cue, take) {
  return path.join(OUT_DIR, cue.category, `${cue.id}-v${take}.wav`);
}

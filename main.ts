// Token Radar v2 — entry point.
//
// Reads one DefiLlama protocol snapshot, builds the ranked board and
// the radar payload with ./lib/model.ts, and writes the entry outputs:
//
//   board.json    the 198 ranked pre-token protocols with verdicts
//   data.js       window.RADAR = {...} for the dashboard
//   dashboard/    the dashboard files, copied through unchanged
//   screenshots/  the dashboard screenshots, copied through unchanged
//   dossier.json  the scorer dossier built from dashboard + screenshots
//
// Usage:
//   MAKEFUN_OUTPUT_DIR=out node main.ts --input path/to/snapshot.json
//
// The input defaults to /input/snapshot.json and the output directory
// defaults to /output, matching the harness layout.

import {
  cpSync,
  existsSync,
  mkdirSync,
  readFileSync,
  writeFileSync,
} from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { buildAll } from "./lib/model.ts";
import { buildDossier } from "./vendor/makefun-board.ts";

// Pick up a `--flag value` or `--flag=value` argument, or fall back.
function flagValue(flag: string, fallback: string): string {
  const args = process.argv.slice(2);
  for (let i = 0; i < args.length; i++) {
    if (args[i] === flag && i + 1 < args.length) return args[i + 1];
    if (args[i].startsWith(flag + "=")) return args[i].slice(flag.length + 1);
  }
  return fallback;
}

const inputPath = flagValue("--input", "/input/snapshot.json");
const outDir = process.env.MAKEFUN_OUTPUT_DIR ?? "/output";
const here = dirname(fileURLToPath(import.meta.url));

// Read the snapshot and build everything from it.
const snapshot = JSON.parse(readFileSync(inputPath, "utf8"));
const { boardRows, radar } = buildAll(snapshot);

// Write the two computed artifacts. The board file ends with a
// trailing newline, matching the shipped format.
mkdirSync(outDir, { recursive: true });
writeFileSync(
  join(outDir, "board.json"),
  JSON.stringify({ rows: boardRows }) + "\n",
);
writeFileSync(
  join(outDir, "data.js"),
  "window.RADAR=" + JSON.stringify(radar) + ";",
);

// Copy the dashboard and its screenshots through unchanged, so the
// dossier below is built from exactly what ships.
for (const sub of ["dashboard", "screenshots"]) {
  const source = join(here, sub);
  if (existsSync(source)) {
    cpSync(source, join(outDir, sub), { recursive: true });
  }
}

// Build the dossier from the shipped dashboard and screenshots.
// The builder returns the dossier bytes (a Uint8Array), which are
// written out as-is; a string result would be written as text, and
// anything else is serialised as compact JSON.
const dossier = buildDossier(outDir, { text_max_bytes: 65536 });
if (typeof dossier === "string" || dossier instanceof Uint8Array) {
  writeFileSync(join(outDir, "dossier.json"), dossier);
} else {
  writeFileSync(join(outDir, "dossier.json"), JSON.stringify(dossier));
}

// Short run summary for the log.
const verdicts = (radar.verdict_counts as Record<string, number>);
console.log(`token-radar v2: ${boardRows.length} board rows`);
console.log(
  `verdicts: FARM ${verdicts.FARM}, MARGINAL ${verdicts.MARGINAL}, ` +
    `SKIP ${verdicts.SKIP}`,
);
console.log(`wrote ${outDir}/board.json, ${outDir}/data.js, ${outDir}/dossier.json`);

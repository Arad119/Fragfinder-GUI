#!/usr/bin/env node
// Smoke test for the desktop app's analysis path: runs the native cs-demo-analyzer from
// node_modules on real demos, converts the output like the app does, and checks the result.
// The release workflows run it before publishing, so a cs-demo-analyzer update that breaks
// parsing (or changes its JSON format) never reaches users.
//
//   node scripts/smoke-desktop.mjs <demo|folder|url> ...
//   SMOKE_DEMOS="https://.../cs2.dem https://.../csgo.dem" node scripts/smoke-desktop.mjs
//
// Use at least one CS2 and one CS:GO demo. Exits with code 1 when anything looks wrong.

import { createWriteStream, existsSync, mkdirSync, readdirSync, statSync } from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { basename, dirname, join, resolve } from "node:path";
import { Readable } from "node:stream";
import { pipeline } from "node:stream/promises";
import { fileURLToPath, pathToFileURL } from "node:url";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const require = createRequire(import.meta.url);
const { analyzeDemo, analyzerPath, analyzerVersion } = require(join(root, "electron", "analyze.cjs"));
const { findHighlights, exportOrder } = await import(pathToFileURL(join(root, "web", "src", "engine", "highlights.ts")).href);

const inputs = process.argv.slice(2).length ? process.argv.slice(2) : (process.env.SMOKE_DEMOS ?? "").split(/\s+/).filter(Boolean);
if (inputs.length === 0) {
  console.error("Give demo files, folders or URLs (or set SMOKE_DEMOS).");
  process.exit(1);
}

async function resolveInputs() {
  const files = [];
  const cache = join(tmpdir(), "fragfinder-smoke");
  mkdirSync(cache, { recursive: true });
  for (const input of inputs) {
    if (/^https?:\/\//.test(input)) {
      const target = join(cache, basename(new URL(input).pathname) || "demo.dem");
      if (!existsSync(target)) {
        console.log(`downloading ${input}`);
        const res = await fetch(input);
        if (!res.ok || !res.body) throw new Error(`${input}: HTTP ${res.status}`);
        await pipeline(Readable.fromWeb(res.body), createWriteStream(target));
      }
      files.push(target);
    } else if (statSync(input).isDirectory()) {
      for (const f of readdirSync(input)) if (/\.dem$/i.test(f)) files.push(join(input, f));
    } else {
      files.push(input);
    }
  }
  return files;
}

const binary = analyzerPath("", false);
console.log(`cs-demo-analyzer ${analyzerVersion()} (${binary})`);

let failed = false;
const games = new Set();
for (const file of await resolveInputs()) {
  const name = basename(file);
  const started = Date.now();
  try {
    const match = await analyzeDemo(file, { binary, inline: true });
    const problems = [];
    if (!["CS2", "CSGO"].includes(match.game)) problems.push(`unknown game ${match.game}`);
    if (!match.map) problems.push("no map name");
    if (!(match.tickrate > 0)) problems.push("no tick rate");
    if (match.rounds.length === 0) problems.push("no rounds");
    if (match.kills.length < match.rounds.length) problems.push(`only ${match.kills.length} kills in ${match.rounds.length} rounds`);
    if (match.players.filter((p) => /^\d{17}$/.test(p.steamId)).length < 2) problems.push("players without Steam IDs");
    if (match.kills.some((k) => k.killerId && !/^\d{17}$/.test(k.killerId))) problems.push("mangled Steam IDs in kills");
    if (match.rounds.some((r) => !(r.freezeEndTick >= r.startTick) || !(r.endTick > r.freezeEndTick))) problems.push("round ticks out of order");
    if (match.kills.some((k) => !k.weapon)) problems.push("kills without weapon names");
    if (!match.rounds.some((r) => r.ecoA)) problems.push("no economy data");

    const highlights = findHighlights(match, name.replace(/\.dem$/i, ""));
    const frags = exportOrder(highlights.frags);
    if (match.rounds.length >= 12 && frags.length === 0) problems.push("no highlights at all");
    games.add(match.game);

    const summary = `${match.game} ${match.map}, ${match.rounds.length} rounds, ${match.kills.length} kills, ${match.clutches.length} clutches, ${frags.length} highlights, ${((Date.now() - started) / 1000).toFixed(1)}s`;
    if (problems.length) {
      failed = true;
      console.log(`FAIL ${name}: ${summary}\n     ${problems.join("\n     ")}`);
    } else {
      console.log(`ok   ${name}: ${summary}`);
    }
  } catch (err) {
    failed = true;
    console.log(`FAIL ${name}: ${err instanceof Error ? err.message : err}`);
  }
}

if (games.size < 2) console.log(`note: only ${[...games].join(", ") || "no"} demos tested; add a ${games.has("CS2") ? "CS:GO" : "CS2"} demo too`);
console.log(failed ? "\nSmoke test failed" : "\nAll demos OK");
process.exit(failed ? 1 : 0);

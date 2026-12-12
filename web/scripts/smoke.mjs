#!/usr/bin/env node
// Smoke test for the built engines (public/engines). Runs both engines on real demos and checks
// that Fragfinder's highlights come out.
//
//   node scripts/smoke.mjs <demo or folder> [...]
//   SMOKE_DEMOS="<path or URL> <path or URL>" node scripts/smoke.mjs
//
// For every CS2 demo it runs the fast engine (demoparser2) and cs-demo-analyzer and compares
// rounds and highlights, so an upstream change that breaks either one fails the run.
// Exit code 1 on any failure.

import { createHash } from "node:crypto";
import { closeSync, existsSync, mkdirSync, openSync, readdirSync, readFileSync, readSync, statSync, writeFileSync } from "node:fs";
import { basename, dirname, join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const engines = join(root, "public", "engines");
const src = (p) => pathToFileURL(join(root, "src", "engine", p)).href;

const { analyzeCs2WithRust, detectGame, GoEngine } = await import(src("core.ts"));
const { findHighlights, formatHighlightsText, DEFAULT_RULES, STYLE_TAGS } = await import(src("highlights.ts"));
// Every optional highlight switched on, so the comparison covers all the data the rules use.
const ALL_RULES = { ...DEFAULT_RULES, minKills: 2, minClutch: 1, styleSingles: STYLE_TAGS.map((s) => s.id) };

const inputs = [...process.argv.slice(2), ...(process.env.SMOKE_DEMOS ?? "").split(/\s+/).filter(Boolean)];
if (inputs.length === 0) {
  console.error("Usage: node scripts/smoke.mjs <demo or folder> [...]  (or set SMOKE_DEMOS)");
  process.exit(2);
}

async function resolveDemo(input) {
  if (!/^https?:\/\//.test(input)) return [resolve(input)];
  const cacheDir = join(root, ".engines-cache", "demos");
  mkdirSync(cacheDir, { recursive: true });
  const file = join(cacheDir, createHash("sha1").update(input).digest("hex").slice(0, 12) + "-" + basename(new URL(input).pathname));
  if (!existsSync(file)) {
    console.log(`downloading ${input}`);
    const res = await fetch(input);
    if (!res.ok) throw new Error(`${input}: HTTP ${res.status}`);
    writeFileSync(file, Buffer.from(await res.arrayBuffer()));
  }
  return [file];
}

const demos = [];
for (const input of inputs) {
  for (const p of await resolveDemo(input)) {
    if (statSync(p).isDirectory()) demos.push(...readdirSync(p).filter((f) => f.endsWith(".dem")).map((f) => join(p, f)));
    else demos.push(p);
  }
}

// Engines
const dp = await import(pathToFileURL(join(engines, "demoparser2.js")).href);
await dp.default({ module_or_path: readFileSync(join(engines, "demoparser2_bg.wasm")) });
const go = new GoEngine(
  async () => {
    await import(pathToFileURL(join(engines, "wasm_exec.js")).href);
  },
  async () => WebAssembly.compile(readFileSync(join(engines, "csda.wasm"))),
);

let failures = 0;
const fail = (demo, msg) => {
  failures++;
  console.log(`  \x1b[31mFAIL\x1b[0m ${msg}`);
};

function checkMatch(demo, match, label) {
  const problems = [];
  if (match.rounds.length < 13) problems.push(`only ${match.rounds.length} rounds`);
  if (match.kills.length < match.rounds.length * 3) problems.push(`only ${match.kills.length} kills`);
  if (!match.map) problems.push("no map name");
  if (match.kills.some((k) => !/^\d*$/.test(k.killerId))) problems.push("non-numeric steam ids");
  if (match.rounds.some((r) => r.freezeEndTick <= 0 || r.endTick <= r.freezeEndTick)) problems.push("bad round ticks");
  if (!match.rounds.some((r) => r.ecoA === "eco" || r.ecoB === "eco" || r.ecoA === "full")) problems.push("no economy data");
  for (const p of problems) fail(demo, `${label}: ${p}`);
  return problems.length === 0;
}

for (const demo of demos) {
  const name = basename(demo, ".dem");
  const size = statSync(demo).size;
  const fd = openSync(demo, "r");
  const head = Buffer.alloc(16);
  readSync(fd, head, 0, 16, 0);
  const game = detectGame(head);
  console.log(`\n${name} (${game ?? "unknown"}, ${(size / 1e6).toFixed(0)} MB)`);
  if (!game) {
    fail(demo, "not a demo");
    continue;
  }

  const readAt = (pos, len) => {
    const b = Buffer.alloc(len);
    readSync(fd, b, 0, len, pos);
    return b;
  };

  let t = performance.now();
  let goMatch;
  try {
    goMatch = await go.analyze(size, readAt);
    console.log(`  cs-demo-analyzer: ${goMatch.rounds.length} rounds, ${goMatch.kills.length} kills, ${goMatch.clutches.length} clutches in ${((performance.now() - t) / 1000).toFixed(1)}s`);
    checkMatch(demo, goMatch, "cs-demo-analyzer");
  } catch (err) {
    fail(demo, `cs-demo-analyzer: ${err.message}`);
  }

  let rustMatch;
  if (game === "CS2") {
    t = performance.now();
    try {
      rustMatch = analyzeCs2WithRust(dp, readFileSync(demo));
      console.log(`  demoparser2:      ${rustMatch.rounds.length} rounds, ${rustMatch.kills.length} kills, ${rustMatch.clutches.length} clutches in ${((performance.now() - t) / 1000).toFixed(1)}s`);
      checkMatch(demo, rustMatch, "demoparser2");
    } catch (err) {
      fail(demo, `demoparser2: ${err.message}`);
    }
  }
  closeSync(fd);

  const primary = rustMatch ?? goMatch;
  if (!primary) continue;
  const highlights = findHighlights(primary, name);
  console.log(`  highlights: ${highlights.frags.length}`);
  if (highlights.frags.length === 0) fail(demo, "no highlights found");

  if (rustMatch && goMatch) for (const [rulesName, rules] of [["default rules", DEFAULT_RULES], ["all rules", ALL_RULES]]) {
    // All rounds: findHighlights drops the warmup and knife-round kills cs-demo-analyzer files under round 1.
    const lines = (m) =>
      formatHighlightsText([findHighlights(m, name, [], rules)])
        .split("\n")
        .filter((l) => l.includes("x._"))
        .map((l) => l.trim());
    const a = new Set(lines(rustMatch));
    const b = new Set(lines(goMatch));
    const onlyRust = [...a].filter((l) => !b.has(l));
    const onlyGo = [...b].filter((l) => !a.has(l));
    const roundsDiffer = rustMatch.rounds.length !== goMatch.rounds.length;
    if (roundsDiffer) fail(demo, `round count differs: demoparser2 ${rustMatch.rounds.length}, cs-demo-analyzer ${goMatch.rounds.length}`);
    // Allow small differences (e.g. molotov vs incendiary naming of a picked-up grenade).
    if (onlyRust.length + onlyGo.length > Math.max(2, a.size * 0.1)) {
      fail(demo, `highlights differ between engines (${rulesName})`);
      for (const l of onlyRust.slice(0, 5)) console.log(`    rust only: ${l}`);
      for (const l of onlyGo.slice(0, 5)) console.log(`    go only:   ${l}`);
    } else {
      console.log(`  engines agree on ${a.size - onlyRust.length}/${a.size} highlight lines (${rulesName})`);
      for (const l of onlyRust) console.log(`    rust only: ${l}`);
      for (const l of onlyGo) console.log(`    go only:   ${l}`);
    }
  }
}

console.log(failures ? `\n\x1b[31m${failures} failure(s)\x1b[0m` : "\n\x1b[32mall demos OK\x1b[0m");
process.exit(failures ? 1 : 0);

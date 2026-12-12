#!/usr/bin/env node
// Builds the two demo parsing engines into public/engines/.
//
//   node scripts/build-engines.mjs            build the versions pinned in engines.json
//   node scripts/build-engines.mjs --latest   resolve the newest upstream versions first,
//                                             write them to engines.json, then build
//   node scripts/build-engines.mjs --check    only print whether newer upstream versions exist
//                                             (sets the GitHub Actions output `changed`)
//   node scripts/build-engines.mjs --bump     write the newest versions to engines.json, no build
//
// Engines:
//   - cs-demo-analyzer (Go, akiver): CS:GO demos, and the fallback for CS2 demos.
//     Tracked by its newest release tag.
//   - demoparser2 (Rust, LaihoE): fast path for CS2 demos.
//     Tracked by the newest commit of its default branch, where CS2 fixes land first.
//
// Requirements: git, Go (version required by cs-demo-analyzer's go.mod), Rust with the
// wasm32-unknown-unknown target, and wasm-pack.

import { execFileSync } from "node:child_process";
import { appendFileSync, copyFileSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const cacheDir = join(root, ".engines-cache");
const outDir = join(root, "public", "engines");
const enginesFile = join(root, "engines.json");
const args = new Set(process.argv.slice(2));

const run = (cmd, cmdArgs, opts = {}) =>
  execFileSync(cmd, cmdArgs, { stdio: ["ignore", "pipe", "inherit"], encoding: "utf8", ...opts }).trim();
const log = (msg) => console.log(`\x1b[36m[engines]\x1b[0m ${msg}`);

function latestTag(repo) {
  const out = run("git", ["ls-remote", "--tags", "--sort=-v:refname", repo]);
  const tag = out
    .split("\n")
    .map((line) => line.split("\t")[1])
    .find((ref) => ref && /^refs\/tags\/v\d+\.\d+\.\d+$/.test(ref));
  if (!tag) throw new Error(`No release tag found for ${repo}`);
  return tag.replace("refs/tags/", "");
}

function headCommit(repo) {
  return run("git", ["ls-remote", repo, "HEAD"]).split("\t")[0];
}

function checkout(repo, ref, dir) {
  rmSync(dir, { recursive: true, force: true });
  mkdirSync(dir, { recursive: true });
  run("git", ["init", "-q"], { cwd: dir });
  run("git", ["remote", "add", "origin", repo], { cwd: dir });
  run("git", ["fetch", "-q", "--depth", "1", "origin", ref], { cwd: dir });
  run("git", ["checkout", "-q", "FETCH_HEAD"], { cwd: dir });
}

function buildGo(ref) {
  const dir = join(cacheDir, "cs-demo-analyzer");
  log(`cs-demo-analyzer ${ref}: checking out`);
  checkout(engines.csda.repo, ref, dir);
  const cmdDir = join(dir, "cmd", "fragfinder-wasm");
  mkdirSync(cmdDir, { recursive: true });
  copyFileSync(join(root, "engine-src", "go", "main.go"), join(cmdDir, "main.go"));

  log("cs-demo-analyzer: compiling to WebAssembly");
  run("go", ["build", "-trimpath", "-ldflags=-s -w", "-o", join(outDir, "csda.wasm"), "./cmd/fragfinder-wasm"], {
    cwd: dir,
    env: { ...process.env, GOOS: "js", GOARCH: "wasm", CGO_ENABLED: "0" },
  });
  const goroot = run("go", ["env", "GOROOT"]);
  const wasmExec = [join(goroot, "lib", "wasm", "wasm_exec.js"), join(goroot, "misc", "wasm", "wasm_exec.js")].find(existsSync);
  if (!wasmExec) throw new Error("wasm_exec.js not found in GOROOT");
  copyFileSync(wasmExec, join(outDir, "wasm_exec.js"));
  return run("go", ["env", "GOVERSION"]);
}

function patchFile(file, patcher) {
  const before = readFileSync(file, "utf8");
  const after = patcher(before);
  if (after !== before) writeFileSync(file, after);
}

function buildRust(ref) {
  const dir = join(cacheDir, "demoparser");
  log(`demoparser2 ${ref.slice(0, 12)}: checking out`);
  checkout(engines.demoparser.repo, ref, dir);

  // 1. The protobuf build script clones Valve's newest .proto files on every build, which
  //    breaks whenever Valve changes them. The generated code is committed upstream, so use it.
  const protoRs = join(dir, "src", "csgoproto", "src", "protobuf.rs");
  if (existsSync(protoRs)) {
    writeFileSync(join(dir, "src", "csgoproto", "build.rs"), "fn main() {}\n");
  }

  // 2. std::time::Instant panics on wasm32-unknown-unknown. Upstream only uses it for
  //    optional profiling output, so drop the unconditional timers. Timers guarded by
  //    prof_on() are left alone: that reads an env var, which is always unset in WASM.
  //    scripts/smoke.mjs parses real demos with the result, which catches any new panic.
  const parseDemo = join(dir, "src", "parser", "src", "parse_demo.rs");
  patchFile(parseDemo, (src) =>
    src
      .split("\n")
      .filter((line) => !/let\s+(mut\s+)?_?t\s*=\s*std::time::Instant::now\(\);\s*$/.test(line) && !line.includes("[prof]"))
      .join("\n"),
  );
  log("demoparser2: compiling to WebAssembly");
  const pkgDir = join(dir, "pkg-web");
  execFileSync("wasm-pack", ["build", "--release", "--target", "web", "--no-typescript", "--out-dir", pkgDir], {
    cwd: join(dir, "src", "wasm"),
    stdio: "inherit",
  });
  copyFileSync(join(pkgDir, "demoparser2.js"), join(outDir, "demoparser2.js"));
  copyFileSync(join(pkgDir, "demoparser2_bg.wasm"), join(outDir, "demoparser2_bg.wasm"));
}

const engines = JSON.parse(readFileSync(enginesFile, "utf8"));

if (args.has("--latest") || args.has("--check") || args.has("--bump")) {
  const csda = latestTag(engines.csda.repo);
  const demoparser = headCommit(engines.demoparser.repo);
  const changed = csda !== engines.csda.ref || demoparser !== engines.demoparser.ref;
  log(`cs-demo-analyzer: ${engines.csda.ref} -> ${csda}`);
  log(`demoparser2:      ${engines.demoparser.ref.slice(0, 12)} -> ${demoparser.slice(0, 12)}`);
  if (process.env.GITHUB_OUTPUT) {
    appendFileSync(process.env.GITHUB_OUTPUT, `changed=${changed}\ncsda=${csda}\ndemoparser=${demoparser}\n`);
  }
  if (args.has("--check")) process.exit(0);
  engines.csda.ref = csda;
  engines.demoparser.ref = demoparser;
  writeFileSync(enginesFile, JSON.stringify(engines, null, 2) + "\n");
  if (args.has("--bump")) process.exit(0);
}

mkdirSync(outDir, { recursive: true });
const goVersion = buildGo(engines.csda.ref);
buildRust(engines.demoparser.ref);

writeFileSync(
  join(outDir, "manifest.json"),
  JSON.stringify(
    {
      csda: engines.csda.ref,
      demoparser: engines.demoparser.ref,
      go: goVersion,
      builtAt: new Date().toISOString(),
    },
    null,
    2,
  ) + "\n",
);
log(`done -> ${outDir}`);

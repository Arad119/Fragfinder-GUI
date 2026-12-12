// Runs demo analysis off the main thread. One worker handles one demo at a time.

import { analyzeCs2WithRust, detectGame, GoEngine, type Demoparser2 } from "./core.ts";
import { blobReader } from "./goFs.ts";
import type { DemoMatch, EngineName, WorkerRequest, WorkerResponse } from "./types.ts";

// Typed by hand: the DOM and WebWorker libs cannot be loaded together.
declare const self: {
  name: string;
  location: Location;
  postMessage(message: WorkerResponse): void;
  onmessage: ((event: MessageEvent<WorkerRequest>) => void) | null;
};

// The page passes its base URL as the worker name, so this works under any sub-path
// (GitHub Pages project sites, self-hosting in a folder) and in dev.
const base = new URL("engines/", self.name || self.location.origin + "/").href;
const post = (msg: WorkerResponse) => self.postMessage(msg);

let rust: Promise<Demoparser2> | null = null;
function loadRust(): Promise<Demoparser2> {
  rust ??= (async () => {
    const mod = await import(/* @vite-ignore */ `${base}demoparser2.js`);
    await mod.default({ module_or_path: `${base}demoparser2_bg.wasm` });
    return mod as unknown as Demoparser2;
  })().catch((err) => {
    rust = null;
    throw err;
  });
  return rust;
}

let goModule: Promise<WebAssembly.Module> | null = null;
const go = new GoEngine(
  async () => {
    await import(/* @vite-ignore */ `${base}wasm_exec.js`);
  },
  () => {
    goModule ??= WebAssembly.compileStreaming(fetch(`${base}csda.wasm`)).catch((err) => {
      goModule = null;
      throw err;
    });
    return goModule;
  },
);

async function analyze(id: string, file: File, prefer: "auto" | "go") {
  const started = performance.now();
  const progress = (fraction: number, stage: string) => post({ type: "progress", id, fraction, stage });
  const head = new Uint8Array(await file.slice(0, 16).arrayBuffer());
  const game = detectGame(head);
  if (!game) throw new Error("This file is not a CS:GO or CS2 demo");

  let match: DemoMatch | null = null;
  let engine: EngineName = "go";
  let fallbackReason: string | undefined;

  if (game === "CS2" && prefer === "auto") {
    try {
      progress(0.01, "Loading demo");
      const dp = await loadRust();
      const bytes = new Uint8Array(await file.arrayBuffer());
      match = analyzeCs2WithRust(dp, bytes, progress);
      engine = "rust";
    } catch (err) {
      // The fast engine can lag behind CS2 updates; cs-demo-analyzer is the safety net.
      fallbackReason = err instanceof Error ? err.message : String(err);
      console.warn("Fast engine failed, falling back to cs-demo-analyzer:", err);
      rust = null; // a panicked wasm instance can't be reused
    }
  }

  if (!match) {
    progress(0.01, "Loading analyzer");
    match = await go.analyze(file.size, blobReader(file), progress);
    engine = "go";
  }

  post({ type: "done", id, match, engine, ms: performance.now() - started, fallbackReason });
}

self.onmessage = (event: MessageEvent<WorkerRequest>) => {
  const msg = event.data;
  if (msg.type !== "analyze") return;
  analyze(msg.id, msg.file, msg.prefer).catch((err) => {
    post({ type: "error", id: msg.id, message: err instanceof Error ? err.message : String(err) });
  });
};

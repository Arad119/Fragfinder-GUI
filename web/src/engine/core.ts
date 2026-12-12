// Engine plumbing shared by the web worker and the Node smoke test.

import { buildCs2Match, buildRounds, snapshotTicks, CS2_EVENTS, CS2_EVENT_OTHER_PROPS, CS2_EVENT_PLAYER_PROPS, CS2_TICK_PROPS } from "./cs2.ts";
import type { RawEvent, RawTickRow } from "./cs2.ts";
import { createGoFs, type GoFs, type ReadAt } from "./goFs.ts";
import type { DemoMatch, Game } from "./types.ts";

/** The subset of demoparser2's wasm-bindgen API we use. */
export interface Demoparser2 {
  parseEvents(file: Uint8Array, events: string[], playerProps: string[], otherProps: string[]): unknown;
  parseTicks(file: Uint8Array, props: string[], ticks: Int32Array | null, players: unknown, structOfArrays: boolean): unknown;
  parseHeader(file: Uint8Array): unknown;
}

export type Progress = (fraction: number, stage: string) => void;

export function detectGame(head: Uint8Array): Game | null {
  const stamp = String.fromCharCode(...head.subarray(0, 7));
  if (stamp === "PBDEMS2") return "CS2";
  if (stamp === "HL2DEMO") return "CSGO";
  return null;
}

/** demoparser2 returns ES Maps; turn them into plain objects. */
function plain(value: unknown): unknown {
  if (value instanceof Map) {
    const out: Record<string, unknown> = {};
    for (const [k, v] of value) out[k] = plain(v);
    return out;
  }
  if (Array.isArray(value)) return value.map(plain);
  return value;
}

export function analyzeCs2WithRust(dp: Demoparser2, bytes: Uint8Array, progress: Progress = () => {}): DemoMatch {
  progress(0.05, "Reading events");
  const events = plain(dp.parseEvents(bytes, CS2_EVENTS, CS2_EVENT_PLAYER_PROPS, CS2_EVENT_OTHER_PROPS)) as RawEvent[];
  const rounds = buildRounds(events);
  if (rounds.length === 0) throw new Error("No rounds found in this demo");
  progress(0.5, "Reading rounds");
  const ticks = snapshotTicks(rounds, events);
  const rows = plain(dp.parseTicks(bytes, CS2_TICK_PROPS, new Int32Array(ticks), null, false)) as RawTickRow[];
  const header = plain(dp.parseHeader(bytes)) as Record<string, string>;
  progress(0.95, "Finding highlights");
  return buildCs2Match(events, rows, header.map_name ?? "");
}

declare global {
  // Installed by wasm_exec.js and by the Go program.
  var Go: new () => { importObject: WebAssembly.Imports; run(instance: WebAssembly.Instance): Promise<void> };
  var fragfinderAnalyze: ((path: string) => Promise<string>) | undefined;
}

/**
 * One running Go program (cs-demo-analyzer). Go's WebAssembly runtime is single-threaded and
 * keeps running between calls; if it crashes it is restarted on the next call.
 */
export class GoEngine {
  private goFs: GoFs | null = null;
  private running: Promise<void> | null = null;
  private counter = 0;

  private readonly loadWasmExec: () => Promise<void>;
  private readonly getModule: () => Promise<WebAssembly.Module>;

  constructor(loadWasmExec: () => Promise<void>, getModule: () => Promise<WebAssembly.Module>) {
    this.loadWasmExec = loadWasmExec;
    this.getModule = getModule;
  }

  private async start() {
    if (!this.goFs) {
      this.goFs = createGoFs();
      // wasm_exec.js only installs its own stub when globalThis.fs is missing.
      (globalThis as Record<string, unknown>).fs = this.goFs.fs;
      await this.loadWasmExec();
    }
    if (this.running) return;
    globalThis.fragfinderAnalyze = undefined;
    const go = new globalThis.Go();
    const instance = await WebAssembly.instantiate(await this.getModule(), go.importObject);
    this.running = go.run(instance).finally(() => {
      this.running = null;
      globalThis.fragfinderAnalyze = undefined;
    });
    for (let i = 0; i < 200 && !globalThis.fragfinderAnalyze; i++) await new Promise((r) => setTimeout(r, 5));
    if (!globalThis.fragfinderAnalyze) throw new Error("The CS:GO engine failed to start");
  }

  async analyze(size: number, readAt: ReadAt, progress: Progress = () => {}): Promise<DemoMatch> {
    await this.start();
    const path = `/demos/${++this.counter}.dem`;
    let lastReported = 0;
    this.goFs!.register(path, size, readAt, (bytesRead) => {
      const fraction = bytesRead / size;
      if (fraction - lastReported >= 0.01) {
        lastReported = fraction;
        progress(0.02 + fraction * 0.96, "Parsing");
      }
    });
    try {
      const exited = this.running!.then(() => {
        throw new Error("The analyzer stopped unexpectedly while reading this demo");
      });
      exited.catch(() => {}); // only meaningful while racing below
      const json = await Promise.race([globalThis.fragfinderAnalyze!(path), exited]);
      return JSON.parse(json) as DemoMatch;
    } finally {
      this.goFs!.unregister(path);
    }
  }
}

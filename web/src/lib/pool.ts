import type { EnginePreference, WorkerRequest, WorkerResponse } from "../engine/types.ts";

type Listener = (msg: WorkerResponse) => void;

interface Slot {
  worker: Worker;
  busy: string | null;
  idleTimer: number | undefined;
}

export interface AnalysisJob {
  id: string;
  /** The website analyzes File objects... */
  file?: File;
  /** ...the desktop app reads demos from disk. */
  path?: string;
  size: number;
  prefer: EnginePreference;
}

/** Something that analyzes demos a few at a time: AnalysisPool (browser) or DesktopRunner (desktop app). */
export interface Runner {
  add(job: AnalysisJob): void;
  cancel(id: string): void;
  resize(size: number): void;
  dispose(): void;
}

/** Frees a worker's memory (WebAssembly memory never shrinks) after it has been idle this long. */
const IDLE_MS = 45_000;

export function defaultConcurrency(): number {
  const cores = navigator.hardwareConcurrency || 4;
  const memory = (navigator as Navigator & { deviceMemory?: number }).deviceMemory ?? 8;
  // Each worker can hold a whole demo (~200-500 MB) plus parser state.
  const byMemory = memory <= 2 ? 1 : memory <= 4 ? 2 : 4;
  return Math.max(1, Math.min(byMemory, Math.floor(cores / 2), 4));
}

/** Runs analyses on a small pool of module workers. */
export class AnalysisPool implements Runner {
  private slots: Slot[] = [];
  private queue: AnalysisJob[] = [];
  private readonly listener: Listener;
  private readonly baseHref: string;
  size: number;

  constructor(size: number, listener: Listener) {
    this.size = size;
    this.listener = listener;
    this.baseHref = new URL(import.meta.env.BASE_URL, document.baseURI).href;
  }

  private spawn(): Slot {
    const worker = new Worker(new URL("../engine/worker.ts", import.meta.url), { type: "module", name: this.baseHref });
    const slot: Slot = { worker, busy: null, idleTimer: undefined };
    worker.onmessage = (event: MessageEvent<WorkerResponse>) => {
      const msg = event.data;
      this.listener(msg);
      if (msg.type === "done" || msg.type === "error") {
        slot.busy = null;
        this.pump();
      }
    };
    worker.onerror = (event) => {
      event.preventDefault();
      const id = slot.busy;
      this.retire(slot);
      if (id) this.listener({ type: "error", id, message: event.message || "The analysis worker crashed (the demo may be too large for this device)" });
      this.pump();
    };
    this.slots.push(slot);
    return slot;
  }

  private retire(slot: Slot) {
    window.clearTimeout(slot.idleTimer);
    slot.worker.terminate();
    this.slots = this.slots.filter((s) => s !== slot);
  }

  private pump() {
    while (this.queue.length) {
      let slot = this.slots.find((s) => !s.busy);
      if (!slot) {
        if (this.slots.length >= this.size) break;
        slot = this.spawn();
      }
      const job = this.queue.shift()!;
      if (!job.file) {
        this.listener({ type: "error", id: job.id, message: "No file to analyze" });
        continue;
      }
      window.clearTimeout(slot.idleTimer);
      slot.busy = job.id;
      const request: WorkerRequest = { type: "analyze", id: job.id, file: job.file, prefer: job.prefer };
      slot.worker.postMessage(request);
    }
    for (const slot of this.slots) {
      if (slot.busy) continue;
      window.clearTimeout(slot.idleTimer);
      slot.idleTimer = window.setTimeout(() => this.retire(slot), IDLE_MS);
    }
    // Shrink when the concurrency setting was lowered.
    while (this.slots.length > this.size) {
      const idle = this.slots.find((s) => !s.busy);
      if (!idle) break;
      this.retire(idle);
    }
  }

  add(job: AnalysisJob) {
    this.queue.push(job);
    this.pump();
  }

  cancel(id: string) {
    this.queue = this.queue.filter((j) => j.id !== id);
    const slot = this.slots.find((s) => s.busy === id);
    if (slot) {
      this.retire(slot);
      this.pump();
    }
  }

  resize(size: number) {
    this.size = Math.max(1, size);
    this.pump();
  }

  dispose() {
    this.queue = [];
    for (const slot of [...this.slots]) this.retire(slot);
  }
}

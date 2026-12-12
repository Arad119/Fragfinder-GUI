// Runs analyses through the desktop app's native cs-demo-analyzer, a few at a time.
// It has the same interface as AnalysisPool, so useAnalysis doesn't care which one it gets.

import type { WorkerResponse } from "../engine/types.ts";
import type { DesktopBridge } from "./desktop.ts";
import type { AnalysisJob, Runner } from "./pool.ts";

type Listener = (msg: WorkerResponse) => void;

/** Native parsing speed, used only to animate an estimated progress bar (the analyzer reports none). */
const BYTES_PER_SECOND = 90e6;

export class DesktopRunner implements Runner {
  private queue: AnalysisJob[] = [];
  private running = new Map<string, number>();
  private readonly bridge: DesktopBridge;
  private readonly listener: Listener;
  size: number;

  constructor(bridge: DesktopBridge, size: number, listener: Listener) {
    this.bridge = bridge;
    this.size = size;
    this.listener = listener;
  }

  private start(job: AnalysisJob) {
    const started = performance.now();
    const expected = Math.max(1.5, job.size / BYTES_PER_SECOND) * 1000;
    const tick = () => {
      // Approaches 95% and slows down, so a slow demo never looks finished.
      const fraction = 0.95 * (1 - Math.exp(-(performance.now() - started) / expected));
      this.listener({ type: "progress", id: job.id, fraction, stage: "Analyzing" });
    };
    tick();
    this.running.set(job.id, window.setInterval(tick, 250));

    const finish = () => {
      if (!this.running.has(job.id)) return false; // cancelled
      window.clearInterval(this.running.get(job.id));
      this.running.delete(job.id);
      this.pump();
      return true;
    };

    if (!job.path) {
      finish();
      this.listener({ type: "error", id: job.id, message: "Couldn't find this file on disk. Add it with Choose files instead." });
      return;
    }

    this.bridge.analyze(job.id, job.path).then(
      (match) => finish() && this.listener({ type: "done", id: job.id, match, engine: "native", ms: performance.now() - started }),
      (err: unknown) => {
        const message = err instanceof Error ? err.message : String(err);
        // Electron prefixes rejected IPC calls with "Error invoking remote method '...': Error: ".
        finish() && this.listener({ type: "error", id: job.id, message: message.replace(/^Error invoking remote method '[^']+': (Error: )?/, "") });
      },
    );
  }

  private pump() {
    while (this.queue.length && this.running.size < this.size) this.start(this.queue.shift()!);
  }

  add(job: AnalysisJob) {
    this.queue.push(job);
    this.pump();
  }

  cancel(id: string) {
    this.queue = this.queue.filter((j) => j.id !== id);
    if (this.running.has(id)) {
      window.clearInterval(this.running.get(id));
      this.running.delete(id);
      this.bridge.cancel(id);
      this.pump();
    }
  }

  resize(size: number) {
    this.size = Math.max(1, size);
    this.pump();
  }

  dispose() {
    this.queue = [];
    for (const id of [...this.running.keys()]) this.cancel(id);
  }
}

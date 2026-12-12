// Compressed demos and archives, as FACEIT (.dem.gz, .dem.zst) and HLTV (.rar) hand them out.

/** Files Fragfinder can open: demos, and the compressed forms they come in. */
export const DEMO_FILE = /\.(dem|dem\.gz|dem\.zst|gz|zst|zip|rar)$/i;
export const ARCHIVE_FILE = /\.(gz|zst|zip|rar)$/i;
/** For file pickers. */
export const DEMO_ACCEPT = ".dem,.gz,.zst,.zip,.rar";

let worker: Worker | null = null;
const pending = new Map<string, { resolve: (files: File[]) => void; reject: (err: Error) => void; source: File }>();

function getWorker(): Worker {
  if (worker) return worker;
  worker = new Worker(new URL("./archive.worker.ts", import.meta.url), { type: "module" });
  worker.onmessage = (e: MessageEvent<{ id: string; files?: { name: string; data: Blob }[]; error?: string }>) => {
    const job = pending.get(e.data.id);
    if (!job) return;
    pending.delete(e.data.id);
    if (e.data.error) return job.reject(new Error(e.data.error));
    // Keep the archive's date, so the same archive added again is recognized.
    job.resolve((e.data.files ?? []).map((f) => new File([f.data], f.name, { lastModified: job.source.lastModified })));
  };
  return worker;
}

function unpack(file: File): Promise<File[]> {
  return new Promise((resolve, reject) => {
    const id = crypto.randomUUID();
    pending.set(id, { resolve, reject, source: file });
    getWorker().postMessage({ id, file });
  });
}

/**
 * Replaces archives in a list of files by the demos inside them. Archives that fail to unpack are
 * reported through onError and left out.
 */
export async function expandArchives(files: File[], onError: (name: string, message: string) => void): Promise<File[]> {
  const out: File[] = [];
  for (const f of files) {
    if (!ARCHIVE_FILE.test(f.name)) {
      out.push(f);
      continue;
    }
    try {
      out.push(...(await unpack(f)));
    } catch (err) {
      onError(f.name, err instanceof Error ? err.message : String(err));
    }
  }
  return out;
}

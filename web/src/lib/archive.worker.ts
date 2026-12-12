// Unpacks compressed demos and archives into plain .dem files: .dem.gz and .dem.zst (FACEIT),
// .rar (HLTV) and .zip. Runs in a worker so the page stays responsive.

import { unzipSync } from "fflate";
import { decompress as zstdDecompress } from "fzstd";
import { createExtractorFromData } from "node-unrar-js";
import unrarWasmUrl from "node-unrar-js/esm/js/unrar.wasm?url";

declare const self: { postMessage(message: unknown): void; onmessage: ((event: MessageEvent<{ id: string; file: File }>) => void) | null };

export interface Unpacked {
  name: string;
  data: Blob;
}

const baseName = (name: string) => name.split(/[\\/]/).pop() ?? name;

async function unpack(file: File): Promise<Unpacked[]> {
  const lower = file.name.toLowerCase();
  if (lower.endsWith(".gz")) {
    // The browser's own gzip, streamed: the demo never sits in memory twice.
    const data = await new Response(file.stream().pipeThrough(new DecompressionStream("gzip"))).blob();
    return [{ name: file.name.replace(/\.gz$/i, "").replace(/(\.dem)?$/i, ".dem"), data }];
  }
  if (lower.endsWith(".zst")) {
    const data = zstdDecompress(new Uint8Array(await file.arrayBuffer()));
    return [{ name: file.name.replace(/\.zst$/i, "").replace(/(\.dem)?$/i, ".dem"), data: new Blob([data as BlobPart]) }];
  }
  if (lower.endsWith(".zip")) {
    const entries = unzipSync(new Uint8Array(await file.arrayBuffer()), { filter: (f) => /\.dem$/i.test(f.name) });
    return Object.entries(entries).map(([name, data]) => ({ name: baseName(name), data: new Blob([data as BlobPart]) }));
  }
  if (lower.endsWith(".rar")) {
    const wasmBinary = await (await fetch(unrarWasmUrl)).arrayBuffer();
    const extractor = await createExtractorFromData({ wasmBinary, data: await file.arrayBuffer() });
    const out: Unpacked[] = [];
    const { files } = extractor.extract({ files: (header) => /\.dem$/i.test(header.name) });
    for (const f of files) if (f.extraction) out.push({ name: baseName(f.fileHeader.name), data: new Blob([f.extraction as BlobPart]) });
    return out;
  }
  throw new Error("Not an archive");
}

self.onmessage = (event) => {
  const { id, file } = event.data;
  unpack(file).then(
    (files) => self.postMessage({ id, files }),
    (err: unknown) => self.postMessage({ id, error: err instanceof Error ? err.message : String(err) }),
  );
};

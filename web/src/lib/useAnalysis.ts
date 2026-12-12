import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { DemoMatch, EngineName, EnginePreference, WorkerResponse } from "../engine/types.ts";
import { desktop, type DesktopDemoRef } from "./desktop.ts";
import { DesktopRunner } from "./desktopRunner.ts";
import { cacheKey, getCached, saveToLibrary, type LibraryMeta } from "./library.ts";
import { AnalysisPool, type Runner } from "./pool.ts";

export type DemoStatus = "queued" | "running" | "done" | "error";

export interface DemoEntry {
  id: string;
  /** Browser: the File to read. */
  file?: File;
  /** Desktop app: the demo's path on disk. */
  path?: string;
  /** Identifies the same demo added twice. */
  key: string;
  fileName: string;
  name: string;
  size: number;
  lastModified: number;
  /** Library key (file identity), for the result cache. */
  cacheKey: string;
  /** The result came from the library instead of a fresh analysis. */
  fromLibrary?: boolean;
  status: DemoStatus;
  progress: number;
  stage: string;
  engine?: EngineName;
  ms?: number;
  error?: string;
  fallbackReason?: string;
  match?: DemoMatch;
  addedAt: number;
}

export interface AddResult {
  added: number;
  duplicates: number;
  skipped: number;
}

interface Source {
  file?: File;
  path?: string;
  fileName: string;
  size: number;
  lastModified: number;
}

const isDemo = (name: string) => /\.dem$/i.test(name);

export function useAnalysis(concurrency: number, prefer: EnginePreference, remember: boolean) {
  const rememberRef = useRef(remember);
  rememberRef.current = remember;
  const [demos, setDemos] = useState<DemoEntry[]>([]);
  const runnerRef = useRef<Runner | null>(null);
  const preferRef = useRef(prefer);
  preferRef.current = prefer;
  const demosRef = useRef(demos);

  const commit = useCallback((next: (list: DemoEntry[]) => DemoEntry[]) => {
    // Keep the ref in step right away, so calls made before the next render see the change.
    demosRef.current = next(demosRef.current);
    setDemos(demosRef.current);
  }, []);

  const onMessage = useCallback(
    (msg: WorkerResponse) => {
      commit((list) =>
        list.map((d) => {
          if (d.id !== msg.id) return d;
          switch (msg.type) {
            case "progress":
              return { ...d, status: "running", progress: Math.max(d.progress, msg.fraction), stage: msg.stage };
            case "done":
              if (rememberRef.current) void saveToLibrary({ ...d, key: d.cacheKey }, msg.match);
              return { ...d, status: "done", progress: 1, stage: "Done", match: msg.match, engine: msg.engine, ms: msg.ms, fallbackReason: msg.fallbackReason };
            case "error":
              return { ...d, status: "error", stage: "Failed", error: msg.message };
            default:
              return d;
          }
        }),
      );
    },
    [commit],
  );

  useEffect(() => {
    const runner: Runner = desktop ? new DesktopRunner(desktop, concurrency, onMessage) : new AnalysisPool(concurrency, onMessage);
    runnerRef.current = runner;
    return () => {
      runner.dispose();
      runnerRef.current = null;
    };
    // The runner lives for the whole session; concurrency changes go through resize().
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [onMessage]);

  useEffect(() => {
    runnerRef.current?.resize(concurrency);
  }, [concurrency]);

  const enqueue = useCallback((d: DemoEntry, preferOverride?: EnginePreference) => {
    runnerRef.current?.add({ id: d.id, file: d.file, path: d.path, size: d.size, prefer: preferOverride ?? preferRef.current });
  }, []);

  const addSources = useCallback(
    (sources: Source[]): AddResult => {
      const demoSources = sources.filter((s) => isDemo(s.fileName));
      const known = new Set(demosRef.current.map((d) => d.key));
      const added: DemoEntry[] = [];
      for (const s of [...demoSources].sort((a, b) => a.fileName.localeCompare(b.fileName, undefined, { numeric: true }))) {
        const key = s.path ? s.path.toLowerCase() : `${s.fileName}|${s.size}|${s.lastModified}`;
        if (known.has(key)) continue;
        known.add(key);
        added.push({
          id: crypto.randomUUID(),
          file: s.file,
          path: s.path,
          key,
          fileName: s.fileName,
          name: s.fileName.replace(/\.dem$/i, ""),
          size: s.size,
          lastModified: s.lastModified,
          cacheKey: cacheKey(s),
          status: "queued",
          progress: 0,
          stage: "Waiting",
          addedAt: Date.now(),
        });
      }
      if (added.length) {
        commit((list) => [...list, ...added]);
        for (const d of added) {
          if (!rememberRef.current) {
            enqueue(d);
            continue;
          }
          // Analyzed before: take the remembered result instead.
          void getCached(d.cacheKey).then((match) => {
            if (!demosRef.current.some((x) => x.id === d.id)) return; // removed meanwhile
            if (!match) return enqueue(d);
            commit((list) => list.map((x) => (x.id === d.id ? { ...x, status: "done", progress: 1, stage: "Done", match, engine: match.engine, fromLibrary: true } : x)));
          });
        }
      }
      return { added: added.length, duplicates: demoSources.length - added.length, skipped: sources.length - demoSources.length };
    },
    [commit, enqueue],
  );

  const addFiles = useCallback(
    (files: File[]) =>
      addSources(
        files.map((file) => ({
          // In the desktop app, dropped and picked files have a path on disk: analyze from there.
          file: desktop ? undefined : file,
          path: desktop ? desktop.pathForFile(file) || undefined : undefined,
          fileName: file.name,
          size: file.size,
          lastModified: file.lastModified,
        })),
      ),
    [addSources],
  );

  const addPaths = useCallback(
    (refs: DesktopDemoRef[]) => addSources(refs.map((r) => ({ path: r.path, fileName: r.name, size: r.size, lastModified: r.lastModified }))),
    [addSources],
  );

  /** Adds demos straight from the library, already analyzed. */
  const addFromLibrary = useCallback(
    (items: { meta: LibraryMeta; match: DemoMatch }[]) => {
      const known = new Set(demosRef.current.map((d) => d.cacheKey));
      const added: DemoEntry[] = items
        .filter(({ meta }) => !known.has(meta.key))
        .map(({ meta, match }) => ({
          id: crypto.randomUUID(),
          path: meta.path,
          key: meta.path ? meta.path.toLowerCase() : `${meta.fileName}|${meta.size}|${meta.lastModified}`,
          fileName: meta.fileName,
          name: meta.name,
          size: meta.size,
          lastModified: meta.lastModified,
          cacheKey: meta.key,
          fromLibrary: true,
          status: "done",
          progress: 1,
          stage: "Done",
          match,
          engine: match.engine,
          addedAt: Date.now(),
        }));
      if (added.length) commit((list) => [...list, ...added]);
      return added.length;
    },
    [commit],
  );

  const remove = useCallback(
    (id: string) => {
      runnerRef.current?.cancel(id);
      commit((list) => list.filter((d) => d.id !== id));
    },
    [commit],
  );

  const retry = useCallback(
    (id: string, preferOverride?: EnginePreference) => {
      const d = demosRef.current.find((x) => x.id === id);
      if (!d) return;
      runnerRef.current?.cancel(id);
      commit((list) => list.map((x) => (x.id === id ? { ...x, status: "queued", progress: 0, stage: "Waiting", error: undefined, match: undefined, fallbackReason: undefined, fromLibrary: false } : x)));
      enqueue(d, preferOverride);
    },
    [commit, enqueue],
  );

  const clear = useCallback(() => {
    for (const d of demosRef.current) runnerRef.current?.cancel(d.id);
    commit(() => []);
  }, [commit]);

  const summary = useMemo(() => {
    const total = demos.length;
    const done = demos.filter((d) => d.status === "done").length;
    const failed = demos.filter((d) => d.status === "error").length;
    const active = demos.filter((d) => d.status === "running" || d.status === "queued").length;
    const totalBytes = demos.reduce((s, d) => s + d.size, 0);
    const doneBytes = demos.reduce((s, d) => s + d.size * (d.status === "done" || d.status === "error" ? 1 : d.progress), 0);
    return { total, done, failed, active, fraction: totalBytes ? doneBytes / totalBytes : 0 };
  }, [demos]);

  return { demos, addFiles, addPaths, addFromLibrary, remove, retry, clear, summary };
}

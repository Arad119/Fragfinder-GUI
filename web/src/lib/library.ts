// Remembered demos: analyzed matches kept in IndexedDB, so a demo that was analyzed before opens
// instantly, and the library can list the best moments across everything ever analyzed.
//
// Two stores: "meta" (small, listed often) and "matches" (the full match, read when needed).

import type { DemoMatch, Game } from "../engine/types.ts";

/** Bump when DemoMatch changes shape: older entries are then analyzed again. */
export const MATCH_VERSION = 2;
const DB_NAME = "fragfinder";
const DB_VERSION = 1;

export interface LibraryMeta {
  /** Identifies the file: path or name, plus size and modification time. */
  key: string;
  name: string;
  fileName: string;
  path?: string;
  size: number;
  lastModified: number;
  game: Game;
  map: string;
  rounds: number;
  score: string;
  teams: { a: string; b: string };
  analyzedAt: number;
  version: number;
}

export const cacheKey = (s: { path?: string; fileName: string; size: number; lastModified: number }) =>
  `${s.path ? s.path.toLowerCase() : s.fileName}|${s.size}|${s.lastModified}`;

let dbPromise: Promise<IDBDatabase> | null = null;
function db(): Promise<IDBDatabase> {
  dbPromise ??= new Promise<IDBDatabase>((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      req.result.createObjectStore("meta", { keyPath: "key" });
      req.result.createObjectStore("matches");
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  }).catch((err) => {
    dbPromise = null;
    throw err;
  });
  return dbPromise;
}

function request<T>(req: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

async function tx<T>(stores: string[], mode: IDBTransactionMode, run: (t: IDBTransaction) => Promise<T>): Promise<T> {
  const t = (await db()).transaction(stores, mode);
  const done = new Promise<void>((resolve, reject) => {
    t.oncomplete = () => resolve();
    t.onerror = () => reject(t.error);
    t.onabort = () => reject(t.error);
  });
  const result = await run(t);
  await done;
  return result;
}

function scoreOf(match: DemoMatch): string {
  let a = 0;
  let b = 0;
  for (const r of match.rounds) {
    if (r.winnerSide === 0) continue;
    if (r.winnerSide === r.teamASide) a++;
    else b++;
  }
  return `${a}:${b}`;
}

export async function getCached(key: string): Promise<DemoMatch | null> {
  try {
    return await tx(["meta", "matches"], "readonly", async (t) => {
      const meta = await request<LibraryMeta | undefined>(t.objectStore("meta").get(key));
      if (!meta || meta.version !== MATCH_VERSION) return null;
      return (await request<DemoMatch | undefined>(t.objectStore("matches").get(key))) ?? null;
    });
  } catch {
    return null;
  }
}

export async function saveToLibrary(source: { key: string; name: string; fileName: string; path?: string; size: number; lastModified: number }, match: DemoMatch): Promise<void> {
  const meta: LibraryMeta = {
    key: source.key,
    name: source.name,
    fileName: source.fileName,
    ...(source.path ? { path: source.path } : {}),
    size: source.size,
    lastModified: source.lastModified,
    game: match.game,
    map: match.map,
    rounds: match.rounds.length,
    score: scoreOf(match),
    teams: match.teams,
    analyzedAt: Date.now(),
    version: MATCH_VERSION,
  };
  try {
    await tx(["meta", "matches"], "readwrite", async (t) => {
      t.objectStore("meta").put(meta);
      t.objectStore("matches").put(match, meta.key);
    });
  } catch (err) {
    console.warn("Couldn't remember this demo:", err);
  }
}

export async function listLibrary(): Promise<LibraryMeta[]> {
  try {
    const all = await tx(["meta"], "readonly", (t) => request<LibraryMeta[]>(t.objectStore("meta").getAll()));
    return all.filter((m) => m.version === MATCH_VERSION).sort((a, b) => b.lastModified - a.lastModified);
  } catch {
    return [];
  }
}

export async function loadMatches(keys: string[]): Promise<Map<string, DemoMatch>> {
  const out = new Map<string, DemoMatch>();
  await tx(["matches"], "readonly", async (t) => {
    const store = t.objectStore("matches");
    await Promise.all(keys.map(async (k) => {
      const m = await request<DemoMatch | undefined>(store.get(k));
      if (m) out.set(k, m);
    }));
  });
  return out;
}

export async function removeFromLibrary(keys: string[]): Promise<void> {
  await tx(["meta", "matches"], "readwrite", async (t) => {
    for (const k of keys) {
      t.objectStore("meta").delete(k);
      t.objectStore("matches").delete(k);
    }
  });
}

export async function clearLibrary(): Promise<void> {
  await tx(["meta", "matches"], "readwrite", async (t) => {
    t.objectStore("meta").clear();
    t.objectStore("matches").clear();
  });
}

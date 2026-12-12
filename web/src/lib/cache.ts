// "Clear cache" in Settings. Clears what Fragfinder can download or work out again, never what
// the user made: settings, saved highlights, demo names, marks and favourites are kept.
//
//   - the pro player list (normally kept for 12 hours) and the player photos;
//   - desktop app: its download cache (photos, flags) and compiled code cache;
//   - optionally the library: remembered demos, which are analyzed again when next opened.

import { desktop } from "./desktop.ts";
import { clearLibrary, listLibrary } from "./library.ts";
import { forgetProPlayers, type ProPlayer } from "./proPlayers.ts";

export interface CacheInfo {
  /** Bytes this site or app stores on the device, when the browser says. */
  usage: number | null;
  /** Remembered demos in the library. */
  demos: number;
}

export async function cacheInfo(): Promise<CacheInfo> {
  const [estimate, demos] = await Promise.all([
    navigator.storage?.estimate?.().catch(() => null) ?? Promise.resolve(null),
    listLibrary().then((l) => l.length, () => 0),
  ]);
  return { usage: estimate?.usage ?? null, demos };
}

/** Clears the cache; with library, the remembered demos too. Resolves with the fresh pro list. */
export async function clearCache({ library }: { library: boolean }): Promise<ProPlayer[] | null> {
  await Promise.all([desktop?.clearCache?.().catch(() => {}), library ? clearLibrary() : null]);
  return forgetProPlayers().catch(() => null);
}

export function formatBytes(bytes: number): string {
  if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024))} KB`;
  if (bytes < 1024 ** 3) return `${Math.round(bytes / 1024 / 1024)} MB`;
  return `${(bytes / 1024 ** 3).toFixed(1)} GB`;
}

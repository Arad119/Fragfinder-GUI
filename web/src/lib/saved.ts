// Saved highlights: the ones you picked out, findable later across all your demos (Library →
// Saved), even when the demo isn't in the list. Each keeps a copy of the highlight, so the
// demo doesn't need to be analyzed again to show it.

import type { Frag } from "../engine/highlights.ts";
import { localStore } from "./localStore.ts";

export interface SavedHighlight {
  /** The demo file name and the highlight: the same key as "mark as recorded". */
  id: string;
  savedAt: number;
  demoName: string;
  /** Library key of the demo, to add it back to the list. */
  libKey?: string;
  map: string;
  game?: string;
  /** The demo file's date. */
  date?: number;
  frag: Frag;
}

const store = localStore<Record<string, SavedHighlight>>("fragfinder.saved.v1", {});

export const useSaved = store.use;

export const savedId = (demoName: string, frag: Pick<Frag, "key">) => `${demoName}|${frag.key}`;

export function toggleSaved(item: Omit<SavedHighlight, "id" | "savedAt">) {
  const id = savedId(item.demoName, item.frag);
  store.set((all) => {
    if (all[id]) {
      const { [id]: _, ...rest } = all;
      return rest;
    }
    return { ...all, [id]: { ...item, id, savedAt: Date.now() } };
  });
}

export function unsave(id: string) {
  store.set((all) => {
    const { [id]: _, ...rest } = all;
    return rest;
  });
}

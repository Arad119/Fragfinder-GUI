// Your own names for demos ("Ancient comeback vs. friends"), shown instead of the file name.
// The file itself keeps its name: playdemo and the highlight lines still use it.
// Names are kept by library key (the file's identity), so they stay with the demo.

import { localStore } from "./localStore.ts";

const names = localStore<Record<string, string>>("fragfinder.demoNames.v1", {});

export const useDemoNames = names.use;

/** An empty name goes back to the file name. */
export function renameDemo(key: string, name: string) {
  const clean = name.trim().slice(0, 120);
  names.set((all) => {
    const { [key]: _, ...rest } = all;
    return clean ? { ...rest, [key]: clean } : rest;
  });
}

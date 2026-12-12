// "Mark as recorded": each recorded highlight gets the next running number, which replaces the
// "x._" placeholder of its line, so the line works as the file name of the recorded clip
// ("07_s1mple_4k-AWP_..."). Marks are kept per demo and highlight, across sessions.

import { useCallback, useEffect, useState } from "react";
import type { Frag } from "../engine/highlights.ts";

const KEY = "fragfinder.recorded.v1";
type Marks = Record<string, number>;

function load(): Marks {
  try {
    return JSON.parse(localStorage.getItem(KEY) ?? "{}") as Marks;
  } catch {
    return {};
  }
}

export const markKey = (demoName: string, frag: Pick<Frag, "key">) => `${demoName}|${frag.key}`;

export function lineWithMark(line: string, mark: number | undefined): string {
  return mark === undefined ? line : `${String(mark).padStart(2, "0")}_${line.slice(3)}`;
}

export function useMarks() {
  const [marks, setMarks] = useState<Marks>(load);

  useEffect(() => {
    try {
      localStorage.setItem(KEY, JSON.stringify(marks));
    } catch {
      // ignore
    }
  }, [marks]);

  // Other windows (a second tab) can mark too.
  useEffect(() => {
    const onStorage = (e: StorageEvent) => e.key === KEY && setMarks(load());
    window.addEventListener("storage", onStorage);
    return () => window.removeEventListener("storage", onStorage);
  }, []);

  const toggle = useCallback((key: string) => {
    setMarks((m) => {
      if (key in m) {
        const { [key]: _, ...rest } = m;
        return rest;
      }
      const next = Object.values(m).reduce((max, n) => Math.max(max, n), 0) + 1;
      return { ...m, [key]: next };
    });
  }, []);

  const clearAll = useCallback(() => setMarks({}), []);

  return { marks, toggle, clearAll };
}

// A small value kept in localStorage that every component sees at once (and other tabs too).

import { useSyncExternalStore } from "react";

export interface LocalStore<T> {
  get(): T;
  set(update: (value: T) => T): void;
  use(): T;
}

export function localStore<T>(key: string, fallback: T): LocalStore<T> {
  const read = (): T => {
    try {
      const raw = localStorage.getItem(key);
      return raw ? (JSON.parse(raw) as T) : fallback;
    } catch {
      return fallback;
    }
  };
  let value = read();
  const listeners = new Set<() => void>();
  const emit = () => listeners.forEach((l) => l());

  if (typeof window !== "undefined") {
    window.addEventListener("storage", (e) => {
      if (e.key !== key) return;
      value = read();
      emit();
    });
  }

  const subscribe = (l: () => void) => {
    listeners.add(l);
    return () => listeners.delete(l);
  };

  return {
    get: () => value,
    set(update) {
      value = update(value);
      try {
        localStorage.setItem(key, JSON.stringify(value));
      } catch {
        // Storage full or blocked: the change still holds for this session.
      }
      emit();
    },
    use: () => useSyncExternalStore(subscribe, () => value),
  };
}

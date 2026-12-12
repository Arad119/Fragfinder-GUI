import { useEffect, useState } from "react";
import { DEFAULT_RULES, type HighlightRules } from "../engine/highlights.ts";
import type { EnginePreference } from "../engine/types.ts";
import { desktop } from "./desktop.ts";
import { defaultConcurrency } from "./pool.ts";

export type Theme = "system" | "light" | "dark";
export type SortBy = "round" | "type" | "player" | "weapon";
export type GroupBy = "demo" | "player";

export interface SavedPlayer {
  steamId: string;
  name: string;
}

export interface Stack {
  id: string;
  name: string;
  players: SavedPlayer[];
}

export interface Settings {
  theme: Theme;
  engine: EnginePreference;
  concurrency: number;
  /** Steam IDs whose highlights are shown. Empty: everyone. */
  players: string[];
  /** Names for the chosen Steam IDs, when known. */
  playerNames: Record<string, string>;
  favorites: SavedPlayer[];
  stacks: Stack[];
  rules: HighlightRules;
  /** Add spec_player to copied commands, so the demo switches to the player's view. */
  specPlayer: boolean;
  sortBy: SortBy;
  groupBy: GroupBy;
  /** Keep analyzed demos, so they open instantly next time and count towards the library. */
  rememberDemos: boolean;
  /** Desktop app: whether to look for new versions on start and offer them. */
  updateNotices: boolean;
  /** Desktop app: a version the user chose to skip. */
  skippedVersion: string | null;
}

const KEY = "fragfinder.settings.v1";

function load(): Settings {
  const defaults: Settings = {
    theme: "system",
    engine: "auto",
    concurrency: defaultConcurrency(),
    players: [],
    playerNames: {},
    favorites: [],
    stacks: [],
    rules: DEFAULT_RULES,
    specPlayer: true,
    sortBy: "round",
    groupBy: "demo",
    rememberDemos: true,
    updateNotices: true,
    skippedVersion: null,
  };
  try {
    const stored = JSON.parse(localStorage.getItem(KEY) ?? "{}") as Partial<Settings> & { playerFilter?: string; playerLabel?: string | null };
    // Before favorites and stacks, a single player was stored as playerFilter / playerLabel.
    if (stored.playerFilter && !stored.players) {
      stored.players = [stored.playerFilter];
      stored.playerNames = stored.playerLabel ? { [stored.playerFilter]: stored.playerLabel } : {};
    }
    delete stored.playerFilter;
    delete stored.playerLabel;
    return { ...defaults, ...stored, rules: { ...DEFAULT_RULES, ...stored.rules } };
  } catch {
    return defaults;
  }
}

export function useSettings() {
  const [settings, setSettings] = useState<Settings>(load);

  useEffect(() => {
    try {
      localStorage.setItem(KEY, JSON.stringify(settings));
    } catch {
      // ignore
    }
  }, [settings]);

  useEffect(() => {
    const root = document.documentElement;
    const media = window.matchMedia("(prefers-color-scheme: dark)");
    const apply = () => {
      const dark = settings.theme === "dark" || (settings.theme === "system" && media.matches);
      root.dataset.theme = dark ? "dark" : "light";
      document.querySelector('meta[name="theme-color"]')?.setAttribute("content", dark ? "#0a0a0c" : "#fafafa");
      desktop?.setTheme(dark ? "dark" : "light");
    };
    apply();
    media.addEventListener("change", apply);
    return () => media.removeEventListener("change", apply);
  }, [settings.theme]);

  const update = (patch: Partial<Settings>) => setSettings((s) => ({ ...s, ...patch }));
  return [settings, update] as const;
}

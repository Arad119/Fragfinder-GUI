// Highlight kinds and style tags as the interface names and filters them.

import type { Frag, StyleTag } from "../engine/highlights.ts";

export type KindFilter = "all" | "ace" | "4k" | "3k" | "2k" | "clutch" | "style" | "special" | "moment";

export const KIND_FILTERS: { id: KindFilter; label: string }[] = [
  { id: "all", label: "All" },
  { id: "ace", label: "Aces" },
  { id: "4k", label: "4k" },
  { id: "3k", label: "3k" },
  { id: "2k", label: "2k" },
  { id: "clutch", label: "Clutches" },
  { id: "style", label: "Style" },
  { id: "special", label: "Knife & Zeus" },
  { id: "moment", label: "Moments" },
];

export const inKind = (f: Frag, kind: KindFilter) =>
  kind === "all" ||
  (kind === "style" ? f.styles.length > 0 || f.kind === "style" : kind === "special" ? f.kind === "knife" || f.kind === "zeus" : f.kind === kind);

export const STYLE_LABELS: Record<StyleTag, string> = {
  noscope: "noscope",
  smoke: "through smoke",
  wallbang: "wallbang",
  jump: "jumping",
  blind: "while flashed",
  collateral: "collateral",
};

/** How impressive a highlight is, for "your best moments". */
export function momentScore(f: Frag): number {
  const base: Record<Frag["kind"], number> = { ace: 100, "4k": 75, clutch: 0, "3k": 40, "2k": 12, moment: 45, style: 20, knife: 30, zeus: 22 };
  let s = base[f.kind];
  if (f.kind === "clutch") s = [0, 25, 45, 65, 85, 98][f.clutchOpponents ?? 1] + f.killAmount * 2;
  if (f.speed === "fast") s += 8;
  if (f.clutchHp !== undefined) s += 6;
  if (f.pistolRound && f.kind === "ace") s += 10;
  s += f.styles.length * 6;
  s += f.kills.filter((k) => k.headshot).length;
  return s;
}

/** Words a search box matches a highlight on. */
export const searchText = (f: Frag, ...extra: (string | undefined)[]) =>
  [f.player, f.team, f.label, f.weapons, ...f.styles.map((s) => STYLE_LABELS[s]), ...f.kills.map((k) => k.victim), `r${f.round}`, ...extra]
    .filter(Boolean)
    .join(" ")
    .toLowerCase();

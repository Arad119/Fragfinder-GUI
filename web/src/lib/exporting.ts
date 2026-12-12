// CSV and JSON exports of the highlights, for spreadsheets and video editors.

import type { DemoHighlights, Frag } from "../engine/highlights.ts";
import { exportOrder } from "../engine/highlights.ts";
import { lineWithMark } from "./marks.ts";

type MarkOf = (demo: DemoHighlights, frag: Frag) => number | undefined;

const csvCell = (v: unknown) => {
  const s = v === undefined || v === null ? "" : String(v);
  return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};

export function toCsv(demos: DemoHighlights[], markOf: MarkOf): string {
  const header = ["demo", "map", "round", "round_time", "tick", "type", "label", "player", "steam_id", "team", "kills", "weapons", "tags", "recorded", "line"];
  const rows = [header.join(",")];
  for (const d of demos) {
    for (const f of exportOrder(d.frags)) {
      const mark = markOf(d, f);
      const tags = [f.speed, ...f.styles, f.antieco ? "anti-eco" : "", f.pistolRound ? "pistol round" : "", f.clutchHp !== undefined ? `${f.clutchHp} hp` : ""].filter(Boolean).join(" ");
      rows.push(
        [d.demoName, d.map, f.round, f.roundTime, f.tick, f.kind, f.label, f.player, f.steamId, f.team, f.killAmount, f.weapons, tags, mark ?? "", lineWithMark(f.line, mark)]
          .map(csvCell)
          .join(","),
      );
    }
  }
  return rows.join("\r\n") + "\r\n";
}

export function toJson(demos: DemoHighlights[], markOf: MarkOf): string {
  return JSON.stringify(
    {
      generator: "Fragfinder",
      demos: demos.map((d) => ({
        demo: d.demoName,
        map: d.map,
        game: d.game,
        rounds: d.roundCount,
        highlights: exportOrder(d.frags).map((f) => {
          const mark = markOf(d, f);
          return { ...f, recorded: mark ?? null, line: lineWithMark(f.line, mark) };
        }),
      })),
    },
    null,
    2,
  );
}

import { useMemo } from "react";
import type { DemoMatch } from "../engine/types.ts";
import { scoreboard } from "../lib/stats.ts";

interface Props {
  match: DemoMatch;
  highlight: Set<string>;
  onPick: (steamId: string, name: string) => void;
}

export function Scoreboard({ match, highlight, onPick }: Props) {
  const rows = useMemo(() => scoreboard(match), [match]);
  const teams: ["A" | "B", string][] = [
    ["A", match.teams.a],
    ["B", match.teams.b],
  ];
  return (
    <div className="scoreboard">
      {teams.map(([letter, name]) => {
        const list = rows.filter((r) => r.team === letter);
        if (list.length === 0) return null;
        return (
          <table key={letter}>
            <thead>
              <tr>
                <th className="sb-name">{name}</th>
                <th title="Kills">K</th>
                <th title="Deaths">D</th>
                <th title="Assists">A</th>
                <th title="Kills minus deaths">+/-</th>
                <th title="Headshot percentage">HS%</th>
                <th title="Average damage per round">ADR</th>
                <th title="Clutches won">Clutch</th>
                <th title="Rounds with 3 or more kills">3k+</th>
              </tr>
            </thead>
            <tbody>
              {list.map((r) => (
                <tr key={r.steamId} className={highlight.has(r.steamId) ? "is-picked" : ""}>
                  <td className="sb-name">
                    <button onClick={() => onPick(r.steamId, r.name)} title="Show only this player's highlights">
                      {r.name}
                    </button>
                  </td>
                  <td>{r.kills}</td>
                  <td>{r.deaths}</td>
                  <td>{r.assists}</td>
                  <td className={r.kills - r.deaths > 0 ? "pos" : r.kills - r.deaths < 0 ? "neg" : ""}>{r.kills - r.deaths > 0 ? `+${r.kills - r.deaths}` : r.kills - r.deaths}</td>
                  <td>{r.kills ? Math.round((r.headshots / r.kills) * 100) : 0}</td>
                  <td>{Math.round(r.adr)}</td>
                  <td>{r.clutchesWon || ""}</td>
                  <td>{r.multiKills || ""}</td>
                </tr>
              ))}
            </tbody>
          </table>
        );
      })}
    </div>
  );
}

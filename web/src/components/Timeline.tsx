import type { RoundSummary } from "../lib/stats.ts";

interface Props {
  rounds: RoundSummary[];
  teams: { a: string; b: string };
  /** Highlights per round number. */
  counts: Map<number, number>;
  selected: number | null;
  onSelect: (round: number | null) => void;
}

/** One cell per round, colored by the winner, with a dot per highlight. Click to show only that round. */
export function Timeline({ rounds, teams, counts, selected, onSelect }: Props) {
  if (rounds.length === 0) return null;
  return (
    <div className="timeline" role="group" aria-label="Rounds">
      <div className="timeline-teams">
        <span className="tl-team tl-a">{teams.a}</span>
        <span className="tl-team tl-b">{teams.b}</span>
      </div>
      <div className="timeline-rounds">
        {rounds.map((r) => {
          const n = counts.get(r.number) ?? 0;
          const winner = r.winner === "A" ? teams.a : r.winner === "B" ? teams.b : "Nobody";
          return (
            <button
              key={r.number}
              className={`tl-round tl-win-${r.winner || "none"}${selected === r.number ? " is-selected" : ""}${n ? " has-frags" : ""}${r.halfEnd ? " half-end" : ""}`}
              title={`Round ${r.number} · ${winner} won · ${r.scoreA}:${r.scoreB}${n ? ` · ${n} highlight${n === 1 ? "" : "s"}` : ""}`}
              aria-label={`Round ${r.number}, ${winner} won${n ? `, ${n} highlights` : ""}`}
              aria-pressed={selected === r.number}
              onClick={() => onSelect(selected === r.number ? null : r.number)}
            >
              <span className="tl-bar" />
              {n > 0 && <span className="tl-dots">{n > 3 ? "•••" : "•".repeat(n)}</span>}
            </button>
          );
        })}
      </div>
    </div>
  );
}

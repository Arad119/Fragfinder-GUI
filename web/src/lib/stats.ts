// Per-player scoreboard and the round-by-round summary of a match.

import type { DemoMatch, Side } from "../engine/types.ts";

export interface ScoreRow {
  steamId: string;
  name: string;
  team: "A" | "B" | "";
  kills: number;
  deaths: number;
  assists: number;
  headshots: number;
  /** Average damage per round, to enemies only. */
  adr: number;
  clutchesWon: number;
  /** Rounds with 3 or more kills. */
  multiKills: number;
}

export interface RoundSummary {
  number: number;
  /** Winning team: "A" or "B". */
  winner: "A" | "B" | "";
  winnerSide: Side;
  scoreA: number;
  scoreB: number;
  /** Rounds after which the teams swap sides (shown as a gap). */
  halfEnd: boolean;
}

const validKill = (k: DemoMatch["kills"][number]) => k.killerId && k.killerId !== k.victimId && k.killerSide !== k.victimSide && k.weapon !== "World";

export function scoreboard(match: DemoMatch): ScoreRow[] {
  const rows = new Map<string, ScoreRow>();
  const row = (steamId: string, name = "") => {
    let r = rows.get(steamId);
    if (!r) {
      const p = match.players.find((x) => x.steamId === steamId);
      r = { steamId, name: p?.name ?? name, team: p?.team ?? "", kills: 0, deaths: 0, assists: 0, headshots: 0, adr: 0, clutchesWon: 0, multiKills: 0 };
      rows.set(steamId, r);
    }
    return r;
  };
  for (const p of match.players) if (p.steamId) row(p.steamId);

  const starts = new Map(match.rounds.map((r) => [r.number, r.startTick]));
  const killsPerRound = new Map<string, number>();
  for (const k of match.kills) {
    const start = starts.get(k.round);
    if (start === undefined || k.tick < start) continue; // warmup / knife round
    if (k.victimId) row(k.victimId, k.victim).deaths++;
    if (!validKill(k)) continue;
    const killer = row(k.killerId, k.killer);
    killer.kills++;
    if (k.headshot) killer.headshots++;
    if (k.assisterId && k.assisterId !== k.killerId) row(k.assisterId).assists++;
    const key = `${k.round}:${k.killerId}`;
    killsPerRound.set(key, (killsPerRound.get(key) ?? 0) + 1);
  }
  for (const [key, n] of killsPerRound) if (n >= 3) row(key.split(":")[1]).multiKills++;

  // Damage: health lost, counted from 100 at the start of each round, to enemies only.
  const health = new Map<string, number>();
  const damage = new Map<string, number>();
  for (const h of match.hurts ?? []) {
    if (!starts.has(h.round)) continue;
    const key = `${h.round}:${h.victimId}`;
    const before = health.get(key) ?? 100;
    const lost = Math.max(0, before - h.health);
    health.set(key, h.health);
    if (!h.attackerId || h.attackerSide === h.victimSide) continue;
    damage.set(h.attackerId, (damage.get(h.attackerId) ?? 0) + lost);
  }
  const rounds = Math.max(1, match.rounds.length);
  for (const [id, dmg] of damage) if (rows.has(id)) rows.get(id)!.adr = dmg / rounds;

  for (const c of match.clutches) if (c.won && rows.has(c.clutcherId)) rows.get(c.clutcherId)!.clutchesWon++;

  return [...rows.values()].filter((r) => r.kills + r.deaths + r.assists > 0).sort((a, b) => b.kills - a.kills || a.deaths - b.deaths);
}

export function roundSummaries(match: DemoMatch): RoundSummary[] {
  let a = 0;
  let b = 0;
  return match.rounds.map((r, i) => {
    const winner = r.winnerSide === 0 ? "" : r.winnerSide === r.teamASide ? "A" : "B";
    if (winner === "A") a++;
    if (winner === "B") b++;
    const next = match.rounds[i + 1];
    return { number: r.number, winner, winnerSide: r.winnerSide, scoreA: a, scoreB: b, halfEnd: Boolean(next && next.teamASide !== r.teamASide) };
  });
}

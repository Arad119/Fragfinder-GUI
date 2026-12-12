// Builds a DemoMatch from demoparser2 output (CS2 only).
//
// demoparser2 gives raw game events and player snapshots, so this module reproduces the parts of
// cs-demo-analyzer's logic Fragfinder relies on: round boundaries, team identity across side
// swaps, team economy types and clutch detection. scripts/smoke.mjs compares the result against
// the Go engine.

import type { DemoMatch, EconomyType, MatchClutch, MatchDefuse, MatchHurt, MatchKill, MatchPlant, MatchPlayer, MatchRound, Side } from "./types.ts";
import { weaponInfo } from "./weapons.ts";

export const CS2_EVENTS = [
  "player_death",
  "player_hurt",
  "bomb_planted",
  "bomb_defused",
  "round_start",
  "round_freeze_end",
  "round_end",
  "round_officially_ended",
  "begin_new_match",
];
export const CS2_EVENT_PLAYER_PROPS = ["team_num", "flash_duration"];
export const CS2_EVENT_OTHER_PROPS = ["total_rounds_played", "is_warmup_period", "team_clan_name"];
export const CS2_TICK_PROPS = ["team_num", "is_alive", "current_equip_value", "balance", "clan_name", "flash_duration"];

/** cs-demo-analyzer computes team economies this many seconds after the freeze time ended. */
const ECONOMY_DELAY_SECONDS = 7;
const CS2_TICKRATE = 64;

export type RawEvent = Record<string, unknown> & { tick: number; event_name: string };
export type RawTickRow = Record<string, unknown> & { tick: number; steamid?: string; name?: string };

interface WorkingRound {
  number: number;
  startTick: number;
  freezeEndTick: number;
  endTick: number;
  officialEndTick: number;
  winnerSide: Side;
  ctName: string;
  tName: string;
  deaths: RawEvent[];
  hurts: RawEvent[];
  plants: RawEvent[];
  defuses: RawEvent[];
}

const str = (v: unknown) => (v === undefined || v === null ? "" : String(v));
const num = (v: unknown) => (typeof v === "number" ? v : Number(v ?? 0) || 0);
const side = (v: unknown): Side => {
  const n = num(v);
  return n === 2 || n === 3 ? n : 0;
};
const other = (s: Side): Side => (s === 2 ? 3 : s === 3 ? 2 : 0);

/** Step 1: round boundaries and which deaths belong to which round. */
export function buildRounds(events: RawEvent[]): WorkingRound[] {
  const sorted = [...events].sort((a, b) => a.tick - b.tick);
  let matchStart = 0;
  for (const e of sorted) if (e.event_name === "begin_new_match") matchStart = e.tick;

  const rounds: WorkingRound[] = [];
  let current: WorkingRound | null = null;

  const open = (e: RawEvent) => {
    const number = num(e.total_rounds_played) + 1;
    // A restart or a backup restore replays round numbers: drop the rounds it replaces.
    for (let i = rounds.length - 1; i >= 0; i--) if (rounds[i].number >= number) rounds.splice(i, 1);
    current = {
      number,
      startTick: e.tick,
      freezeEndTick: -1,
      endTick: -1,
      officialEndTick: -1,
      winnerSide: 0,
      ctName: str(e.ct_team_clan_name),
      tName: str(e.t_team_clan_name),
      deaths: [],
      hurts: [],
      plants: [],
      defuses: [],
    };
    rounds.push(current);
  };

  for (const e of sorted) {
    if (e.tick < matchStart || e.is_warmup_period === true) continue;
    switch (e.event_name) {
      case "begin_new_match":
      case "round_start": {
        const c = current as WorkingRound | null;
        // begin_new_match and round_start usually share a tick: open the round only once.
        if (c && c.endTick === -1 && c.deaths.length === 0 && c.freezeEndTick === -1 && e.tick - c.startTick < 64) break;
        if (c && c.endTick === -1) rounds.splice(rounds.indexOf(c), 1); // aborted round
        open(e);
        break;
      }
      case "round_freeze_end": {
        if (!current) open(e);
        const c = current as unknown as WorkingRound;
        if (c.freezeEndTick === -1) c.freezeEndTick = e.tick;
        break;
      }
      case "round_end": {
        const c = current as WorkingRound | null;
        const winner = str(e.winner).toUpperCase();
        if (!c || c.endTick !== -1) break;
        if (winner !== "CT" && winner !== "T") break; // draws / restarts are not real rounds
        c.endTick = e.tick;
        c.winnerSide = winner === "CT" ? 3 : 2;
        // Team entity names are reliable once the round is played (round_start can still carry
        // the names from before a half-time side swap).
        c.ctName = str(e.ct_team_clan_name) || c.ctName;
        c.tName = str(e.t_team_clan_name) || c.tName;
        break;
      }
      case "round_officially_ended": {
        const c = current as WorkingRound | null;
        if (c && c.endTick !== -1) {
          c.officialEndTick = e.tick;
          current = null;
        }
        break;
      }
      case "player_death": {
        const c = current as WorkingRound | null;
        if (c) c.deaths.push(e);
        break;
      }
      case "player_hurt":
      case "bomb_planted":
      case "bomb_defused": {
        const c = current as WorkingRound | null;
        if (!c) break;
        (e.event_name === "player_hurt" ? c.hurts : e.event_name === "bomb_planted" ? c.plants : c.defuses).push(e);
        break;
      }
    }
  }

  return rounds
    .filter((r) => r.endTick !== -1)
    .map((r) => ({ ...r, freezeEndTick: r.freezeEndTick === -1 ? r.startTick : r.freezeEndTick }))
    .sort((a, b) => a.number - b.number);
}

/**
 * Ticks at which player snapshots are needed: freeze time end (alive players), the economy tick,
 * and, for each kill by a player who had been flashed, the ticks the flash could have lasted, to
 * find when it started (see killerBlind).
 */
export function snapshotTicks(rounds: WorkingRound[], events: RawEvent[] = [], tickrate = CS2_TICKRATE): number[] {
  const ticks = new Set<number>();
  for (const r of rounds) {
    ticks.add(r.freezeEndTick);
    ticks.add(economyTick(r, tickrate));
  }
  for (const e of events) {
    const flash = num(e.attacker_flash_duration);
    if (e.event_name !== "player_death" || flash <= 0) continue;
    for (let t = Math.max(0, e.tick - Math.ceil(flash * tickrate) - 1); t <= e.tick; t++) ticks.add(t);
  }
  return [...ticks].sort((a, b) => a - b);
}

const economyTick = (r: WorkingRound, tickrate: number) =>
  Math.min(r.freezeEndTick + ECONOMY_DELAY_SECONDS * tickrate, r.endTick);

function teamEconomy(
  rows: RawTickRow[],
  teamSide: Side,
  isPistolRound: boolean,
  previousWinner: Side | null,
): EconomyType {
  if (isPistolRound) return "pistol";
  const members = rows.filter((p) => side(p.team_num) === teamSide);
  const n = members.length;
  if (n === 0) return "";
  const equipment = members.reduce((sum, p) => sum + num(p.current_equip_value), 0);
  if (equipment <= 1000 * n) return "eco";
  if (equipment >= (teamSide === 2 ? 4000 : 4500) * n) return "full";
  const money = members.reduce((sum, p) => sum + num(p.balance), 0);
  if (previousWinner !== null && previousWinner !== teamSide && money < 400 * n) return "force-buy";
  return "semi";
}

/** cs-demo-analyzer's team name rule: a clan tag shared by more than half of the team, else the team's clan name. */
function teamNameFrom(rows: RawTickRow[], teamSide: Side, fallback: string): string {
  const members = rows.filter((p) => side(p.team_num) === teamSide);
  const counts = new Map<string, number>();
  let best = "";
  for (const m of members) {
    const tag = str(m.clan_name);
    if (!tag) continue;
    counts.set(tag, (counts.get(tag) ?? 0) + 1);
    if ((counts.get(tag) ?? 0) > (counts.get(best) ?? 0)) best = tag;
  }
  if (best && (counts.get(best) ?? 0) * 2 > members.length) return best;
  return fallback;
}

export function buildCs2Match(events: RawEvent[], tickRows: RawTickRow[], mapName: string): DemoMatch {
  const tickrate = CS2_TICKRATE;
  const rounds = buildRounds(events);

  const rowsByTick = new Map<number, RawTickRow[]>();
  for (const row of tickRows) {
    if (!row.steamid || row.steamid === "0") continue;
    const list = rowsByTick.get(row.tick);
    if (list) list.push(row);
    else rowsByTick.set(row.tick, [row]);
  }
  const rowsAt = (tick: number) => rowsByTick.get(tick) ?? [];

  // Team identity: team A is the team that started on CT. Track each player's team so it
  // survives half-time side swaps and substitutions.
  const playerTeam = new Map<string, "A" | "B">();
  const playerName = new Map<string, string>();
  const outRounds: MatchRound[] = [];
  const kills: MatchKill[] = [];
  const clutches: MatchClutch[] = [];
  const hurts: MatchHurt[] = [];
  const plants: MatchPlant[] = [];
  const defuses: MatchDefuse[] = [];
  const names = { A: new Map<string, number>(), B: new Map<string, number>() };
  const vote = (team: "A" | "B", name: string) => name && names[team].set(name, (names[team].get(name) ?? 0) + 1);

  // Whether a killer was blind, by cs-demo-analyzer's rule: the player's flash duration, counted
  // from the tick it was last set, has not run out yet. The game event's own flag only covers
  // heavy flashes, and recent demos have no player_blind events, so the flash value is read
  // instead: snapshotTicks asked for every tick the flash could have lasted.
  const flashAt = (id: string, tick: number) => num(rowsAt(tick).find((p) => str(p.steamid) === id)?.flash_duration);
  const blindAt = (id: string, tick: number, flash: number) => {
    if (flash <= 0) return false;
    let start = tick;
    while (start > 0 && rowsByTick.has(start - 1) && flashAt(id, start - 1) === flash) start--;
    return flash - (tick - start) / tickrate > 0;
  };

  let previousTeamASide: Side = 0;
  let sideSwaps = 0;
  let previousWinner: Side | null = null;

  for (const [index, r] of rounds.entries()) {
    const startRows = rowsAt(r.freezeEndTick).filter((p) => side(p.team_num) !== 0);
    const econRows = rowsAt(economyTick(r, tickrate)).filter((p) => side(p.team_num) !== 0);
    const roster = econRows.length ? econRows : startRows;

    // Which side is team A on this round?
    let teamASide: Side;
    if (index === 0 || previousTeamASide === 0) {
      teamASide = 3;
    } else {
      let votesSame = 0;
      let votesSwap = 0;
      for (const p of roster) {
        const known = playerTeam.get(str(p.steamid));
        if (!known) continue;
        const sideOfA = known === "A" ? side(p.team_num) : other(side(p.team_num));
        if (sideOfA === previousTeamASide) votesSame++;
        else votesSwap++;
      }
      teamASide = votesSwap > votesSame ? other(previousTeamASide) : previousTeamASide;
    }
    const swapped = index > 0 && teamASide !== previousTeamASide;
    if (swapped) sideSwaps++;
    for (const p of roster) {
      const id = str(p.steamid);
      playerTeam.set(id, side(p.team_num) === teamASide ? "A" : "B");
      if (p.name) playerName.set(id, str(p.name));
    }

    // Pistol rounds: the first round of each regulation half (overtime halves are not pistol rounds).
    const isPistol = index === 0 || (swapped && sideSwaps === 1);
    const teamBSide = other(teamASide);
    const ecoA = teamEconomy(econRows, teamASide, isPistol, index === 0 ? null : previousWinner);
    const ecoB = teamEconomy(econRows, teamBSide, isPistol, index === 0 ? null : previousWinner);

    const teamAEntityName = teamASide === 3 ? r.ctName : r.tName;
    const teamBEntityName = teamASide === 3 ? r.tName : r.ctName;
    const teamAName = teamNameFrom(roster, teamASide, teamAEntityName);
    const teamBName = teamNameFrom(roster, teamBSide, teamBEntityName);
    vote("A", teamAName);
    vote("B", teamBName);

    outRounds.push({
      number: r.number,
      startTick: r.startTick,
      freezeEndTick: r.freezeEndTick,
      endTick: r.endTick,
      winnerSide: r.winnerSide,
      teamASide,
      ecoA,
      ecoB,
    });


    // Clutch detection, following cs-demo-analyzer: after each death, if a side has exactly one
    // player alive, that player is in a 1vX; a second 1v1 clutch can start later in the round.
    const alive = new Map<string, Side>();
    for (const p of startRows) if (p.is_alive !== false) alive.set(str(p.steamid), side(p.team_num));
    let clutch1: MatchClutch | null = null;
    let clutch2: MatchClutch | null = null;

    for (const d of r.deaths) {
      const killerSide = side(d.attacker_team_num);
      const victimSide = side(d.user_team_num);
      const [weapon, weaponType] = weaponInfo(str(d.weapon), killerSide);
      // Teams are stored as "A"/"B" here and replaced by the final team names below.
      const teamOf = (s: Side) => (s === 0 ? "" : s === teamASide ? "A" : "B");
      const kill: MatchKill = {
        tick: d.tick,
        round: r.number,
        killer: str(d.attacker_name),
        killerId: str(d.attacker_steamid),
        killerTeam: teamOf(killerSide),
        killerSide,
        victim: str(d.user_name),
        victimId: str(d.user_steamid),
        victimTeam: teamOf(victimSide),
        victimSide,
        weapon,
        weaponType,
        headshot: d.headshot === true,
        assisterId: str(d.assister_steamid) === "0" ? "" : str(d.assister_steamid),
        noscope: d.noscope === true,
        smoke: d.thrusmoke === true,
        wallbang: num(d.penetrated) > 0,
        airborne: d.attackerinair === true,
        blind: blindAt(str(d.attacker_steamid), d.tick, num(d.attacker_flash_duration)),
      };
      if (kill.killerId === "0") kill.killerId = "";
      kills.push(kill);

      if (d.tick > r.endTick) continue; // post-round deaths don't change clutches
      alive.delete(kill.victimId);

      const ct = [...alive].filter(([, s]) => s === 3);
      const t = [...alive].filter(([, s]) => s === 2);
      if (!clutch1 && (ct.length === 1 || t.length === 1)) {
        const [clutcherSide, clutcher, opponents] = ct.length === 1 ? [3 as Side, ct[0][0], t.length] : [2 as Side, t[0][0], ct.length];
        clutch1 = {
          round: r.number,
          tick: d.tick,
          clutcher: playerName.get(clutcher) ?? "",
          clutcherId: clutcher,
          side: clutcherSide,
          opponents,
          won: false,
        };
        clutches.push(clutch1);
      }
      if (clutch1 && !clutch2 && ct.length === 1 && t.length === 1) {
        const [clutcherSide, clutcher] = clutch1.side === 3 ? [2 as Side, t[0][0]] : [3 as Side, ct[0][0]];
        clutch2 = {
          round: r.number,
          tick: d.tick,
          clutcher: playerName.get(clutcher) ?? "",
          clutcherId: clutcher,
          side: clutcherSide,
          opponents: 1,
          won: false,
        };
        clutches.push(clutch2);
      }
    }
    for (const c of [clutch1, clutch2]) if (c) (c as MatchClutch).won = (c as MatchClutch).side === r.winnerSide;

    for (const h of r.hurts) {
      hurts.push({
        round: r.number,
        tick: h.tick,
        attackerId: str(h.attacker_steamid) === "0" ? "" : str(h.attacker_steamid),
        attackerSide: side(h.attacker_team_num),
        victimId: str(h.user_steamid),
        victimSide: side(h.user_team_num),
        health: Math.max(0, num(h.health)),
      });
    }
    for (const p of r.plants) plants.push({ round: r.number, tick: p.tick, playerId: str(p.user_steamid), player: str(p.user_name) });
    for (const p of r.defuses) {
      // Terrorists alive at the defuse: alive at freeze time end, minus the ones who died since.
      const startT = startRows.filter((row) => row.is_alive !== false && side(row.team_num) === 2).map((row) => str(row.steamid));
      const dead = new Set(r.deaths.filter((d) => d.tick <= p.tick).map((d) => str(d.user_steamid)));
      defuses.push({ round: r.number, tick: p.tick, playerId: str(p.user_steamid), player: str(p.user_name), terroristsAlive: startT.filter((id) => !dead.has(id)).length });
    }

    previousTeamASide = teamASide;
    previousWinner = r.winnerSide;
  }

  const pick = (m: Map<string, number>, fallback: string) =>
    [...m].sort((a, b) => b[1] - a[1])[0]?.[0] || fallback;
  const teamA = pick(names.A, "Team A");
  const teamB = pick(names.B, "Team B");
  const teamName = (t: string) => (t === "A" ? teamA : t === "B" ? teamB : "");
  for (const k of kills) {
    k.killerTeam = teamName(k.killerTeam);
    k.victimTeam = teamName(k.victimTeam);
  }

  const players: MatchPlayer[] = [...playerTeam].map(([steamId, team]) => ({
    steamId,
    name: playerName.get(steamId) ?? steamId,
    team,
  }));

  return {
    engine: "rust",
    game: "CS2",
    map: mapName,
    tickrate,
    teams: { a: teamA, b: teamB },
    players,
    rounds: outRounds,
    kills,
    clutches,
    hurts,
    plants,
    defuses,
  };
}

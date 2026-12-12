// cs-demo-analyzer's JSON export -> Fragfinder's slim match model (web/src/engine/types.ts).
// Mirrors web/engine-src/go/main.go, which does the same for the website's WebAssembly build.

const fs = require("node:fs/promises");

/** Steam IDs are 64-bit and lose precision as JS numbers: quote them before parsing. */
function parseExport(raw) {
  return JSON.parse(raw.replace(/("[A-Za-z]*[sS]team[Ii]d(?:64)?"\s*:\s*)(\d{16,})/g, '$1"$2"'));
}

const id = (value) => (value == null || value === 0 || value === "0" ? "" : String(value));

function required(obj, key, what) {
  if (!Array.isArray(obj[key])) throw new Error(`The analyzer output has no ${what}. The analyzer may have changed its format.`);
  return obj[key];
}

function toMatch(m) {
  const teamLetter = (team) => (team?.letter === "A" || team?.letter === "B" ? team.letter : "");
  const players = Object.values(m.players ?? {}).map((p) => ({ steamId: id(p.steamId), name: String(p.name ?? ""), team: teamLetter(p.team) }));

  return {
    engine: "native",
    game: m.game === "CSGO" ? "CSGO" : "CS2",
    map: String(m.mapName ?? ""),
    tickrate: Number(m.tickrate) || 64,
    teams: { a: m.teamA?.name ?? "Team A", b: m.teamB?.name ?? "Team B" },
    players,
    rounds: required(m, "rounds", "rounds").map((r) => ({
      number: r.number,
      startTick: r.startTick,
      freezeEndTick: r.freezeTimeEndTick,
      endTick: r.endTick,
      winnerSide: r.winnerSide,
      teamASide: r.teamASide,
      ecoA: r.teamAEconomyType ?? "",
      ecoB: r.teamBEconomyType ?? "",
    })),
    kills: required(m, "kills", "kills").map((k) => ({
      tick: k.tick,
      round: k.roundNumber,
      killer: String(k.killerName ?? ""),
      killerId: id(k.killerSteamId),
      killerTeam: String(k.killerTeamName ?? ""),
      killerSide: k.killerSide,
      victim: String(k.victimName ?? ""),
      victimId: id(k.victimSteamId),
      victimTeam: String(k.victimTeamName ?? ""),
      victimSide: k.victimSide,
      weapon: String(k.weaponName ?? ""),
      weaponType: String(k.weaponType ?? ""),
      headshot: Boolean(k.isHeadshot),
      assisterId: id(k.assisterSteamId),
      noscope: Boolean(k.isNoScope),
      smoke: Boolean(k.isThroughSmoke),
      wallbang: Number(k.penetratedObjects) > 0,
      airborne: Boolean(k.is_killer_airborne),
      blind: Boolean(k.is_killer_blinded),
    })),
    clutches: (m.clutches ?? []).map((c) => ({
      round: c.roundNumber,
      tick: c.tick,
      clutcher: String(c.clutcherName ?? ""),
      clutcherId: id(c.clutcherSteamId),
      side: c.side,
      opponents: c.opponentCount,
      won: Boolean(c.hasWon),
    })),
    hurts: (m.damages ?? []).map((d) => ({
      round: d.roundNumber,
      tick: d.tick,
      attackerId: id(d.attackerSteamId),
      attackerSide: d.attackerSide,
      victimId: id(d.victimSteamId),
      victimSide: d.victimSide,
      health: Math.max(0, Number(d.victimNewHealth) || 0),
    })),
    plants: (m.bombsPlanted ?? []).map((p) => ({ round: p.roundNumber, tick: p.tick, playerId: id(p.planterSteamId), player: String(p.planterName ?? "") })),
    defuses: (m.bombsDefused ?? []).map((d) => ({
      round: d.roundNumber,
      tick: d.tick,
      playerId: id(d.defuserSteamId),
      player: String(d.defuserName ?? ""),
      terroristsAlive: Number(d.terroristAliveCount) || 0,
    })),
  };
}

async function convertFile(jsonPath) {
  return toMatch(parseExport(await fs.readFile(jsonPath, "utf8")));
}

module.exports = { convertFile, parseExport, toMatch };

// Fragfinder's highlight rules, ported from the desktop app (src/main.js), with these fixes:
//  - clutches are detected again (the analyzer field is `hasWon`, the app read `won`)
//  - weapon groups use cs-demo-analyzer's names ("CZ75 Auto", "SCAR-20", "Incendiary Grenade", ...)
//    and its string weapon types, so pistols/shotguns are grouped again
//  - ANTIECO means the victims' team was on an eco, not "either team was on an eco"
//  - kills are grouped by Steam ID instead of name, and team kills, suicides and world deaths
//    don't count towards a multi-kill
//  - one demo failing no longer shifts the results of the demos after it
//  - "no frags found" is shown when a demo has rounds but no highlights
//  - short matches (wingman, casual) are analyzed instead of being reported as corrupted
//  - won 1v2 clutches count too (the app only listed 1v3 and up)
//  - warmup and knife-round kills no longer turn into round 1 highlights, and round 1 (pistols
//    for everyone) is never tagged ANTIECO
//
// And these additions:
//  - user rules (HighlightRules): minimum kills, smallest clutch, headshots only, weapon filter
//  - style tags (noscope, through smoke, wallbang, jumping, flashed, collateral), and single kills
//    with a chosen style, a knife or a Zeus as highlights of their own
//  - moments that aren't kills: ninja defuses, last-second defuses and eco rounds won against a
//    full buy
//  - pistol rounds are tagged, and clutches won with 20 HP or less show the HP left

import type { DemoMatch, MatchKill, MatchRound } from "./types.ts";

export const ROUND_LENGTH_SECONDS = 115;
/** CS2 and CS:GO competitive bomb timer. */
const BOMB_SECONDS = 40;
/** Clutches won with this much health or less are tagged. */
export const LOW_HP = 20;
/** Defuses with this many seconds or less left on the bomb are a highlight. */
export const LAST_SECOND = 1;

export type StyleTag = "noscope" | "smoke" | "wallbang" | "jump" | "blind" | "collateral";
export const STYLE_TAGS: { id: StyleTag; label: string }[] = [
  { id: "noscope", label: "Noscope" },
  { id: "collateral", label: "Collateral" },
  { id: "jump", label: "Jumping" },
  { id: "blind", label: "While flashed" },
  { id: "smoke", label: "Through smoke" },
  { id: "wallbang", label: "Wallbang" },
];

export type WeaponFilter = "any" | "awp" | "deagle" | "rifle" | "sniper" | "pistol" | "smg" | "shotgun";
export const WEAPON_FILTERS: { id: WeaponFilter; label: string }[] = [
  { id: "any", label: "Any weapon" },
  { id: "awp", label: "AWP only" },
  { id: "deagle", label: "Desert Eagle only" },
  { id: "rifle", label: "Rifles only" },
  { id: "sniper", label: "Snipers only" },
  { id: "pistol", label: "Pistols only" },
  { id: "smg", label: "SMGs only" },
  { id: "shotgun", label: "Shotguns only" },
];

export interface HighlightRules {
  /** Kills in a round that make a multi-kill: 2 lists 2k's too. */
  minKills: 2 | 3 | 4 | 5;
  /** Smallest won clutch that is listed: 1 lists 1v1's too. */
  minClutch: 1 | 2 | 3 | 4 | 5;
  /** Only headshot kills count. */
  headshotsOnly: boolean;
  /** Only kills with these weapons count. */
  weapons: WeaponFilter;
  knife: boolean;
  zeus: boolean;
  /** Single kills with one of these styles are highlights of their own. */
  styleSingles: StyleTag[];
  ninjaDefuse: boolean;
  lastSecondDefuse: boolean;
  ecoWin: boolean;
}

export const DEFAULT_RULES: HighlightRules = {
  minKills: 3,
  minClutch: 2,
  headshotsOnly: false,
  weapons: "any",
  knife: true,
  zeus: true,
  styleSingles: ["noscope", "collateral"],
  ninjaDefuse: true,
  lastSecondDefuse: true,
  ecoWin: true,
};

export interface FragKill {
  /** Seconds since the freeze time ended. */
  timestamp: number;
  /** Seconds left on the bomb, for kills after it was planted. */
  bombLeft?: number;
  weapon: string;
  weaponType: string;
  victim: string;
  headshot: boolean;
  tick: number;
  styles: StyleTag[];
}

/**
 * ace/4k/3k/2k: multi-kills. clutch: a won 1vX. knife/zeus/style: a single kill worth recording.
 * moment: something that isn't about kills (defuses, eco wins).
 */
export type FragKind = "ace" | "4k" | "3k" | "2k" | "clutch" | "knife" | "zeus" | "style" | "moment";

export interface Frag {
  /** Stable within a demo: used to remember marks and to link to a highlight. */
  key: string;
  kind: FragKind;
  player: string;
  steamId: string;
  team: string;
  clutchOpponents?: number;
  /** Health the clutcher had left, when it was LOW_HP or less. */
  clutchHp?: number;
  /** For moments: "ninja" | "defuse" | "ecowin". */
  moment?: "ninja" | "defuse" | "ecowin";
  /** Seconds left on the bomb, for defuses. */
  bombLeft?: number;
  antieco: boolean;
  pistolRound: boolean;
  killAmount: number;
  /** demo_gototick target: a little before the first kill. */
  tick: number;
  kills: FragKill[];
  round: number;
  /** Everything below is derived for display. */
  label: string;
  weapons: string;
  speed: "" | "fast" | "spread";
  styles: StyleTag[];
  /** The clock when the highlight starts: the round clock, or the bomb's once it is planted. */
  roundTime: string;
  /** True when roundTime is the bomb's countdown. */
  afterPlant?: boolean;
  /** The highlights.txt line, starting with the "x._" placeholder. */
  line: string;
}

export interface DemoHighlights {
  demoName: string;
  map: string;
  game: string;
  /** Set when the demo has no rounds to analyze. */
  brokenMessage?: string;
  frags: Frag[];
  roundCount: number;
  /** False when a player filter is set and none of those players is in this demo. */
  playerPresent: boolean;
}

const GOTO_TICK_OFFSET = 200;

/** "team_Karpoff-" -> "teamKarpoff", "s1mple" -> "s1mple" */
export function camelizeIsh(text: string): string {
  return text.replace(/[-_\s.]+(.)?/g, (_, c: string | undefined) => (c ? c.toUpperCase() : ""));
}

function weaponGroup(weapon: string, weaponType: string): string {
  switch (weapon) {
    case "AK-47":
    case "M4A4":
    case "M4A1":
    case "M4A1-S":
    case "CZ75 Auto":
      return weapon.slice(0, 2);
    case "Desert Eagle":
      return "deagle";
    case "Galil AR":
      return "Galil";
    case "SCAR-20":
    case "G3SG1":
      return "Autosniper";
    case "Incendiary Grenade":
    case "Molotov":
      return "molotov";
    case "SSG 08":
      return "scout";
    case "SG 553":
      return "krieg";
    case "UMP-45":
      return "UMP";
    case "MP5-SD":
      return "mp5";
    case "USP-S":
      return "USP";
    case "HE Grenade":
      return "HE";
    case "Zeus x27":
      return "zeus";
    case "Knife":
      return "knife";
  }
  if (weaponType === "pistol") return "pistol";
  if (weaponType === "shotgun") return "shotgun";
  return weapon;
}

export function weaponsUsed(kills: Pick<FragKill, "weapon" | "weaponType">[]): string {
  const counts = new Map<string, number>();
  for (const k of kills) {
    const group = weaponGroup(k.weapon, k.weaponType);
    counts.set(group, (counts.get(group) ?? 0) + 1);
  }
  const keys = [...counts.keys()];
  if (keys.length === 1) return keys[0];
  return keys.map((w, i) => `${i === 0 ? "" : "-"}${w}(${counts.get(w)})`).join("");
}

/** In-game round clock (counting down from 1:55) for a time since the freeze time ended. */
export function roundClock(secondsSinceFreezeEnd: number): string {
  const remaining = Math.max(0, ROUND_LENGTH_SECONDS - secondsSinceFreezeEnd + 1);
  return remaining - 60 > 0
    ? `1:${Math.trunc(remaining - 60).toString().padStart(2, "0")}`
    : Math.trunc(remaining).toString().padStart(4, "0:");
}

/** The bomb's countdown from 0:40, rounded up like the round clock. */
function bombClock(secondsLeft: number): string {
  return `0:${Math.ceil(secondsLeft).toString().padStart(2, "0")}`;
}

/** The clock at a kill: the bomb's countdown once it is planted, the round clock before that. */
export function killClock(kill: Pick<FragKill, "timestamp" | "bombLeft">): string {
  return kill.bombLeft === undefined ? roundClock(kill.timestamp) : bombClock(kill.bombLeft);
}

function fragSpeed(kills: FragKill[]): "" | "fast" | "spread" {
  if (kills.length < 2) return "";
  const first = ROUND_LENGTH_SECONDS - kills[0].timestamp + 1;
  const last = ROUND_LENGTH_SECONDS - kills[kills.length - 1].timestamp + 1;
  if (first - last < 6) return "fast";
  let longGaps = 0;
  for (let i = 0; i + 1 < kills.length; i++) if (kills[i + 1].timestamp - kills[i].timestamp > 15) longGaps++;
  return longGaps >= 2 ? "spread" : "";
}

/**
 * The desktop app treated 12 rounds or fewer as a corrupted demo, which also threw away every
 * wingman and casual match. Only a demo without any rounds is reported now.
 */
export function demoIsBroken(match: DemoMatch): boolean {
  return match.rounds.length === 0;
}

const isKnife = (k: MatchKill) => k.weaponType === "melee" || k.weapon === "Knife";
const isZeus = (k: MatchKill) => k.weapon === "Zeus x27";
const isGrenade = (k: MatchKill) => k.weaponType === "grenade";

function weaponAllowed(k: MatchKill, filter: WeaponFilter): boolean {
  switch (filter) {
    case "any":
      return true;
    case "awp":
      return k.weapon === "AWP";
    case "deagle":
      return k.weapon === "Desert Eagle";
    default:
      return k.weaponType === filter;
  }
}

/** Style tags of one kill. Collateral needs the other kills of the same shot. */
function killStyles(k: MatchKill, collateral: boolean): StyleTag[] {
  const styles: StyleTag[] = [];
  if (k.noscope) styles.push("noscope");
  if (collateral) styles.push("collateral");
  if (k.airborne) styles.push("jump");
  if (k.blind) styles.push("blind");
  if (k.smoke) styles.push("smoke");
  if (k.wallbang) styles.push("wallbang");
  return styles;
}

/** Pistol rounds: the first round of each regulation half. Overtime halves start with money. */
function pistolRounds(rounds: MatchRound[]): Set<number> {
  const out = new Set<number>();
  if (rounds.length === 0) return out;
  out.add(rounds[0].number);
  for (let i = 1; i < rounds.length; i++) {
    if (rounds[i].teamASide !== rounds[i - 1].teamASide) {
      out.add(rounds[i].number);
      break;
    }
  }
  return out;
}

/** Health each player had left at the end of each round: "round:steamId" -> health. */
export function healthAtRoundEnd(match: DemoMatch): Map<string, number> {
  const health = new Map<string, number>();
  const ends = new Map(match.rounds.map((r) => [r.number, r.endTick]));
  for (const h of match.hurts ?? []) {
    const end = ends.get(h.round);
    if (end === undefined || h.tick > end) continue;
    health.set(`${h.round}:${h.victimId}`, h.health);
  }
  return health;
}

function fragLabel(kind: FragKind, killAmount: number, clutchOpponents?: number): string {
  switch (kind) {
    case "clutch": {
      const opp = clutchOpponents ?? killAmount;
      return opp === killAmount ? `1v${opp}` : `1v${opp}-${killAmount === 5 ? "ACE" : `${killAmount}k`}`;
    }
    case "ace":
      return "ACE";
    case "knife":
      return killAmount > 1 ? `knife${killAmount}k` : "knife";
    case "zeus":
      return killAmount > 1 ? `zeus${killAmount}k` : "zeus";
    default:
      return kind === "style" ? (killAmount > 1 ? `${killAmount}k` : "1k") : kind;
  }
}

/** Highlights of one demo. `players` filters to highlights by any of these Steam IDs. */
export function findHighlights(match: DemoMatch, demoName: string, players: string | string[] = [], rules: HighlightRules = DEFAULT_RULES): DemoHighlights {
  const map = match.map.replace(/^de_/, "");
  const filterIds = new Set((Array.isArray(players) ? players : [players]).map((p) => p.trim()).filter(Boolean));
  const filtered = filterIds.size > 0;
  const inDemo = (id: string) => match.players.some((p) => p.steamId === id) || match.kills.some((k) => k.killerId === id || k.victimId === id);
  const playerPresent = !filtered || [...filterIds].some(inDemo);
  const result: DemoHighlights = { demoName, map, game: match.game, frags: [], roundCount: match.rounds.length, playerPresent };

  if (demoIsBroken(match)) {
    result.brokenMessage = "Can't extract highlights from this demo: no rounds were found in it. It's probably partially corrupted or a warmup-only recording, but looking through it manually in-game might work.";
    return result;
  }

  const roundsByNumber = new Map<number, MatchRound>(match.rounds.map((r) => [r.number, r]));
  const wonClutches = match.clutches.filter((c) => c.won && c.opponents >= rules.minClutch);
  const pistols = pistolRounds(match.rounds);
  const hpAtEnd = healthAtRoundEnd(match);
  const teamOfPlayer = new Map(match.players.map((p) => [p.steamId, p.team]));
  const teamName = (letter: string) => (letter === "A" ? match.teams.a : letter === "B" ? match.teams.b : "");

  const killsByRound = new Map<number, MatchKill[]>();
  for (const k of match.kills) {
    const valid = k.killerId && k.killerId !== k.victimId && k.killerSide !== k.victimSide && k.weapon !== "World";
    const round = roundsByNumber.get(k.round);
    // cs-demo-analyzer files warmup and knife-round kills under round 1, before its start tick.
    if (!valid || !round || k.tick < round.startTick) continue;
    const list = killsByRound.get(k.round);
    if (list) list.push(k);
    else killsByRound.set(k.round, [k]);
  }

  /** Seconds left on the bomb at a tick, or undefined before the plant. Stops at the defuse. */
  const bombLeftAt = (round: MatchRound, tick: number): number | undefined => {
    const plant = (match.plants ?? []).filter((p) => p.round === round.number && p.tick >= round.freezeEndTick).at(-1);
    if (!plant || tick < plant.tick) return undefined;
    const defuse = (match.defuses ?? []).find((d) => d.round === round.number && d.tick >= plant.tick);
    const until = defuse ? Math.min(tick, defuse.tick) : tick;
    return Math.max(0, BOMB_SECONDS - (until - plant.tick) / match.tickrate);
  };

  const push = (round: MatchRound, base: Omit<Frag, "key" | "label" | "weapons" | "speed" | "styles" | "roundTime" | "afterPlant" | "line" | "tick" | "antieco" | "pistolRound"> & { tick?: number; antieco?: boolean }) => {
    const first = base.kills[0];
    const startTick = first?.tick ?? base.tick ?? round.freezeEndTick;
    const tick = Math.max(0, base.tick ?? startTick - GOTO_TICK_OFFSET);
    const bombAtStart = bombLeftAt(round, startTick);
    const roundTime = killClock({ timestamp: (startTick - round.freezeEndTick) / match.tickrate, bombLeft: bombAtStart });
    const styles = [...new Set(base.kills.flatMap((k) => k.styles))];
    const pistolRound = pistols.has(round.number);
    const antieco = base.antieco ?? false;
    const roundStr = round.number.toString().padStart(2, "0");
    let label: string;
    let middle: string;
    let weapons = base.kills.length ? weaponsUsed(base.kills) : "";
    const speed = base.kind === "moment" ? "" : fragSpeed(base.kills);
    if (base.kind === "moment") {
      if (base.moment === "ecowin") label = "eco-win";
      else {
        const left = `${(base.bombLeft ?? 0).toFixed(1)}s-left`;
        label = base.moment === "ninja" ? (base.bombLeft !== undefined && base.bombLeft <= LAST_SECOND ? `ninja-defuse-${left}` : "ninja-defuse") : `defuse-${left}`;
      }
      middle = label;
      weapons = "";
    } else {
      label = fragLabel(base.kind, base.kills.length, base.clutchOpponents);
      const knifeOrZeus = base.kind === "knife" || base.kind === "zeus";
      const extras = [...(knifeOrZeus ? [] : [weapons]), ...(speed ? [speed] : []), ...styles, ...(base.clutchHp !== undefined ? [`${base.clutchHp}hp`] : [])];
      middle = [label, ...extras].join("-");
    }
    const line = `x._${camelizeIsh(base.player)}_${middle}_${map}_team-${camelizeIsh(base.team)}_r${roundStr}${antieco ? "_#ANTIECO" : ""}${pistolRound ? "_#PISTOL" : ""} ${roundTime} (demo_gototick ${tick})`;
    result.frags.push({
      ...base,
      key: `${round.number}:${base.kind}:${base.steamId}:${startTick}`,
      label,
      weapons,
      speed,
      styles,
      roundTime,
      ...(bombAtStart !== undefined ? { afterPlant: true } : {}),
      tick,
      antieco,
      pistolRound,
      line,
    });
  };

  const fragKill = (k: MatchKill, round: MatchRound, collaterals: Set<MatchKill>): FragKill => {
    const bombLeft = bombLeftAt(round, k.tick);
    return {
      timestamp: (k.tick - round.freezeEndTick) / match.tickrate,
      ...(bombLeft !== undefined ? { bombLeft } : {}),
      weapon: k.weapon,
      weaponType: k.weaponType,
      victim: k.victim,
      headshot: k.headshot,
      tick: k.tick,
      styles: killStyles(k, collaterals.has(k)),
    };
  };

  for (const round of match.rounds) {
    const roundKills = (killsByRound.get(round.number) ?? []).sort((a, b) => a.tick - b.tick);

    // One bullet, two kills: same killer, same tick, a gun.
    const collaterals = new Set<MatchKill>();
    for (let i = 0; i + 1 < roundKills.length; i++) {
      const a = roundKills[i];
      const b = roundKills[i + 1];
      if (a.tick === b.tick && a.killerId === b.killerId && !isGrenade(a) && !isKnife(a)) {
        collaterals.add(a);
        collaterals.add(b);
      }
    }

    const byPlayer = new Map<string, MatchKill[]>();
    for (const k of roundKills) {
      if (filtered && !filterIds.has(k.killerId)) continue;
      const list = byPlayer.get(k.killerId);
      if (list) list.push(k);
      else byPlayer.set(k.killerId, [k]);
    }

    for (const [steamId, allKills] of byPlayer) {
      const counted = allKills.filter((k) => (!rules.headshotsOnly || k.headshot) && weaponAllowed(k, rules.weapons));
      if (counted.length === 0) continue;
      const first = counted[0];
      const victimsAreTeamA = first.victimSide === round.teamASide;
      const victimEco = victimsAreTeamA ? round.ecoA : round.ecoB;
      // Everyone is on a pistol in round 1; cs-demo-analyzer reports it as "eco" for CS2 demos.
      const antieco = victimEco === "eco" && !pistols.has(round.number);
      const kills = counted.map((k) => fragKill(k, round, collaterals));
      const common = { player: first.killer, steamId, team: first.killerTeam, round: round.number, killAmount: counted.length, antieco };

      const won = wonClutches.find((c) => c.round === round.number && c.clutcherId === steamId);
      // A small clutch is only its own highlight when it isn't already a 3k, 4k or ace.
      const clutch = won && (won.opponents >= 3 || counted.length < Math.max(3, rules.minKills)) ? won : undefined;
      if (clutch) {
        const hp = hpAtEnd.get(`${round.number}:${steamId}`) ?? 100;
        push(round, { ...common, kind: "clutch", kills, clutchOpponents: clutch.opponents, ...(hp > 0 && hp <= LOW_HP ? { clutchHp: hp } : {}) });
        continue;
      }
      if (counted.length >= rules.minKills) {
        const kind: FragKind = counted.length >= 5 ? "ace" : (`${counted.length}k` as FragKind);
        push(round, { ...common, kind, kills });
        continue;
      }

      // Not a multi-kill: single kills that are worth it on their own.
      const used = new Set<MatchKill>();
      for (const k of counted) {
        if (used.has(k)) continue;
        if ((rules.knife && isKnife(k)) || (rules.zeus && isZeus(k))) {
          used.add(k);
          push(round, { ...common, killAmount: 1, kind: isKnife(k) ? "knife" : "zeus", kills: [fragKill(k, round, collaterals)] });
          continue;
        }
        const styles = killStyles(k, collaterals.has(k)).filter((s) => rules.styleSingles.includes(s));
        if (styles.length === 0) continue;
        // A collateral is one highlight for both kills of the shot.
        const shot = styles.includes("collateral") ? counted.filter((o) => o.tick === k.tick && collaterals.has(o)) : [k];
        for (const o of shot) used.add(o);
        push(round, { ...common, killAmount: shot.length, kind: "style", kills: shot.map((o) => fragKill(o, round, collaterals)) });
      }
    }

    // Defuses with the bomb about to go off, or with terrorists still alive.
    const plant = (match.plants ?? []).filter((p) => p.round === round.number).at(-1);
    for (const d of (match.defuses ?? []).filter((x) => x.round === round.number)) {
      if (filtered && !filterIds.has(d.playerId)) continue;
      const bombLeft = plant ? Math.max(0, BOMB_SECONDS - (d.tick - plant.tick) / match.tickrate) : undefined;
      const lastSecond = rules.lastSecondDefuse && bombLeft !== undefined && bombLeft <= LAST_SECOND;
      const ninja = rules.ninjaDefuse && d.terroristsAlive > 0;
      if (!ninja && !lastSecond) continue;
      const team = teamName(teamOfPlayer.get(d.playerId) ?? (round.teamASide === 3 ? "A" : "B"));
      // Start 12 seconds early: the sneak (or the fight before it) is the highlight.
      push(round, { kind: "moment", moment: ninja ? "ninja" : "defuse", bombLeft, player: d.player, steamId: d.playerId, team, round: round.number, killAmount: 0, kills: [], tick: Math.max(round.freezeEndTick, d.tick - 12 * match.tickrate) });
    }

    // An eco round won against a full buy, credited to the winners' top fragger.
    if (rules.ecoWin && !pistols.has(round.number)) {
      const winnerIsA = round.winnerSide === round.teamASide;
      const [winnerEco, loserEco] = winnerIsA ? [round.ecoA, round.ecoB] : [round.ecoB, round.ecoA];
      if (winnerEco === "eco" && loserEco === "full") {
        const tally = new Map<string, MatchKill[]>();
        for (const k of roundKills) if (k.killerSide === round.winnerSide) tally.set(k.killerId, [...(tally.get(k.killerId) ?? []), k]);
        const [topId, topKills] = [...tally].sort((a, b) => b[1].length - a[1].length)[0] ?? ["", []];
        const winnerLetter = winnerIsA ? "A" : "B";
        const teamMembers = match.players.filter((p) => p.team === winnerLetter).map((p) => p.steamId);
        if (!filtered || teamMembers.some((id) => filterIds.has(id))) {
          const player = topKills[0]?.killer ?? teamName(winnerLetter);
          push(round, { kind: "moment", moment: "ecowin", player, steamId: topId, team: teamName(winnerLetter), round: round.number, killAmount: topKills.length, kills: [], tick: round.freezeEndTick });
        }
      }
    }
  }

  return result;
}

/** Order of the sections in the text export, multi-kills and clutches first. */
const SECTIONS: { title: string; kinds: FragKind[] }[] = [
  { title: "", kinds: ["ace", "4k", "clutch"] },
  { title: "3k's", kinds: ["3k"] },
  { title: "2k's", kinds: ["2k"] },
  { title: "single kills", kinds: ["knife", "zeus", "style"] },
  { title: "moments", kinds: ["moment"] },
];

/** Frags in the order of the text export. */
export function exportOrder(frags: Frag[]): Frag[] {
  return SECTIONS.flatMap((s) => frags.filter((f) => s.kinds.includes(f.kind)));
}

/** The highlights.txt format of the desktop app. `lineOf` can replace the "x._" placeholder. */
export function formatHighlightsText(demos: DemoHighlights[], lineOf: (demo: DemoHighlights, frag: Frag) => string = (_, f) => f.line): string {
  let content = "";
  for (const demo of demos) {
    const parts = [`**playdemo ${demo.demoName}.dem\n\n`];
    let count = 0;
    for (const section of SECTIONS) {
      const frags = demo.frags.filter((f) => section.kinds.includes(f.kind));
      if (frags.length === 0) continue;
      count += frags.length;
      if (section.title) parts.push(`\n         ----${section.title}:\n`);
      for (const frag of frags) parts.push(`${section.title ? "               " : "   "}${lineOf(demo, frag)}\n`);
    }
    if (count === 0) parts.push(demo.brokenMessage ? `    ${demo.brokenMessage}\n` : "   no frags found.\n");
    content += parts.join("") + "\n\n\n";
  }
  return content;
}

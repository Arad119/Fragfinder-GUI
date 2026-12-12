/** Side numbers as used by both engines: 2 = Terrorists, 3 = Counter-Terrorists. */
export type Side = 0 | 1 | 2 | 3;

export type EconomyType = "pistol" | "eco" | "semi" | "force-buy" | "full" | "";

/** rust = demoparser2 (WASM), go = cs-demo-analyzer (WASM), native = cs-demo-analyzer in the desktop app. */
export type EngineName = "rust" | "go" | "native";
export type Game = "CS2" | "CSGO";

export interface MatchPlayer {
  steamId: string;
  name: string;
  team: "A" | "B" | "";
}

export interface MatchRound {
  number: number;
  startTick: number;
  freezeEndTick: number;
  endTick: number;
  winnerSide: Side;
  /** Side team A played on during this round. */
  teamASide: Side;
  ecoA: EconomyType;
  ecoB: EconomyType;
}

export interface MatchKill {
  tick: number;
  round: number;
  killer: string;
  killerId: string;
  killerTeam: string;
  killerSide: Side;
  victim: string;
  victimId: string;
  victimTeam: string;
  victimSide: Side;
  /** Display name, e.g. "AK-47", "Desert Eagle", "USP-S" (cs-demo-analyzer naming). */
  weapon: string;
  /** "pistol" | "smg" | "shotgun" | "rifle" | "sniper" | "machine_gun" | "grenade" | "equipment" | "melee" | "world" | "unknown" */
  weaponType: string;
  headshot: boolean;
  /** Steam ID of the player credited with the assist, "" if none. */
  assisterId: string;
  noscope: boolean;
  /** Shot through a smoke. */
  smoke: boolean;
  /** The bullet went through a wall or another object first. */
  wallbang: boolean;
  /** The killer was in the air (jumping or falling). */
  airborne: boolean;
  /** The killer was flashed. */
  blind: boolean;
}

/** A player losing health. The damage is derived from the health before (100 at round start). */
export interface MatchHurt {
  round: number;
  tick: number;
  attackerId: string;
  attackerSide: Side;
  victimId: string;
  victimSide: Side;
  /** Health left after the hit. */
  health: number;
}

export interface MatchPlant {
  round: number;
  tick: number;
  playerId: string;
  player: string;
}

export interface MatchDefuse extends MatchPlant {
  /** Terrorists still alive when the defuse finished. */
  terroristsAlive: number;
}

export interface MatchClutch {
  round: number;
  tick: number;
  clutcher: string;
  clutcherId: string;
  side: Side;
  opponents: number;
  won: boolean;
}

/** The common, slim match model both engines produce. */
export interface DemoMatch {
  engine: EngineName;
  game: Game;
  map: string;
  tickrate: number;
  teams: { a: string; b: string };
  players: MatchPlayer[];
  rounds: MatchRound[];
  kills: MatchKill[];
  clutches: MatchClutch[];
  hurts: MatchHurt[];
  plants: MatchPlant[];
  defuses: MatchDefuse[];
}

export type EnginePreference = "auto" | "go";

export type WorkerRequest =
  | { type: "init"; goModule: WebAssembly.Module | null; base: string }
  | { type: "analyze"; id: string; file: File; prefer: EnginePreference };

export type WorkerResponse =
  | { type: "progress"; id: string; fraction: number; stage: string }
  | { type: "done"; id: string; match: DemoMatch; ms: number; engine: EngineName; fallbackReason?: string }
  | { type: "error"; id: string; message: string };

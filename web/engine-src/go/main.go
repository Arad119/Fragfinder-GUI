//go:build js && wasm

// Fragfinder WebAssembly entry point for cs-demo-analyzer.
//
// The build script copies this file into a checkout of github.com/akiver/cs-demo-analyzer
// (as cmd/fragfinder-wasm/main.go) so the upstream go.mod, including its replace
// directives, is used as is. It exposes one global function:
//
//	fragfinderAnalyze(path: string): Promise<string>
//
// The demo is read through the host's `fs` shim (see src/engine/goFs.ts). The result is a
// slim JSON document with only the fields Fragfinder needs. Mapping the analyzer's structs
// here means that an upstream rename breaks the build in CI instead of silently producing
// empty highlights.
package main

import (
	"encoding/json"
	"fmt"
	"runtime/debug"
	"strconv"
	"syscall/js"

	"github.com/akiver/cs-demo-analyzer/pkg/api"
	"github.com/akiver/cs-demo-analyzer/pkg/api/constants"
)

type slimTeams struct {
	A string `json:"a"`
	B string `json:"b"`
}

type slimPlayer struct {
	SteamID string `json:"steamId"`
	Name    string `json:"name"`
	Team    string `json:"team"`
}

type slimRound struct {
	Number        int    `json:"number"`
	StartTick     int    `json:"startTick"`
	FreezeEndTick int    `json:"freezeEndTick"`
	EndTick       int    `json:"endTick"`
	WinnerSide    int    `json:"winnerSide"`
	TeamASide     int    `json:"teamASide"`
	EcoA          string `json:"ecoA"`
	EcoB          string `json:"ecoB"`
}

type slimKill struct {
	Tick       int    `json:"tick"`
	Round      int    `json:"round"`
	Killer     string `json:"killer"`
	KillerID   string `json:"killerId"`
	KillerTeam string `json:"killerTeam"`
	KillerSide int    `json:"killerSide"`
	Victim     string `json:"victim"`
	VictimID   string `json:"victimId"`
	VictimTeam string `json:"victimTeam"`
	VictimSide int    `json:"victimSide"`
	Weapon     string `json:"weapon"`
	WeaponType string `json:"weaponType"`
	Headshot   bool   `json:"headshot"`
	AssisterID string `json:"assisterId"`
	Noscope    bool   `json:"noscope"`
	Smoke      bool   `json:"smoke"`
	Wallbang   bool   `json:"wallbang"`
	Airborne   bool   `json:"airborne"`
	Blind      bool   `json:"blind"`
}

type slimHurt struct {
	Round        int    `json:"round"`
	Tick         int    `json:"tick"`
	AttackerID   string `json:"attackerId"`
	AttackerSide int    `json:"attackerSide"`
	VictimID     string `json:"victimId"`
	VictimSide   int    `json:"victimSide"`
	Health       int    `json:"health"`
}

type slimPlant struct {
	Round    int    `json:"round"`
	Tick     int    `json:"tick"`
	PlayerID string `json:"playerId"`
	Player   string `json:"player"`
}

type slimDefuse struct {
	Round           int    `json:"round"`
	Tick            int    `json:"tick"`
	PlayerID        string `json:"playerId"`
	Player          string `json:"player"`
	TerroristsAlive int    `json:"terroristsAlive"`
}

type slimClutch struct {
	Round      int    `json:"round"`
	Tick       int    `json:"tick"`
	Clutcher   string `json:"clutcher"`
	ClutcherID string `json:"clutcherId"`
	Side       int    `json:"side"`
	Opponents  int    `json:"opponents"`
	Won        bool   `json:"won"`
}

type slimMatch struct {
	Engine   string       `json:"engine"`
	Game     string       `json:"game"`
	Map      string       `json:"map"`
	Tickrate float64      `json:"tickrate"`
	Teams    slimTeams    `json:"teams"`
	Players  []slimPlayer `json:"players"`
	Rounds   []slimRound  `json:"rounds"`
	Kills    []slimKill   `json:"kills"`
	Clutches []slimClutch `json:"clutches"`
	Hurts    []slimHurt   `json:"hurts"`
	Plants   []slimPlant  `json:"plants"`
	Defuses  []slimDefuse `json:"defuses"`
}

func id(v uint64) string {
	if v == 0 {
		return ""
	}
	return strconv.FormatUint(v, 10)
}

func slim(m *api.Match) slimMatch {
	out := slimMatch{
		Engine:   "go",
		Game:     string(m.Game),
		Map:      m.MapName,
		Tickrate: m.TickRate,
		Teams:    slimTeams{A: m.TeamA.Name, B: m.TeamB.Name},
		Players:  []slimPlayer{},
		Rounds:   make([]slimRound, 0, len(m.Rounds)),
		Kills:    make([]slimKill, 0, len(m.Kills)),
		Clutches: make([]slimClutch, 0, len(m.Clutches)),
		Hurts:    make([]slimHurt, 0, len(m.Damages)),
		Plants:   make([]slimPlant, 0, len(m.BombsPlanted)),
		Defuses:  make([]slimDefuse, 0, len(m.BombsDefused)),
	}

	for _, p := range m.PlayersBySteamID {
		team := ""
		if p.Team == m.TeamA {
			team = "A"
		} else if p.Team == m.TeamB {
			team = "B"
		}
		out.Players = append(out.Players, slimPlayer{SteamID: id(p.SteamID64), Name: p.Name, Team: team})
	}

	for _, r := range m.Rounds {
		out.Rounds = append(out.Rounds, slimRound{
			Number:        r.Number,
			StartTick:     r.StartTick,
			FreezeEndTick: r.FreezeTimeEndTick,
			EndTick:       r.EndTick,
			WinnerSide:    int(r.WinnerSide),
			TeamASide:     int(r.TeamASide),
			EcoA:          string(r.TeamAEconomyType),
			EcoB:          string(r.TeamBEconomyType),
		})
	}

	for _, k := range m.Kills {
		out.Kills = append(out.Kills, slimKill{
			Tick:       k.Tick,
			Round:      k.RoundNumber,
			Killer:     k.KillerName,
			KillerID:   id(k.KillerSteamID64),
			KillerTeam: k.KillerTeamName,
			KillerSide: int(k.KillerSide),
			Victim:     k.VictimName,
			VictimID:   id(k.VictimSteamID64),
			VictimTeam: k.VictimTeamName,
			VictimSide: int(k.VictimSide),
			Weapon:     string(k.WeaponName),
			WeaponType: string(k.WeaponType),
			Headshot:   k.IsHeadshot,
			AssisterID: id(k.AssisterSteamID64),
			Noscope:    k.IsNoScope,
			Smoke:      k.IsThroughSmoke,
			Wallbang:   k.PenetratedObjects > 0,
			Airborne:   k.IsKillerAirborne,
			Blind:      k.IsKillerBlinded,
		})
	}

	for _, c := range m.Clutches {
		out.Clutches = append(out.Clutches, slimClutch{
			Round:      c.RoundNumber,
			Tick:       c.Tick,
			Clutcher:   c.ClutcherName,
			ClutcherID: id(c.ClutcherSteamID64),
			Side:       int(c.Side),
			Opponents:  c.OpponentCount,
			Won:        c.HasWon,
		})
	}

	for _, d := range m.Damages {
		health := d.VictimNewHealth
		if health < 0 {
			health = 0
		}
		out.Hurts = append(out.Hurts, slimHurt{
			Round:        d.RoundNumber,
			Tick:         d.Tick,
			AttackerID:   id(d.AttackerSteamID64),
			AttackerSide: int(d.AttackerSide),
			VictimID:     id(d.VictimSteamID64),
			VictimSide:   int(d.VictimSide),
			Health:       health,
		})
	}

	for _, p := range m.BombsPlanted {
		out.Plants = append(out.Plants, slimPlant{Round: p.RoundNumber, Tick: p.Tick, PlayerID: id(p.PlanterSteamID64), Player: p.PlanterName})
	}

	for _, d := range m.BombsDefused {
		out.Defuses = append(out.Defuses, slimDefuse{Round: d.RoundNumber, Tick: d.Tick, PlayerID: id(d.DefuserSteamID64), Player: d.DefuserName, TerroristsAlive: d.TerroristAliveCount})
	}

	return out
}

func analyze(path string) (result string, err error) {
	defer func() {
		if r := recover(); r != nil {
			err = fmt.Errorf("analyzer crashed: %v", r)
		}
	}()

	match, err := api.AnalyzeDemo(path, api.AnalyzeDemoOptions{Source: constants.DemoSourceValve})
	if err != nil {
		return "", err
	}
	b, err := json.Marshal(slim(match))
	if err != nil {
		return "", err
	}
	return string(b), nil
}

func main() {
	// Parsing allocates a lot of short-lived objects; a less eager GC trades some memory for speed.
	debug.SetGCPercent(200)

	js.Global().Set("fragfinderAnalyze", js.FuncOf(func(this js.Value, args []js.Value) any {
		path := args[0].String()
		promise := js.Global().Get("Promise")
		return promise.New(js.FuncOf(func(_ js.Value, p []js.Value) any {
			resolve, reject := p[0], p[1]
			// The analyzer reads the file through async fs callbacks, so it must run off the JS callback.
			go func() {
				out, err := analyze(path)
				if err != nil {
					reject.Invoke(js.Global().Get("Error").New(err.Error()))
					return
				}
				resolve.Invoke(out)
			}()
			return nil
		}))
	}))

	js.Global().Set("fragfinderEngineReady", true)
	select {}
}

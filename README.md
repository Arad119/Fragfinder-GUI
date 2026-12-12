<div id="top"></div>

[![Contributors][contributors-shield]][contributors-url]
[![Forks][forks-shield]][forks-url]
[![Stargazers][stars-shield]][stars-url]
[![Downloads][downloads-shield]][downloads-url]
[![Issues][issues-shield]][issues-url]
[![GPL-3.0 License][license-shield]][license-url]

<br />
<div align="center">
  <img src="images/logo.png" alt="Fragfinder logo" width="80" height="80">

<h3 align="center">Fragfinder</h3>

  <p align="center">
    Find every ace, 4k, 3k and clutch in your CS2 and CS:GO demos, with the exact tick to jump to.
    <br />
    <a href="https://arad119.github.io/Fragfinder-GUI/"><strong>Use it in your browser</strong></a>
    ·
    <a href="https://github.com/Arad119/Fragfinder-GUI/releases/latest"><strong>Download for Windows</strong></a>
  </p>
</div>

![Fragfinder](images/results.png)

## What it does

Drop in a folder of demos and Fragfinder lists every multi-kill and won clutch (1v2 and up) in them: who, which round,
which weapons, how fast, whether it was against an eco, and the `demo_gototick` command to jump
straight there. Filter by any player (a Steam ID, a pro from the built-in list, or anyone found in
your demos) and copy or save the classic `highlights.txt`.

- **More kinds of highlights:** style kills (noscope, through smoke, wallbang, jumping, while
  flashed, collateral) as tags and their own filter; knife and Zeus kills; ninja and last-second
  defuses; eco-round wins; pistol rounds; clutches won with 20 HP or less.
- **Your own rules** (Settings → Highlight rules): 2k's, 1v1's, headshots only, one weapon (AWP
  only…), aces only. The list and every export follow them.
- **Faster to the moment in CS2:** copied commands add `spec_player "name"`; *Open in CS2*
  (desktop) starts the game with the demo; *mark as recorded* numbers your clips (`01_`, `02_`…) and the
  numbers stay with the demo.
- **Library:** analyzed demos are remembered (they open instantly next time), with *Your best
  moments* across all of them.
- **You and your friends:** the desktop app knows your Steam account ("You"); pick several players
  at once, star favorites and save stacks; pros in your demos show their photo and flag.
- **Compressed demos:** FACEIT `.dem.gz` / `.dem.zst`, HLTV `.rar` and `.zip` open directly.
- **Insight:** a scoreboard per demo (K, D, A, HS%, ADR, clutches), a round timeline (click a round),
  sort and group by player, round, weapon or type, and a search box.
- **Sharing:** CSV and JSON exports, and a share link that carries the results in the URL (nothing
  is uploaded, so it works on GitHub Pages).
- **Keys:** `J`/`K` move, `C` copies the tick, `Enter` opens, `X` marks recorded, `/` searches.

It comes in two forms that share one interface:

|                    | Website                                      | Desktop app (Windows)                                  |
| ------------------ | -------------------------------------------- | ------------------------------------------------------ |
| Install            | Nothing, open the page                       | Installer from Releases                                |
| Where demos go     | Nowhere: parsed in your browser              | Nowhere: parsed on your computer                       |
| CS2 demo (250 MB)  | about 2 s                                    | about 2.5 s                                            |
| CS:GO demo (550 MB)| about 17 s                                   | about 4 s                                              |
| Extras             | Any OS, phones too                           | Finds your CS2 demo folder and Steam account, Open in CS2, watches your demos folder (tray, notifications) |

Both stay current on their own: every day a workflow checks for new versions of the demo parsers,
tests them on real demos and, if they pass, publishes a new desktop release (installed apps offer it,
and you choose when to update) and redeploys the website. See [How it stays up to date](#how-it-stays-up-to-date).

![Pro players](images/pro-players.png)

### Built with

- [cs-demo-analyzer](https://github.com/akiver/cs-demo-analyzer) (Go): CS:GO and CS2 demos. Native in the desktop app, compiled to WebAssembly for the website.
- [demoparser2](https://github.com/LaihoE/demoparser) (Rust): the website's fast path for CS2 demos, compiled to WebAssembly.
- React, Vite and Motion for the interface, Electron for the desktop app.
- The highlight rules come from [henb13/frag-finder](https://github.com/HenB13/frag-finder).

## Example output

```
**playdemo astralis-vs-g2-m1-dust2_62005.dem

   x._NiKo_4k-AK_dust2_team-G2Esports_r09 1:39 (demo_gototick 181732)
   x._device_4k-pistol_dust2_team-Astralis_r16 1:17 (demo_gototick 335540)
   x._nexa_4k-M4(3)-AK(1)_dust2_team-G2Esports_r21 1:43 (demo_gototick 407064)

         ----3k's:
               x._device_3k-scout-fast_dust2_team-Astralis_r02 0:26 (demo_gototick 73469)
               x._huNter_3k-AK-spread_dust2_team-G2Esports_r11 1:42 (demo_gototick 223858)
               x._NiKo_3k-G3SG1(1)-AK(2)-spread_dust2_team-G2Esports_r15 1:52 (demo_gototick 288958)
```

- **spread**: at least 15 seconds passed between two or more of the kills.
- **fast**: all the kills happened within six seconds.
- **#ANTIECO**: the victims' team was on an eco round.
- The **time** is the in-game round clock at the first kill.
- The **tick** is a little (200 ticks) before the first kill. `demo_gototick` is included for copy-pasting into the console.
- **r09** is the round number.
- **x.\_** is meant to be replaced by a number once you have recorded the frag, so the line works as a searchable file name for the clip.

## Using it

**Website:** open <https://arad119.github.io/Fragfinder-GUI/>, choose your demos folder (or drop demos
anywhere on the page) and the highlights appear as each demo finishes.

**Desktop app:** download `Fragfinder-Setup-x.x.x.exe` from [Releases](https://github.com/Arad119/Fragfinder-GUI/releases/latest)
and install it. Your CS2 demo folder shows up under *Found on this PC*; click it, or choose any folder.

In both, pick a player to only see their highlights, open a highlight for the kill-by-kill
breakdown, and use the crosshair button to copy its `demo_gototick` command.

**Watching your demos folder (desktop):** Settings → *Analyze new demos automatically*. New demos are
analyzed as soon as CS2 finishes writing them, with an optional notification. With *Keep running in
the tray*, closing the window keeps it watching.

## Development

```
web/           The interface (React + Vite). Also the whole website.
web/engine-src WebAssembly entry point for cs-demo-analyzer.
web/scripts    build-engines.mjs builds both WebAssembly engines; smoke.mjs tests them.
electron/      The desktop app: window, native analyzer, demo folders, updates.
scripts/       smoke-desktop.mjs tests the desktop app's analyzer on real demos.
```

Website (needs Go, Rust with the `wasm32-unknown-unknown` target, and wasm-pack to build the engines):

```
cd web
npm install
node scripts/build-engines.mjs   # once, and after changing engines.json
npm run dev
```

Desktop app:

```
npm install && npm install --prefix web
npm start                        # builds web/ and opens the app
npm run dev                      # the app on top of the web dev server (run npm run web:dev first)
npm run dist                     # builds the installer into release/
npm run smoke -- path/to/demos   # tests the native analyzer on real demos
```

## How it stays up to date

New CS2 updates regularly break demo parsers until they are updated. Three workflows take care of that:

- **update-engines.yml** runs daily. It checks npm for a new `@akiver/cs-demo-analyzer` and GitHub
  for a new cs-demo-analyzer tag or demoparser2 commit. When there is one, it updates the versions,
  runs the smoke test, commits, tags a new patch version and starts the two workflows below.
- **release.yml** builds the installer and publishes the release. Installed apps show a small notice;
  nothing downloads until the user clicks Update, and the notice can be turned off in Settings.
- **website.yml** builds both WebAssembly engines and deploys the website to GitHub Pages.

To turn on the safety net, set the repository variable `SMOKE_DEMOS` to space-separated download
links of at least one CS2 and one CS:GO demo. Without it, updates are published untested. GitHub Pages
must be set to deploy from GitHub Actions (Settings → Pages → Source).

What to do when an automatic update fails, and the few things worth doing by hand, is in
[MAINTAINING.md](MAINTAINING.md).

## Contributing

The pro player list lives on the `assets` branch, which the apps read directly.

**Missing a player?** Open a [Pro player request](https://github.com/Arad119/Fragfinder-GUI/issues/new?template=pro-player.yml)
with their Liquipedia page or Steam ID (the app's "Missing someone?" link opens the same form).
Players need a Liquipedia page that lists their Steam ID. Once a maintainer approves the request,
a workflow fills in the details from Liquipedia, checks the Steam ID, and opens a pull request.

Maintainers: see [pro-players/README.md](pro-players/README.md).

## License

Distributed under the GPL-3.0 License. See `LICENSE.txt` for more information.

Player images are property of [HLTV.org](https://www.hltv.org).

<p align="right">(<a href="#top">back to top</a>)</p>

<!-- MARKDOWN LINKS & IMAGES -->

[contributors-shield]: https://img.shields.io/github/contributors/Arad119/Fragfinder-GUI.svg?style=for-the-badge
[contributors-url]: https://github.com/Arad119/Fragfinder-GUI/graphs/contributors
[forks-shield]: https://img.shields.io/github/forks/Arad119/Fragfinder-GUI.svg?style=for-the-badge
[forks-url]: https://github.com/Arad119/Fragfinder-GUI/network/members
[stars-shield]: https://img.shields.io/github/stars/Arad119/Fragfinder-GUI.svg?style=for-the-badge
[stars-url]: https://github.com/Arad119/Fragfinder-GUI/stargazers
[downloads-shield]: https://img.shields.io/github/downloads/Arad119/Fragfinder-GUI/total.svg?style=for-the-badge&color=purple
[downloads-url]: https://github.com/Arad119/Fragfinder-GUI/releases
[issues-shield]: https://img.shields.io/github/issues/Arad119/Fragfinder-GUI.svg?style=for-the-badge
[issues-url]: https://github.com/Arad119/Fragfinder-GUI/issues
[license-shield]: https://img.shields.io/github/license/Arad119/Fragfinder-GUI.svg?style=for-the-badge
[license-url]: https://github.com/Arad119/Fragfinder-GUI/blob/main/LICENSE.txt

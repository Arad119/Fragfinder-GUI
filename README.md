<div id="top"></div>

<!-- PROJECT SHIELDS -->
<!--
*** I'm using markdown "reference style" links for readability.
*** Reference links are enclosed in brackets [ ] instead of parentheses ( ).
*** See the bottom of this document for the declaration of the reference variables
*** for contributors-url, forks-url, etc. This is an optional, concise syntax you may use.
*** https://www.markdownguide.org/basic-syntax/#reference-style-links
-->
[![Contributors][contributors-shield]][contributors-url]
[![Forks][forks-shield]][forks-url]
[![Stargazers][stars-shield]][stars-url]
[![Downloads][downloads-shield]][downloads-url]
[![Issues][issues-shield]][issues-url]
[![GPL-3.0 License][license-shield]][license-url]

<!-- PROJECT LOGO -->
<br />
<div align="center">
  <a href="https://github.com/Arad119/Fragfinder-GUI">
    <img src="images/logo.png" alt="Logo" width="80" height="80">
  </a>

<h3 align="center">Fragfinder</h3>

  <p align="center">
    A website and Windows app that finds every ace, 4k, 3k and clutch in your CS2 and CS:GO demos, with the exact tick to jump to.
    <br />
    <br />
    <a href="https://arad119.github.io/Fragfinder-GUI/"><strong>Use the website »</strong></a>
    ·
    <a href="https://github.com/Arad119/Fragfinder-GUI/releases/latest"><strong>Download for Windows »</strong></a>
  </p>
</div>

<!-- TABLE OF CONTENTS -->
<details>
  <summary>Table of Contents</summary>
  <ol>
    <li>
      <a href="#about-the-project">About The Project</a>
      <ul>
        <li><a href="#built-with">Built With</a></li>
        <li><a href="#features">Features</a></li>
        <li><a href="#example-output-with-explanation">Example Output With Explanation</a></li>
        <li><a href="#how-it-stays-up-to-date">How It Stays Up To Date</a></li>
      </ul>
    </li>
    <li>
      <a href="#getting-started">Getting Started</a>
      <ul>
        <li><a href="#using-the-website">Using The Website</a></li>
        <li><a href="#installing-the-desktop-app">Installing The Desktop App</a></li>
        <li><a href="#usage">Usage</a></li>
        <li><a href="#running-it-locally">Running It Locally</a></li>
      </ul>
    </li>
    <li><a href="#contributing">Contributing</a></li>
    <li><a href="#acknowledgements">Acknowledgements</a></li>
    <li><a href="#license">License</a></li>
  </ol>
</details>

<!-- ABOUT THE PROJECT -->
## About The Project

![Fragfinder Screenshot][product-screenshot]

Fragfinder goes through your CS2 and CS:GO demos and lists every multi-kill and won clutch in them: who, which round, which weapons, how fast, whether it was against an eco, and the `demo_gototick` command to jump straight there. Filter by any player (a Steam ID, a pro from the built-in list, or anyone found in your demos), open a highlight for the kill-by-kill breakdown, and copy or save the classic `highlights.txt`.

It comes in two versions that share the same interface:

|                     | Website                          | Desktop app (Windows)                                                                                         |
| ------------------- | -------------------------------- | ------------------------------------------------------------------------------------------------------------- |
| Install             | Nothing, open the page           | Installer from Releases                                                                                       |
| Where demos go      | Nowhere: parsed in your browser  | Nowhere: parsed on your computer                                                                              |
| CS2 demo (250 MB)   | about 2 s                        | about 2.5 s                                                                                                   |
| CS:GO demo (550 MB) | about 17 s                       | about 4 s                                                                                                     |
| Extras              | Any OS, phones too               | Finds your CS2 demo folder and Steam account, Open in CS2, watches your demos folder (tray, notifications)   |

Your demos are never uploaded anywhere.

<p align="right">(<a href="#top">back to top</a>)</p>

### Built With

- [cs-demo-analyzer](https://github.com/akiver/cs-demo-analyzer) (Go) - CS:GO and CS2 demos. Native in the desktop app, compiled to WebAssembly for the website
- [demoparser2](https://github.com/LaihoE/demoparser) (Rust) - The website's fast path for CS2 demos, compiled to WebAssembly
- [React](https://react.dev/), [Vite](https://vite.dev/) and [Motion](https://motion.dev/) - The interface
- [Electron](https://www.electronjs.org/) - The desktop app
- [Liquipedia](https://liquipedia.net/counterstrike/) - Pro player Steam IDs, names and countries
- [jsDelivr](https://www.jsdelivr.com/) - Serves the pro player list and photos

<p align="right">(<a href="#top">back to top</a>)</p>

<!-- FEATURES -->
### Features

![Fragfinder Pro Players][pro-players-screenshot]

**Highlights:**

- Aces, 4k's, 3k's and won clutches (1v2 and up), with 2k's and 1v1's as an option
- Style kills as tags with their own filter: noscope, through smoke, wallbang, jumping, while flashed and collateral
- Knife and Zeus kills, ninja and last-second defuses, eco-round wins, pistol rounds, and clutches won with 20 HP or less
- Your own rules (Settings → Highlight rules): headshots only, one weapon (AWP only…), aces only. The list and every export follow them

**Getting to the moment:**

- Copied commands add `spec_player "name"` so you watch from the player's view
- *Open in CS2* (desktop) starts the game with the demo loaded
- *Mark as recorded* numbers your clips (`01_`, `02_`…), and the numbers stay with the demo
- Keyboard shortcuts: `J`/`K` move, `C` copies the tick, `Enter` opens, `X` marks as recorded, `/` searches

**Insight:**

- A scoreboard per demo (K, D, A, HS%, ADR, clutches)
- A round timeline (click a round to see its highlights)
- Sort and group by player, round, weapon or type, and a search box

**Library:**

- Analyzed demos are remembered and open instantly next time
- *Your best moments* across all of them
- Saved highlights and custom demo names

**Players:**

- The desktop app knows your Steam account ("You")
- Pick several players at once, star favorites and save stacks of friends
- A built-in list of pro players with photos and country flags, kept up to date from Liquipedia

**Demos:**

- Compressed demos open directly: FACEIT `.dem.gz` / `.dem.zst`, HLTV `.rar` and `.zip`
- Several demos are analyzed at once
- The desktop app finds your CS2 demo folder, and can watch it and analyze new demos in the background (tray and notifications)

**Sharing:**

- `highlights.txt`, CSV and JSON exports
- Share links that carry the results in the URL (nothing is uploaded)

**Settings:**

- Light, dark and system themes
- Fast or compatibility engine for CS2 demos
- Clear cache, for when the pro player list or photos look out of date

<p align="right">(<a href="#top">back to top</a>)</p>

<!-- OUTPUT EXAMPLE -->
### Example Output With Explanation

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
- The **time** is the in-game round clock at the first kill. If the bomb was already planted, it is the time left on the bomb instead.
- The **tick** is a little (200 ticks) before the first kill. `demo_gototick` is included for copy-pasting into the console.
- **r09** is the round number.
- **x.\_** is meant to be replaced by a number once you have recorded the frag, so the line works as a searchable file name for the clip.

<p align="right">(<a href="#top">back to top</a>)</p>

<!-- HOW IT STAYS UP TO DATE -->
### How It Stays Up To Date

CS2 updates regularly break demo parsers until the parsers are updated. Three workflows take care of that:

- **update-engines.yml** - Runs daily. It checks for new versions of cs-demo-analyzer and demoparser2, tests them on real demos, and if they pass, commits, tags a new patch version and starts the two workflows below.
- **release.yml** - Builds the installer and publishes the release. Installed apps show a small notice, and nothing downloads until you click Update.
- **website.yml** - Builds both WebAssembly engines and deploys the website to GitHub Pages.

The pro player list has its own weekly workflow, see [Contributing](#contributing). What to do when an automatic update fails is in [MAINTAINING.md](MAINTAINING.md).

<p align="right">(<a href="#top">back to top</a>)</p>

<!-- GETTING STARTED -->
## Getting Started

To get Fragfinder up and running follow these simple steps.

### Using The Website

The easiest way is the website, no download needed: **https://arad119.github.io/Fragfinder-GUI/**

![Fragfinder Home][home-screenshot]

1. Click `Choose folder` and pick your demos folder, or drop `.dem` files anywhere on the page
2. The highlights appear as each demo finishes
3. Optionally pick a player to only see their highlights

### Installing The Desktop App

1. Download `Fragfinder-Setup-x.x.x.exe` from [Releases](https://github.com/Arad119/Fragfinder-GUI/releases/latest)
2. Run the installer and choose where to install it
3. Open Fragfinder. Your CS2 demo folder shows up under *Found on this PC*; click it, or choose any folder

It installs over older versions. The app tells you when an update is available, and you choose when to install it.

### Usage

- Pick a player to only see their highlights: your own account (desktop), a Steam ID or profile link, a pro from `Browse pro players`, or anyone found in your demos
- Open a highlight for the kill-by-kill breakdown, and use the crosshair button to copy its `demo_gototick` command
- Use `Export` to save `highlights.txt`, CSV or JSON, or to copy a share link

**Watching your demos folder (desktop):** Settings → *Analyze new demos automatically*. New demos are analyzed as soon as CS2 finishes writing them, with an optional notification. With *Keep running in the tray*, closing the window keeps it watching.

### Running It Locally

```
web/            The interface (React + Vite), also the whole website
web/engine-src  WebAssembly entry point for cs-demo-analyzer
web/scripts     build-engines.mjs builds both WebAssembly engines, smoke.mjs tests them
electron/       The desktop app: window, native analyzer, demo folders, updates
scripts/        smoke-desktop.mjs tests the desktop app's analyzer on real demos
pro-players/    The pro player list workflow (separate from the app)
```

**Website** (needs Go, Rust with the `wasm32-unknown-unknown` target, and wasm-pack to build the engines):

1. Clone the repo - `git clone https://github.com/Arad119/Fragfinder-GUI.git`
2. Go into the web directory - `cd Fragfinder-GUI/web`
3. Install the packages - `npm install`
4. Build the engines (once, and after changing `engines.json`) - `node scripts/build-engines.mjs`
5. Start it - `npm run dev`

**Desktop app:**

1. Install the packages - `npm install && npm install --prefix web`
2. Start it - `npm start` (builds `web/` and opens the app)

Other commands:

```
npm run dev                      # the app on top of the web dev server (run npm run web:dev first)
npm run dist                     # builds the installer into release/
npm run smoke -- path/to/demos   # tests the native analyzer on real demos
```

<p align="right">(<a href="#top">back to top</a>)</p>

<!-- CONTRIBUTING -->
## Contributing

The pro player list lives on the [`assets`](https://github.com/Arad119/Fragfinder-GUI/tree/assets) branch, which the apps read directly.

**Missing a player?** Open a [Pro player request](https://github.com/Arad119/Fragfinder-GUI/issues/new?template=pro-player.yml) with their Liquipedia page or Steam ID, and drag in their HLTV photo if you have it (the app's *Request a player* link opens the same form). Players need a Liquipedia page that lists their Steam ID. Once a maintainer approves the request, a workflow fills in the details from Liquipedia, checks the Steam ID, and opens a pull request.

Maintainers: see [pro-players/README.md](pro-players/README.md).

Bug reports and ideas are welcome in [Issues](https://github.com/Arad119/Fragfinder-GUI/issues).

<p align="right">(<a href="#top">back to top</a>)</p>

<!-- ACKNOWLEDGEMENTS -->
## Acknowledgements

- [**frag-finder**](https://github.com/HenB13/frag-finder) by [HenB13](https://github.com/HenB13) - The original highlight rules and `highlights.txt` format that Fragfinder is built upon
- [**cs-demo-analyzer**](https://github.com/akiver/cs-demo-analyzer) by [akiver](https://github.com/akiver) - Demo parsing for CS:GO and CS2
- [**demoparser2**](https://github.com/LaihoE/demoparser) by [LaihoE](https://github.com/LaihoE) - Fast CS2 demo parsing
- [**HLTV.org**](https://www.hltv.org) - Pro player photos
- [**Liquipedia**](https://liquipedia.net/counterstrike/) - Pro player Steam IDs, names and countries

<p align="right">(<a href="#top">back to top</a>)</p>

<!-- LICENSE -->
## License

Distributed under the GPL-3.0 License. See `LICENSE.txt` for more information.

Player images are property of [HLTV.org](https://www.hltv.org).

NOTE: Fragfinder is not affiliated with or endorsed by Valve, HLTV.org or Liquipedia.

<p align="right">(<a href="#top">back to top</a>)</p>

<!-- MARKDOWN LINKS & IMAGES -->
<!-- https://www.markdownguide.org/basic-syntax/#reference-style-links -->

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
[product-screenshot]: images/results.png
[pro-players-screenshot]: images/pro-players.png
[home-screenshot]: images/home.png

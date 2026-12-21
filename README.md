<div id="top"></div>

<!-- PROJECT LOGO -->
<br />
<div align="center">
  <a href="https://github.com/Arad119/Fragfinder-GUI">
    <img src="https://raw.githubusercontent.com/Arad119/Fragfinder-GUI/main/images/logo.png" alt="Logo" width="80" height="80">
  </a>

<h3 align="center">Fragfinder Assets</h3>

  <p align="center">
    The pro player list that the Fragfinder website and desktop app download: names, Steam IDs, countries and photos.
    <br />
    <br />
    <a href="https://github.com/Arad119/Fragfinder-GUI/issues/new?template=pro-player.yml"><strong>Request a player »</strong></a>
    ·
    <a href="https://github.com/Arad119/Fragfinder-GUI"><strong>Back to Fragfinder »</strong></a>
  </p>
</div>



<!-- TABLE OF CONTENTS -->
<details>
  <summary>Table of Contents</summary>
  <ol>
    <li>
      <a href="#about-this-branch">About This Branch</a>
      <ul>
        <li><a href="#whats-in-it">What's In It</a></li>
        <li><a href="#player-requirements">Player Requirements</a></li>
        <li><a href="#how-it-stays-up-to-date">How It Stays Up To Date</a></li>
      </ul>
    </li>
    <li>
      <a href="#contributing">Contributing</a>
      <ul>
        <li><a href="#adding-players">Adding Players</a></li>
        <li><a href="#photos">Photos</a></li>
        <li><a href="#validation">Validation</a></li>
      </ul>
    </li>
    <li><a href="#cache">Cache</a></li>
    <li><a href="#license">License</a></li>
  </ol>
</details>



<!-- ABOUT -->
## About This Branch

This branch only holds data. The apps read it straight from the [jsDelivr](https://www.jsdelivr.com/) CDN, so changes here reach every user without a new release, and the code on `main` is never touched by list updates.

Changes come in as pull requests, made by the [Pro players workflow](https://github.com/Arad119/Fragfinder-GUI/actions/workflows/pro-players.yml) on `main`. Nothing is published until a maintainer merges one.

<p align="right">(<a href="#top">back to top</a>)</p>


### What's In It

```
assets/data/players.json    The list the apps download
assets/data/sources.json    Where each entry came from (Liquipedia page, photo credit); the apps don't read it
assets/playerImages/        Player photos from HLTV, PNG, named by Steam ID
```

An entry in `players.json`:

```json
{
  "name": "NiKo",
  "realName": "Nikola Kovač",
  "steamId": "76561198041683378",
  "image": "76561198041683378.png",
  "country": "ba"
}
```

  - `name` - The nickname, as on Liquipedia
  - `realName` - Kept short on purpose: first name and surname, not the full name. A request can set it, see [Adding Players](#adding-players)
  - `steamId` - The SteamID64 (17 digits), read from the player's Liquipedia page
  - `image` - The photo in `assets/playerImages/`. Left out when there is no photo yet; the apps then show a silhouette
  - `country` - Two-letter country code, used for the flag. As on HLTV, which can differ from Liquipedia for players with two nationalities

<p align="right">(<a href="#top">back to top</a>)</p>


### Player Requirements

  - A Liquipedia page that lists their Steam ID (`steam64ID` in the infobox). That is where the Steam ID, nickname, real name and country come from, so there is always a source
  - A Steam account that exists
  - A current or former professional CS:GO or CS2 player

Photos come from HLTV only, so they all look the same in the app.

<p align="right">(<a href="#top">back to top</a>)</p>


### How It Stays Up To Date

  - **Every Monday** the Pro players workflow compares every player with their Liquipedia page. What differs (country, nickname, real name or Steam ID) is listed in the pull request for a maintainer to look at, and nothing is changed by itself. Countries follow HLTV, so those are checked there. Merging the pull request remembers that they were looked at, so they are not listed again unless something changes
  - **Every pull request and push** to this branch runs [`validate.yml`](.github/workflows/validate.yml), see [Validation](#validation)
  - **Every push** to this branch also runs [`purge-cdn.yml`](.github/workflows/purge-cdn.yml), so jsDelivr serves the changed files at once, see [Cache](#cache)

<p align="right">(<a href="#top">back to top</a>)</p>



<!-- CONTRIBUTING -->
## Contributing

### Adding Players

Open a [Pro player request](https://github.com/Arad119/Fragfinder-GUI/issues/new?template=pro-player.yml) (the app's *Request a player* link opens the same form). You can add **several players in one request**, one per line. For each player give one of:

  - their Liquipedia page or link: `donk`, `https://liquipedia.net/counterstrike/Donk`
  - their Steam ID or Steam profile link

Optionally add their real name after a `|`, to use a shorter one than Liquipedia's (for example without a middle name), and their photo:

```
KRIMZ | Freddy Johansson | (photo)
donk | (photo)
s1mple
```

Players already in the list can be sent again with a real name or photo to change it.

When a maintainer approves the request, the workflow:

  1. Reads the Steam ID, nickname, real name and country from Liquipedia, and checks that the Steam account exists
  2. Adds the photo you attached
  3. Opens a pull request into this branch, with a preview of every player, and links it in your request
  4. Closes your request once the pull request is merged ([`close-request.yml`](.github/workflows/close-request.yml))

Players who share a nickname (there are two NiKos) can't be found by nickname alone; give their Liquipedia link instead.

Please don't edit `players.json` by hand in a pull request: the request form fills in everything from Liquipedia, so there is nothing to type wrong.

<p align="right">(<a href="#top">back to top</a>)</p>


### Photos

  1. Open the player's page on [HLTV](https://www.hltv.org) and right-click the player photo → *Save image as…*. Don't edit or crop it: photos are stored exactly as HLTV serves them (a photo in another format is only converted to PNG). Most are 400 × 417, some older ones are smaller, and that's fine
  2. Drag the file into the request, on the same line as the player or on the line right below: `donk | (photo)`

Photos are named after the player's Steam ID: `76561198041683378.png`, then `76561198041683378-2.png` when it is replaced (a new name, because the CDN keeps old files cached). Players who share a nickname never clash, and a nickname change needs no rename.

`player_silhouette.png` in the app is what players without a photo get; it is not stored here.

<p align="right">(<a href="#top">back to top</a>)</p>


### Validation

Every pull request into this branch is checked automatically. The results are on the run's summary page.

**Errors** (the pull request fails):
  - A Steam ID that is not a SteamID64, or the same Steam ID twice
  - A photo that is listed but missing, used by two players, or not a PNG
  - A broken `players.json`

**Warnings** (shown, but don't block):
  - The same nickname and real name twice
  - An unknown country code
  - A photo that no player uses

A pull request only fails on problems it adds. Problems already on the branch are listed but don't block it.

To run the same check yourself, from a clone of the repository:

```
git worktree add ../Fragfinder-assets assets
cd pro-players
npm ci
node validate.mjs --data ../../Fragfinder-assets/assets
```

<p align="right">(<a href="#top">back to top</a>)</p>



<!-- CACHE -->
## Cache

  - **jsDelivr:** every push to this branch runs [`purge-cdn.yml`](.github/workflows/purge-cdn.yml), which makes jsDelivr drop its copy of each file the push changed: `players.json` after any player change, and a photo that was replaced or removed. New files (a new player's photo) need no purge. The purged files are listed on the run's summary page
  - **The list:** the apps keep their copy of `players.json` for 12 hours, so an app that loaded it recently shows the change within 12 hours. Settings → *Clear cache* in the app fetches it again right away
  - **Photos:** cached by the browser for up to 7 days. Replaced photos get a new file name, so they show up right away

If a purge fails (the run shows a warning), purge the file by hand at [jsdelivr.com/tools/purge](https://www.jsdelivr.com/tools/purge), for example `https://cdn.jsdelivr.net/gh/arad119/Fragfinder-GUI@assets/assets/data/players.json`.

<p align="right">(<a href="#top">back to top</a>)</p>



<!-- LICENSE -->
## License

  - Player photos are property of [HLTV.org](https://www.hltv.org)
  - Player data (nicknames, real names, Steam IDs, countries) is factual information sourced from [Liquipedia](https://liquipedia.net/counterstrike/)
  - The data format and the tools that maintain it are licensed under GPL-3.0, like [Fragfinder](https://github.com/Arad119/Fragfinder-GUI)

NOTE: Fragfinder is not affiliated with or endorsed by Valve, HLTV.org or Liquipedia.

<p align="right">(<a href="#top">back to top</a>)</p>

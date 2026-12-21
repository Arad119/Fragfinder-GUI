# Pro player list tools

Scripts that maintain the pro player list on the `assets` branch (`assets/data/players.json` and
`assets/playerImages/`). They are not part of the app or the website and are never built or
shipped with them; the workflow `.github/workflows/pro-players.yml` runs them.

## Adding players

Actions → **Pro players** → **Run workflow**, and list the players to add, one per line or comma
separated. Each can be:

- a Liquipedia link or page name: `https://liquipedia.net/counterstrike/Donk` or `donk`
- a Steam ID or Steam profile link: `76561198034202275`, `https://steamcommunity.com/id/…`

Add ` | First Last` to use your own real name instead of Liquipedia's, for example without a
middle name: `KRIMZ | Freddy Johansson` (Liquipedia has "Lars Freddy Johansson"). This also works
for players already in the list, to change their real name: `KRIMZ | Freddy Johansson, Liazz | Jay
Tregillgas`.

Photos are added through the **Pro player** issue form instead, because they have to be uploaded:
see [Photos](#photos). A full line there: `KRIMZ | Freddy Johansson | (photo)`.

The run fills in the nickname, real name (unless you gave one) and country from Liquipedia, checks the player, stores
the photo, and opens a pull request into `assets` with a table of what it added, photos included.
Merge it and jsDelivr is told to serve the new list at once (`purge-cdn.yml` on `assets`); apps that
loaded the list recently pick it up within 12 hours (their own cache time).

Anyone can also ask with the **Pro player** issue form (the app's "Missing someone?" link opens
it). Adding the `add-pro-player` label to the issue runs the same workflow and answers the issue
with the pull request. Requests may include photos saved from HLTV, attached as `name | (image)`.
When that pull request is merged, `close-request.yml` on the `assets` branch closes the request.

## What is checked

Before anything is written, for every player:

- the Liquipedia page is a player page and lists a Steam ID (`steam64ID`);
- a Steam ID that was given matches the one on the page;
- the Steam account exists (looked up on steamcommunity.com, no key needed);
- the Steam ID is not in the list already.

Then `validate.mjs` checks the whole list: valid and unique Steam IDs, every photo listed exists
and is a PNG, and no photo used twice. A run fails (and opens no pull request) only on problems it
introduced; ones that were already there are listed in the pull request instead.

## Photos

Every photo is the player's photo from HLTV, stored exactly as HLTV serves it, so the list looks
the same everywhere. Most are 400 × 417 PNGs on a transparent background; some older ones are
smaller, which is fine. Photos are the one thing done by hand: HLTV does not
allow scripts to download from it, so you save the photo in your browser and attach it to an issue,
and the workflow takes it from there.

### 1. Save the photo from HLTV

1. Open the player's page on HLTV: search their nickname on [hltv.org](https://www.hltv.org), or
   follow the HLTV link on their Liquipedia page. It looks like
   `https://www.hltv.org/player/7998/s1mple`.
2. Right-click the large photo of the player at the top of the page and choose **Save image as…**.
   Keep it as a `.png`; the name does not matter.

If the page shows a grey silhouette instead of a photo, HLTV has no photo of that player yet: add
the player without one and come back later.

### 2. Attach it to a Pro player issue

1. Open a new issue with the **Pro player** form (or the app's "Missing someone?" link).
2. In **Players**, write the player (nickname, Liquipedia link or Steam ID), then ` | `, then
   drag the saved file onto the box. GitHub uploads it and puts the image there:

   ```
   donk | <img … src="https://github.com/user-attachments/assets/…" />
   ```

   One player per line, as many as you like. If GitHub puts the image on the next line instead,
   that is fine: it is matched to the player above it.
3. Submit, then add the `add-pro-player` label. The pull request shows each photo as stored.

The same works for a player already in the list: their nickname with a new photo replaces the old
one. The new file gets a new name (`<steam id>-2.png`) because the CDN keeps old files cached for days.
For the seven players listed without a photo file today, this is how to add one.

### What is checked

The photo is stored byte for byte as saved from HLTV, whatever its size. The only change ever made:
a photo saved in another format (JPEG, WebP) is converted to PNG, with the same pixels and size,
and the pull request says so. A link to HLTV or to any other site is refused with instructions, so
only attached files get in; whether an attached photo really comes from HLTV is for you to check
in the pull request's preview.

**Locally,** give the saved file instead: `node add.mjs --data … "donk | ./donk.png"`.

Players without a photo show their initials in the app. Each weekly pull request lists everyone
still without one, so nobody is forgotten.

## Photo file names

Photos are named after the player's Steam ID: `76561198041683378.png`, then `76561198041683378-2.png`
when the photo is replaced. Steam IDs are unique and never change, so players who share a
nickname (NiKo from Bosnia and niko from Denmark, the two Luckys, steel and ALEX) never clash, and
a nickname change needs no rename. The app reads the file name from `players.json`, so it does not
care what the name is.

`player_silhouette.png` is the app's picture for players without a photo. The scripts never
rename, replace or remove it, and no player may use it as their photo: leave `image` out instead.

**One-time switch** for the photos that still have nickname names (`niko_v2.png`): Actions → Pro
players → Run workflow → tick **Rename photos to Steam IDs**. It renames every photo, updates
`players.json` and takes missing photos off their entries, in one pull request; the photos
themselves are unchanged. For up to 12 hours after merging, apps that cached the old list may show
the silhouette for some players. Locally: `node rename-photos.mjs --data …`.

## Weekly check

Every Monday the workflow compares the list with Liquipedia and opens a pull request that lists
what differs. It never changes a nickname, real name, country or Steam ID by itself; only a player
with no country at all gets Liquipedia's. Photos are never touched; the pull request lists the
players still without one.

**Merging the pull request means "I looked at these".** Each difference in a country, nickname or
real name is listed once and remembered in `sources.json` with both values, so after merging it only
comes back when Liquipedia's value or ours changes. If you close the pull request instead, nothing
is remembered and the next run lists it all again. (A Steam ID that no longer matches the page is
listed every time until it is sorted out.)

- **Countries** follow HLTV. Players with two nationalities often have a different one on each site
  (pita is from Bosnia and Herzegovina on HLTV and Sweden on Liquipedia), so check the HLTV page the
  pull request links to. If HLTV shows the same as the list, just merge. If HLTV shows Liquipedia's,
  change `country` in `players.json` with the pull request's edit link, then merge.
- **Nicknames** stay as HLTV writes them ("alkarenn" / "Alkaren"). If the player really was renamed,
  change `name` in `players.json`.
- **Real names** are listed when they don't fit Liquipedia's (see below).

Real names are kept short on purpose, so a name fits when each of its words matches a word of
Liquipedia's name, in any order: "Olof Kajbjer" fits "Olof Markus Kajbjer Gustafsson". Accents,
spelling differences between romanizations ("Vorobiev" / "Vorobyev", "Alexey" / "Aleksei",
"Alimzhan" / "Alımjan"), the Russian and Ukrainian forms of a first name ("Alexey" / "Oleksii") and
short forms ("Josh" / "Joshua", "Nick" / "Nicholas") count as a match. The rules are in
`lib/names.mjs`.

A real name given in a request that doesn't fit Liquipedia's is noted in the pull request and
remembered in `sources.json`, so the weekly check doesn't ask about it again unless Liquipedia's
name changes.

Each player's Liquipedia page is found by Steam ID once and then remembered in `sources.json`. To
respect Liquipedia's rate limit (one request every 2 seconds), each run looks up at most 150 new
ones, so the first few weekly runs fill this in gradually.

## Running it locally

Node 22 or newer, and a copy of the `assets` branch:

```sh
git worktree add ../fragfinder-assets assets
cd pro-players
npm install
node add.mjs --data ../../fragfinder-assets/assets --dry-run donk "76561198034202275"
node add.mjs --data ../../fragfinder-assets/assets "donk | ./donk.png"
node refresh.mjs --data ../../fragfinder-assets/assets --lookups 20
node validate.mjs --data ../../fragfinder-assets/assets
```

`--dry-run` checks without writing. Each script's options are described at the top of the file.

## One-time setup on GitHub

- **Settings → Actions → General → Workflow permissions:** "Read and write permissions" and
  "Allow GitHub Actions to create and approve pull requests".
- **Issues → Labels:** add a label named `add-pro-player` (and `pro player`, which the issue form
  sets).
- **Settings → General → Pull Requests:** "Automatically delete head branches". Every run opens
  its pull request from a new branch (`pro-players/run-<id>`); this removes it after merging.

## Who can run what

- **Run workflow** and the `add-pro-player` label need write access to the repository, so only
  you and collaborators you add can start a run. Anyone can open a request, but nothing happens
  until someone with write access adds the label.
- **Rename photos to Steam IDs** and **Also check every player against Liquipedia** are kept to
  the repository owner. To let others use them too, add a repository variable
  `PRO_PLAYER_ADMINS` (Settings → Secrets and variables → Actions → Variables) with their GitHub
  usernames, separated by spaces.
- Every run only opens a pull request into `assets`; nothing changes until someone merges it.

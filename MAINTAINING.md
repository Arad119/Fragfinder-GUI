# Maintaining Fragfinder

Fragfinder is built to keep working without anyone touching it. This page is what to do when it
can't, and the few things worth doing by hand now and then.

## What happens on its own

Every day at 05:17 UTC, `.github/workflows/update-engines.yml`:

1. Checks npm for a new `@akiver/cs-demo-analyzer` (the desktop app's analyzer), and GitHub for a
   new cs-demo-analyzer tag or demoparser2 commit (the website's two WebAssembly engines).
2. If there is one, it installs it and runs the smoke test on the demos in the `SMOKE_DEMOS`
   repository variable.
3. If the test passes, it commits the new versions to `main`, tags a new patch version
   (for example `v3.0.1`), publishes a desktop release and redeploys the website.

Desktop users then see "Fragfinder 3.0.1 is available" and update when they choose (they can also
turn that notice off in Settings). Website users get the new version on their next visit.

If the smoke test fails, nothing is committed or published. The run shows up as failed in the
Actions tab, and GitHub emails you. The next day's run tries again, so a broken upstream release
that gets fixed a day later fixes itself.

Every Monday, `.github/workflows/pro-players.yml` checks the pro player list against Liquipedia
and opens a pull request into the `assets` branch when something changed. The same workflow adds
players: run it by hand with Liquipedia links or Steam IDs, or label a "Pro player" issue with
`add-pro-player`. See [pro-players/README.md](pro-players/README.md).

## One-time setup

- **Settings → Secrets and variables → Actions → Variables:** add `SMOKE_DEMOS`, with
  space-separated download links to at least one recent CS2 demo and one CS:GO demo. Without it,
  updates are published untested. Replace the CS2 demo with a newer one after big CS2 updates, so the
  test covers what players are actually recording.
- **Settings → Pages → Source:** GitHub Actions.
- **Settings → Actions → General → Workflow permissions:** "Read and write permissions" (the
  workflow commits, tags and publishes releases), and "Allow GitHub Actions to create and approve
  pull requests" (the pro player workflow opens pull requests).
- **Issues → Labels:** add `add-pro-player` and `pro player` for the pro player issue form.
- **Settings → General → Pull Requests:** tick "Automatically delete head branches", so each pro
  player run's branch (`pro-players/run-…`) is removed once its pull request is merged.

## When you get a failure email

Open the failed run in the Actions tab and look at the step that failed.

| Failed step | What it usually means | What to do |
| --- | --- | --- |
| Smoke test the new analyzer | The new cs-demo-analyzer reads demos differently, or broke | Run it locally (below). If upstream is broken, wait: tomorrow's run retries. If the output format changed, fix `electron/convert.cjs`. |
| Check / Update the website engines | Building a WebAssembly engine failed | Run `node web/scripts/build-engines.mjs` locally and read the error. Often a new Go or Rust version is needed in `website.yml`. |
| Smoke test (in the website job) | The website's engines disagree or fail on a demo | Run `npm run smoke --prefix web -- <demos>` locally; it prints the differing lines. |
| Publish (release job) | electron-builder couldn't publish | Usually a permissions problem, see One-time setup. |

To try a new analyzer by hand:

```
npm install --save-exact @akiver/cs-demo-analyzer@latest
npm run smoke -- "C:\path\to\demos"
npm start
```

To release by hand after fixing something: bump the version in `package.json`, commit, then push a
tag (`git tag v3.0.2 && git push origin main v3.0.2`). The tag starts `release.yml`. Pushing to
`main` with changes under `web/` redeploys the website.

## Where the parsing logic lives

When cs-demo-analyzer changes its output format, these are the files to look at:

- `electron/convert.cjs` turns the desktop analyzer's JSON into Fragfinder's match format.
- `web/engine-src/go/main.go` does the same inside the website's cs-demo-analyzer engine.
- `web/src/engine/cs2.ts` turns demoparser2's events into the same match format.
- `web/src/engine/highlights.ts` is the highlight rules (multi-kills, clutches, style kills, knife
  and Zeus, defuses, eco wins, spread, fast, anti-eco) and the user's rule settings, shared by the
  website and the desktop app.
- Style flags (noscope, smoke, wallbang, airborne, blind), damage and bomb events come from all
  three engines. "Blind" means any flash still running at the kill: `cs2.ts` works it out from
  `player_blind` durations so it matches cs-demo-analyzer.

If `DemoMatch` changes shape, bump `MATCH_VERSION` in `web/src/lib/library.ts`: remembered demos
are then analyzed again instead of showing stale data.

## Other moving parts

- **Compressed demos:** `electron/unpack.cjs` (desktop, unpacks into userData/unpacked, cleared
  after a week) and `web/src/lib/archive.worker.ts` (website). Both use fflate, fzstd and
  node-unrar-js.
- **Share links** (`web/src/lib/share.ts`) carry a version number. Change the packed layout only
  together with a new version, or old links break.

The smoke tests compare the engines with each other, so a change in one shows up as a difference.

## Now and then

- **Electron** (about twice a year): `npm install electron@latest electron-builder@latest`, then
  `npm start` and `npm run dist` to check the app and the installer still work. Old Electron
  versions stop getting security fixes; the app only shows its own pages, so this isn't urgent.
- **Website packages:** `npm update --prefix web`, then `npm run build --prefix web`.
- **Pro players** live on the `assets` branch and need no release: the apps read the list from
  there. Merge the weekly pull request when it looks right. Seven players in `players.json` have
  no photo file yet (nicx, dziugss, SeBreeZe, Ellie, v1spel, Wolffe, Minus): save each one's photo
  from HLTV and attach it to a Pro player issue (see "Photos" in pro-players/README.md).
- **Once, before or after the 3.0 release:** run the Pro players workflow with "Rename photos to
  Steam IDs" ticked and merge its pull request. Photos are then named by Steam ID, so players
  who share a nickname no longer need `_v2` names.

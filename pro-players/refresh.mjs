#!/usr/bin/env node
// Compares the list with Liquipedia and reports what differs: countries (to check on HLTV, which
// the list follows), nicknames and real names, plus the players who still have no photo (photos
// only come from HLTV and are added by hand).
//
// Nothing in players.json is changed, except that a player without a country gets Liquipedia's.
// Each difference is reported once and remembered in sources.json with both values, so merging the
// pull request without changing anything means "ours is right". It is only reported again when
// Liquipedia's value or ours changes.
//
//   node refresh.mjs --data <assets folder> [--lookups 150] [--report <path>] [--preview-base <url>] [--dry-run]
//
// Each player needs their Liquipedia page. Pages found before are remembered in sources.json;
// for the others the page is looked up by Steam ID, at most --lookups per run (Liquipedia
// allows one request every 2 seconds, so the first runs fill this in over a few weeks).
// Photos are never touched, and a Steam ID that no longer matches the page is only
// reported, never changed.

import { parseArgs, playerTable, writeReport } from "./lib/cli.mjs";
import { countryCode, countryName } from "./lib/countries.mjs";
import { findBySteamId, pageContents, pageUrl, playerFromPage } from "./lib/liquipedia.mjs";
import { fitsRealName } from "./lib/names.mjs";
import { openStore } from "./lib/store.mjs";

const args = parseArgs(process.argv.slice(2), ["dry-run"]);
if (!args.data) {
  console.error("Usage: node refresh.mjs --data <assets folder of the assets branch>  (see the top of refresh.mjs)");
  process.exit(2);
}
const store = openStore(args.data);
const lookups = Number(args.lookups ?? 150);
const today = new Date().toISOString().slice(0, 10);

// 1. Find pages not known yet, oldest attempts first.
const unknown = store.players
  .filter((p) => !store.sources[p.steamId]?.liquipedia)
  .sort((a, b) => (store.sources[a.steamId]?.lookedUp ?? "").localeCompare(store.sources[b.steamId]?.lookedUp ?? ""))
  .slice(0, lookups);
let found = 0;
for (const p of unknown) {
  const titles = await findBySteamId(p.steamId);
  let page = null;
  if (titles.length) {
    const pages = await pageContents(titles);
    const hits = [...pages.values()].filter(Boolean).filter((pg) => playerFromPage(pg.title, pg.content)?.steamIds.includes(p.steamId));
    if (hits.length === 1) page = hits[0].title;
  }
  store.sources[p.steamId] = { ...store.sources[p.steamId], ...(page ? { liquipedia: page } : {}), lookedUp: today };
  if (page) found++;
}

// 2. Read every known page, 50 per request, and compare.
const known = store.players.filter((p) => store.sources[p.steamId]?.liquipedia);
const titles = [...new Set(known.map((p) => store.sources[p.steamId].liquipedia))];
const pages = await pageContents(titles);

const changed = [];
const notices = [];
const countryChecks = [];
/** True when this difference was reported before and neither value has changed since. */
const settled = (record, ours, theirs) => record?.chosen === ours && record?.liquipedia === theirs;
const hltvSearch = (name) => `https://www.hltv.org/search?query=${encodeURIComponent(name)}`;

for (const p of known) {
  const src = store.sources[p.steamId];
  const page = pages.get(src.liquipedia);
  if (!page) {
    notices.push(`**${p.name}**: the Liquipedia page "${src.liquipedia}" is gone; it will be looked up again.`);
    delete src.liquipedia;
    continue;
  }
  if (page.title !== src.liquipedia) src.liquipedia = page.title; // the page was moved
  const info = playerFromPage(page.title, page.content);
  if (!info) continue;
  if (!info.steamIds.includes(p.steamId)) {
    notices.push(`**${p.name}**: Liquipedia now lists Steam ID ${info.steamIds.join(", ") || "none"} instead of ${p.steamId}. Check by hand.`);
    continue;
  }

  const notes = [];
  // Nicknames are kept as HLTV writes them, which Liquipedia often spells differently ("alkarenn" /
  // "Alkaren", "MATYS" / "matys"), so a difference is only reported, once: it is remembered in
  // sources.json and not reported again unless one of the two names changes.
  if (info.name && info.name !== p.name && !settled(src.nickname, p.name, info.name)) {
    notices.push(`**${p.name}**: nickname is "${p.name}" here and "${info.name}" on Liquipedia. If the player was renamed, change \`name\` in players.json; this is not reported again.`);
    src.nickname = { chosen: p.name, liquipedia: info.name };
  }
  // Liquipedia's names often add middle names, second surnames and patronymics, and spell them
  // their own way; a shortened or respelled name is fine (see lib/names.mjs). Real names are
  // never changed here, only reported once. A name chosen in a request is remembered the same way.
  if (info.realName && !settled(src.realName, p.realName, info.realName) && !fitsRealName(p.realName, info.realName)) {
    notices.push(`**${p.name}**: real name is "${p.realName || "(none)"}" here and "${info.realName}" on Liquipedia. If ours is wrong, change \`realName\` in players.json; this is not reported again.`);
    src.realName = { chosen: p.realName, liquipedia: info.realName };
  }
  // Countries follow HLTV. For players with two nationalities the sites often pick a different one
  // (pita: Bosnia on HLTV, Sweden on Liquipedia), and HLTV can't be read by scripts, so a
  // difference is reported for someone to check there. countryCode: "uk" and "gb" are the same.
  if (info.country && !p.country) {
    notes.push(`Country (none) → ${countryName(info.country)}; check it on [HLTV](${hltvSearch(p.name)}).`);
    p.country = info.country;
  } else if (info.country && info.country !== countryCode(p.country) && !settled(src.country, p.country, info.country)) {
    const both = info.countries.includes(countryCode(p.country)) ? "yes" : "no";
    countryChecks.push({ player: p, page: page.title, country: info.country, both });
    src.country = { chosen: p.country, liquipedia: info.country };
  }

  if (notes.length) changed.push({ player: p, page: page.title, notes, photoChanged: false });
}

if (!args["dry-run"]) store.save();

// The photo files that are missing, listed every week until someone adds them.
const noPhoto = store.players.filter((p) => !store.hasImage(p.image));

const mapped = store.players.filter((p) => store.sources[p.steamId]?.liquipedia).length;
const preview = args["preview-base"];
// "https://raw.githubusercontent.com/<owner>/<repo>/<branch>/assets" -> the page that edits the
// list on the pull request's branch.
const raw = preview?.match(/^https:\/\/raw\.githubusercontent\.com\/([^/]+\/[^/]+)\/(.+)\/assets$/);
const playersJson = raw ? `[players.json on this branch](https://github.com/${raw[1]}/edit/${raw[2]}/assets/data/players.json)` : "players.json";
const cell = (s) => String(s).replace(/\|/g, "\\|");
const countryTable = [
  "| Player | Here | Liquipedia | Has both on Liquipedia | Check | If HLTV agrees with Liquipedia |",
  "| --- | --- | --- | --- | --- | --- |",
  ...countryChecks.map(
    ({ player: p, page, country, both }) =>
      `| **${cell(p.name)}** (${cell(p.realName || p.steamId)}) | ${countryName(p.country)} | [${countryName(country)}](${pageUrl(page)}) | ${both} | [HLTV](${hltvSearch(p.name)}) | \`"country": "${country}"\` |`,
  ),
].join("\n");
const toCheck = notices.length + countryChecks.length;
const title = [changed.length && `${changed.length} updated`, toCheck && `${toCheck} to check`].filter(Boolean).join(", ");
writeReport(
  args.report,
  [
    `## Pro players refresh: ${title || "no changes"}${args["dry-run"] ? " (dry run, nothing written)" : ""}`,
    countryChecks.length
      ? `### Check the country on HLTV\n\n${countryTable}\n\nThe list follows HLTV, so nothing was changed.\n\n- **HLTV shows the same as here:** nothing to do, just merge.\n- **HLTV shows Liquipedia's country:** edit ${playersJson} before merging.\n\nEither way, merging remembers the answer and these are not reported again unless a country changes.`
      : "",
    changed.length ? `### Added from Liquipedia\n\n${playerTable(changed, preview)}` : "",
    notices.length ? `### Needs a look\n\n${notices.map((n) => `- ${n}`).join("\n")}` : "",
    noPhoto.length
      ? `### Without a photo (${noPhoto.length})\n\n${noPhoto.map((p) => p.name).join(", ")}\n\nSave each one's photo from HLTV and attach it to a Pro player issue as \`name | (image)\` (see Photos in pro-players/README.md).`
      : "",
    `${mapped} of ${store.players.length} players are linked to their Liquipedia page${unknown.length ? ` (${found} of ${unknown.length} looked up this run)` : ""}.`,
  ]
    .filter(Boolean)
    .join("\n\n"),
);

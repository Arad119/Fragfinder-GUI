#!/usr/bin/env node
// Adds pro players to the list, or gives existing ones a new photo.
//
//   node add.mjs --data <assets folder> [options] <entry> [<entry> ...]
//
// An entry is a Liquipedia link or page name, a Steam ID, or a Steam profile link, optionally
// followed by " | <photo>": the player's photo saved from HLTV, attached to a GitHub issue (the
// image GitHub inserts, or its link) or, locally, the saved file. See "Photos" in README.md.
//
//   node add.mjs --data ../assets-branch/assets s1mple "https://liquipedia.net/counterstrike/Donk"
//   node add.mjs --data ../assets-branch/assets "s1mple | ./s1mple.png"
//
// Options:
//   --file <path>       read entries from a file too (one per line)
//   --issue             the file is a GitHub issue made from the "Pro player" form (photos must
//                       then be attached to it; file paths are refused)
//   --report <path>     write the summary as markdown (the pull request description)
//   --preview-base <u>  URL prefix of the assets folder on the pull request branch, for photo previews
//   --dry-run           check everything, change nothing
//
// Every player is checked the same way before anything is written: the Liquipedia page must be
// a player page with a steam64ID, that Steam account must exist, and the Steam ID must not be
// in the list already. Photos only ever come from HLTV and are stored unmodified.

import fs from "node:fs";
import { parseArgs, readEntries, playerTable, writeReport } from "./lib/cli.mjs";
import { findBySteamId, pageContents, parsePageRef, playerFromPage } from "./lib/liquipedia.mjs";
import { loadPhoto, makePhoto, photoLink } from "./lib/photo.mjs";
import { parseSteam, steamProfile } from "./lib/steam.mjs";
import { isSteamIdImage, openStore, playerEntry, RESERVED_IMAGES } from "./lib/store.mjs";

const args = parseArgs(process.argv.slice(2), ["issue", "dry-run"]);
if (!args.data) {
  console.error("Usage: node add.mjs --data <assets folder of the assets branch> <entries...>  (see the top of add.mjs)");
  process.exit(2);
}
const store = openStore(args.data);
const entries = readEntries(args);
if (!entries.length) {
  writeReport(args.report, "Nothing to add: no players were given.");
  process.exit(0);
}

const today = new Date().toISOString().slice(0, 10);
// Every photo is HLTV's. Where it was attached is kept; a local file path is not (it means nothing to anyone else).
const photoCredit = (photo) => {
  const link = photoLink(photo);
  return { from: "hltv", ...(/^https:\/\//i.test(link) ? { attached: link } : {}) };
};
// Anyone can open an issue, so its photos must be attachments, never paths on the machine running this.
const photoOptions = { allowLocal: !args.issue };
const NO_PHOTO = "No photo yet: save it from the player's HLTV page and attach it to a Pro player issue as `name | (image)` (see Photos in pro-players/README.md).";
const added = [];
const updated = [];
const problems = [];

/** Finds the Liquipedia page and Steam ID for one entry, or throws a readable reason. */
async function identify(who) {
  const steam = parseSteam(who);
  if (steam) {
    const profile = await steamProfile(steam);
    if (!profile.exists) throw new Error(steam.vanity ? `no Steam account uses the custom link "${steam.vanity}"` : `Steam ID ${steam.steamId} has no Steam account`);
    const steamId = profile.steamId;
    const titles = await findBySteamId(steamId);
    const pages = titles.length ? await pageContents(titles) : new Map();
    const matches = [...pages.values()]
      .filter(Boolean)
      .map((p) => playerFromPage(p.title, p.content))
      .filter((p) => p?.steamIds.includes(steamId));
    if (!matches.length) throw new Error(`no Liquipedia player page lists Steam ID ${steamId}. The list only takes players whose Steam ID is on their Liquipedia page`);
    if (matches.length > 1) throw new Error(`several Liquipedia pages list Steam ID ${steamId} (${matches.map((m) => m.page).join(", ")}). Give the page instead`);
    return { info: matches[0], steamId, steamChecked: true };
  }

  const title = parsePageRef(who);
  if (!title) throw new Error("not a Liquipedia link, page name, Steam ID or Steam profile link");
  const page = (await pageContents([title])).get(title);
  if (!page) throw new Error(`Liquipedia has no page called "${title}"`);
  const info = playerFromPage(page.title, page.content);
  if (!info) throw new Error(`"${page.title}" on Liquipedia is not a player page`);
  if (!info.steamIds.length) throw new Error(`${info.name}'s Liquipedia page has no Steam ID (steam64ID). Add it there first, with a source`);
  return { info, steamId: info.steamIds[0] };
}

for (const entry of entries) {
  const notes = [];
  try {
    const { info, steamId, steamChecked } = await identify(entry.who);
    if (!steamChecked) {
      const profile = await steamProfile({ steamId });
      if (!profile.exists) throw new Error(`the Steam ID on ${info.page}'s Liquipedia page (${steamId}) has no Steam account`);
    }
    if (info.steamIds.length > 1) notes.push(`Liquipedia lists ${info.steamIds.length} Steam accounts; used ${steamId}.`);

    const existing = store.bySteamId(steamId);
    if (existing) {
      // Already listed: the only thing an entry can change is the photo.
      if (!entry.photo) {
        problems.push(`**${entry.raw}**: already in the list as ${existing.name}. To add or replace the photo, attach their HLTV photo: \`${existing.name} | (image)\`.`);
        continue;
      }
      const { png, note } = await makePhoto(await loadPhoto(entry.photo, photoOptions));
      // A new file name, not an overwrite: the CDN keeps serving a cached file for days.
      // When the listed file is missing, its name is free to reuse.
      const image = isSteamIdImage(existing.image, steamId) && !store.hasImage(existing.image) ? existing.image : store.freeImageName(steamId);
      if (!args["dry-run"]) {
        fs.mkdirSync(store.imageDir, { recursive: true });
        fs.writeFileSync(store.imagePath(image), png);
        if (existing.image && existing.image !== image && !RESERVED_IMAGES.has(existing.image) && store.hasImage(existing.image)) fs.rmSync(store.imagePath(existing.image));
        existing.image = image;
        store.sources[steamId] = { ...store.sources[steamId], liquipedia: info.page, photo: { ...photoCredit(entry.photo), date: today } };
      }
      updated.push({ player: existing, page: info.page, notes: ["New HLTV photo.", ...(note ? [note] : [])] });
      continue;
    }

    if (store.byName(info.name).length) notes.push(`Another player is called ${info.name}; check this is a different person.`);
    if (!info.country) notes.push(info.countryText ? `Country "${info.countryText}" was not recognised: set it by hand.` : "No country on Liquipedia.");
    if (!info.realName) notes.push("No real name on Liquipedia.");
    if (info.status && !/active/i.test(info.status)) notes.push(`Status on Liquipedia: ${info.status}.`);

    let image;
    if (entry.photo) {
      const { png, note } = await makePhoto(await loadPhoto(entry.photo, photoOptions));
      image = store.freeImageName(steamId);
      if (!args["dry-run"]) {
        fs.mkdirSync(store.imageDir, { recursive: true });
        fs.writeFileSync(store.imagePath(image), png);
      }
      if (note) notes.unshift(note);
    } else {
      notes.push(NO_PHOTO);
    }

    const player = playerEntry({ name: info.name, realName: info.realName, steamId, image, country: info.country });
    if (!args["dry-run"]) {
      store.players.push(player);
      store.sources[steamId] = { liquipedia: info.page, added: today, ...(entry.photo ? { photo: { ...photoCredit(entry.photo), date: today } } : {}) };
    }
    added.push({ player, page: info.page, notes });
  } catch (err) {
    problems.push(`**${entry.raw}**: ${err.message}.`.replace(/\.\.$/, "."));
  }
}

if (!args["dry-run"] && (added.length || updated.length)) store.save();

const preview = args["preview-base"];
const title = [added.length && `${added.length} added`, updated.length && `${updated.length} new photo${updated.length > 1 ? "s" : ""}`, problems.length && `${problems.length} not added`].filter(Boolean).join(", ");
writeReport(
  args.report,
  [
    `## Pro players: ${title || "no changes"}${args["dry-run"] ? " (dry run, nothing written)" : ""}`,
    added.length ? `### Added\n\n${playerTable(added, preview)}` : "",
    updated.length ? `### New photos\n\n${playerTable(updated, preview)}` : "",
    problems.length ? `### Not added\n\n${problems.map((p) => `- ${p}`).join("\n")}` : "",
    added.some((r) => !r.player.image) ? "Players without a photo show their initials in Fragfinder until one is added." : "",
    "Names, real names and countries come from each player's Liquipedia page; every Steam ID was checked against that page and against Steam.",
  ]
    .filter(Boolean)
    .join("\n\n"),
);

// Exit code 1 only when nothing could be done, so a partly successful run still opens its pull request.
process.exit(added.length || updated.length || !problems.length ? 0 : 1);

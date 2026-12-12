#!/usr/bin/env node
// One-time move to photo names based on Steam IDs: niko_v2.png becomes 76561197989736583.png.
// Run it once through the workflow (Run workflow → "Rename photos to Steam IDs") or locally:
//
//   node rename-photos.mjs --data <assets folder> [--report <path>] [--dry-run]
//
// For every player:
//   - a photo file that exists is renamed to <steamId>.png, and players.json follows;
//   - a photo that is listed but missing is taken off the entry, so the app shows the
//     silhouette instead of trying a file that is not there (the weekly check keeps listing
//     these players as without a photo);
//   - photos already named by Steam ID are left alone.
// Files no player uses, and player_silhouette.png, are never touched. Running it again changes
// nothing.

import fs from "node:fs";
import { parseArgs, writeReport } from "./lib/cli.mjs";
import { isSteamIdImage, openStore, RESERVED_IMAGES } from "./lib/store.mjs";

const args = parseArgs(process.argv.slice(2), ["dry-run"]);
if (!args.data) {
  console.error("Usage: node rename-photos.mjs --data <assets folder of the assets branch>");
  process.exit(2);
}
const store = openStore(args.data);

const renamed = [];
const cleared = [];
const plan = [];

for (const p of store.players) {
  if (!p.image || isSteamIdImage(p.image, p.steamId)) continue;
  if (RESERVED_IMAGES.has(p.image)) continue; // never move the silhouette, even if listed
  if (!store.hasImage(p.image)) {
    cleared.push(`${p.name} (${p.steamId}): ${p.image} did not exist`);
    delete p.image;
    continue;
  }
  const target = store.freeImageName(p.steamId);
  plan.push({ p, from: p.image, to: target });
  // Claim the name now, so a later player in this run cannot be given it too.
  p.image = target;
}

// Two steps (old name -> temporary -> new name), so no rename can land on a file another rename
// still has to move, and a case-only difference is safe on Windows and macOS.
if (!args["dry-run"]) {
  for (const [i, r] of plan.entries()) fs.renameSync(store.imagePath(r.from), store.imagePath(`.renaming-${i}.png`));
  for (const [i, r] of plan.entries()) fs.renameSync(store.imagePath(`.renaming-${i}.png`), store.imagePath(r.to));
  store.save();
}
for (const r of plan) renamed.push(`${r.p.name}: ${r.from} → ${r.to}`);

writeReport(
  args.report,
  [
    `## Pro players: photos named by Steam ID${args["dry-run"] ? " (dry run, nothing written)" : ""}`,
    `${renamed.length} photos renamed, ${cleared.length} missing photos taken off their entry. Photo contents are unchanged.`,
    "Each photo is now named after the player's Steam ID, so players who share a nickname (NiKo and niko, Lucky and Lucky…) no longer need `_v2` names, and a nickname change needs no rename. `player_silhouette.png` and files no player uses were not touched.",
    "For up to 12 hours after merging, apps that cached the old list may show the silhouette for some players until they fetch the new list.",
    cleared.length ? `<details><summary>Missing photos taken off (${cleared.length})</summary>\n\n${cleared.map((c) => `- ${c}`).join("\n")}\n\n</details>` : "",
    renamed.length ? `<details><summary>Renamed (${renamed.length})</summary>\n\n${renamed.map((r) => `- ${r}`).join("\n")}\n\n</details>` : "",
  ]
    .filter(Boolean)
    .join("\n\n"),
);

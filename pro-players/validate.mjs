#!/usr/bin/env node
// Checks the list before it is published. Exit code 1 when something would break the app.
//
//   node validate.mjs --data <assets folder> [--save <file>] [--since <file>] [--report <file>]
//
// --save writes the errors found to a file; --since <that file> then fails only on errors that
// are new since, so problems already in the list don't block every update.
//
// Errors: bad JSON shape, a Steam ID that is not a SteamID64, the same Steam ID twice, the same
// photo used twice, a photo listed but missing, a photo that is not a PNG. Photos are kept as HLTV
// serves them, so their size is not checked (some older HLTV photos are smaller).
//         A player using player_silhouette.png (the app's picture for players without a photo).
// Warnings: same nickname and real name twice, unknown country codes, photos nobody uses, photos
//           not named after the player's Steam ID (rename-photos.mjs fixes those).

import fs from "node:fs";
import sharp from "sharp";
import { parseArgs } from "./lib/cli.mjs";
import { currentCode, isKnownCode } from "./lib/countries.mjs";
import { isSteamId64 } from "./lib/steam.mjs";
import { isSteamIdImage, openStore, RESERVED_IMAGES } from "./lib/store.mjs";

const args = parseArgs(process.argv.slice(2));
if (!args.data) {
  console.error("Usage: node validate.mjs --data <assets folder of the assets branch>");
  process.exit(2);
}
const store = openStore(args.data);
const errors = [];
const warnings = [];

const seenSteam = new Map();
const seenImage = new Map();
let namedOld = 0;
const seenName = new Map();
for (const [i, p] of store.players.entries()) {
  const who = p?.name ? `${p.name} (${p.steamId})` : `entry ${i + 1}`;
  if (!p || typeof p.name !== "string" || !p.name.trim()) errors.push(`${who}: no name`);
  if (!isSteamId64(p?.steamId)) errors.push(`${who}: "${p?.steamId}" is not a SteamID64`);
  else if (seenSteam.has(p.steamId)) errors.push(`${who}: same Steam ID as ${seenSteam.get(p.steamId)}`);
  else seenSteam.set(p.steamId, who);

  const nameKey = `${p?.name}|${p?.realName}`.toLowerCase();
  if (seenName.has(nameKey)) warnings.push(`${who}: same nickname and real name as ${seenName.get(nameKey)}`);
  seenName.set(nameKey, who);

  if (p?.country !== undefined && !isKnownCode(p.country)) warnings.push(`${who}: unknown country code "${p.country}"`);
  // "uk" is left alone: the apps have always read it as "gb".
  else if (p?.country && p.country !== "uk" && currentCode(p.country) !== p.country) warnings.push(`${who}: "${p.country}" is a retired country code (no flag); use "${currentCode(p.country)}"`);

  if (p?.image) {
    const key = p.image.toLowerCase();
    if (seenImage.has(key)) errors.push(`${who}: photo ${p.image} is also used by ${seenImage.get(key)}`);
    seenImage.set(key, who);
    if (RESERVED_IMAGES.has(key)) errors.push(`${who}: ${p.image} is the silhouette for players without a photo; leave image out instead`);
    else if (!isSteamIdImage(p.image, p.steamId)) namedOld++;
    if (!store.hasImage(p.image)) errors.push(`${who}: photo ${p.image} is missing from playerImages/`);
    else {
      const meta = await sharp(store.imagePath(p.image)).metadata().catch(() => null);
      if (!meta || meta.format !== "png") errors.push(`${who}: ${p.image} is not a PNG`);
    }
  }
}
if (fs.existsSync(store.imageDir)) {
  for (const f of fs.readdirSync(store.imageDir)) if (!seenImage.has(f.toLowerCase()) && !RESERVED_IMAGES.has(f.toLowerCase())) warnings.push(`playerImages/${f} is not used by any player`);
}
// One line rather than one per player: before the one-time rename, that is nearly everyone.
if (namedOld) warnings.push(`${namedOld} photos are not named after the player's Steam ID yet (run rename-photos.mjs once)`);

if (args.save) fs.writeFileSync(args.save, JSON.stringify(errors, null, 2));
const before = new Set(args.since && fs.existsSync(args.since) ? JSON.parse(fs.readFileSync(args.since, "utf8")) : []);
const fresh = errors.filter((e) => !before.has(e));
const old = errors.filter((e) => before.has(e));

for (const w of warnings) console.log(`warning: ${w}`);
for (const e of old) console.log(`error (already there): ${e}`);
for (const e of fresh) console.log(`error: ${e}`);
const summary = `${store.players.length} players, ${seenImage.size} photos: ${errors.length} errors${args.since ? ` (${fresh.length} new)` : ""}, ${warnings.length} warnings.`;
console.log(summary);

if (args.report) {
  const list = (title, items) => (items.length ? `<details><summary>${title} (${items.length})</summary>\n\n${items.map((i) => `- ${i}`).join("\n")}\n\n</details>` : "");
  fs.writeFileSync(
    args.report,
    [`### Checks\n\n${summary}`, list("New errors", fresh), list("Errors already in the list", old), list("Warnings", warnings)].filter(Boolean).join("\n\n") + "\n",
  );
}
process.exit(fresh.length ? 1 : 0);

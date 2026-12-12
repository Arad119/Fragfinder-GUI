import fs from "node:fs";
import path from "node:path";

// The assets branch keeps everything under assets/:
//   assets/data/players.json   the list the app downloads
//   assets/data/sources.json   where each entry came from (Liquipedia page, photo credit);
//                              the app never reads it
//   assets/playerImages/*.png  400 x 417 photos, named by Steam ID: 76561198034202275.png
//                              (76561198034202275-2.png and so on once a photo is replaced)

// Files in playerImages/ that are not player photos and are never renamed, replaced or removed.
export const RESERVED_IMAGES = new Set(["player_silhouette.png"]);

/** "76561198034202275.png" and "76561198034202275-2.png" are the names a player's photo can have. */
export const isSteamIdImage = (image, steamId) => new RegExp(`^${steamId}(-\\d+)?\\.png$`).test(image ?? "");

export function openStore(root) {
  const dataDir = path.join(root, "data");
  const imageDir = path.join(root, "playerImages");
  const playersFile = path.join(dataDir, "players.json");
  const sourcesFile = path.join(dataDir, "sources.json");
  if (!fs.existsSync(playersFile)) throw new Error(`No players.json in ${dataDir}. Pass --data pointing at the assets folder of the assets branch.`);

  const players = JSON.parse(fs.readFileSync(playersFile, "utf8")).players;
  const sources = fs.existsSync(sourcesFile) ? JSON.parse(fs.readFileSync(sourcesFile, "utf8")) : {};

  return {
    players,
    sources,
    imageDir,
    imagePath: (image) => path.join(imageDir, image),
    hasImage: (image) => !!image && fs.existsSync(path.join(imageDir, image)),
    bySteamId: (id) => players.find((p) => String(p.steamId) === String(id)),
    byName: (name) => players.filter((p) => p.name.toLowerCase() === name.toLowerCase()),

    /**
     * A file name for a player's new photo: their Steam ID, so two players with the same nickname
     * never clash and a nickname change needs no rename. "<id>-2.png", "<id>-3.png" and so on when
     * the photo is replaced, because the CDN keeps serving a cached file under the old name.
     */
    freeImageName(steamId) {
      const taken = new Set(fs.existsSync(imageDir) ? fs.readdirSync(imageDir).map((f) => f.toLowerCase()) : []);
      for (const p of players) if (p.image) taken.add(p.image.toLowerCase());
      for (const r of RESERVED_IMAGES) taken.add(r);
      if (!taken.has(`${steamId}.png`)) return `${steamId}.png`;
      for (let v = 2; ; v++) if (!taken.has(`${steamId}-${v}.png`)) return `${steamId}-${v}.png`;
    },

    save() {
      // Same layout as the hand-edited file: two-space indent, newline at the end.
      fs.writeFileSync(playersFile, JSON.stringify({ players }, null, 2) + "\n");
      const sorted = Object.fromEntries(Object.entries(sources).sort(([a], [b]) => a.localeCompare(b)));
      fs.writeFileSync(sourcesFile, JSON.stringify(sorted, null, 2) + "\n");
    },
  };
}

/** Field order used in players.json. */
export function playerEntry({ name, realName, steamId, image, country }) {
  const p = { name, realName: realName ?? "", steamId: String(steamId) };
  if (image) p.image = image;
  if (country) p.country = country;
  return p;
}

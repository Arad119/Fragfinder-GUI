// Finding demos on disk: listing folders and locating the CS2 / CS:GO demo folders in Steam.

const { execFile } = require("node:child_process");
const fs = require("node:fs/promises");
const path = require("node:path");
const os = require("node:os");

// Plain demos, and the compressed demos FACEIT hands out (.dem.gz, .dem.zst). Archives with
// other names (.zip, .rar, .gz) are only opened when picked or dropped on purpose, not when
// found in a folder, which could be the Downloads folder.
const isDemo = (name) => /\.dem(\.gz|\.zst)?$/i.test(name);
const isOpenable = (name) => /\.(dem|gz|zst|zip|rar)$/i.test(name);
const MAX_DEPTH = 4;
const MAX_DEMOS = 5000;

async function demoRef(file) {
  const stat = await fs.stat(file);
  return { path: file, name: path.basename(file), size: stat.size, lastModified: stat.mtimeMs };
}

/** Lists the demos in a folder, and in its subfolders when `recursive` (like a dropped folder on the website). */
async function listDemos(folder, recursive = true) {
  const found = [];
  const walk = async (dir, depth) => {
    let entries;
    try {
      entries = await fs.readdir(dir, { withFileTypes: true });
    } catch {
      return; // unreadable folder: skip it
    }
    for (const entry of entries) {
      if (found.length >= MAX_DEMOS) return;
      const full = path.join(dir, entry.name);
      if (entry.isFile() && isDemo(entry.name)) found.push(full);
      else if (recursive && entry.isDirectory() && depth < MAX_DEPTH && !entry.name.startsWith(".")) await walk(full, depth + 1);
    }
  };
  await walk(folder, 0);
  const refs = await Promise.all(found.map((f) => demoRef(f).catch(() => null)));
  return refs.filter(Boolean);
}

async function statFiles(files) {
  const refs = await Promise.all(files.filter(isOpenable).map((f) => demoRef(f).catch(() => null)));
  return refs.filter(Boolean);
}

const exists = (p) =>
  fs.access(p).then(
    () => true,
    () => false,
  );

function windowsSteamPath() {
  return new Promise((resolve) => {
    execFile("reg", ["query", "HKCU\\Software\\Valve\\Steam", "/v", "SteamPath"], { windowsHide: true }, (err, stdout) => {
      const match = !err && stdout.match(/SteamPath\s+REG_SZ\s+(.+)/);
      resolve(match ? path.normalize(match[1].trim()) : null);
    });
  });
}

/** Steam's install folder plus every library folder from libraryfolders.vdf. */
async function steamLibraries() {
  const roots = new Set();
  if (process.platform === "win32") {
    // The default folders first: they have the real casing (the registry value is lowercase).
    for (const env of ["ProgramFiles(x86)", "ProgramFiles"]) if (process.env[env]) roots.add(path.join(process.env[env], "Steam"));
    const fromRegistry = await windowsSteamPath();
    if (fromRegistry) roots.add(fromRegistry);
  } else if (process.platform === "darwin") {
    roots.add(path.join(os.homedir(), "Library", "Application Support", "Steam"));
  } else {
    roots.add(path.join(os.homedir(), ".steam", "steam"));
    roots.add(path.join(os.homedir(), ".local", "share", "Steam"));
  }

  const libraries = new Set();
  for (const root of roots) {
    if (!(await exists(root))) continue;
    libraries.add(path.normalize(root));
    try {
      const vdf = await fs.readFile(path.join(root, "steamapps", "libraryfolders.vdf"), "utf8");
      for (const m of vdf.matchAll(/"path"\s+"([^"]+)"/g)) libraries.add(path.normalize(m[1].replace(/\\\\/g, "\\")));
    } catch {
      // no library list: just the install folder
    }
  }
  return [...libraries];
}

/** Where CS2 (and CS:GO before it) keeps demos. Only folders that contain demos are returned. */
async function findDemoFolders() {
  const candidates = [];
  for (const lib of await steamLibraries()) {
    const game = path.join(lib, "steamapps", "common", "Counter-Strike Global Offensive");
    candidates.push(
      { label: "CS2 replays", path: path.join(game, "game", "csgo", "replays"), recursive: true },
      { label: "CS2 demos", path: path.join(game, "game", "csgo", "demos"), recursive: true },
      // Demos recorded with `record` land in the game folder itself: don't walk its many subfolders.
      { label: "CS2 game folder", path: path.join(game, "game", "csgo"), recursive: false },
      { label: "CS:GO replays", path: path.join(game, "csgo", "replays"), recursive: true },
    );
  }
  const folders = [];
  const seen = new Set();
  for (const c of candidates) {
    // Windows paths are case-insensitive, and the registry stores Steam's path in lowercase.
    const key = process.platform === "win32" ? c.path.toLowerCase() : c.path;
    if (seen.has(key) || !(await exists(c.path))) continue;
    seen.add(key);
    const demos = await listDemos(c.path, c.recursive);
    if (demos.length) folders.push({ ...c, count: demos.length });
  }
  return folders;
}

/** The CS2 game folder (...\\game\\csgo), where cfg files and demos live. */
async function cs2GameFolder() {
  for (const lib of await steamLibraries()) {
    const folder = path.join(lib, "steamapps", "common", "Counter-Strike Global Offensive", "game", "csgo");
    if (await exists(folder)) return folder;
  }
  return null;
}

/**
 * Steam accounts that signed in on this computer, most recent first, from Steam's own
 * config/loginusers.vdf. Nothing leaves the computer.
 */
async function steamAccounts() {
  const accounts = new Map();
  for (const lib of await steamLibraries()) {
    let vdf;
    try {
      vdf = await fs.readFile(path.join(lib, "config", "loginusers.vdf"), "utf8");
    } catch {
      continue;
    }
    for (const m of vdf.matchAll(/"(7656\d{13})"\s*\{([^}]*)\}/g)) {
      const field = (name) => m[2].match(new RegExp(`"${name}"\\s+"([^"]*)"`, "i"))?.[1] ?? "";
      accounts.set(m[1], { steamId: m[1], name: field("PersonaName") || field("AccountName"), mostRecent: field("MostRecent") === "1", lastLogin: Number(field("Timestamp")) || 0 });
    }
  }
  return [...accounts.values()].sort((a, b) => Number(b.mostRecent) - Number(a.mostRecent) || b.lastLogin - a.lastLogin);
}

module.exports = { listDemos, statFiles, findDemoFolders, cs2GameFolder, steamAccounts, isDemo };

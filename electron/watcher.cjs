// Watches a demos folder and reports demos that appear in it, once they are completely written.
//
// CS2 writes a recorded demo bit by bit during the match and a downloaded replay in one go, so a
// demo counts as finished once its size hasn't changed for SETTLE_MS.

const fs = require("node:fs");
const fsp = require("node:fs/promises");
const path = require("node:path");

const SETTLE_MS = 8000;
const POLL_MS = 2000;
const IS_DEMO = /\.dem(\.gz|\.zst)?$/i;

class DemoWatcher {
  /** @param {(ref: {path: string, name: string, size: number, lastModified: number}) => void} onDemo */
  constructor(onDemo) {
    this.onDemo = onDemo;
    this.watcher = null;
    this.folder = null;
    this.pending = new Map(); // path -> { size, since, timer }
    this.reported = new Set();
  }

  async start(folder) {
    this.stop();
    if (!folder) return false;
    try {
      const stat = await fsp.stat(folder);
      if (!stat.isDirectory()) return false;
    } catch {
      return false;
    }
    this.folder = folder;
    // Recursive watching works on Windows and macOS; on Linux only the folder itself is watched.
    const recursive = process.platform !== "linux";
    this.watcher = fs.watch(folder, { recursive }, (_event, name) => {
      if (name && IS_DEMO.test(String(name))) this.track(path.join(folder, String(name)));
    });
    this.watcher.on("error", () => this.stop());
    return true;
  }

  stop() {
    this.watcher?.close();
    this.watcher = null;
    this.folder = null;
    for (const p of this.pending.values()) clearTimeout(p.timer);
    this.pending.clear();
  }

  track(file) {
    if (this.reported.has(file.toLowerCase()) || this.pending.has(file)) return;
    const entry = { size: -1, since: Date.now(), timer: null };
    this.pending.set(file, entry);
    const check = async () => {
      let stat;
      try {
        stat = await fsp.stat(file);
      } catch {
        this.pending.delete(file); // deleted or renamed again
        return;
      }
      if (stat.size !== entry.size || stat.size === 0) {
        entry.size = stat.size;
        entry.since = Date.now();
      } else if (Date.now() - entry.since >= SETTLE_MS) {
        this.pending.delete(file);
        this.reported.add(file.toLowerCase());
        this.onDemo({ path: file, name: path.basename(file), size: stat.size, lastModified: stat.mtimeMs });
        return;
      }
      entry.timer = setTimeout(check, POLL_MS);
    };
    entry.timer = setTimeout(check, POLL_MS);
  }
}

module.exports = { DemoWatcher };

import fs from "node:fs";
import { countryName } from "./countries.mjs";
import { pageUrl } from "./liquipedia.mjs";

/** --key value / --flag / positional parsing, no dependencies. */
export function parseArgs(argv, flags = []) {
  const out = { _: [] };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (!a.startsWith("--")) out._.push(a);
    else if (flags.includes(a.slice(2))) out[a.slice(2)] = true;
    else out[a.slice(2)] = argv[++i];
  }
  return out;
}

/**
 * Entries from text: one per line or comma separated. "who | photo link" gives a photo.
 * For an issue made from the "Pro player" form only the answer to the Players question counts.
 */
export function parseEntries(text, { issue = false } = {}) {
  let body = text.replace(/\r\n/g, "\n");
  if (issue) {
    const m = body.match(/###\s*Players?\s*\n([\s\S]*?)(?=\n###\s|$)/i);
    body = m ? m[1] : "";
  }
  const isImage = (s) => /<img\b|!\[[^\]]*\]\(/i.test(s);
  const isPhotoPart = (s) => isImage(s) || /^https?:\/\//i.test(s) || /\.(png|jpe?g|webp|gif)$/i.test(s) || /^(\.{0,2}[\\/]|[a-z]:[\\/])/i.test(s);
  const entries = [];
  for (const line of body
    .split("\n")
    // Commas separate players too (the Run workflow box is one line), except on a line with an
    // attached image, whose tag or link may contain commas.
    .flatMap((l) => (isImage(l) ? [l] : l.split(",")))
    .map((l) => l.replace(/^\s*[-*]\s+/, "").trim())
    .filter((l) => l && l !== "_No response_" && !l.startsWith("#"))) {
    // GitHub sometimes puts a dropped image on its own line: it belongs to the player above.
    if (isImage(line) && !line.includes("|")) {
      const prev = entries.at(-1);
      if (prev && !prev.photo) {
        prev.photo = line;
        prev.raw = [prev.who, prev.realName, "(photo)"].filter(Boolean).join(" | ");
      }
      continue;
    }
    // "who | real name | photo", where the real name and the photo are both optional and can
    // come in either order: a part that is an image, a link or a file path is the photo, any
    // other part is the real name.
    const [who, ...rest] = line.split("|").map((s) => s.trim());
    let photo;
    let realName;
    for (const part of rest.filter(Boolean)) {
      if (isPhotoPart(part)) photo ??= part;
      else realName ??= part.replace(/^["'“”]+|["'“”]+$/g, "").trim() || undefined;
    }
    // The report shows "(photo)" rather than the long link or image tag.
    entries.push({ raw: [who, realName, photo && "(photo)"].filter(Boolean).join(" | "), who, realName, photo });
  }
  return entries;
}

export function readEntries(args) {
  const entries = args._.flatMap((a) => parseEntries(a));
  if (args.file) entries.push(...parseEntries(fs.readFileSync(args.file, "utf8"), { issue: !!args.issue }));
  return entries;
}

const esc = (s) => String(s ?? "").replace(/\|/g, "\\|").replace(/</g, "&lt;");
const flag = (code) => (code ? String.fromCodePoint(...[...code.toUpperCase()].map((c) => 0x1f1a5 + c.charCodeAt(0))) : "");

/** A markdown row per player, with the photo shown when previewBase (a raw file URL prefix) is given. */
export function playerTable(rows, previewBase) {
  if (!rows.length) return "";
  const lines = ["| Photo | Player | Real name | Country | Steam | Liquipedia | Notes |", "| --- | --- | --- | --- | --- | --- | --- |"];
  for (const r of rows) {
    const p = r.player;
    const photo = p.image && r.photoChanged !== false ? (previewBase ? `<img src="${previewBase}/playerImages/${encodeURIComponent(p.image)}" width="72">` : p.image) : p.image ? "(unchanged)" : "none";
    const country = p.country ? `${flag(p.country === "xk" ? "" : p.country)} ${esc(countryName(p.country))}` : "?";
    lines.push(
      `| ${photo} | **${esc(p.name)}** | ${esc(p.realName)} | ${country} | [${p.steamId}](https://steamcommunity.com/profiles/${p.steamId}) | ${r.page ? `[${esc(r.page)}](${pageUrl(r.page)})` : ""} | ${esc((r.notes ?? []).join(" "))} |`,
    );
  }
  return lines.join("\n");
}

export function writeReport(file, markdown) {
  if (file) fs.writeFileSync(file, markdown.trim() + "\n");
  console.log(markdown);
}

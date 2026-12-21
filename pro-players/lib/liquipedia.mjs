import { getJson } from "./http.mjs";
import { countryCode } from "./countries.mjs";

const WIKI = "https://liquipedia.net/counterstrike";
const API = `${WIKI}/api.php`;

export const pageUrl = (title) => `${WIKI}/${encodeURIComponent(title.replace(/ /g, "_")).replace(/%2F/g, "/")}`;

const api = (base, params) => getJson(`${base}?${new URLSearchParams({ format: "json", formatversion: "2", ...params })}`);

/** "https://liquipedia.net/counterstrike/S1mple" or "S1mple" -> "S1mple"; null for other links. */
export function parsePageRef(input) {
  const text = String(input).trim();
  const m = text.match(/liquipedia\.net\/counterstrike\/([^?#\s]+)/i);
  if (m) return decodeURIComponent(m[1]).replace(/_/g, " ");
  if (/^https?:\/\//i.test(text)) return null;
  return text.replace(/_/g, " ");
}

/**
 * Current wikitext of up to 50 pages per request, following redirects.
 * Returns Map(requested title -> { title, content } | null when the page does not exist).
 */
export async function pageContents(titles) {
  const out = new Map();
  for (let i = 0; i < titles.length; i += 50) {
    const batch = titles.slice(i, i + 50);
    const j = await api(API, { action: "query", prop: "revisions", rvprop: "content", rvslots: "main", redirects: "1", titles: batch.join("|") });
    const alias = new Map();
    for (const n of j.query?.normalized ?? []) alias.set(n.from, n.to);
    for (const r of j.query?.redirects ?? []) alias.set(r.from, r.to);
    const resolve = (t) => {
      for (let k = 0; k < 5 && alias.has(t); k++) t = alias.get(t);
      return t;
    };
    const pages = new Map((j.query?.pages ?? []).map((p) => [p.title, p]));
    for (const t of batch) {
      const p = pages.get(resolve(t));
      out.set(t, p && !p.missing && p.revisions ? { title: p.title, content: p.revisions[0].slots.main.content } : null);
    }
  }
  return out;
}

/** Titles of player pages whose source contains this Steam ID (normally exactly one). */
export async function findBySteamId(steamId) {
  const j = await api(API, { action: "query", list: "search", srsearch: `insource:"${steamId}"`, srnamespace: "0", srlimit: "10" });
  return (j.query?.search ?? []).map((s) => s.title);
}

// ---------- Infobox parsing ----------

/** Splits "a|b{{c|d}}|[[e|f]]" on the pipes that are not inside {{ }} or [[ ]]. */
function splitTop(text) {
  const parts = [];
  let depth = 0;
  let start = 0;
  for (let i = 0; i < text.length; i++) {
    const two = text.slice(i, i + 2);
    if (two === "{{" || two === "[[") {
      depth++;
      i++;
    } else if ((two === "}}" || two === "]]") && depth > 0) {
      depth--;
      i++;
    } else if (text[i] === "|" && depth === 0) {
      parts.push(text.slice(start, i));
      start = i + 1;
    }
  }
  parts.push(text.slice(start));
  return parts;
}

/** The parameters of the page's {{Infobox player ...}}, or null when it has none. */
export function parseInfobox(content) {
  const start = content.search(/\{\{\s*Infobox[ _]player\b/i);
  if (start < 0) return null;
  let depth = 0;
  let end = -1;
  for (let i = start; i < content.length - 1; i++) {
    const two = content.slice(i, i + 2);
    if (two === "{{") {
      depth++;
      i++;
    } else if (two === "}}") {
      depth--;
      i++;
      if (depth === 0) {
        end = i - 1;
        break;
      }
    }
  }
  if (end < 0) return null;
  const params = {};
  for (const part of splitTop(content.slice(start + 2, end)).slice(1)) {
    const eq = part.indexOf("=");
    if (eq < 0) continue;
    const key = part.slice(0, eq).trim().toLowerCase();
    const value = clean(part.slice(eq + 1));
    if (key && value) params[key] = value;
  }
  return params;
}

/** Wikitext to plain text: drops refs, comments, templates and formatting; keeps link labels. */
export function clean(text) {
  let s = text
    .replace(/<!--[\s\S]*?-->/g, "")
    .replace(/<ref[^>]*\/>/gi, "")
    .replace(/<ref[^>]*>[\s\S]*?<\/ref>/gi, "")
    .replace(/<br\s*\/?>/gi, " ");
  for (let k = 0; k < 5 && /\{\{[^{}]*\}\}/.test(s); k++) s = s.replace(/\{\{[^{}]*\}\}/g, "");
  return s
    .replace(/\[\[(?:[^\]|]*\|)?([^\]]*)\]\]/g, "$1")
    .replace(/\[https?:\/\/\S+\s+([^\]]*)\]/g, "$1")
    .replace(/'{2,}/g, "")
    .replace(/<[^>]+>/g, "")
    .replace(/&nbsp;/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

/**
 * What players.json needs from a Liquipedia player page.
 * steamIds lists every steam64ID the page gives (some players list a second account).
 */
export function playerFromPage(title, content) {
  const box = parseInfobox(content);
  if (!box) return null;
  const steamIds = Object.entries(box)
    .filter(([k]) => /^steam64id\d*$/.test(k))
    .map(([, v]) => v.match(/7656119\d{10}/)?.[0])
    .filter(Boolean);
  const countryText = box.country ?? box.nationality ?? box.country1;
  return {
    page: title,
    name: box.id || title,
    realName: box.romanized_name || box.name || undefined,
    country: countryCode(countryText),
    countryText,
    // Every nationality the page lists: players with two have country2 as well.
    countries: [countryText, box.country2, box.country3].map(countryCode).filter(Boolean),
    steamIds,
    status: box.status,
  };
}

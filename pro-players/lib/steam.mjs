import { get } from "./http.mjs";

const BASE = 76561197960265728n;

export const isSteamId64 = (id) => /^7656119\d{10}$/.test(String(id ?? ""));

/**
 * Accepts a SteamID64, a steamcommunity.com profile or vanity link, STEAM_0:X:Y or [U:1:Z].
 * Returns { steamId } or { vanity } (a custom URL name still to be looked up), or null.
 */
export function parseSteam(input) {
  const text = String(input).trim();
  let m;
  if ((m = text.match(/^(7656119\d{10})$/))) return { steamId: m[1] };
  if ((m = text.match(/steamcommunity\.com\/profiles\/(7656119\d{10})/i))) return { steamId: m[1] };
  if ((m = text.match(/steamcommunity\.com\/id\/([A-Za-z0-9_-]{2,64})/i))) return { vanity: m[1] };
  if ((m = text.match(/^STEAM_[0-5]:([01]):(\d{1,10})$/i))) return { steamId: String(BASE + BigInt(m[2]) * 2n + BigInt(m[1])) };
  if ((m = text.match(/^\[U:1:(\d{1,10})\]$/i))) return { steamId: String(BASE + BigInt(m[1])) };
  return null;
}

const tag = (xml, name) => xml.match(new RegExp(`<${name}>(?:<!\\[CDATA\\[)?([\\s\\S]*?)(?:\\]\\]>)?</${name}>`))?.[1]?.trim();

/**
 * Looks the profile up on steamcommunity.com (public XML, no API key needed).
 * Returns { exists, steamId, name } — exists is false for IDs with no account.
 */
export async function steamProfile(ref) {
  const url = ref.vanity
    ? `https://steamcommunity.com/id/${encodeURIComponent(ref.vanity)}/?xml=1`
    : `https://steamcommunity.com/profiles/${ref.steamId}/?xml=1`;
  const res = await get(url);
  if (!res.ok) throw new Error(`Steam answered HTTP ${res.status}`);
  const xml = await res.text();
  if (/<error>/.test(xml) || !/<profile>/.test(xml)) return { exists: false, steamId: ref.steamId };
  return { exists: true, steamId: tag(xml, "steamID64"), name: tag(xml, "steamID") };
}

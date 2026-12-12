const BASE = 76561197960265728n;

/**
 * Accepts a SteamID64, a steamcommunity.com/profiles/ link, a Steam3 ID ([U:1:123]) or a
 * legacy ID (STEAM_0:1:123) and returns the SteamID64, or null.
 */
export function parseSteamId(input: string): string | null {
  const text = input.trim();
  if (!text) return null;

  const profile = text.match(/steamcommunity\.com\/profiles\/(\d{17})/i);
  if (profile) return profile[1];

  if (/^\d{17}$/.test(text)) return text;

  const steam3 = text.match(/^\[?U:1:(\d+)\]?$/i);
  if (steam3) return (BASE + BigInt(steam3[1])).toString();

  const legacy = text.match(/^STEAM_[0-5]:([01]):(\d+)$/i);
  if (legacy) return (BASE + BigInt(legacy[2]) * 2n + BigInt(legacy[1])).toString();

  return null;
}

/** Vanity URLs (steamcommunity.com/id/name) need the Steam Web API, which needs a key. */
export function isVanityUrl(input: string): boolean {
  return /steamcommunity\.com\/id\//i.test(input);
}

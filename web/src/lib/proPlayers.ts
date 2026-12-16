// The pro player list maintained on the `assets` branch of the Fragfinder-GUI repository.

export const ASSETS_URL = "https://cdn.jsdelivr.net/gh/arad119/Fragfinder-GUI@assets/assets";
export const CONTRIBUTE_URL = "https://github.com/Arad119/Fragfinder-GUI/issues/new?template=pro-player.yml";

export interface ProPlayer {
  name: string;
  realName?: string;
  steamId: string;
  image?: string;
  country?: string;
}

const CACHE_KEY = "fragfinder.proPlayers.v2";
const CACHE_MS = 12 * 60 * 60 * 1000;

let inflight: Promise<ProPlayer[]> | null = null;

// When the cache was last cleared (0 = never). Added to the list and photo links, so the browser
// fetches them again instead of reusing what it has stored.
const CLEARED_KEY = "fragfinder.cacheCleared";
let clearedAt = (() => {
  try {
    return Number(localStorage.getItem(CLEARED_KEY)) || 0;
  } catch {
    return 0;
  }
})();

/** The list uses a few non-ISO codes (e.g. "uk"); flags and country names need ISO 3166 codes. */
const COUNTRY_ALIASES: Record<string, string> = { uk: "gb", en: "gb", eng: "gb", el: "gr" };
function isoCountry(code: string | undefined): string | undefined {
  if (!code) return undefined;
  const lower = code.trim().toLowerCase();
  const iso = COUNTRY_ALIASES[lower] ?? lower;
  if (!/^[a-z]{2}$/.test(iso)) return undefined;
  // Retired codes become today's, which have flags: "dd" (East Germany) → "de", "su" → "ru".
  try {
    const region = new Intl.Locale(`und-${iso.toUpperCase()}`).region;
    return region && /^[A-Z]{2}$/.test(region) ? region.toLowerCase() : iso;
  } catch {
    return iso;
  }
}

function readCache(): { at: number; players: ProPlayer[] } | null {
  try {
    const raw = localStorage.getItem(CACHE_KEY);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

export function loadProPlayers(): Promise<ProPlayer[]> {
  const cached = readCache();
  if (cached && Date.now() - cached.at < CACHE_MS) return Promise.resolve(cached.players);

  inflight ??= fetch(`${ASSETS_URL}/data/players.json?t=${Math.floor(Date.now() / CACHE_MS)}${clearedAt ? `-${clearedAt}` : ""}`)
    .then((res) => {
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      return res.json() as Promise<{ players: ProPlayer[] }>;
    })
    .then(({ players }) => {
      const list = players.filter((p) => p.name && /^\d{17}$/.test(String(p.steamId))).map((p) => ({ ...p, steamId: String(p.steamId), country: isoCountry(p.country) }));
      try {
        localStorage.setItem(CACHE_KEY, JSON.stringify({ at: Date.now(), players: list }));
      } catch {
        // storage full or disabled: fine
      }
      return list;
    })
    .catch((err) => {
      inflight = null;
      if (cached) return cached.players; // stale is better than nothing
      throw err;
    });
  return inflight;
}

// Shown for players without a photo: the same player_silhouette.png the app has always used.
// It is drawn as a mask (see .silhouette in styles.css) so it takes the theme's colour.
export const SILHOUETTE_URL = "./player_silhouette.png";

// No cache-buster here, not even after Clear cache: a photo file is never replaced (a new photo
// gets a new file name, see pro-players/add.mjs), and a per-visitor address made jsDelivr fetch
// every photo from GitHub again, which refused some of them at random.
export const playerImage = (p: ProPlayer) => (p.image ? `${ASSETS_URL}/playerImages/${encodeURIComponent(p.image)}?v=1` : "");

/**
 * Drops the stored pro list and makes the next list download a fresh one.
 * Returns the newly downloaded list.
 */
export function forgetProPlayers(): Promise<ProPlayer[]> {
  clearedAt = Date.now();
  try {
    localStorage.removeItem(CACHE_KEY);
    localStorage.setItem(CLEARED_KEY, String(clearedAt));
  } catch {
    // storage disabled: the in-memory stamp still makes this session fetch fresh
  }
  inflight = null;
  return loadProPlayers();
}

const regionNames = typeof Intl !== "undefined" && "DisplayNames" in Intl ? new Intl.DisplayNames(["en"], { type: "region" }) : null;

export function countryName(code: string): string {
  try {
    return regionNames?.of(code.toUpperCase()) ?? code.toUpperCase();
  } catch {
    return code.toUpperCase();
  }
}

export const flagUrl = (code: string) => `https://flagcdn.com/${code.toLowerCase()}.svg`;

export function normalize(text: string): string {
  return text.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
}

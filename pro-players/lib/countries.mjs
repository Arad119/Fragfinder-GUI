// Liquipedia writes countries as English names ("Ukraine"); players.json stores lowercase
// ISO 3166-1 codes ("ua"). The table is built from the runtime's own country names, plus
// the spellings Liquipedia uses that differ from them.

const ALIASES = {
  "united kingdom": "gb",
  "great britain": "gb",
  england: "gb",
  scotland: "gb",
  wales: "gb",
  "northern ireland": "gb",
  "united states": "us",
  usa: "us",
  "czech republic": "cz",
  czechia: "cz",
  "south korea": "kr",
  korea: "kr",
  "north korea": "kp",
  russia: "ru",
  "bosnia and herzegovina": "ba",
  "bosnia & herzegovina": "ba",
  macedonia: "mk",
  "north macedonia": "mk",
  turkey: "tr",
  turkiye: "tr",
  kosovo: "xk",
  vietnam: "vn",
  "viet nam": "vn",
  taiwan: "tw",
  "chinese taipei": "tw",
  "hong kong": "hk",
  macau: "mo",
  "ivory coast": "ci",
  "cote d'ivoire": "ci",
  moldova: "md",
  iran: "ir",
  syria: "sy",
  laos: "la",
  palestine: "ps",
  "the netherlands": "nl",
  holland: "nl",
  "uae": "ae",
  myanmar: "mm",
  burma: "mm",
};

const fold = (s) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/\s+/g, " ").trim();

const byName = new Map(Object.entries(ALIASES));
const names = new Intl.DisplayNames(["en"], { type: "region" });
const A = "A".charCodeAt(0);
for (let i = 0; i < 26; i++) {
  for (let j = 0; j < 26; j++) {
    const code = String.fromCharCode(A + i, A + j);
    let name;
    try {
      name = names.of(code);
    } catch {
      continue;
    }
    // DisplayNames echoes unknown codes back unchanged, and names retired codes after the country
    // that replaced them ("DD" is "Germany", "CS" is "Serbia"): only today's codes go in the table.
    if (currentCode(code.toLowerCase()) !== code.toLowerCase()) continue;
    if (name && name !== code && !byName.has(fold(name))) byName.set(fold(name), code.toLowerCase());
  }
}

/** "Ukraine" -> "ua"; undefined when the name is not a country we know. */
export function countryCode(name) {
  if (!name) return undefined;
  const key = fold(name);
  if (/^[a-z]{2}$/.test(key)) return key === "uk" ? "gb" : currentCode(key);
  return byName.get(key);
}

export function countryName(code) {
  try {
    return names.of(code.toUpperCase()) ?? code;
  } catch {
    return code;
  }
}

/** Today's code for a retired one ("dd" East Germany → "de", "su" → "ru"); the code itself otherwise. */
export function currentCode(code) {
  try {
    return Intl.getCanonicalLocales(`und-${String(code).toUpperCase()}`)[0].slice(4).toLowerCase() || code;
  } catch {
    return code;
  }
}

export function isKnownCode(code) {
  if (!/^[a-z]{2}$/.test(code ?? "")) return false;
  if (code === "xk") return true;
  try {
    return names.of(code.toUpperCase()) !== code.toUpperCase();
  } catch {
    return false;
  }
}

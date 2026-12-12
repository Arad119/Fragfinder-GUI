// Polite HTTP: one identifying User-Agent, and a minimum gap between requests to each host.
// Liquipedia's API terms ask for a descriptive User-Agent, gzip, and at most one request
// every 2 seconds; Steam's public profile pages get a gentler 1 second.

const USER_AGENT = "FragfinderProPlayers/1.0 (+https://github.com/Arad119/Fragfinder-GUI)";
const GAP_MS = { "liquipedia.net": 2100, "steamcommunity.com": 1100 };
const last = new Map();

async function wait(host) {
  const gap = GAP_MS[host] ?? 300;
  const since = Date.now() - (last.get(host) ?? 0);
  if (since < gap) await new Promise((r) => setTimeout(r, gap - since));
  last.set(host, Date.now());
}

export async function get(url, { accept, headers = {}, tries = 3 } = {}) {
  const host = new URL(url).hostname;
  for (let attempt = 1; ; attempt++) {
    await wait(host);
    try {
      const res = await fetch(url, {
        headers: { "User-Agent": USER_AGENT, "Accept-Encoding": "gzip", ...(accept ? { Accept: accept } : {}), ...headers },
        redirect: "follow",
        signal: AbortSignal.timeout(30_000),
      });
      // 429 and 5xx are worth another go after a pause; anything else is the answer.
      if ((res.status === 429 || res.status >= 500) && attempt < tries) {
        await new Promise((r) => setTimeout(r, 5000 * attempt));
        continue;
      }
      return res;
    } catch (err) {
      if (attempt >= tries) throw err;
      await new Promise((r) => setTimeout(r, 3000 * attempt));
    }
  }
}

export async function getJson(url) {
  const res = await get(url, { accept: "application/json" });
  if (!res.ok) throw new Error(`${new URL(url).hostname} answered HTTP ${res.status}`);
  return res.json();
}

export async function getText(url) {
  const res = await get(url);
  if (!res.ok) throw new Error(`${new URL(url).hostname} answered HTTP ${res.status}`);
  return res.text();
}

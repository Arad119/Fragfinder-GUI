// Share links: the highlights (not the demos) packed into the URL fragment, compressed. The
// fragment never reaches a server, so the link works on any host, including GitHub Pages.

import type { DemoHighlights, Frag, FragKill } from "../engine/highlights.ts";

export const PUBLIC_URL = "https://arad119.github.io/Fragfinder-GUI/";
const PREFIX = "#share=";
const VERSION = 1;

// Positional arrays keep the payload small.
// The bomb's seconds left (kills) and the after-plant flag (highlights) come last and are left out
// before a plant, so links made before they existed still open. Times are rounded up to 0.1 s, never
// down, so the clocks show the same second as in the original.
type PackedKill = [number, string, string, string, 0 | 1, number, number?];
type PackedFrag = [string, string, string, string, string, number, number, number, string, string, string, string[], 0 | 1, 0 | 1, number | null, number | null, string | null, number | null, string, PackedKill[], string, 1?];
type Packed = { v: number; d: [string, string, string, number, PackedFrag[]][] };

function pack(demos: DemoHighlights[]): Packed {
  return {
    v: VERSION,
    d: demos.map((d) => [
      d.demoName,
      d.map,
      d.game,
      d.roundCount,
      d.frags.map((f) => [
        f.key, f.kind, f.player, f.steamId, f.team, f.round, f.tick, f.killAmount, f.label, f.weapons, f.speed, f.styles,
        f.antieco ? 1 : 0, f.pistolRound ? 1 : 0, f.clutchOpponents ?? null, f.clutchHp ?? null, f.moment ?? null, f.bombLeft ?? null, f.roundTime,
        f.kills.map((k) => [Math.ceil(k.timestamp * 10) / 10, k.weapon, k.weaponType, k.victim, k.headshot ? 1 : 0, k.tick, ...(k.bombLeft !== undefined ? [Math.ceil(k.bombLeft * 10) / 10] : [])] as PackedKill),
        f.line,
        ...(f.afterPlant ? [1] : []),
      ] as PackedFrag),
    ]),
  };
}

function unpack(p: Packed): DemoHighlights[] {
  return p.d.map(([demoName, map, game, roundCount, frags]) => {
    const demo: DemoHighlights = { demoName, map, game, roundCount, playerPresent: true, frags: [] };
    demo.frags = frags.map((x) => {
      const kills: FragKill[] = x[19].map(([timestamp, weapon, weaponType, victim, hs, tick, bombLeft]) => ({ timestamp, ...(bombLeft !== undefined ? { bombLeft } : {}), weapon, weaponType, victim, headshot: hs === 1, tick, styles: [] }));
      const f: Frag = {
        key: x[0], kind: x[1] as Frag["kind"], player: x[2], steamId: x[3], team: x[4], round: x[5], tick: x[6], killAmount: x[7], label: x[8], weapons: x[9],
        speed: x[10] as Frag["speed"], styles: x[11] as Frag["styles"], antieco: x[12] === 1, pistolRound: x[13] === 1,
        ...(x[14] !== null ? { clutchOpponents: x[14] } : {}), ...(x[15] !== null ? { clutchHp: x[15] } : {}),
        ...(x[16] !== null ? { moment: x[16] as Frag["moment"] } : {}), ...(x[17] !== null ? { bombLeft: x[17] } : {}),
        roundTime: x[18], kills, line: x[20], ...(x[21] === 1 ? { afterPlant: true } : {}),
      };
      return f;
    });
    return demo;
  });
}

async function streamBytes(data: Uint8Array, stream: CompressionStream | DecompressionStream): Promise<Uint8Array> {
  const out = new Response(new Blob([data as BlobPart]).stream().pipeThrough(stream));
  return new Uint8Array(await out.arrayBuffer());
}

const toBase64Url = (bytes: Uint8Array) => {
  let s = "";
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(s).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
};
const fromBase64Url = (text: string) => {
  const s = atob(text.replace(/-/g, "+").replace(/_/g, "/"));
  return Uint8Array.from(s, (c) => c.charCodeAt(0));
};

export async function makeShareLink(demos: DemoHighlights[], base = location.protocol.startsWith("http") ? location.href.split("#")[0] : PUBLIC_URL): Promise<string> {
  const json = new TextEncoder().encode(JSON.stringify(pack(demos.filter((d) => d.frags.length > 0))));
  const compressed = await streamBytes(json, new CompressionStream("deflate-raw"));
  return `${base}${PREFIX}${toBase64Url(compressed)}`;
}

/** Reads a share link from the current URL, if there is one. */
export async function readShareLink(): Promise<DemoHighlights[] | null> {
  if (!location.hash.startsWith(PREFIX)) return null;
  const bytes = await streamBytes(fromBase64Url(location.hash.slice(PREFIX.length)), new DecompressionStream("deflate-raw"));
  const packed = JSON.parse(new TextDecoder().decode(bytes)) as Packed;
  if (packed.v !== VERSION) throw new Error("This share link is from a newer version of Fragfinder");
  return unpack(packed);
}

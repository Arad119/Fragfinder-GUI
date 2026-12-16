import { Plus, Star, Trash2, UserRound, Users, X } from "lucide-react";
import { Silhouette } from "./Silhouette";
import { AnimatePresence, motion } from "motion/react";
import { useMemo, useState } from "react";
import type { SteamAccount } from "../lib/desktop.ts";
import { countryName, flagUrl, playerImage, type ProPlayer } from "../lib/proPlayers.ts";
import { useRetryingSrc } from "../lib/retryingImage.ts";
import type { SavedPlayer, Stack } from "../lib/settings.ts";
import { isVanityUrl, parseSteamId } from "../lib/steamid.ts";

export interface KnownPlayer {
  steamId: string;
  name: string;
  team: string;
  highlights: number;
}

interface Props {
  /** Chosen Steam IDs; empty means everyone. */
  selected: string[];
  names: Record<string, string>;
  onChange: (ids: string[], names: Record<string, string>) => void;
  favorites: SavedPlayer[];
  onFavoritesChange: (favorites: SavedPlayer[]) => void;
  stacks: Stack[];
  onStacksChange: (stacks: Stack[]) => void;
  /** The Steam account signed in on this computer (desktop app). */
  account: SteamAccount | null;
  /** Pro players by Steam ID, for photos and flags. */
  pros: Map<string, ProPlayer>;
  onBrowsePros: () => void;
  players: KnownPlayer[];
}

function ProMark({ pro }: { pro: ProPlayer }) {
  const photo = useRetryingSrc(playerImage(pro));
  return (
    <span className="pro-mark">
      {photo.state !== "missing" ? (
        <img key={photo.url} ref={photo.ref} src={photo.url} alt="" loading="lazy" onLoad={photo.onLoad} onError={photo.onError} />
      ) : (
        <span className="pro-mark-avatar"><Silhouette /></span>
      )}
      {pro.country && <img className="pro-flag" src={flagUrl(pro.country)} alt={countryName(pro.country)} title={countryName(pro.country)} loading="lazy" />}
    </span>
  );
}

export function PlayerFilter({ selected, names, onChange, favorites, onFavoritesChange, stacks, onStacksChange, account, pros, onBrowsePros, players }: Props) {
  const [draft, setDraft] = useState("");
  const [stackName, setStackName] = useState<string | null>(null);
  const parsed = parseSteamId(draft);
  const invalid = draft.trim() !== "" && !parsed;
  const picked = new Set(selected);
  const isFavorite = (id: string) => favorites.some((f) => f.steamId === id);

  const nameOf = (id: string) => players.find((p) => p.steamId === id)?.name ?? names[id] ?? favorites.find((f) => f.steamId === id)?.name ?? pros.get(id)?.name ?? (account?.steamId === id ? account.name : id);

  const toggle = (id: string, name?: string) => {
    if (picked.has(id)) {
      const { [id]: _, ...rest } = names;
      onChange(selected.filter((x) => x !== id), rest);
    } else {
      onChange([...selected, id], name ? { ...names, [id]: name } : names);
    }
  };

  const add = (raw: string) => {
    const id = parseSteamId(raw);
    if (!id) return;
    if (!picked.has(id)) toggle(id);
    setDraft("");
  };

  const toggleFavorite = (id: string) =>
    onFavoritesChange(isFavorite(id) ? favorites.filter((f) => f.steamId !== id) : [...favorites, { steamId: id, name: nameOf(id) }]);

  const pickStack = (s: Stack) => {
    const same = s.players.length === selected.length && s.players.every((p) => picked.has(p.steamId));
    if (same) onChange([], {});
    else onChange(s.players.map((p) => p.steamId), Object.fromEntries(s.players.map((p) => [p.steamId, p.name])));
  };

  const saveStack = () => {
    const name = (stackName ?? "").trim() || `Stack ${stacks.length + 1}`;
    onStacksChange([...stacks, { id: crypto.randomUUID(), name, players: selected.map((id) => ({ steamId: id, name: nameOf(id) })) }]);
    setStackName(null);
  };

  const teams = useMemo(() => {
    const byTeam = new Map<string, KnownPlayer[]>();
    for (const p of players) {
      const list = byTeam.get(p.team) ?? [];
      list.push(p);
      byTeam.set(p.team, list);
    }
    for (const list of byTeam.values()) list.sort((a, b) => b.highlights - a.highlights || a.name.localeCompare(b.name));
    return [...byTeam].sort((a, b) => a[0].localeCompare(b[0]));
  }, [players]);

  return (
    <div className="player-filter">
      <div className={`input-wrap${invalid ? " is-invalid" : ""}`}>
        <UserRound size={16} />
        <input
          value={draft}
          onChange={(e) => {
            const id = parseSteamId(e.target.value);
            // A pasted ID or profile link is added right away.
            if (id && e.target.value.length > 12) add(e.target.value);
            else setDraft(e.target.value);
          }}
          onKeyDown={(e) => e.key === "Enter" && add(draft)}
          onBlur={() => parsed && add(draft)}
          placeholder="Add a Steam ID or profile link"
          spellCheck={false}
          aria-label="Add a player by Steam ID"
        />
        {draft && (
          <button className="icon-btn small" aria-label="Clear" onClick={() => setDraft("")}>
            <X size={14} />
          </button>
        )}
      </div>
      {invalid && (
        <p className="hint is-error">
          {isVanityUrl(draft)
            ? "Custom profile links (/id/name) can't be resolved here. Use the profile's /profiles/7656… link or SteamID64."
            : "Use a SteamID64 (7656…), a steamcommunity.com/profiles/ link, [U:1:…] or STEAM_0:…"}
        </p>
      )}

      {selected.length > 0 && (
        <div className="picked">
          <div className="chips">
            {selected.map((id) => (
              <span key={id} className="chip is-selected picked-chip">
                {pros.get(id) && <ProMark pro={pros.get(id)!} />}
                {nameOf(id)}
                <button className={`chip-star${isFavorite(id) ? " is-on" : ""}`} onClick={() => toggleFavorite(id)} aria-label={isFavorite(id) ? "Remove from favorites" : "Add to favorites"} title={isFavorite(id) ? "Remove from favorites" : "Add to favorites"}>
                  <Star size={12} />
                </button>
                <button className="chip-x" onClick={() => toggle(id)} aria-label={`Remove ${nameOf(id)}`}>
                  <X size={12} />
                </button>
              </span>
            ))}
          </div>
          <div className="picked-actions">
            <button className="btn btn-ghost small" onClick={() => onChange([], {})}>
              Show everyone
            </button>
            {selected.length > 1 &&
              (stackName === null ? (
                <button className="btn btn-ghost small" onClick={() => setStackName("")}>
                  <Users size={13} /> Save as stack
                </button>
              ) : (
                <form
                  className="stack-form"
                  onSubmit={(e) => {
                    e.preventDefault();
                    saveStack();
                  }}
                >
                  <input autoFocus value={stackName} onChange={(e) => setStackName(e.target.value)} placeholder="Stack name" aria-label="Stack name" onKeyDown={(e) => e.key === "Escape" && setStackName(null)} />
                  <button className="btn btn-primary small" type="submit">
                    Save
                  </button>
                </form>
              ))}
          </div>
        </div>
      )}

      {(account || favorites.length > 0 || stacks.length > 0) && (
        <div className="quick-picks">
          {account && (
            <button className={`chip you-chip${picked.has(account.steamId) ? " is-selected" : ""}`} onClick={() => toggle(account.steamId, account.name)} title={`Your Steam account: ${account.name}`}>
              <UserRound size={12} /> You{account.name ? ` (${account.name})` : ""}
            </button>
          )}
          {favorites
            .filter((f) => f.steamId !== account?.steamId)
            .map((f) => (
              <button key={f.steamId} className={`chip${picked.has(f.steamId) ? " is-selected" : ""}`} onClick={() => toggle(f.steamId, f.name)} title={f.steamId}>
                <Star size={11} className="fav-star" /> {f.name}
              </button>
            ))}
          {stacks.map((s) => (
            <span key={s.id} className={`chip stack-chip${s.players.length === selected.length && s.players.every((p) => picked.has(p.steamId)) ? " is-selected" : ""}`}>
              <button onClick={() => pickStack(s)} title={s.players.map((p) => p.name).join(", ")}>
                <Users size={12} /> {s.name} <span className="chip-count">{s.players.length}</span>
              </button>
              <button className="chip-x" onClick={() => onStacksChange(stacks.filter((x) => x.id !== s.id))} aria-label={`Delete stack ${s.name}`} title="Delete stack">
                <Trash2 size={11} />
              </button>
            </span>
          ))}
        </div>
      )}

      <button className="btn btn-soft full" onClick={onBrowsePros}>
        <Star size={15} /> Browse pro players
      </button>

      <AnimatePresence initial={false}>
        {teams.length > 0 && (
          <motion.div className="known-players" initial={{ opacity: 0, height: 0 }} animate={{ opacity: 1, height: "auto" }} exit={{ opacity: 0, height: 0 }}>
            <div className="section-label">In your demos</div>
            {teams.map(([team, list]) => (
              <div key={team} className="team-group">
                <div className="team-name">{team || "Unknown team"}</div>
                <div className="chips">
                  {list.map((p) => {
                    const pro = pros.get(p.steamId);
                    return (
                      <button
                        key={p.steamId}
                        className={`chip${picked.has(p.steamId) ? " is-selected" : ""}${pro ? " is-pro" : ""}`}
                        onClick={() => toggle(p.steamId, p.name)}
                        title={pro ? `${pro.name}${pro.realName ? ` (${pro.realName})` : ""} · pro player` : p.steamId}
                      >
                        {pro && <ProMark pro={pro} />}
                        {account?.steamId === p.steamId && <span className="you-dot" title="You" />}
                        {p.name}
                        {p.highlights > 0 && <span className="chip-count">{p.highlights}</span>}
                        {!picked.has(p.steamId) && selected.length > 0 && <Plus size={11} className="chip-plus" />}
                      </button>
                    );
                  })}
                </div>
              </div>
            ))}
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

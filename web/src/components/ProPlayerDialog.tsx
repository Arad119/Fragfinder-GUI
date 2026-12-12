import { ExternalLink, Search, X } from "lucide-react";
import { Silhouette } from "./Silhouette";
import { AnimatePresence, motion } from "motion/react";
import { useDeferredValue, useEffect, useMemo, useRef, useState } from "react";
import { Marquee } from "./Marquee.tsx";
import { Select } from "./Select.tsx";
import { CONTRIBUTE_URL, countryName, flagUrl, loadProPlayers, normalize, playerImage, type ProPlayer } from "../lib/proPlayers.ts";

interface Props {
  open: boolean;
  selected: string[];
  onClose: () => void;
  onSelect: (player: ProPlayer) => void;
}

const PAGE = 60;

/**
 * An image from a CDN that gets one more try after a failed load, so a single dropped request
 * (hundreds of photos load at once while scrolling) doesn't leave a card without its picture.
 */
function useRetryingSrc(src: string) {
  const [attempt, setAttempt] = useState(0);
  const [state, setState] = useState<"loading" | "ok" | "missing">(src ? "loading" : "missing");
  // A new src starts over. This happens during render, not in an effect: an effect runs after the
  // image is in the page, and a cached image can finish loading before it, which would leave the
  // picture hidden for good (seen after clearing a search, when every photo is cached).
  const [forSrc, setForSrc] = useState(src);
  if (forSrc !== src) {
    setForSrc(src);
    setAttempt(0);
    setState(src ? "loading" : "missing");
  }
  const onError = () => {
    if (attempt === 0) setTimeout(() => setAttempt(1), 1200);
    else setState("missing");
  };
  const url = attempt === 0 ? src : `${src}${src.includes("?") ? "&" : "?"}retry=1`;
  // An image that is already complete when it reaches the page counts as loaded.
  const ref = (el: HTMLImageElement | null) => {
    if (el?.complete && el.naturalWidth > 0) setState((s) => (s === "loading" ? "ok" : s));
  };
  return { url, state, ref, onLoad: () => setState("ok"), onError };
}

function Avatar({ player }: { player: ProPlayer }) {
  const img = useRetryingSrc(playerImage(player));
  return (
    <div className={`avatar avatar-${img.state}`}>
      <Silhouette className="avatar-fallback" />
      {img.state !== "missing" && <img key={img.url} ref={img.ref} src={img.url} alt="" loading="lazy" decoding="async" onLoad={img.onLoad} onError={img.onError} />}
    </div>
  );
}

function Flag({ code }: { code: string }) {
  const img = useRetryingSrc(flagUrl(code));
  if (img.state === "missing") return null;
  const name = countryName(code);
  return <img key={img.url} ref={img.ref} className="flag" src={img.url} alt={name} title={name} loading="lazy" onLoad={img.onLoad} onError={img.onError} />;
}

export function ProPlayerDialog({ open, selected, onClose, onSelect }: Props) {
  const [players, setPlayers] = useState<ProPlayer[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [query, setQuery] = useState("");
  const [country, setCountry] = useState("");
  const [limit, setLimit] = useState(PAGE);
  const deferredQuery = useDeferredValue(query);
  const searchRef = useRef<HTMLInputElement>(null);
  const sentinel = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    setError(null);
    loadProPlayers()
      .then(setPlayers)
      .catch((err) => setError(err instanceof Error ? err.message : String(err)));
    const t = setTimeout(() => searchRef.current?.focus(), 60);
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    document.body.classList.add("no-scroll");
    return () => {
      clearTimeout(t);
      window.removeEventListener("keydown", onKey);
      document.body.classList.remove("no-scroll");
    };
  }, [open, onClose]);

  useEffect(() => setLimit(PAGE), [deferredQuery, country]);

  const countries = useMemo(() => {
    const codes = [...new Set((players ?? []).map((p) => p.country).filter((c): c is string => Boolean(c)))];
    return codes.map((code) => ({ code, name: countryName(code) })).sort((a, b) => a.name.localeCompare(b.name));
  }, [players]);

  const filtered = useMemo(() => {
    const q = normalize(deferredQuery.trim());
    return (players ?? [])
      .filter((p) => (!country || p.country === country) && (!q || normalize(p.name).includes(q) || normalize(p.realName ?? "").includes(q)))
      .sort((a, b) => {
        // Names that start with the query first.
        if (q) {
          const sa = normalize(a.name).startsWith(q) ? 0 : 1;
          const sb = normalize(b.name).startsWith(q) ? 0 : 1;
          if (sa !== sb) return sa - sb;
        }
        return a.name.localeCompare(b.name);
      });
  }, [players, deferredQuery, country]);

  // Infinite scroll
  useEffect(() => {
    const el = sentinel.current;
    if (!el) return;
    const io = new IntersectionObserver(([entry]) => entry.isIntersecting && setLimit((l) => l + PAGE), { rootMargin: "400px" });
    io.observe(el);
    return () => io.disconnect();
    // limit is a dependency so the observer re-checks after each page: if the sentinel is still
    // in view (tall screens), it fires again instead of stopping after the second page.
  }, [filtered.length, open, limit]);

  return (
    <AnimatePresence>
      {open && (
        <motion.div className="dialog-backdrop" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onMouseDown={onClose}>
          <motion.div
            className="dialog"
            role="dialog"
            aria-modal="true"
            aria-label="Pro players"
            initial={{ opacity: 0, y: 16, scale: 0.98 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 8, scale: 0.98 }}
            transition={{ type: "spring", stiffness: 420, damping: 34 }}
            onMouseDown={(e) => e.stopPropagation()}
          >
            <div className="dialog-head">
              <div>
                <h2>Pro players</h2>
                <p>{players ? `${players.length} players` : "Loading…"}</p>
              </div>
              <button className="icon-btn" onClick={onClose} aria-label="Close">
                <X size={18} />
              </button>
            </div>
            <div className="dialog-tools">
              <label className="input-wrap grow">
                <Search size={16} />
                <input ref={searchRef} value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search by nickname or name" spellCheck={false} />
              </label>
              <Select label="Country" value={country} onChange={setCountry} options={[{ value: "", label: "All countries" }, ...countries.map((c) => ({ value: c.code, label: c.name }))]} />
            </div>
            <div className="dialog-body">
              {error && !players && <div className="empty-small">Couldn't load the player list ({error}). Check your connection and try again.</div>}
              {!players && !error && (
                <div className="player-grid">
                  {Array.from({ length: 12 }, (_, i) => (
                    <div key={i} className="player-card skeleton" />
                  ))}
                </div>
              )}
              {players && filtered.length === 0 && <div className="empty-small">{query.trim() ? `No players match “${query.trim()}”.` : "No players from this country yet."}</div>}
              {players && filtered.length > 0 && (
                <div className="player-grid">
                  {filtered.slice(0, limit).map((p) => (
                    <button key={p.steamId} className={`player-card${selected.includes(p.steamId) ? " is-selected" : ""}`} onClick={() => onSelect(p)}>
                      <Avatar player={p} />
                      <div className="player-card-text">
                        <span className="player-card-name">
                          {p.country && <Flag code={p.country} />}
                          <Marquee>{p.name}</Marquee>
                        </span>
                        {p.realName && <Marquee className="player-card-real">{p.realName}</Marquee>}
                      </div>
                    </button>
                  ))}
                </div>
              )}
              {filtered.length > limit && <div ref={sentinel} className="sentinel" />}
            </div>
            <div className="dialog-foot">
              <span>Missing someone?</span>
              <a href={CONTRIBUTE_URL} target="_blank" rel="noreferrer">
                Request a player <ExternalLink size={13} />
              </a>
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}

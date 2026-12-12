import { Bookmark, Check, Crosshair, Plus, Search, X } from "lucide-react";
import { useMemo, useState } from "react";
import type { Frag } from "../engine/highlights.ts";
import { gotoCommand } from "../lib/commands.ts";
import { copyText } from "../lib/files.ts";
import { inKind, KIND_FILTERS, searchText, STYLE_LABELS, type KindFilter } from "../lib/kinds.ts";
import { toggleSaved, useSaved } from "../lib/saved.ts";
import { Marquee } from "./Marquee.tsx";
import { Select, type SelectOption } from "./Select.tsx";

export interface MomentItem {
  id: string;
  frag: Frag;
  /** The demo file name (for playdemo). */
  demoName: string;
  /** What the user calls the demo: their own name, or the file name. */
  label: string;
  map: string;
  date?: number;
  libKey?: string;
  score: number;
  savedAt?: number;
}

export type MomentSort = "best" | "newest" | "oldest" | "saved";

const SORT_LABELS: Record<MomentSort, string> = { best: "Best first", newest: "Newest demo", oldest: "Oldest demo", saved: "Recently saved" };
const PAGE = 60;

const mapName = (m: string) => m.replace(/^de_/, "");
const dateText = (ms?: number) => (ms ? new Date(ms).toLocaleDateString(undefined, { year: "numeric", month: "short", day: "numeric" }) : "");

interface Props {
  items: MomentItem[];
  sorts: MomentSort[];
  /** Show the rank number (best moments). */
  ranked?: boolean;
  specPlayer: boolean;
  inList: Set<string>;
  /** Library keys that can be added to the list. */
  canAdd: (libKey: string) => boolean;
  onAdd: (libKey: string) => void;
  onToast: (message: string) => void;
  note?: (shown: number, total: number) => string;
}

/** A searchable, filterable list of highlights from many demos (best moments, saved). */
export function MomentList({ items, sorts, ranked, specPlayer, inList, canAdd, onAdd, onToast, note }: Props) {
  const saved = useSaved();
  const [query, setQuery] = useState("");
  const [kind, setKind] = useState<KindFilter>("all");
  const [map, setMap] = useState("");
  const [sort, setSort] = useState<MomentSort>(sorts[0]);
  const [limit, setLimit] = useState(PAGE);

  const maps = useMemo(() => [...new Set(items.map((i) => mapName(i.map)).filter(Boolean))].sort(), [items]);
  const kinds = useMemo(() => KIND_FILTERS.filter((k) => k.id === "all" || items.some((i) => inKind(i.frag, k.id))), [items]);

  const shown = useMemo(() => {
    const q = query.trim().toLowerCase();
    const list = items.filter((i) => inKind(i.frag, kind) && (!map || mapName(i.map) === map) && (!q || searchText(i.frag, i.map, i.label, i.demoName).includes(q)));
    const by: Record<MomentSort, (a: MomentItem, b: MomentItem) => number> = {
      best: (a, b) => b.score - a.score || (b.date ?? 0) - (a.date ?? 0),
      newest: (a, b) => (b.date ?? 0) - (a.date ?? 0) || a.frag.round - b.frag.round,
      oldest: (a, b) => (a.date ?? 0) - (b.date ?? 0) || a.frag.round - b.frag.round,
      saved: (a, b) => (b.savedAt ?? 0) - (a.savedAt ?? 0),
    };
    return list.sort(by[sort]);
  }, [items, query, kind, map, sort]);

  const filtered = query.trim() !== "" || kind !== "all" || map !== "";
  const kindOptions: SelectOption<KindFilter>[] = kinds.map((k) => ({ value: k.id, label: k.id === "all" ? "All kinds" : k.label }));
  const mapOptions: SelectOption<string>[] = [{ value: "", label: "All maps" }, ...maps.map((m) => ({ value: m, label: m }))];
  const sortOptions: SelectOption<MomentSort>[] = sorts.map((s) => ({ value: s, label: SORT_LABELS[s] }));

  return (
    <div className="moments">
      <div className="list-tools moments-tools">
        <div className="input-wrap search">
          <Search size={15} />
          <input value={query} onChange={(e) => (setQuery(e.target.value), setLimit(PAGE))} placeholder="Search player, weapon, map, demo…" aria-label="Search" />
          {query && (
            <button className="icon-btn small" onClick={() => setQuery("")} aria-label="Clear search">
              <X size={13} />
            </button>
          )}
        </div>
        <Select label="Kind" value={kind} options={kindOptions} onChange={(v) => (setKind(v), setLimit(PAGE))} />
        <Select label="Map" value={map} options={mapOptions} onChange={(v) => (setMap(v), setLimit(PAGE))} />
        {sorts.length > 1 && <Select label="Sort" value={sort} options={sortOptions} onChange={setSort} />}
      </div>

      <p className="muted small moments-note">
        {filtered ? `${shown.length} of ${items.length}` : note ? note(shown.length, items.length) : `${items.length}`}
        {filtered && (
          <button className="link-btn" onClick={() => (setQuery(""), setKind("all"), setMap(""))}>
            Clear filters
          </button>
        )}
      </p>

      {shown.length === 0 ? (
        <p className="empty-small">Nothing matches these filters.</p>
      ) : (
        <ol className={`moment-list${ranked ? " is-ranked" : ""}`}>
          {shown.slice(0, limit).map((m, i) => {
            const isSaved = Boolean(saved[m.id]);
            const details = [m.frag.weapons, m.frag.speed, ...m.frag.styles.map((s) => STYLE_LABELS[s])].filter(Boolean).join(" · ");
            return (
              <li key={m.libKey ? `${m.libKey}|${m.frag.key}` : m.id}>
                {ranked && <span className="moment-rank">{i + 1}</span>}
                <span className="moment-kind">
                  <span className={`badge badge-${m.frag.kind}`}>{m.frag.label}</span>
                </span>
                <span className="moment-main">
                  <Marquee as="strong">{m.frag.player}</Marquee>
                  <Marquee as="small">{details || m.frag.team}</Marquee>
                </span>
                <span className="moment-demo">
                  <Marquee as="strong" title={m.label === m.demoName ? m.demoName : `${m.label} (${m.demoName})`}>
                    <span className="moment-map">{mapName(m.map)}</span>
                    {m.label}
                  </Marquee>
                  <small>
                    R{m.frag.round}
                    {m.date ? ` · ${dateText(m.date)}` : ""}
                  </small>
                </span>
                <button
                  className="tick-btn"
                  title="Copy the jump command"
                  onClick={() => {
                    const cmd = gotoCommand(m.frag, specPlayer);
                    copyText(cmd).then(
                      () => onToast(`Copied ${cmd} · playdemo ${m.demoName}`),
                      () => onToast("Couldn't access the clipboard"),
                    );
                  }}
                >
                  <Crosshair size={14} />
                  <span>{m.frag.tick}</span>
                </button>
                <span className="moment-actions">
                  <button
                    className={`icon-btn small save-btn${isSaved ? " is-on" : ""}`}
                    title={isSaved ? "Saved. Click to remove." : "Save this highlight"}
                    aria-label={isSaved ? "Remove from saved" : "Save this highlight"}
                    aria-pressed={isSaved}
                    onClick={() => toggleSaved({ demoName: m.demoName, libKey: m.libKey, map: m.map, date: m.date, frag: m.frag })}
                  >
                    <Bookmark size={14} />
                  </button>
                  {m.libKey && inList.has(m.libKey) ? (
                    <span className="icon-slot" title="This demo is in the list">
                      <Check size={14} />
                    </span>
                  ) : m.libKey && canAdd(m.libKey) ? (
                    <button className="icon-btn small" title="Add this demo to the list" aria-label="Add this demo to the list" onClick={() => onAdd(m.libKey!)}>
                      <Plus size={14} />
                    </button>
                  ) : (
                    <span className="icon-slot" />
                  )}
                </span>
              </li>
            );
          })}
        </ol>
      )}
      {shown.length > limit && (
        <button className="btn btn-ghost small more-btn" onClick={() => setLimit((l) => l + PAGE)}>
          Show {Math.min(PAGE, shown.length - limit)} more
        </button>
      )}
    </div>
  );
}

import { Bookmark, Check, Plus, Search, Trash2, Trophy, X } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { findHighlights, type HighlightRules } from "../engine/highlights.ts";
import type { DemoMatch } from "../engine/types.ts";
import { useDemoNames } from "../lib/demoNames.ts";
import { formatBytes } from "../lib/files.ts";
import { momentScore } from "../lib/kinds.ts";
import { clearLibrary, listLibrary, loadMatches, removeFromLibrary, type LibraryMeta } from "../lib/library.ts";
import { useSaved } from "../lib/saved.ts";
import { DemoName } from "./DemoName.tsx";
import { Dialog } from "./Dialog.tsx";
import { Marquee } from "./Marquee.tsx";
import { MomentList, type MomentItem } from "./MomentList.tsx";
import { Select } from "./Select.tsx";

export type LibraryTab = "demos" | "best" | "saved";

interface Props {
  open: boolean;
  onClose: () => void;
  /** The tab to show when the dialog opens. */
  initialTab?: LibraryTab;
  rules: HighlightRules;
  /** The player filter: best moments are theirs. Empty: everyone's. */
  players: string[];
  playerLabel: string | null;
  specPlayer: boolean;
  /** Demos already in the list, by library key. */
  inList: Set<string>;
  onAdd: (items: { meta: LibraryMeta; match: DemoMatch }[]) => void;
  onToast: (message: string) => void;
}

const dateText = (ms: number) => new Date(ms).toLocaleDateString(undefined, { year: "numeric", month: "short", day: "numeric" });

type DemoSort = "newest" | "oldest" | "name" | "map";

export function LibraryDialog({ open, onClose, initialTab = "demos", rules, players, playerLabel, specPlayer, inList, onAdd, onToast }: Props) {
  const [tab, setTab] = useState<LibraryTab>(initialTab);
  const [items, setItems] = useState<LibraryMeta[] | null>(null);
  const [chosen, setChosen] = useState<Set<string>>(new Set());
  const [best, setBest] = useState<MomentItem[] | null>(null);
  const [confirmClear, setConfirmClear] = useState(false);
  const [query, setQuery] = useState("");
  const [map, setMap] = useState("");
  const [sort, setSort] = useState<DemoSort>("newest");
  const names = useDemoNames();
  const saved = useSaved();

  useEffect(() => {
    if (!open) return;
    setTab(initialTab);
    setChosen(new Set());
    setConfirmClear(false);
    void listLibrary().then(setItems);
  }, [open, initialTab]);

  // Best moments: every remembered demo, through the current rules and player filter.
  useEffect(() => {
    if (!open || tab !== "best" || !items) return;
    let cancelled = false;
    setBest(null);
    void loadMatches(items.map((i) => i.key)).then((matches) => {
      if (cancelled) return;
      const all: MomentItem[] = [];
      for (const meta of items) {
        const match = matches.get(meta.key);
        if (!match) continue;
        for (const frag of findHighlights(match, meta.name, players, rules).frags)
          all.push({ id: `${meta.name}|${frag.key}`, frag, demoName: meta.name, label: names[meta.key] ?? meta.name, map: meta.map, date: meta.lastModified, libKey: meta.key, score: momentScore(frag) });
      }
      setBest(all);
    });
    return () => {
      cancelled = true;
    };
    // Names only change labels: they are applied below without going through the demos again.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, tab, items, players, rules]);

  const bestItems = useMemo(() => best?.map((b) => ({ ...b, label: (b.libKey && names[b.libKey]) || b.demoName })) ?? null, [best, names]);

  const savedItems = useMemo<MomentItem[]>(
    () =>
      Object.values(saved).map((s) => ({
        id: s.id,
        frag: s.frag,
        demoName: s.demoName,
        label: (s.libKey && names[s.libKey]) || s.demoName,
        map: s.map,
        date: s.date,
        libKey: s.libKey,
        score: momentScore(s.frag),
        savedAt: s.savedAt,
      })),
    [saved, names],
  );

  const libraryKeys = useMemo(() => new Set((items ?? []).map((m) => m.key)), [items]);

  const add = async (keys: string[]) => {
    const metas = (items ?? []).filter((m) => keys.includes(m.key) && !inList.has(m.key));
    if (metas.length === 0) return;
    const matches = await loadMatches(metas.map((m) => m.key));
    onAdd(metas.flatMap((meta) => (matches.has(meta.key) ? [{ meta, match: matches.get(meta.key)! }] : [])));
    onToast(`Added ${metas.length} demo${metas.length === 1 ? "" : "s"} from your library`);
    setChosen(new Set());
  };

  const remove = async (keys: string[]) => {
    await removeFromLibrary(keys);
    setItems((list) => (list ?? []).filter((m) => !keys.includes(m.key)));
    setChosen(new Set());
  };

  const maps = useMemo(() => [...new Set((items ?? []).map((m) => m.map).filter(Boolean))].sort(), [items]);
  const shownDemos = useMemo(() => {
    const q = query.trim().toLowerCase();
    const list = (items ?? []).filter(
      (m) => (!map || m.map === map) && (!q || [names[m.key], m.name, m.map, m.teams.a, m.teams.b, m.game].filter(Boolean).join(" ").toLowerCase().includes(q)),
    );
    const label = (m: LibraryMeta) => names[m.key] ?? m.name;
    const by: Record<DemoSort, (a: LibraryMeta, b: LibraryMeta) => number> = {
      newest: (a, b) => b.lastModified - a.lastModified,
      oldest: (a, b) => a.lastModified - b.lastModified,
      name: (a, b) => label(a).localeCompare(label(b)),
      map: (a, b) => a.map.localeCompare(b.map) || b.lastModified - a.lastModified,
    };
    return list.sort(by[sort]);
  }, [items, query, map, sort, names]);

  const totals = useMemo(() => ({ size: (items ?? []).reduce((s, m) => s + m.size, 0) }), [items]);
  const allChosen = shownDemos.length > 0 && shownDemos.every((m) => chosen.has(m.key));
  const savedCount = Object.keys(saved).length;

  return (
    <Dialog
      open={open}
      onClose={onClose}
      title="Library"
      className="dialog-library"
      subtitle={items ? `${items.length} remembered demo${items.length === 1 ? "" : "s"}${items.length ? ` · ${formatBytes(totals.size)} of demos` : ""}. Kept in this ${typeof window !== "undefined" && "fragfinderDesktop" in window ? "app" : "browser"} only.` : "Loading…"}
      tools={
        <div className="segmented" role="tablist">
          <button role="tab" aria-selected={tab === "demos"} className={tab === "demos" ? "is-active" : ""} onClick={() => setTab("demos")}>
            Demos
          </button>
          <button role="tab" aria-selected={tab === "best"} className={tab === "best" ? "is-active" : ""} onClick={() => setTab("best")}>
            <Trophy size={14} /> Best moments
          </button>
          <button role="tab" aria-selected={tab === "saved"} className={tab === "saved" ? "is-active" : ""} onClick={() => setTab("saved")}>
            <Bookmark size={14} /> Saved{savedCount > 0 && <span className="tab-count">{savedCount}</span>}
          </button>
        </div>
      }
      footer={
        tab === "demos" && items && items.length > 0 ? (
          <>
            {confirmClear ? (
              <span className="confirm">
                Forget all {items.length} demos?{" "}
                <button
                  className="btn btn-ghost small danger"
                  onClick={() => {
                    void clearLibrary().then(() => setItems([]));
                    setConfirmClear(false);
                  }}
                >
                  Forget all
                </button>
                <button className="btn btn-ghost small" onClick={() => setConfirmClear(false)}>
                  Cancel
                </button>
              </span>
            ) : chosen.size > 0 ? (
              <button className="btn btn-ghost small" onClick={() => void remove([...chosen])}>
                <Trash2 size={13} /> Forget {chosen.size}
              </button>
            ) : (
              <button className="btn btn-ghost small" onClick={() => setConfirmClear(true)}>
                <Trash2 size={13} /> Forget all
              </button>
            )}
            <button className="btn btn-primary small" disabled={chosen.size === 0} onClick={() => void add([...chosen])}>
              <Plus size={13} /> Add {chosen.size || ""} to the list
            </button>
          </>
        ) : undefined
      }
    >
      {tab === "demos" ? (
        items === null ? null : items.length === 0 ? (
          <p className="empty-small">Demos you analyze are remembered here, so they open instantly next time. Turn this off in Settings.</p>
        ) : (
          <>
            <div className="list-tools moments-tools">
              <div className="input-wrap search">
                <Search size={15} />
                <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search name, map, team…" aria-label="Search demos" />
                {query && (
                  <button className="icon-btn small" onClick={() => setQuery("")} aria-label="Clear search">
                    <X size={13} />
                  </button>
                )}
              </div>
              <Select label="Map" value={map} options={[{ value: "", label: "All maps" }, ...maps.map((m) => ({ value: m, label: m.replace(/^de_/, "") }))]} onChange={setMap} />
              <Select
                label="Sort"
                value={sort}
                options={[
                  { value: "newest", label: "Newest first" },
                  { value: "oldest", label: "Oldest first" },
                  { value: "name", label: "Name" },
                  { value: "map", label: "Map" },
                ]}
                onChange={setSort}
              />
            </div>
            {shownDemos.length === 0 ? (
              <p className="empty-small">No demos match.</p>
            ) : (
              <table className="library-table">
                <thead>
                  <tr>
                    <th>
                      <input type="checkbox" aria-label="Choose all shown" checked={allChosen} onChange={() => setChosen(allChosen ? new Set() : new Set(shownDemos.map((m) => m.key)))} />
                    </th>
                    <th>Demo</th>
                    <th>Map</th>
                    <th>Score</th>
                    <th>Date</th>
                    <th />
                  </tr>
                </thead>
                <tbody>
                  {shownDemos.map((m) => (
                    <tr key={m.key} className={chosen.has(m.key) ? "is-chosen" : ""}>
                      <td>
                        <input
                          type="checkbox"
                          aria-label={`Choose ${names[m.key] ?? m.name}`}
                          checked={chosen.has(m.key)}
                          onChange={() =>
                            setChosen((s) => {
                              const next = new Set(s);
                              if (next.has(m.key)) next.delete(m.key);
                              else next.add(m.key);
                              return next;
                            })
                          }
                        />
                      </td>
                      <td className="lib-name">
                        <DemoName libKey={m.key} fileName={m.name} hint={m.path ?? m.fileName} />
                        <Marquee as="small">
                          {m.teams.a} vs {m.teams.b} · {m.game}
                          {names[m.key] ? ` · ${m.name}` : ""}
                        </Marquee>
                      </td>
                      <td>
                        <span className="map-pill">{m.map.replace(/^de_/, "") || "?"}</span>
                      </td>
                      <td className="mono">{m.score}</td>
                      <td className="muted nowrap">{dateText(m.lastModified)}</td>
                      <td>
                        {inList.has(m.key) ? (
                          <span className="muted small nowrap">
                            <Check size={13} /> In list
                          </span>
                        ) : (
                          <button className="btn btn-ghost small" onClick={() => void add([m.key])}>
                            <Plus size={13} /> Add
                          </button>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </>
        )
      ) : tab === "best" ? (
        bestItems === null ? (
          <p className="empty-small">Going through your demos…</p>
        ) : bestItems.length === 0 ? (
          <p className="empty-small">{items?.length ? `No highlights${playerLabel ? ` for ${playerLabel}` : ""} in your library yet.` : "Analyze some demos first: they are remembered here."}</p>
        ) : (
          <MomentList
            items={bestItems}
            sorts={["best", "newest", "oldest"]}
            ranked
            specPlayer={specPlayer}
            inList={inList}
            canAdd={(k) => libraryKeys.has(k)}
            onAdd={(k) => void add([k])}
            onToast={onToast}
            note={(n) => `${n} highlights across ${items?.length} demos${playerLabel ? `, only ${playerLabel}` : ""}, best first.`}
          />
        )
      ) : savedItems.length === 0 ? (
        <p className="empty-small">
          Nothing saved yet. Click <Bookmark size={13} className="inline-icon" /> on a highlight (or press S) to keep it here, so you can find it again later across all your demos.
        </p>
      ) : (
        <MomentList
          items={savedItems}
          sorts={["saved", "best", "newest", "oldest"]}
          specPlayer={specPlayer}
          inList={inList}
          canAdd={(k) => libraryKeys.has(k)}
          onAdd={(k) => void add([k])}
          onToast={onToast}
          note={(n) => `${n} saved highlight${n === 1 ? "" : "s"}.`}
        />
      )}
    </Dialog>
  );
}

import {
  BarChart3,
  Bomb,
  Bookmark,
  Check,
  ChevronDown,
  CircleCheck,
  Copy,
  Crosshair,
  Download,
  FileText,
  LayoutList,
  Link2,
  Play,
  Search,
  SlidersHorizontal,
  X,
} from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import type { DemoHighlights, Frag, FragKind } from "../engine/highlights.ts";
import { exportOrder, killClock } from "../engine/highlights.ts";
import type { DemoMatch } from "../engine/types.ts";
import { gotoCommand, playdemoCommand } from "../lib/commands.ts";
import { copyText } from "../lib/files.ts";
import { inKind, KIND_FILTERS, searchText, STYLE_LABELS, type KindFilter } from "../lib/kinds.ts";
import { lineWithMark, markKey } from "../lib/marks.ts";
import type { GroupBy, SortBy } from "../lib/settings.ts";
import { savedId, toggleSaved, useSaved } from "../lib/saved.ts";
import { roundSummaries } from "../lib/stats.ts";
import { Marquee } from "./Marquee.tsx";
import { Scoreboard } from "./Scoreboard.tsx";
import { Select } from "./Select.tsx";
import { Timeline } from "./Timeline.tsx";

type Tab = KindFilter | "saved";

const TABS: { id: Tab; label: string }[] = [...KIND_FILTERS, { id: "saved", label: "Saved" }];

const KIND_ORDER: FragKind[] = ["ace", "4k", "clutch", "3k", "moment", "2k", "style", "knife", "zeus"];

export type DemoResult = DemoHighlights & {
  id: string;
  /** Missing for shared results. */
  match?: DemoMatch;
  /** Desktop app: the demo on disk (for Open in CS2). */
  path?: string;
  /** Library key (file identity): custom names and saved highlights use it. */
  libKey?: string;
  /** The name the user gave the demo, if any. */
  label?: string;
  /** The demo file's date. */
  date?: number;
};

export type ExportKind = "txt" | "csv" | "json";

interface Props {
  demos: DemoResult[];
  text: string;
  pending: number;
  playerLabel: string | null;
  sortBy: SortBy;
  groupBy: GroupBy;
  onSortGroup: (patch: { sortBy?: SortBy; groupBy?: GroupBy }) => void;
  specPlayer: boolean;
  marks: Record<string, number>;
  onToggleMark?: (key: string) => void;
  onToast: (message: string) => void;
  onExport: (kind: ExportKind) => void;
  onShare?: () => void;
  onOpenRules?: () => void;
  onOpenInCs2?: (demo: DemoResult) => void;
  onPickPlayer?: (steamId: string, name: string) => void;
  /** Highlights someone shared: no marks or stats. */
  readOnly?: boolean;
}

async function copy(text: string, onToast: (m: string) => void, message: string) {
  try {
    await copyText(text);
    onToast(message);
  } catch {
    onToast("Couldn't access the clipboard");
  }
}

const isTyping = (el: EventTarget | null) => el instanceof HTMLElement && (el.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName));

interface RowProps {
  frag: Frag;
  demo: DemoResult;
  rowId: string;
  open: boolean;
  focused: boolean;
  mark: number | undefined;
  saved: boolean;
  specPlayer: boolean;
  showDemo: boolean;
  readOnly?: boolean;
  onToggleOpen: (rowId: string) => void;
  onFocus: (rowId: string) => void;
  onToggleMark?: (key: string) => void;
  onToast: (m: string) => void;
}

const saveFrag = (demo: DemoResult, frag: Frag) => toggleSaved({ demoName: demo.demoName, libKey: demo.libKey, map: demo.map, game: demo.game, date: demo.date, frag });

/** The highlight line. When it is too long it scrolls, with room between the text and the bar. */
function FragLine({ line, onCopy }: { line: string; onCopy: () => void }) {
  const ref = useRef<HTMLElement>(null);
  const [scrolls, setScrolls] = useState(false);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const check = () => setScrolls(el.scrollWidth > el.clientWidth + 1);
    check();
    const ro = new ResizeObserver(check);
    ro.observe(el);
    return () => ro.disconnect();
  }, [line]);
  return (
    <div className={`frag-line${scrolls ? " has-scroll" : ""}`}>
      <code ref={ref}>{line}</code>
      <button className="icon-btn small" title="Copy line" onClick={onCopy}>
        <Copy size={13} />
      </button>
    </div>
  );
}

function FragRow({ frag, demo, rowId, open, focused, mark, saved, specPlayer, showDemo, readOnly, onToggleOpen, onFocus, onToggleMark, onToast }: RowProps) {
  const [copied, setCopied] = useState(false);
  const ref = useRef<HTMLLIElement>(null);
  const command = gotoCommand(frag, specPlayer);
  const line = lineWithMark(frag.line, mark);
  const key = markKey(demo.demoName, frag);

  useEffect(() => {
    if (focused) ref.current?.scrollIntoView({ block: "nearest", behavior: "smooth" });
  }, [focused]);

  return (
    <motion.li
      ref={ref}
      layout="position"
      data-row={rowId}
      className={`frag${open ? " is-open" : ""}${focused ? " is-focused" : ""}${mark !== undefined ? " is-marked" : ""}`}
      initial={{ opacity: 0, y: 4 }}
      animate={{ opacity: 1, y: 0 }}
      // Rows that leave go at once, and the rest move quickly: switching rounds feels instant.
      exit={{ opacity: 0, transition: { duration: 0 } }}
      transition={{ duration: 0.14, layout: { duration: 0.16, ease: "easeOut" } }}
      onMouseDown={() => onFocus(rowId)}
    >
      <div className="frag-row">
        {!readOnly && onToggleMark && (
          <button
            className={`mark-btn${mark !== undefined ? " is-on" : ""}`}
            onClick={() => onToggleMark(key)}
            title={mark !== undefined ? `Recorded as ${String(mark).padStart(2, "0")}. Click to unmark.` : "Mark as recorded (X)"}
            aria-label={mark !== undefined ? `Recorded as number ${mark}` : "Mark as recorded"}
            aria-pressed={mark !== undefined}
          >
            {mark !== undefined ? <span>{String(mark).padStart(2, "0")}</span> : <CircleCheck size={15} />}
          </button>
        )}
        <button className="frag-toggle" onClick={() => onToggleOpen(rowId)} aria-expanded={open}>
          <span className={`badge badge-${frag.kind}`}>{frag.label}</span>
          <span className="frag-player">
            <Marquee className="frag-name">{frag.player}</Marquee>
            <Marquee className="frag-team">{showDemo ? `${demo.map} · ${demo.label ?? demo.demoName}` : frag.team}</Marquee>
          </span>
          <span className="frag-tags">
            {frag.weapons && <span className="tag">{frag.weapons}</span>}
            {frag.speed && <span className={`tag tag-${frag.speed}`}>{frag.speed}</span>}
            {frag.styles.map((s) => (
              <span key={s} className="tag tag-style">
                {STYLE_LABELS[s]}
              </span>
            ))}
            {frag.clutchHp !== undefined && <span className="tag tag-hp">{frag.clutchHp} HP</span>}
            {frag.bombLeft !== undefined && frag.bombLeft <= 1 && <span className="tag tag-fast">{frag.bombLeft.toFixed(1)}s left</span>}
            {frag.pistolRound && <span className="tag">pistol round</span>}
            {frag.antieco && <span className="tag tag-eco">anti-eco</span>}
          </span>
          <span className="frag-when">
            <span>R{frag.round}</span>
            <span className={`muted${frag.afterPlant ? " after-plant" : ""}`} title={frag.afterPlant ? "Time left on the bomb" : "Round clock"}>
              {frag.afterPlant && <Bomb size={11} aria-label="Bomb planted" />}
              {frag.roundTime}
            </span>
          </span>
          <ChevronDown size={16} className="frag-chevron" />
        </button>
        {!readOnly && (
          <button
            className={`icon-btn small save-btn${saved ? " is-on" : ""}`}
            onClick={() => saveFrag(demo, frag)}
            title={saved ? "Saved: find it in Library → Saved. Click to remove. (S)" : "Save this highlight (S)"}
            aria-label={saved ? "Remove from saved" : "Save this highlight"}
            aria-pressed={saved}
          >
            <Bookmark size={15} />
          </button>
        )}
        <button
          className={`tick-btn${copied ? " is-copied" : ""}`}
          title={`Copy “${command}” (C)`}
          onClick={() => {
            void copy(command, onToast, `Copied ${command}`);
            setCopied(true);
            setTimeout(() => setCopied(false), 1400);
          }}
        >
          {copied ? <Check size={14} /> : <Crosshair size={14} />}
          <span>{frag.tick}</span>
        </button>
      </div>
      <AnimatePresence initial={false}>
        {open && (
          <motion.div className="frag-detail" initial={{ height: 0, opacity: 0 }} animate={{ height: "auto", opacity: 1 }} exit={{ height: 0, opacity: 0 }} transition={{ duration: 0.2 }}>
            {frag.kills.length > 0 && (
              <ol className="kill-list">
                {frag.kills.map((k, i) => (
                  <li key={i}>
                    <span className={`kill-time${k.bombLeft !== undefined ? " after-plant" : ""}`} title={k.bombLeft !== undefined ? "Time left on the bomb" : "Round clock"}>
                      {k.bombLeft !== undefined && <Bomb size={11} aria-label="Bomb planted" />}
                      {killClock(k)}
                    </span>
                    <span className="kill-weapon">{k.weapon}</span>
                    {k.headshot && <span className="hs">HS</span>}
                    {k.styles.map((s) => (
                      <span key={s} className="kill-style">
                        {STYLE_LABELS[s]}
                      </span>
                    ))}
                    <span className="kill-victim">{k.victim}</span>
                    {i > 0 && <span className="kill-gap">+{(k.timestamp - frag.kills[i - 1].timestamp).toFixed(1)}s</span>}
                  </li>
                ))}
              </ol>
            )}
            <FragLine line={line} onCopy={() => void copy(line, onToast, "Copied highlight line")} />
          </motion.div>
        )}
      </AnimatePresence>
    </motion.li>
  );
}

function sortFrags(frags: Frag[], sortBy: SortBy): Frag[] {
  const byRound = exportOrder(frags);
  if (sortBy === "round") return [...frags].sort((a, b) => a.round - b.round || a.tick - b.tick);
  const index = new Map(byRound.map((f, i) => [f, i]));
  const tie = (a: Frag, b: Frag) => index.get(a)! - index.get(b)!;
  if (sortBy === "type") return [...frags].sort((a, b) => KIND_ORDER.indexOf(a.kind) - KIND_ORDER.indexOf(b.kind) || b.killAmount - a.killAmount || a.round - b.round);
  if (sortBy === "player") return [...frags].sort((a, b) => a.player.localeCompare(b.player) || a.round - b.round || tie(a, b));
  return [...frags].sort((a, b) => (a.weapons || "~").localeCompare(b.weapons || "~") || a.round - b.round || tie(a, b));
}

interface Group {
  id: string;
  title: string;
  demo?: DemoResult;
  items: { frag: Frag; demo: DemoResult; rowId: string }[];
}

function ExportMenu({ onExport, onShare, onClose }: { onExport: (k: ExportKind) => void; onShare?: () => void; onClose: () => void }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const onDown = (e: MouseEvent) => !ref.current?.parentElement?.contains(e.target as Node) && onClose();
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    document.addEventListener("mousedown", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [onClose]);
  const item = (kind: ExportKind, title: string, hint: string) => (
    <button
      role="menuitem"
      onClick={() => {
        onExport(kind);
        onClose();
      }}
    >
      <strong>{title}</strong>
      <small>{hint}</small>
    </button>
  );
  return (
    <motion.div ref={ref} className="popover menu" role="menu" initial={{ opacity: 0, y: -6, scale: 0.97 }} animate={{ opacity: 1, y: 0, scale: 1 }} exit={{ opacity: 0, y: -4 }} transition={{ duration: 0.14 }}>
      {item("txt", "highlights.txt", "The classic list, one line per highlight")}
      {item("csv", "Spreadsheet (CSV)", "For Excel, Google Sheets or a video editor's notes")}
      {item("json", "JSON", "Everything, for scripts and tools")}
      {onShare && (
        <button
          role="menuitem"
          onClick={() => {
            onShare();
            onClose();
          }}
        >
          <strong>
            <Link2 size={13} /> Copy share link
          </strong>
          <small>The highlights in a link. Nothing is uploaded.</small>
        </button>
      )}
    </motion.div>
  );
}

export function Results(props: Props) {
  const { demos, text, pending, playerLabel, sortBy, groupBy, onSortGroup, specPlayer, marks, onToggleMark, onToast, onExport, onShare, onOpenRules, onOpenInCs2, onPickPlayer, readOnly } = props;
  const [view, setView] = useState<"cards" | "text">("cards");
  const [tab, setTab] = useState<Tab>("all");
  const [query, setQuery] = useState("");
  const [exportOpen, setExportOpen] = useState(false);
  const [openRows, setOpenRows] = useState<Set<string>>(new Set());
  const [focused, setFocused] = useState<string | null>(null);
  const [collapsed, setCollapsed] = useState<Record<string, boolean>>({});
  const [roundFilter, setRoundFilter] = useState<Record<string, number | null>>({});
  const [statsOpen, setStatsOpen] = useState<Record<string, boolean>>({});
  const searchRef = useRef<HTMLInputElement>(null);
  const saved = useSaved();
  const isSaved = useCallback((d: DemoResult, f: Frag) => Boolean(saved[savedId(d.demoName, f)]), [saved]);
  const inTab = useCallback((f: Frag, d: DemoResult, t: Tab) => (t === "saved" ? isSaved(d, f) : inKind(f, t)), [isSaved]);

  const counts = useMemo(() => {
    const all = demos.flatMap((d) => d.frags.map((f) => [f, d] as const));
    return Object.fromEntries(TABS.map((t) => [t.id, all.filter(([f, d]) => inTab(f, d, t.id)).length])) as Record<Tab, number>;
  }, [demos, inTab]);

  // A type can run out of highlights (another player picked, a demo removed): go back to All.
  useEffect(() => {
    if (tab !== "all" && counts[tab] === 0) setTab("all");
  }, [tab, counts]);

  const q = query.trim().toLowerCase();
  const matches = useCallback(
    (f: Frag, d: DemoResult) => !q || searchText(f, d.map, d.demoName, d.label).includes(q),
    [q],
  );

  const groups = useMemo<Group[]>(() => {
    const visible = (d: DemoResult) =>
      sortFrags(
        d.frags.filter((f) => inTab(f, d, tab) && matches(f, d) && (roundFilter[d.id] == null || f.round === roundFilter[d.id])),
        sortBy,
      ).map((frag) => ({ frag, demo: d, rowId: `${d.id}|${frag.key}` }));
    if (groupBy === "demo") return demos.map((d) => ({ id: d.id, title: d.label ?? d.demoName, demo: d, items: visible(d) }));
    const byPlayer = new Map<string, Group>();
    for (const d of demos)
      for (const item of visible(d)) {
        const g = byPlayer.get(item.frag.steamId) ?? { id: `p:${item.frag.steamId}`, title: item.frag.player, items: [] };
        g.items.push(item);
        byPlayer.set(item.frag.steamId, g);
      }
    const list = [...byPlayer.values()];
    for (const g of list) g.items = sortFrags(g.items.map((i) => i.frag), sortBy).map((f) => g.items.find((i) => i.frag === f)!);
    return list.sort((a, b) => b.items.length - a.items.length || a.title.localeCompare(b.title));
  }, [demos, tab, inTab, matches, sortBy, groupBy, roundFilter]);

  const shown = groups.reduce((n, g) => n + g.items.length, 0);
  const flat = useMemo(() => groups.filter((g) => !collapsed[g.id]).flatMap((g) => g.items), [groups, collapsed]);

  const toggleOpen = useCallback((rowId: string) => {
    setOpenRows((s) => {
      const next = new Set(s);
      if (next.has(rowId)) next.delete(rowId);
      else next.add(rowId);
      return next;
    });
  }, []);

  // Keyboard: J/K move, C copies the command, Enter opens, X marks as recorded, / searches.
  const flatRef = useRef(flat);
  flatRef.current = flat;
  useEffect(() => {
    if (view !== "cards") return;
    const onKey = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey || isTyping(e.target) || document.querySelector(".dialog")) return;
      const list = flatRef.current;
      const at = list.findIndex((i) => i.rowId === focused);
      const item = at >= 0 ? list[at] : undefined;
      const k = e.key.toLowerCase();
      if (k === "/") {
        e.preventDefault();
        searchRef.current?.focus();
      } else if (k === "j" || e.key === "ArrowDown") {
        if (!list.length) return;
        e.preventDefault();
        setFocused(list[Math.min(list.length - 1, at + 1)].rowId);
      } else if (k === "k" || e.key === "ArrowUp") {
        if (!list.length) return;
        e.preventDefault();
        setFocused(list[Math.max(0, at < 0 ? 0 : at - 1)].rowId);
      } else if (k === "c" && item) {
        const cmd = gotoCommand(item.frag, specPlayer);
        void copy(cmd, onToast, `Copied ${cmd}`);
      } else if (e.key === "Enter" && item) {
        e.preventDefault();
        toggleOpen(item.rowId);
      } else if (k === "s" && item && !readOnly) {
        saveFrag(item.demo, item.frag);
      } else if (k === "x" && item && onToggleMark && !readOnly) {
        onToggleMark(markKey(item.demo.demoName, item.frag));
      } else if (e.key === "Escape" && focused) {
        setFocused(null);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [view, focused, specPlayer, onToast, toggleOpen, onToggleMark, readOnly]);

  const recorded = demos.reduce((n, d) => n + d.frags.filter((f) => marks[markKey(d.demoName, f)] !== undefined).length, 0);

  return (
    <div className="results">
      <div className="results-head">
        <div>
          <h2>
            Highlights <span className="count">{counts.all}</span>
          </h2>
          <p className="muted">
            {demos.length} demo{demos.length === 1 ? "" : "s"}
            {playerLabel ? ` · only ${playerLabel}` : " · all players"}
            {recorded > 0 && ` · ${recorded} recorded`}
            {pending > 0 && ` · ${pending} still analyzing`}
          </p>
        </div>
        <div className="results-actions">
          <div className="segmented" role="tablist" aria-label="View">
            <button role="tab" aria-selected={view === "cards"} className={view === "cards" ? "is-active" : ""} onClick={() => setView("cards")}>
              <LayoutList size={15} /> <span>List</span>
            </button>
            <button role="tab" aria-selected={view === "text"} className={view === "text" ? "is-active" : ""} onClick={() => setView("text")}>
              <FileText size={15} /> <span>Text</span>
            </button>
          </div>
          {onOpenRules && (
            <button className="btn btn-ghost" onClick={onOpenRules} title="Which highlights are found">
              <SlidersHorizontal size={15} /> <span className="hide-sm">Rules</span>
            </button>
          )}
          <button className="btn btn-ghost" onClick={() => void copy(text, onToast, "Copied all highlights")}>
            <Copy size={15} /> <span className="hide-sm">Copy</span>
          </button>
          <div className="menu-anchor">
            <button className="btn btn-primary" onClick={() => setExportOpen((o) => !o)} aria-haspopup="menu" aria-expanded={exportOpen}>
              <Download size={15} /> <span className="hide-sm">Export</span> <ChevronDown size={14} />
            </button>
            <AnimatePresence>{exportOpen && <ExportMenu onExport={onExport} onShare={onShare} onClose={() => setExportOpen(false)} />}</AnimatePresence>
          </div>
        </div>
      </div>

      {view === "cards" ? (
        <>
          <div className="kind-filter" role="tablist" aria-label="Highlight type">
            {TABS.filter((t) => t.id === "all" || counts[t.id] > 0 || tab === t.id).map((t) => (
              <button key={t.id} role="tab" aria-selected={tab === t.id} className={`kind${tab === t.id ? " is-active" : ""}`} onClick={() => setTab(t.id)}>
                {tab === t.id && <motion.span layoutId="kind-pill" className="kind-pill" transition={{ type: "spring", stiffness: 500, damping: 40 }} />}
                <span className="kind-label">
                  {t.id === "saved" && <Bookmark size={12} />}
                  {t.label}
                </span>
                <span className="kind-count">{counts[t.id]}</span>
              </button>
            ))}
          </div>

          <div className="list-tools">
            <div className="input-wrap search">
              <Search size={15} />
              <input ref={searchRef} value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search player, weapon, map…" aria-label="Search highlights" onKeyDown={(e) => e.key === "Escape" && (setQuery(""), e.currentTarget.blur())} />
              {query ? (
                <button className="icon-btn small" onClick={() => setQuery("")} aria-label="Clear search">
                  <X size={13} />
                </button>
              ) : (
                <kbd>/</kbd>
              )}
            </div>
            <div className="tool-select">
              <span>Sort</span>
              <Select
                label="Sort"
                value={sortBy}
                onChange={(v) => onSortGroup({ sortBy: v })}
                options={[
                  { value: "round", label: "Round" },
                  { value: "type", label: "Type" },
                  { value: "player", label: "Player" },
                  { value: "weapon", label: "Weapon" },
                ]}
              />
            </div>
            <div className="tool-select">
              <span>Group</span>
              <Select
                label="Group"
                value={groupBy}
                onChange={(v) => onSortGroup({ groupBy: v })}
                options={[
                  { value: "demo", label: "Demo" },
                  { value: "player", label: "Player" },
                ]}
              />
            </div>
          </div>

          {q && shown === 0 && <p className="demo-note">Nothing matches “{query}”.</p>}

          <div className="demo-groups">
            <AnimatePresence initial={false}>
              {groups.map((g) => {
                if (q && g.items.length === 0) return null;
                const d = g.demo;
                const isCollapsed = collapsed[g.id] ?? (d ? !d.playerPresent : false);
                return (
                  <motion.section key={g.id} layout="position" className="demo-group" initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} transition={{ type: "spring", stiffness: 400, damping: 36 }}>
                    <header className="demo-group-head">
                      <button className="demo-group-title" onClick={() => setCollapsed((c) => ({ ...c, [g.id]: !isCollapsed }))} aria-expanded={!isCollapsed}>
                        <ChevronDown size={16} className={`chev${isCollapsed ? " is-collapsed" : ""}`} />
                        {d && <span className="map-pill">{d.map || "unknown"}</span>}
                        <Marquee className="demo-group-name" title={d && d.label ? `${d.label} (${d.demoName})` : g.title}>
                          {g.title}
                        </Marquee>
                        {d && !d.playerPresent && <span className="tag absent-tag">player not in demo</span>}
                      </button>
                      <span className="demo-group-count">{g.items.length}</span>
                      {d && d.match && !readOnly && (
                        <button className={`icon-btn small${statsOpen[d.id] ? " is-active" : ""}`} title="Scoreboard" aria-label="Scoreboard" aria-pressed={!!statsOpen[d.id]} onClick={() => setStatsOpen((s) => ({ ...s, [d.id]: !s[d.id] }))}>
                          <BarChart3 size={14} />
                        </button>
                      )}
                      {d && onOpenInCs2 && d.path && d.game === "CS2" && (
                        <button className="btn btn-ghost small" title="Start CS2 with this demo" onClick={() => onOpenInCs2(d)}>
                          <Play size={13} /> <span className="hide-sm">Open in CS2</span>
                        </button>
                      )}
                      {d && (
                        <button className="btn btn-ghost small" title={`Copy “${playdemoCommand(d.demoName)}”`} onClick={() => void copy(playdemoCommand(d.demoName), onToast, `Copied ${playdemoCommand(d.demoName)}`)}>
                          <Copy size={13} /> <span className="hide-sm">playdemo</span>
                        </button>
                      )}
                    </header>
                    <AnimatePresence initial={false}>
                      {!isCollapsed && (
                        <motion.div initial={{ height: 0, opacity: 0 }} animate={{ height: "auto", opacity: 1 }} exit={{ height: 0, opacity: 0 }} transition={{ duration: 0.22 }} style={{ overflow: "hidden" }}>
                          {d?.match && !readOnly && <DemoInsight demo={d} statsOpen={!!statsOpen[d.id]} round={roundFilter[d.id] ?? null} onRound={(r) => setRoundFilter((s) => ({ ...s, [d.id]: r }))} onPickPlayer={onPickPlayer} />}
                          {d?.brokenMessage ? (
                            <p className="demo-note">{d.brokenMessage}</p>
                          ) : d && !d.playerPresent ? (
                            <p className="demo-note">{playerLabel ?? "This player"} didn't play in this demo.</p>
                          ) : g.items.length === 0 ? (
                            <p className="demo-note">{roundFilter[g.id] != null ? `No highlights in round ${roundFilter[g.id]}.` : tab === "saved" ? "No saved highlights in this demo." : tab === "all" && !q ? "No highlights in this demo." : "Nothing of this kind here."}</p>
                          ) : (
                            <ul className="frag-list">
                              <AnimatePresence initial={false}>
                                {g.items.map(({ frag, demo, rowId }) => (
                                  <FragRow
                                    key={rowId}
                                    frag={frag}
                                    demo={demo}
                                    rowId={rowId}
                                    open={openRows.has(rowId)}
                                    focused={focused === rowId}
                                    mark={marks[markKey(demo.demoName, frag)]}
                                    saved={isSaved(demo, frag)}
                                    specPlayer={specPlayer}
                                    showDemo={groupBy !== "demo"}
                                    readOnly={readOnly}
                                    onToggleOpen={toggleOpen}
                                    onFocus={setFocused}
                                    onToggleMark={onToggleMark}
                                    onToast={onToast}
                                  />
                                ))}
                              </AnimatePresence>
                            </ul>
                          )}
                        </motion.div>
                      )}
                    </AnimatePresence>
                  </motion.section>
                );
              })}
            </AnimatePresence>
          </div>
          <p className="shortcuts muted small">
            <kbd>J</kbd>/<kbd>K</kbd> move · <kbd>C</kbd> copy tick · <kbd>Enter</kbd> details{!readOnly && <> · <kbd>S</kbd> save</>}{!readOnly && onToggleMark && <> · <kbd>X</kbd> mark recorded</>} · <kbd>/</kbd> search
          </p>
        </>
      ) : (
        <motion.pre className="text-output" initial={{ opacity: 0 }} animate={{ opacity: 1 }}>
          {text}
        </motion.pre>
      )}
    </div>
  );
}

function DemoInsight({
  demo,
  statsOpen,
  round,
  onRound,
  onPickPlayer,
}: {
  demo: DemoResult;
  statsOpen: boolean;
  round: number | null;
  onRound: (r: number | null) => void;
  onPickPlayer?: (steamId: string, name: string) => void;
}) {
  const match = demo.match!;
  const rounds = useMemo(() => roundSummaries(match), [match]);
  const perRound = useMemo(() => {
    const m = new Map<number, number>();
    for (const f of demo.frags) m.set(f.round, (m.get(f.round) ?? 0) + 1);
    return m;
  }, [demo.frags]);
  const picked = useMemo(() => new Set(demo.frags.map((f) => f.steamId)), [demo.frags]);

  return (
    <div className="insight">
      <Timeline rounds={rounds} teams={match.teams} counts={perRound} selected={round} onSelect={onRound} />
      {round != null && (
        <div className="round-bar">
          <span>
            Round {round}
            {(() => {
              const r = rounds.find((x) => x.number === round);
              return r ? ` · ${r.winner === "A" ? match.teams.a : r.winner === "B" ? match.teams.b : "nobody"} won · ${r.scoreA}:${r.scoreB}` : "";
            })()}
          </span>
          <button className="btn btn-ghost small" onClick={() => onRound(null)}>
            All rounds
          </button>
        </div>
      )}
      <AnimatePresence initial={false}>
        {statsOpen && (
          <motion.div initial={{ height: 0, opacity: 0 }} animate={{ height: "auto", opacity: 1 }} exit={{ height: 0, opacity: 0 }} style={{ overflow: "hidden" }}>
            <Scoreboard match={match} highlight={picked} onPick={(id, name) => onPickPlayer?.(id, name)} />
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

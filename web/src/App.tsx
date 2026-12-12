import { ArrowDownToLine, Library, Lock, RefreshCw, Share2, Trash2, X } from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { DemoList } from "./components/DemoList.tsx";
import { DropZone } from "./components/DropZone.tsx";
import { PlayerFilter, type KnownPlayer } from "./components/PlayerFilter.tsx";
import { LibraryDialog } from "./components/LibraryDialog.tsx";
import { ProPlayerDialog } from "./components/ProPlayerDialog.tsx";
import { Results, type DemoResult, type ExportKind } from "./components/Results.tsx";
import { RulesDialog } from "./components/RulesDialog.tsx";
import { SettingsMenu } from "./components/SettingsMenu.tsx";
import { findHighlights, formatHighlightsText, type DemoHighlights, type Frag } from "./engine/highlights.ts";
import { ARCHIVE_FILE, expandArchives } from "./lib/archives.ts";
import { desktop, type DemoFolder, type DesktopDemoRef, type DesktopInfo, type DesktopPrefs, type SteamAccount, type UpdateState } from "./lib/desktop.ts";
import { toCsv, toJson } from "./lib/exporting.ts";
import { copyText, downloadBlob, downloadText, filesFromDrop } from "./lib/files.ts";
import { lineWithMark, markKey, useMarks } from "./lib/marks.ts";
import { loadProPlayers, type ProPlayer } from "./lib/proPlayers.ts";
import { useDemoNames } from "./lib/demoNames.ts";
import { useSettings } from "./lib/settings.ts";
import { makeShareLink, readShareLink } from "./lib/share.ts";
import { useAnalysis } from "./lib/useAnalysis.ts";

const REPO_URL = "https://github.com/Arad119/Fragfinder-GUI";

function Logo() {
  return <img className="brand-logo" src="./logo.png" width="28" height="28" alt="" aria-hidden />;
}

function GithubMark() {
  return (
    <svg width="18" height="18" viewBox="0 0 16 16" fill="currentColor" aria-hidden>
      <path d="M8 0C3.58 0 0 3.58 0 8c0 3.54 2.29 6.53 5.47 7.59.4.07.55-.17.55-.38 0-.19-.01-.82-.01-1.49-2.01.37-2.53-.49-2.69-.94-.09-.23-.48-.94-.82-1.13-.28-.15-.68-.52-.01-.53.63-.01 1.08.58 1.23.82.72 1.21 1.87.87 2.33.66.07-.52.28-.87.51-1.07-1.78-.2-3.64-.89-3.64-3.95 0-.87.31-1.59.82-2.15-.08-.2-.36-1.02.08-2.12 0 0 .67-.21 2.2.82.64-.18 1.32-.27 2-.27.68 0 1.36.09 2 .27 1.53-1.04 2.2-.82 2.2-.82.44 1.1.16 1.92.08 2.12.51.56.82 1.27.82 2.15 0 3.07-1.87 3.75-3.65 3.95.29.25.54.73.54 1.48 0 1.07-.01 1.93-.01 2.2 0 .21.15.46.55.38A8.013 8.013 0 0016 8c0-4.42-3.58-8-8-8z" />
    </svg>
  );
}

const releaseUrl = (version: string) => `${REPO_URL}/releases/tag/v${version}`;

/** A quiet bar under the top bar. Every step is the user's choice, and closing it is always fine. */
function UpdateBanner({ update, onDownload, onInstall, onSkip, onDismiss }: { update: UpdateState; onDownload: () => void; onInstall: () => void; onSkip: () => void; onDismiss: () => void }) {
  if (update.status !== "available" && update.status !== "downloading" && update.status !== "ready") return null;
  return (
    <motion.div className="update-banner" role="status" initial={{ opacity: 0, y: -8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -8 }}>
      <RefreshCw size={15} className={update.status === "downloading" ? "spin" : ""} />
      {update.status === "available" && (
        <>
          <span>
            Fragfinder <strong>{update.version}</strong> is available.{" "}
            {update.error ? <span className="update-error">The download failed, try again.</span> : (
              <a href={releaseUrl(update.version)} onClick={(e) => (e.preventDefault(), desktop?.openExternal(releaseUrl(update.version)))}>
                What's new
              </a>
            )}
          </span>
          <button className="btn btn-ghost small" onClick={onSkip}>
            Skip this version
          </button>
          <button className="btn btn-primary small" onClick={onDownload}>
            Update
          </button>
        </>
      )}
      {update.status === "downloading" && (
        <span>
          Downloading Fragfinder <strong>{update.version}</strong>… {Math.round(update.percent)}%
          <span className="update-progress" style={{ ["--p" as string]: `${update.percent}%` }} />
        </span>
      )}
      {update.status === "ready" && (
        <>
          <span>
            Fragfinder <strong>{update.version}</strong> is ready. Restart now, or it installs when you close Fragfinder.
          </span>
          <button className="btn btn-primary small" onClick={onInstall}>
            Restart now
          </button>
        </>
      )}
      <button className="icon-btn small" onClick={onDismiss} aria-label="Not now" title="Not now">
        <X size={14} />
      </button>
    </motion.div>
  );
}

function useToast() {
  const [toast, setToast] = useState<{ id: number; message: string } | null>(null);
  const timer = useRef<number | undefined>(undefined);
  const show = useCallback((message: string) => {
    window.clearTimeout(timer.current);
    setToast({ id: Date.now(), message });
    timer.current = window.setTimeout(() => setToast(null), 2200);
  }, []);
  return [toast, show] as const;
}

export default function App() {
  const [settings, updateSettings] = useSettings();
  const { demos, addFiles, addPaths, addFromLibrary, remove, retry, clear, summary } = useAnalysis(settings.concurrency, settings.engine, settings.rememberDemos);
  const { marks, toggle: toggleMark } = useMarks();
  const [proOpen, setProOpen] = useState(false);
  const [rulesOpen, setRulesOpen] = useState(false);
  const [libraryOpen, setLibraryOpen] = useState(false);
  const [shared, setShared] = useState<DemoHighlights[] | null>(null);
  const [pros, setPros] = useState<Map<string, ProPlayer>>(new Map());
  const [account, setAccount] = useState<SteamAccount | null>(null);
  const [prefs, setPrefs] = useState<DesktopPrefs | null>(null);
  const togglePlayer = useCallback(
    (steamId: string, name: string) => {
      const on = settings.players.includes(steamId);
      updateSettings({
        players: on ? settings.players.filter((x) => x !== steamId) : [...settings.players, steamId],
        playerNames: { ...settings.playerNames, [steamId]: name },
      });
    },
    [settings.players, settings.playerNames, updateSettings],
  );
  const [desktopInfo, setDesktopInfo] = useState<DesktopInfo | null>(null);
  const [update, setUpdate] = useState<UpdateState>({ status: "idle" });
  // The banner a user closed stays closed until the update moves on to its next step.
  const [dismissedUpdate, setDismissedUpdate] = useState<string | null>(null);
  const [folders, setFolders] = useState<DemoFolder[]>([]);
  const [pageDrag, setPageDrag] = useState(false);
  const [toast, showToast] = useToast();
  const closePro = useCallback(() => setProOpen(false), []);
  const [engines, setEngines] = useState<{ csda?: string; demoparser?: string } | null>(null);

  useEffect(() => {
    loadProPlayers().then((list) => setPros(new Map(list.map((p) => [p.steamId, p]))), () => {});
    if (desktop) {
      desktop.info().then(setDesktopInfo, () => {});
      desktop.findDemoFolders().then(setFolders, () => {});
      desktop.steamAccounts().then((a) => setAccount(a[0] ?? null), () => {});
      desktop.getPrefs().then(setPrefs, () => {});
      return desktop.onUpdate(setUpdate);
    }
    // Someone shared highlights: show them (read-only) until closed.
    readShareLink().then(setShared, () => {});
    fetch("engines/manifest.json")
      .then((r) => (r.ok ? r.json() : null))
      .then(setEngines)
      .catch(() => {});
  }, []);

  // Look for a new version shortly after start and every 6 hours, unless the user turned it off.
  useEffect(() => {
    if (!desktop || !settings.updateNotices) return;
    const first = window.setTimeout(() => desktop?.checkForUpdates(), 4000);
    const every = window.setInterval(() => desktop?.checkForUpdates(), 6 * 60 * 60 * 1000);
    return () => {
      window.clearTimeout(first);
      window.clearInterval(every);
    };
  }, [settings.updateNotices]);

  const updateKey = "version" in update ? `${update.status}:${update.version}` : update.status;
  const showUpdateBanner =
    dismissedUpdate !== updateKey &&
    (update.status === "downloading" || update.status === "ready" || (update.status === "available" && settings.updateNotices && update.version !== settings.skippedVersion));

  const report = useCallback(
    ({ added, skipped, duplicates }: { added: number; skipped: number; duplicates: number }, total: number) => {
      if (added === 0 && total > 0) {
        showToast(duplicates ? "Those demos are already added" : "No demos found there");
      } else if (added === 0) {
        showToast("No demos found there");
      } else if (skipped > 0) {
        showToast(`Added ${added} demo${added === 1 ? "" : "s"} · skipped ${skipped} other file${skipped === 1 ? "" : "s"}`);
      }
    },
    [showToast],
  );

  const onRefs = useCallback(
    (refs: DesktopDemoRef[] | null) => {
      if (refs) report(addPaths(refs), refs.length);
    },
    [addPaths, report],
  );
  const onFiles = useCallback(
    (files: File[]) => {
      if (desktop) {
        // The app lists dropped folders and unpacks archives itself.
        const paths = files.map((f) => desktop!.pathForFile(f)).filter(Boolean);
        if (paths.some((p) => ARCHIVE_FILE.test(p))) showToast("Unpacking…");
        void desktop.refsForPaths(paths).then(onRefs, (e) => showToast(e instanceof Error ? e.message.replace(/^Error invoking remote method '[^']+': (Error: )?/, "") : String(e)));
        return;
      }
      if (!files.some((f) => ARCHIVE_FILE.test(f.name))) {
        report(addFiles(files), files.length);
        return;
      }
      showToast("Unpacking…");
      void expandArchives(files, (name, message) => showToast(`Couldn't unpack ${name}: ${message}`)).then((expanded) => report(addFiles(expanded), expanded.length));
    },
    [addFiles, onRefs, report, showToast],
  );

  // Desktop app: native pickers.
  const pickers = desktop
    ? {
        onPickFolder: () => void desktop!.pickFolder().then(onRefs, (e) => showToast(String(e))),
        onPickFiles: () => void desktop!.pickFiles().then(onRefs, (e) => showToast(String(e))),
        onOpenFolder: (f: DemoFolder) => void desktop!.listFolder(f.path, f.recursive).then(onRefs, (e) => showToast(String(e))),
      }
    : {};

  // Files can be dropped anywhere on the page, not only on the drop zone.
  useEffect(() => {
    let depth = 0;
    const hasFiles = (e: DragEvent) => Boolean(e.dataTransfer?.types.includes("Files"));
    const onEnter = (e: DragEvent) => {
      if (!hasFiles(e)) return;
      depth++;
      setPageDrag(true);
    };
    const onLeave = (e: DragEvent) => {
      if (!hasFiles(e)) return;
      depth = Math.max(0, depth - 1);
      if (depth === 0) setPageDrag(false);
    };
    const onOver = (e: DragEvent) => e.preventDefault();
    const onDrop = (e: DragEvent) => {
      depth = 0;
      setPageDrag(false);
      if (e.defaultPrevented || !e.dataTransfer) return; // the drop zone handled it
      e.preventDefault();
      void filesFromDrop(e.dataTransfer).then(onFiles);
    };
    window.addEventListener("dragenter", onEnter);
    window.addEventListener("dragleave", onLeave);
    window.addEventListener("dragover", onOver);
    window.addEventListener("drop", onDrop);
    return () => {
      window.removeEventListener("dragenter", onEnter);
      window.removeEventListener("dragleave", onLeave);
      window.removeEventListener("dragover", onOver);
      window.removeEventListener("drop", onDrop);
    };
  }, [onFiles]);

  // Website: closing or reloading the tab throws the analyses away, so ask first while demos are being analyzed.
  useEffect(() => {
    if (desktop || summary.active === 0) return;
    const onBeforeUnload = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener("beforeunload", onBeforeUnload);
    return () => window.removeEventListener("beforeunload", onBeforeUnload);
  }, [summary.active]);

  const finished = useMemo(() => demos.filter((d) => d.status === "done" && d.match), [demos]);

  // Highlights for everyone, used for the "in your demos" player counts.
  const allHighlights = useMemo<DemoResult[]>(
    () => finished.map((d) => ({ id: d.id, match: d.match, path: d.path, libKey: d.cacheKey, date: d.lastModified, ...findHighlights(d.match!, d.name, [], settings.rules) })),
    [finished, settings.rules],
  );

  const demoNames = useDemoNames();
  const unnamedResults = useMemo<DemoResult[]>(
    () =>
      settings.players.length
        ? finished.map((d) => ({ id: d.id, match: d.match, path: d.path, libKey: d.cacheKey, date: d.lastModified, ...findHighlights(d.match!, d.name, settings.players, settings.rules) }))
        : allHighlights,
    [finished, allHighlights, settings.players, settings.rules],
  );
  // The user's own demo names, applied without finding the highlights again.
  const results = useMemo(() => unnamedResults.map((r) => (r.libKey && demoNames[r.libKey] ? { ...r, label: demoNames[r.libKey] } : r)), [unnamedResults, demoNames]);
  const shownResults: DemoResult[] = useMemo(() => (shared ? shared.map((d, i) => ({ ...d, id: `shared-${i}` })) : results), [shared, results]);
  const markOf = useCallback((d: DemoHighlights, f: Frag) => (shared ? undefined : marks[markKey(d.demoName, f)]), [marks, shared]);
  const text = useMemo(() => formatHighlightsText(shownResults, (d, f) => lineWithMark(f.line, markOf(d, f))), [shownResults, markOf]);

  const knownPlayers = useMemo<KnownPlayer[]>(() => {
    const map = new Map<string, KnownPlayer>();
    for (const d of finished) {
      const m = d.match!;
      for (const p of m.players) {
        if (!p.steamId) continue;
        const team = p.team === "A" ? m.teams.a : p.team === "B" ? m.teams.b : "";
        if (!map.has(p.steamId)) map.set(p.steamId, { steamId: p.steamId, name: p.name, team, highlights: 0 });
      }
    }
    for (const h of allHighlights) for (const f of h.frags) {
      const p = map.get(f.steamId);
      if (p) p.highlights++;
    }
    return [...map.values()];
  }, [finished, allHighlights]);

  const save = useCallback(
    (name: string, data: string | Blob) => {
      if (!desktop) {
        if (typeof data === "string") downloadText(name, data);
        else downloadBlob(name, data);
        return;
      }
      const bridge = desktop;
      void (typeof data === "string" ? Promise.resolve(data) : data.arrayBuffer().then((b) => new Uint8Array(b)))
        .then((payload) => bridge.saveFile(name, payload))
        .then(
          (saved) => saved && showToast(`Saved ${saved.split(/[\\/]/).pop()}`),
          () => showToast("Couldn't save the file"),
        );
    },
    [showToast],
  );

  const onExport = useCallback(
    (kind: ExportKind) => {
      if (kind === "txt") return save("highlights.txt", text);
      if (kind === "csv") return save("highlights.csv", toCsv(shownResults, markOf));
      return save("highlights.json", toJson(shownResults, markOf));
    },
    [save, text, shownResults, markOf],
  );

  const onShare = useCallback(() => {
    void makeShareLink(shownResults)
      .then((url) => copyText(url).then(() => showToast(url.length > 60000 ? "Copied the share link (it's long: fewer demos make a shorter link)" : "Copied the share link")))
      .catch(() => showToast("Couldn't make the share link"));
  }, [shownResults, showToast]);

  const onOpenInCs2 = useCallback(
    (demo: DemoResult) => {
      if (!desktop || !demo.path) return;
      void desktop.openInCs2(demo.path).then(
        ({ command }) => {
          void copyText(command).catch(() => {});
          showToast(`Starting CS2… If it was already open, paste ${command} in the console (copied).`);
        },
        () => showToast("Couldn't start CS2 through Steam"),
      );
    },
    [showToast],
  );

  // Watched folder: new demos come in by themselves; tell the user what was found.
  const watched = useRef(new Set<string>());
  useEffect(() => {
    if (!desktop) return;
    return desktop.onWatchedDemo((ref) => {
      watched.current.add(ref.path.toLowerCase());
      addPaths([ref]);
    });
  }, [addPaths]);
  useEffect(() => {
    if (!desktop || watched.current.size === 0) return;
    for (const d of finished) {
      if (!d.path || !watched.current.delete(d.path.toLowerCase())) continue;
      const h = results.find((r) => r.id === d.id);
      const n = h?.frags.length ?? 0;
      const map = (d.match!.map.replace(/^de_/, "") || "latest").replace(/^./, (ch) => ch.toUpperCase());
      if (prefs?.notify) desktop.notify(`${n || "No"} highlight${n === 1 ? "" : "s"} in your ${map} match`, n ? h!.frags.slice(0, 3).map((f) => `${f.player}: ${f.label}`).join(" · ") : d.name);
      showToast(`New demo analyzed: ${d.name}`);
    }
  }, [finished, results, prefs?.notify, showToast]);

  const changePrefs = useCallback((patch: Partial<DesktopPrefs>) => {
    void desktop?.setPrefs(patch).then(setPrefs);
  }, []);
  const pickWatchFolder = useCallback(() => {
    void desktop?.pickWatchFolder().then((folder) => folder && changePrefs({ watchFolder: folder, watch: true }));
  }, [changePrefs]);

  const inList = useMemo(() => new Set(demos.map((d) => d.cacheKey)), [demos]);
  const nameOf = (id: string) => knownPlayers.find((p) => p.steamId === id)?.name ?? settings.playerNames[id] ?? pros.get(id)?.name ?? id;
  const activeLabel = settings.players.length === 0 ? null : settings.players.length === 1 ? nameOf(settings.players[0]) : `${settings.players.slice(0, 3).map(nameOf).join(", ")}${settings.players.length > 3 ? ` +${settings.players.length - 3}` : ""}`;
  const hasDemos = demos.length > 0;

  return (
    <div className="app">
      <div className="glow" aria-hidden />
      <header className="topbar">
        {/* Not a link: reloading the page would throw away every analyzed demo. */}
        <button className="brand" onClick={() => window.scrollTo({ top: 0, behavior: "smooth" })} aria-label="Fragfinder, scroll to top">
          <Logo />
          <span>Fragfinder</span>
        </button>
        <div className="topbar-actions">
          <SettingsMenu
            settings={settings}
            onChange={updateSettings}
            engines={engines}
            desktopInfo={desktopInfo}
            update={update}
            onCheckUpdates={() => desktop?.checkForUpdates(true)}
            onDownloadUpdate={() => desktop?.downloadUpdate()}
            onInstallUpdate={() => desktop?.installUpdate()}
            onOpenRules={() => setRulesOpen(true)}
            prefs={prefs}
            onPrefs={changePrefs}
            onPickWatchFolder={pickWatchFolder}
            onCacheCleared={(list, library) => {
              if (list) setPros(new Map(list.map((p) => [p.steamId, p])));
              showToast(list ? `Cache cleared${library ? ", remembered demos forgotten" : ""}` : "Cache cleared, but the pro player list could not be downloaded");
            }}
          />
          <button className="icon-btn" onClick={() => setLibraryOpen(true)} aria-label="Library" title="Library: remembered demos, best moments and saved highlights">
            <Library size={18} />
          </button>
          <a className="icon-btn" href={REPO_URL} target="_blank" rel="noreferrer" aria-label="GitHub" title="Fragfinder on GitHub">
            <GithubMark />
          </a>
        </div>
      </header>

      <AnimatePresence>
        {showUpdateBanner && (
          <UpdateBanner
            update={update}
            onDownload={() => desktop?.downloadUpdate()}
            onInstall={() => desktop?.installUpdate()}
            onSkip={() => "version" in update && updateSettings({ skippedVersion: update.version })}
            onDismiss={() => setDismissedUpdate(updateKey)}
          />
        )}
      </AnimatePresence>

      <main className="main">
        <AnimatePresence initial={false}>
          {!hasDemos && !shared && (
            <motion.section className="hero" initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, height: 0, marginBottom: 0 }} transition={{ duration: 0.3 }}>
              <h1>
                Every highlight in your demos, <span className="gradient-text">in seconds.</span>
              </h1>
              <p>Drop CS2 or CS:GO demos to find every ace, 4k, 3k and clutch, with the exact tick to jump to.</p>
              <div className="privacy">
                <Lock size={14} /> {desktop ? "Runs on your computer. Your demos never leave it." : "Runs entirely in your browser. Your demos are never uploaded."}
              </div>
            </motion.section>
          )}
        </AnimatePresence>

        <div className={`workspace${hasDemos || shared ? " has-demos" : ""}`}>
          <motion.aside layout className="sidebar" transition={{ type: "spring", stiffness: 300, damping: 34 }}>
            <section className="card">
              <div className="card-head">
                <h3>
                  <span className="step">1</span> Demos
                </h3>
                {hasDemos && (
                  <div className="card-head-actions">
                    <span className="muted small">
                      {summary.done}/{summary.total}
                    </span>
                    <button className="icon-btn small" onClick={clear} title="Remove all demos" aria-label="Remove all demos">
                      <Trash2 size={14} />
                    </button>
                  </div>
                )}
              </div>
              {hasDemos && summary.active > 0 && (
                <div className="overall">
                  <div className="progress big">
                    <motion.div className="progress-bar" animate={{ width: `${Math.max(2, summary.fraction * 100)}%` }} transition={{ ease: "easeOut" }} />
                  </div>
                  <span className="muted small">Analyzing {summary.active} demo{summary.active === 1 ? "" : "s"}…</span>
                </div>
              )}
              {hasDemos && <DemoList demos={demos} onRemove={remove} onRetry={(id, useGo) => retry(id, useGo ? "go" : undefined)} />}
              <DropZone onFiles={onFiles} compact={hasDemos} folders={folders} {...pickers} />
            </section>

            <section className="card">
              <div className="card-head">
                <h3>
                  <span className="step">2</span> Player <span className="optional">optional</span>
                </h3>
              </div>
              <PlayerFilter
                selected={settings.players}
                names={settings.playerNames}
                onChange={(players, playerNames) => updateSettings({ players, playerNames })}
                favorites={settings.favorites}
                onFavoritesChange={(favorites) => updateSettings({ favorites })}
                stacks={settings.stacks}
                onStacksChange={(stacks) => updateSettings({ stacks })}
                account={account}
                pros={pros}
                onBrowsePros={() => setProOpen(true)}
                players={knownPlayers}
              />
            </section>
          </motion.aside>

          <section className="content">
            <AnimatePresence mode="wait" initial={false}>
              {shared ? (
                <motion.div key="shared" initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }}>
                  <div className="shared-banner">
                    <Share2 size={15} />
                    <span>Highlights someone shared with you. Add your own demos to find yours.</span>
                    <button
                      className="btn btn-ghost small"
                      onClick={() => {
                        setShared(null);
                        history.replaceState(null, "", location.pathname + location.search);
                      }}
                    >
                      <X size={13} /> Close
                    </button>
                  </div>
                  <Results
                    demos={shownResults}
                    text={text}
                    pending={0}
                    playerLabel={null}
                    sortBy={settings.sortBy}
                    groupBy={settings.groupBy}
                    onSortGroup={updateSettings}
                    specPlayer={settings.specPlayer}
                    marks={{}}
                    onToast={showToast}
                    onExport={onExport}
                    readOnly
                  />
                </motion.div>
              ) : finished.length > 0 ? (
                <motion.div key="results" initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }}>
                  <Results
                    demos={results}
                    text={text}
                    pending={summary.active}
                    playerLabel={activeLabel}
                    sortBy={settings.sortBy}
                    groupBy={settings.groupBy}
                    onSortGroup={updateSettings}
                    specPlayer={settings.specPlayer}
                    marks={marks}
                    onToggleMark={toggleMark}
                    onToast={showToast}
                    onExport={onExport}
                    onShare={onShare}
                    onOpenRules={() => setRulesOpen(true)}
                    onOpenInCs2={desktop ? onOpenInCs2 : undefined}
                    onPickPlayer={togglePlayer}
                  />
                </motion.div>
              ) : hasDemos ? (
                <motion.div key="working" className="placeholder" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}>
                  {summary.active > 0 ? (
                    <>
                      <div className="pulse-rings" aria-hidden>
                        <span />
                        <span />
                        <span />
                      </div>
                      <h3>Analyzing your demos</h3>
                      <p className="muted">Highlights show up here as soon as the first demo is done.</p>
                    </>
                  ) : (
                    <>
                      <h3>No demos could be analyzed</h3>
                      <p className="muted">{desktop ? "Check the errors on the left. Hover an error to read all of it." : "Check the errors on the left. Retrying with cs-demo-analyzer can help with CS2 demos."}</p>
                    </>
                  )}
                </motion.div>
              ) : (
                <motion.div key="empty" className="placeholder how" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}>
                  <ol className="how-list">
                    <li>
                      <span className="how-num">1</span>
                      <div>
                        <strong>Add your demos</strong>
                        <p>{desktop ? "Pick your demos folder or drop .dem files anywhere in the window." : "Pick your demos folder or drop .dem files anywhere on the page."}</p>
                      </div>
                    </li>
                    <li>
                      <span className="how-num">2</span>
                      <div>
                        <strong>Pick a player, or don't</strong>
                        <p>Filter by Steam ID, a pro player, or anyone found in your demos. It updates instantly.</p>
                      </div>
                    </li>
                    <li>
                      <span className="how-num">3</span>
                      <div>
                        <strong>Jump straight to the moment</strong>
                        <p>Copy the jump command or export highlights.txt.</p>
                      </div>
                    </li>
                  </ol>
                </motion.div>
              )}
            </AnimatePresence>
          </section>
        </div>
      </main>

      <footer className="footer">
        <span>Fragfinder{desktopInfo ? ` ${desktopInfo.version}` : ""} · GPL-3.0</span>
        <span className="muted">
          Parsing by <a href="https://github.com/akiver/cs-demo-analyzer" target="_blank" rel="noreferrer">cs-demo-analyzer</a> and{" "}
          <a href="https://github.com/LaihoE/demoparser" target="_blank" rel="noreferrer">demoparser2</a>
        </span>
      </footer>

      <ProPlayerDialog
        open={proOpen}
        selected={settings.players}
        onClose={closePro}
        onSelect={(p) => {
          if (!settings.players.includes(p.steamId)) togglePlayer(p.steamId, p.name);
          setProOpen(false);
          showToast(`Showing highlights for ${p.name}`);
        }}
      />

      <RulesDialog open={rulesOpen} onClose={() => setRulesOpen(false)} rules={settings.rules} onChange={(rules) => updateSettings({ rules })} />

      <LibraryDialog
        open={libraryOpen}
        onClose={() => setLibraryOpen(false)}
        rules={settings.rules}
        players={settings.players}
        playerLabel={activeLabel}
        specPlayer={settings.specPlayer}
        inList={inList}
        onAdd={(items) => {
          addFromLibrary(items);
          setShared(null);
        }}
        onToast={showToast}
      />

      <AnimatePresence>
        {pageDrag && (
          <motion.div className="page-drop" aria-hidden initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.15 }}>
            <div className="page-drop-inner">
              <ArrowDownToLine size={28} />
              <strong>Drop to add demos</strong>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      <AnimatePresence>
        {toast && (
          <motion.div key={toast.id} className="toast" role="status" initial={{ opacity: 0, y: 12, x: "-50%" }} animate={{ opacity: 1, y: 0, x: "-50%" }} exit={{ opacity: 0, y: 8, x: "-50%" }}>
            {toast.message}
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

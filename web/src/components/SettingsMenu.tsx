import { Eraser, FolderOpen, Monitor, Moon, RefreshCw, Settings2, SlidersHorizontal, Sun } from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import { useEffect, useRef, useState } from "react";
import { cacheInfo, clearCache, formatBytes, type CacheInfo } from "../lib/cache.ts";
import type { DesktopInfo, DesktopPrefs, UpdateState } from "../lib/desktop.ts";
import type { ProPlayer } from "../lib/proPlayers.ts";
import type { Settings, Theme } from "../lib/settings.ts";

interface Props {
  settings: Settings;
  onChange: (patch: Partial<Settings>) => void;
  engines: { csda?: string; demoparser?: string } | null;
  /** Desktop app only. */
  desktopInfo?: DesktopInfo | null;
  update?: UpdateState;
  onCheckUpdates?: () => void;
  onDownloadUpdate?: () => void;
  onInstallUpdate?: () => void;
  onOpenRules: () => void;
  /** Desktop app: watching, tray and start-up. */
  prefs?: DesktopPrefs | null;
  onPrefs?: (patch: Partial<DesktopPrefs>) => void;
  onPickWatchFolder?: () => void;
  /** After Clear cache: the fresh pro list (null if it could not be downloaded), and whether the library was cleared. */
  onCacheCleared: (pros: ProPlayer[] | null, library: boolean) => void;
}

function updateText(update: UpdateState | undefined): string {
  switch (update?.status) {
    case "checking":
      return "Checking for updates…";
    case "available":
      return update.error ? `Download of ${update.version} failed` : `Version ${update.version} is available`;
    case "downloading":
      return `Downloading ${update.version}… ${Math.round(update.percent)}%`;
    case "ready":
      return `Version ${update.version} is ready`;
    case "error":
      return "Couldn't check for updates";
    default:
      return update?.checked ? "No update found: you have the latest version" : "";
  }
}

const THEMES: { id: Theme; icon: typeof Sun; label: string }[] = [
  { id: "light", icon: Sun, label: "Light" },
  { id: "system", icon: Monitor, label: "System" },
  { id: "dark", icon: Moon, label: "Dark" },
];

export function SettingsMenu({ settings, onChange, engines, desktopInfo, update, onCheckUpdates, onDownloadUpdate, onInstallUpdate, onOpenRules, prefs, onPrefs, onPickWatchFolder, onCacheCleared }: Props) {
  const [open, setOpen] = useState(false);
  const [cache, setCache] = useState<CacheInfo | null>(null);
  const [confirmClear, setConfirmClear] = useState(false);
  const [alsoLibrary, setAlsoLibrary] = useState(false);
  const [clearing, setClearing] = useState(false);

  // Fresh numbers each time the menu opens; the confirmation starts closed.
  useEffect(() => {
    if (!open) return;
    setConfirmClear(false);
    setAlsoLibrary(false);
    void cacheInfo().then(setCache);
  }, [open]);

  const runClear = async () => {
    setClearing(true);
    try {
      const pros = await clearCache({ library: alsoLibrary });
      onCacheCleared(pros, alsoLibrary);
      setConfirmClear(false);
      setCache(await cacheInfo());
    } finally {
      setClearing(false);
    }
  };
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => !ref.current?.contains(e.target as Node) && setOpen(false);
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    document.addEventListener("mousedown", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  const cores = navigator.hardwareConcurrency || 4;

  return (
    <div className="settings" ref={ref}>
      <button className={`icon-btn${open ? " is-active" : ""}`} onClick={() => setOpen((o) => !o)} aria-label="Settings" aria-expanded={open}>
        <Settings2 size={18} />
      </button>
      <AnimatePresence>
        {open && (
          <motion.div
            className="popover"
            initial={{ opacity: 0, y: -6, scale: 0.97 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: -4, scale: 0.98 }}
            transition={{ duration: 0.14 }}
          >
            <div className="popover-section">
              <div className="section-label">Theme</div>
              <div className="segmented full">
                {THEMES.map(({ id, icon: Icon, label }) => (
                  <button key={id} className={settings.theme === id ? "is-active" : ""} onClick={() => onChange({ theme: id })}>
                    <Icon size={14} /> {label}
                  </button>
                ))}
              </div>
            </div>

            <div className="popover-section">
              <div className="section-label">Highlights</div>
              <button
                className="btn btn-soft full"
                onClick={() => {
                  setOpen(false);
                  onOpenRules();
                }}
              >
                <SlidersHorizontal size={14} /> Highlight rules…
              </button>
              <label className="check">
                <input type="checkbox" checked={settings.specPlayer} onChange={(e) => onChange({ specPlayer: e.target.checked })} />
                <span>
                  Watch from the player's view
                  <small>Copied commands add spec_player &quot;name&quot;.</small>
                </span>
              </label>
            </div>

            <div className="popover-section">
              <div className="section-label">Library</div>
              <label className="check">
                <input type="checkbox" checked={settings.rememberDemos} onChange={(e) => onChange({ rememberDemos: e.target.checked })} />
                <span>
                  Remember analyzed demos
                  <small>They open instantly next time and count towards your best moments. Kept on this {desktopInfo ? "computer" : "browser"} only.</small>
                </span>
              </label>
            </div>

            {desktopInfo && prefs && onPrefs && (
              <div className="popover-section">
                <div className="section-label">Watch for new demos</div>
                <label className="check">
                  <input type="checkbox" checked={prefs.watch} onChange={(e) => (e.target.checked && !prefs.watchFolder ? onPickWatchFolder?.() : onPrefs({ watch: e.target.checked }))} />
                  <span>
                    Analyze new demos automatically
                    <small>{prefs.watchFolder ? prefs.watchFolder : "Choose the folder CS2 saves demos to."}</small>
                  </span>
                </label>
                {prefs.watch && (
                  <>
                    <button className="btn btn-ghost small" onClick={onPickWatchFolder}>
                      <FolderOpen size={13} /> Change folder
                    </button>
                    <label className="check">
                      <input type="checkbox" checked={prefs.notify} onChange={(e) => onPrefs({ notify: e.target.checked })} />
                      <span>
                        Show a notification
                        <small>Like “3 highlights in your Ancient match”.</small>
                      </span>
                    </label>
                  </>
                )}
                <label className="check">
                  <input type="checkbox" checked={prefs.tray} onChange={(e) => onPrefs({ tray: e.target.checked, ...(e.target.checked ? {} : { startWithComputer: false }) })} />
                  <span>
                    Keep running in the tray
                    <small>Closing the window keeps Fragfinder watching. Quit from the tray icon.</small>
                  </span>
                </label>
                {prefs.tray && desktopInfo.platform !== "linux" && (
                  <label className="check">
                    <input type="checkbox" checked={prefs.startWithComputer} onChange={(e) => onPrefs({ startWithComputer: e.target.checked })} />
                    <span>
                      Start with {desktopInfo.platform === "darwin" ? "macOS" : "Windows"}
                      <small>In the tray, without opening a window.</small>
                    </span>
                  </label>
                )}
              </div>
            )}

            {!desktopInfo && (
            <div className="popover-section">
              <div className="section-label">CS2 engine</div>
              <label className="radio">
                <input type="radio" name="engine" checked={settings.engine === "auto"} onChange={() => onChange({ engine: "auto" })} />
                <span>
                  <strong>Fast</strong> (recommended)
                  <small>demoparser2, about 6× faster. Falls back to cs-demo-analyzer automatically if it fails.</small>
                </span>
              </label>
              <label className="radio">
                <input type="radio" name="engine" checked={settings.engine === "go"} onChange={() => onChange({ engine: "go" })} />
                <span>
                  <strong>Compatibility</strong>
                  <small>Always use cs-demo-analyzer. Slower. CS:GO demos always use it.</small>
                </span>
              </label>
            </div>
            )}

            <div className="popover-section">
              <div className="section-label">
                Demos in parallel <span className="value">{settings.concurrency}</span>
              </div>
              <input
                type="range"
                min={1}
                max={Math.max(2, Math.min(8, cores))}
                value={settings.concurrency}
                onChange={(e) => onChange({ concurrency: Number(e.target.value) })}
              />
              <small className="muted">
                {desktopInfo ? "Each one uses one CPU core and up to about 1 GB of memory." : "Each one can use 300–800 MB of memory. Lower this if your browser tab crashes."}
              </small>
            </div>

            <div className="popover-section">
              <div className="section-label">
                Cache {cache?.usage != null && <span className="value">{formatBytes(cache.usage)}</span>}
              </div>
              {!confirmClear ? (
                <>
                  <small className="muted">
                    Pro player list and photos{desktopInfo ? ", downloaded files" : ""}, remembered demos. Clear it if players or photos look out of date.
                  </small>
                  <button className="btn btn-ghost small" onClick={() => setConfirmClear(true)}>
                    <Eraser size={13} /> Clear cache…
                  </button>
                </>
              ) : (
                <div className="clear-confirm">
                  <small>
                    Downloads the pro player list and photos again{desktopInfo ? " and empties the app's download cache" : ""}. Your settings, saved highlights, demo names and favourites are kept.
                  </small>
                  {cache != null && cache.demos > 0 && (
                    <label className="check">
                      <input type="checkbox" checked={alsoLibrary} onChange={(e) => setAlsoLibrary(e.target.checked)} />
                      <span>
                        Also forget remembered demos ({cache.demos})
                        <small>They are analyzed again next time you open them. Saved highlights stay.</small>
                      </span>
                    </label>
                  )}
                  <div className="clear-actions">
                    <button className="btn btn-ghost small" onClick={() => setConfirmClear(false)} disabled={clearing}>
                      Cancel
                    </button>
                    <button className="btn btn-primary small" onClick={() => void runClear()} disabled={clearing}>
                      {clearing ? <RefreshCw size={13} className="spin" /> : <Eraser size={13} />} Clear cache
                    </button>
                  </div>
                </div>
              )}
            </div>

            {desktopInfo && (
              <div className="popover-section">
                <div className="section-label">Updates</div>
                <label className="check">
                  <input type="checkbox" checked={settings.updateNotices} onChange={(e) => onChange({ updateNotices: e.target.checked, skippedVersion: null })} />
                  <span>
                    Tell me about new versions
                    <small>Fragfinder checks GitHub now and then. Nothing is downloaded until you click Update.</small>
                  </span>
                </label>
                <div className="update-row">
                  <span className={`update-status${update?.status === "ready" || update?.status === "available" ? " is-ready" : ""}`}>
                    {updateText(update) || `Version ${desktopInfo.version}`}
                  </span>
                  {update?.status === "ready" ? (
                    <button className="btn btn-primary small" onClick={onInstallUpdate}>
                      Restart
                    </button>
                  ) : update?.status === "available" ? (
                    <button className="btn btn-primary small" onClick={onDownloadUpdate}>
                      Update
                    </button>
                  ) : (
                    <button className="btn btn-ghost small" onClick={onCheckUpdates} disabled={update?.status === "checking" || update?.status === "downloading"}>
                      <RefreshCw size={13} className={update?.status === "checking" ? "spin" : ""} /> Check
                    </button>
                  )}
                </div>
              </div>
            )}

            {desktopInfo ? (
              <div className="popover-foot">
                Fragfinder {desktopInfo.version} · cs-demo-analyzer {desktopInfo.analyzerVersion}
              </div>
            ) : engines && (
              <div className="popover-foot">
                cs-demo-analyzer {engines.csda} · demoparser2 {engines.demoparser?.slice(0, 7)}
              </div>
            )}
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

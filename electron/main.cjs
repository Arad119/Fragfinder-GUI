// Fragfinder desktop: the website's interface (web/) in a window, with demos analyzed by the
// native cs-demo-analyzer instead of WebAssembly (about 4x faster), native file pickers,
// Steam demo folder detection, compressed demos, a folder watcher with tray mode and
// notifications, and optional updates.

const { app, BrowserWindow, Menu, Notification, Tray, dialog, ipcMain, nativeImage, nativeTheme, net, protocol, session, shell } = require("electron");
const fs = require("node:fs/promises");
const path = require("node:path");
const { pathToFileURL } = require("node:url");
const { analyzeDemo, analyzerPath, analyzerVersion } = require("./analyze.cjs");
const { cs2GameFolder, findDemoFolders, listDemos, statFiles, steamAccounts } = require("./demos.cjs");
const { isArchive, pruneUnpacked, unpackArchive } = require("./unpack.cjs");
const { DemoWatcher } = require("./watcher.cjs");

const DEV = process.argv.includes("--dev");
const DEV_URL = process.env.FRAGFINDER_DEV_URL || "http://localhost:5173";
const APP_ORIGIN = "app://fragfinder";
const WEB_ROOT = path.join(__dirname, "..", "web", "dist");
const ANALYZER = analyzerPath(process.resourcesPath, app.isPackaged);
const STATE_FILE = path.join(app.getPath("userData"), "state.json");
const UNPACKED_DIR = path.join(app.getPath("userData"), "unpacked");
// The rounded logo, shipped with the page (web/public/logo.png).
const ICON = path.join(WEB_ROOT, "logo.png");
/** Started at login by the "start with Windows" option: stay in the tray. */
const START_HIDDEN = process.argv.includes("--hidden");

const THEME = {
  dark: { background: "#0a0a0c", symbols: "#ededf0" },
  light: { background: "#fafafa", symbols: "#16161a" },
};
const TITLE_BAR_HEIGHT = 52;

// A real origin (not file://) so module workers, fetch and localStorage behave like on the website.
protocol.registerSchemesAsPrivileged([
  { scheme: "app", privileges: { standard: true, secure: true, supportFetchAPI: true, corsEnabled: true, stream: true, codeCache: true } },
]);

// One window: opening Fragfinder again focuses the running one.
const isFirstInstance = app.requestSingleInstanceLock();
if (!isFirstInstance) app.quit();

/** @type {BrowserWindow | null} */
let win = null;
const jobs = new Map();

// ---------- Small persisted state (window size, last folders) ----------

let state = {};
async function loadState() {
  try {
    state = JSON.parse(await fs.readFile(STATE_FILE, "utf8"));
  } catch {
    state = {};
  }
}
let saveTimer;
function saveState(patch) {
  Object.assign(state, patch);
  clearTimeout(saveTimer);
  saveTimer = setTimeout(() => fs.writeFile(STATE_FILE, JSON.stringify(state)).catch(() => {}), 300);
}

// ---------- Window ----------

const CSP = [
  "default-src 'self'",
  "script-src 'self' 'unsafe-inline'",
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: https:",
  "connect-src 'self' https://cdn.jsdelivr.net",
  "font-src 'self'",
  "worker-src 'self'",
  "object-src 'none'",
  "base-uri 'none'",
  "frame-ancestors 'none'",
].join("; ");

function serveApp() {
  protocol.handle("app", async (request) => {
    const { pathname } = new URL(request.url);
    const file = path.normalize(path.join(WEB_ROOT, decodeURIComponent(pathname === "/" ? "/index.html" : pathname)));
    if (!file.startsWith(WEB_ROOT + path.sep)) return new Response("Not found", { status: 404 });
    try {
      const response = await net.fetch(pathToFileURL(file).toString());
      if (!file.endsWith(".html")) return response;
      return new Response(response.body, { headers: { "content-type": "text/html; charset=utf-8", "content-security-policy": CSP } });
    } catch {
      return new Response("Not found", { status: 404 });
    }
  });
}

function createWindow() {
  const dark = nativeTheme.shouldUseDarkColors;
  const bounds = state.bounds ?? {};
  win = new BrowserWindow({
    width: bounds.width ?? 1280,
    height: bounds.height ?? 860,
    x: bounds.x,
    y: bounds.y,
    minWidth: 420,
    minHeight: 560,
    show: false,
    title: "Fragfinder",
    backgroundColor: THEME[dark ? "dark" : "light"].background,
    icon: ICON,
    titleBarStyle: "hidden",
    ...(process.platform === "darwin"
      ? { trafficLightPosition: { x: 18, y: 18 } }
      : { titleBarOverlay: { color: THEME[dark ? "dark" : "light"].background, symbolColor: THEME[dark ? "dark" : "light"].symbols, height: TITLE_BAR_HEIGHT } }),
    webPreferences: {
      preload: path.join(__dirname, "preload.cjs"),
      sandbox: true,
      contextIsolation: true,
      nodeIntegration: false,
      spellcheck: false,
    },
  });
  if (bounds.maximized) win.maximize();

  win.once("ready-to-show", () => {
    if (!(START_HIDDEN && prefs().tray)) win?.show();
  });
  const rememberBounds = () => {
    if (!win || win.isMinimized()) return;
    saveState({ bounds: { ...(win.isMaximized() ? state.bounds : win.getNormalBounds()), maximized: win.isMaximized() } });
  };
  win.on("resize", rememberBounds);
  win.on("move", rememberBounds);
  // Tray mode: closing the window keeps Fragfinder running to watch for new demos.
  win.on("close", (event) => {
    if (prefs().tray && tray && !quitting) {
      event.preventDefault();
      win?.hide();
    }
  });
  win.on("closed", () => {
    win = null;
  });

  // Links open in the browser; the window itself never navigates away from the app.
  win.webContents.setWindowOpenHandler(({ url }) => {
    if (/^https?:\/\//i.test(url)) void shell.openExternal(url);
    return { action: "deny" };
  });
  win.webContents.on("will-navigate", (event, url) => {
    if (!url.startsWith(DEV ? DEV_URL : APP_ORIGIN)) {
      event.preventDefault();
      if (/^https?:\/\//i.test(url)) void shell.openExternal(url);
    }
  });

  void win.loadURL(DEV ? DEV_URL : `${APP_ORIGIN}/index.html`);
  if (DEV) win.webContents.openDevTools({ mode: "detach" });
}

function setMenu() {
  if (process.platform === "darwin") {
    Menu.setApplicationMenu(Menu.buildFromTemplate([{ role: "appMenu" }, { role: "editMenu" }, { role: "viewMenu" }, { role: "windowMenu" }]));
  } else if (!DEV) {
    // No menu bar on Windows/Linux (it also removes the reload and devtools shortcuts).
    Menu.setApplicationMenu(null);
  }
}

// ---------- IPC ----------

const isDemoPath = (p) => typeof p === "string" && path.isAbsolute(p) && /\.dem$/i.test(p);

/** Replaces compressed demos and archives by the demos inside them, and lets the page read the demos. */
async function expandRefs(refs) {
  const out = [];
  const errors = [];
  for (const ref of refs) {
    if (!isArchive(ref.path)) {
      out.push(ref);
      continue;
    }
    try {
      const demos = await unpackArchive(ref.path, UNPACKED_DIR);
      // Keep the archive's date, so the same archive added again is recognized.
      for (const d of await statFiles(demos)) out.push({ ...d, lastModified: ref.lastModified });
    } catch (err) {
      errors.push(String(err?.message ?? err));
    }
  }
  if (out.length === 0 && errors.length) throw new Error(errors[0]);
  return out;
}

function show() {
  if (!win) createWindow();
  if (win?.isMinimized()) win.restore();
  win?.show();
  win?.focus();
}

function registerIpc() {
  // Settings → Clear cache: downloaded files (player photos, flags) and compiled code. Settings,
  // the library and everything else the page stores are left alone; the page clears its own parts.
  ipcMain.handle("app:clear-cache", async () => {
    await session.defaultSession.clearCache();
    await session.defaultSession.clearCodeCaches({});
  });
  ipcMain.handle("app:info", () => ({ version: app.getVersion(), platform: process.platform, analyzerVersion: analyzerVersion() }));

  ipcMain.handle("demo:analyze", async (_event, jobId, demoPath) => {
    if (!isDemoPath(demoPath)) throw new Error("Not a .dem file");
    const controller = new AbortController();
    jobs.set(jobId, controller);
    try {
      return await analyzeDemo(demoPath, { binary: ANALYZER, signal: controller.signal });
    } finally {
      jobs.delete(jobId);
    }
  });
  ipcMain.on("demo:cancel", (_event, jobId) => jobs.get(jobId)?.abort());

  ipcMain.handle("demo:pick-folder", async () => {
    const result = await dialog.showOpenDialog(win, { title: "Choose a folder with demos", defaultPath: state.lastFolder, properties: ["openDirectory"] });
    if (result.canceled || !result.filePaths[0]) return null;
    saveState({ lastFolder: result.filePaths[0] });
    return expandRefs(await listDemos(result.filePaths[0], true));
  });

  ipcMain.handle("demo:pick-files", async () => {
    const result = await dialog.showOpenDialog(win, {
      title: "Choose demos",
      defaultPath: state.lastFolder,
      properties: ["openFile", "multiSelections"],
      filters: [
        { name: "Counter-Strike demos", extensions: ["dem", "gz", "zst", "zip", "rar"] },
        { name: "All files", extensions: ["*"] },
      ],
    });
    if (result.canceled || result.filePaths.length === 0) return null;
    saveState({ lastFolder: path.dirname(result.filePaths[0]) });
    return expandRefs(await statFiles(result.filePaths));
  });

  // Dropped files and folders.
  ipcMain.handle("demo:refs", async (_event, paths) => {
    if (!Array.isArray(paths)) return [];
    const refs = [];
    for (const p of paths.filter((x) => typeof x === "string" && path.isAbsolute(x))) {
      const stat = await fs.stat(p).catch(() => null);
      if (!stat) continue;
      if (stat.isDirectory()) refs.push(...(await listDemos(p, true)));
      else refs.push(...(await statFiles([p])));
    }
    return expandRefs(refs);
  });

  ipcMain.handle("demo:list-folder", async (_event, folder, recursive) => {
    if (typeof folder !== "string" || !path.isAbsolute(folder)) throw new Error("Not a folder");
    return expandRefs(await listDemos(folder, recursive !== false));
  });

  ipcMain.handle("demo:find-folders", () => findDemoFolders().catch(() => []));

  ipcMain.handle("file:save-text", async (_event, defaultName, text) => {
    const result = await dialog.showSaveDialog(win, {
      title: "Save highlights",
      defaultPath: path.join(state.lastSaveFolder ?? app.getPath("documents"), path.basename(String(defaultName))),
      filters: [{ name: "Text file", extensions: ["txt"] }],
    });
    if (result.canceled || !result.filePath) return null;
    await fs.writeFile(result.filePath, String(text), "utf8");
    saveState({ lastSaveFolder: path.dirname(result.filePath) });
    return result.filePath;
  });

  const SAVE_TYPES = {
    txt: { name: "Text file", extensions: ["txt"] },
    csv: { name: "CSV spreadsheet", extensions: ["csv"] },
    json: { name: "JSON", extensions: ["json"] },
  };
  ipcMain.handle("file:save", async (_event, defaultName, data) => {
    const name = path.basename(String(defaultName));
    const ext = path.extname(name).slice(1).toLowerCase();
    const result = await dialog.showSaveDialog(win, {
      title: "Save",
      defaultPath: path.join(state.lastSaveFolder ?? app.getPath("documents"), name),
      filters: SAVE_TYPES[ext] ? [SAVE_TYPES[ext]] : [],
    });
    if (result.canceled || !result.filePath) return null;
    await fs.writeFile(result.filePath, typeof data === "string" ? data : Buffer.from(data));
    saveState({ lastSaveFolder: path.dirname(result.filePath) });
    return result.filePath;
  });

  ipcMain.handle("steam:accounts", () => steamAccounts().catch(() => []));

  // Starts CS2 through Steam with the demo loaded. Steam only passes the launch options when it
  // starts the game; if CS2 is already running, the page shows the playdemo command to type.
  ipcMain.handle("cs2:open", async (_event, demoPath) => {
    if (!isDemoPath(demoPath)) throw new Error("Not a .dem file");
    const game = await cs2GameFolder();
    let demo = demoPath;
    if (game && path.resolve(demoPath).toLowerCase().startsWith(path.resolve(game).toLowerCase() + path.sep)) {
      demo = path.relative(game, demoPath).replace(/\\/g, "/");
    }
    demo = demo.replace(/\.dem$/i, "");
    await shell.openExternal(`steam://rungame/730/76561202255233023/${encodeURIComponent(`+playdemo "${demo}"`)}`);
    return { command: `playdemo "${demo}"` };
  });

  ipcMain.handle("prefs:get", () => prefs());
  ipcMain.handle("prefs:set", async (_event, patch) => {
    const next = { ...prefs() };
    for (const key of Object.keys(DEFAULT_PREFS)) if (patch && key in patch) next[key] = patch[key];
    saveState({ prefs: next });
    await applyPrefs();
    return prefs();
  });
  ipcMain.handle("watch:pick-folder", async () => {
    const result = await dialog.showOpenDialog(win, { title: "Choose the folder to watch for new demos", defaultPath: prefs().watchFolder ?? state.lastFolder, properties: ["openDirectory"] });
    return result.canceled ? null : (result.filePaths[0] ?? null);
  });
  ipcMain.on("notify", (_event, title, body) => {
    if (!Notification.isSupported()) return;
    const n = new Notification({ title: String(title), body: String(body), icon: ICON, silent: false });
    n.on("click", show);
    n.show();
  });

  ipcMain.on("shell:show-in-folder", (_event, p) => typeof p === "string" && path.isAbsolute(p) && shell.showItemInFolder(p));
  ipcMain.on("shell:open-external", (_event, url) => typeof url === "string" && /^https?:\/\//i.test(url) && void shell.openExternal(url));

  ipcMain.on("window:theme", (_event, theme) => {
    const colors = THEME[theme === "light" ? "light" : "dark"];
    if (!win) return;
    win.setBackgroundColor(colors.background);
    if (process.platform !== "darwin") win.setTitleBarOverlay({ color: colors.background, symbolColor: colors.symbols, height: TITLE_BAR_HEIGHT });
  });

  ipcMain.on("update:check", (_event, manual) => checkForUpdates(manual === true));
  ipcMain.on("update:download", () => downloadUpdate());
  ipcMain.on("update:install", () => installUpdate());
}

// ---------- Watching, tray and start with the computer ----------

const DEFAULT_PREFS = {
  /** Analyze new demos that appear in watchFolder. */
  watch: false,
  watchFolder: null,
  /** Show a notification when a watched demo is analyzed. */
  notify: true,
  /** Keep running in the tray when the window is closed. */
  tray: false,
  /** Start (in the tray) when the computer starts. */
  startWithComputer: false,
};
const prefs = () => ({ ...DEFAULT_PREFS, ...state.prefs });

let tray = null;
let quitting = false;
const watcher = new DemoWatcher(async (ref) => {
  try {
    const [demo] = await expandRefs([ref]);
    if (demo) win?.webContents.send("watch:demo", demo);
  } catch {
    // a broken archive: nothing to analyze
  }
});

function updateTray() {
  const p = prefs();
  if (!p.tray) {
    tray?.destroy();
    tray = null;
    return;
  }
  if (!tray) {
    tray = new Tray(nativeImage.createFromPath(ICON).resize({ width: 16, height: 16 }));
    tray.setToolTip("Fragfinder");
    tray.on("click", show);
  }
  tray.setContextMenu(
    Menu.buildFromTemplate([
      { label: "Open Fragfinder", click: show },
      { label: p.watch && watcher.folder ? `Watching ${path.basename(watcher.folder)}` : "Not watching a folder", enabled: false },
      { type: "separator" },
      {
        label: "Quit",
        click: () => {
          quitting = true;
          app.quit();
        },
      },
    ]),
  );
}

async function applyPrefs() {
  const p = prefs();
  if (p.watch && p.watchFolder) await watcher.start(p.watchFolder);
  else watcher.stop();
  updateTray();
  if (app.isPackaged && process.platform !== "linux") {
    app.setLoginItemSettings({ openAtLogin: p.startWithComputer, args: ["--hidden"] });
  }
}

// ---------- Updates ----------
// Releases are published to GitHub by .github/workflows/release.yml, including automatically
// when cs-demo-analyzer releases a new version (see update-engines.yml).
//
// Updates are never forced: the interface decides when to check (only if the user wants to hear
// about new versions), nothing is downloaded until the user clicks Update, and a downloaded
// update installs when the user restarts or quits, not before.

let autoUpdater = null;
let updateState = { status: "idle" };
// A check the user started keeps showing "Checking…" for a moment, even when GitHub answers at once,
// so "No update found" reads as the answer to their click.
const MIN_CHECK_MS = 2500;
let manualCheckUntil = 0;
let pendingResult = null;
function sendUpdate(next) {
  clearTimeout(pendingResult);
  const wait = manualCheckUntil - Date.now();
  if (wait > 0 && (next.status === "idle" || next.status === "error")) {
    pendingResult = setTimeout(() => sendUpdate(next), wait);
    return;
  }
  updateState = next;
  win?.webContents.send("update:state", updateState);
}

function updater() {
  if (!app.isPackaged) return null;
  if (autoUpdater) return autoUpdater;
  autoUpdater = require("electron-updater").autoUpdater;
  autoUpdater.autoDownload = false;
  autoUpdater.autoInstallOnAppQuit = false;
  autoUpdater.on("checking-for-update", () => sendUpdate({ status: "checking" }));
  autoUpdater.on("update-not-available", () => sendUpdate({ status: "idle", checked: true }));
  autoUpdater.on("update-available", (info) => sendUpdate({ status: "available", version: info.version }));
  autoUpdater.on("download-progress", (p) => sendUpdate({ status: "downloading", version: updateState.version ?? "", percent: p.percent }));
  autoUpdater.on("update-downloaded", (info) => {
    // The user asked for this update, so it may install when they close the app.
    autoUpdater.autoInstallOnAppQuit = true;
    sendUpdate({ status: "ready", version: info.version });
  });
  autoUpdater.on("error", (err) => {
    const message = String(err?.message ?? err);
    // A failed download goes back to "available" so it can be tried again.
    if (updateState.status === "downloading") sendUpdate({ status: "available", version: updateState.version, error: message });
    else if (updateState.status !== "ready") sendUpdate({ status: "error", message });
  });
  return autoUpdater;
}

// FRAGFINDER_FAKE_UPDATE=1 npm run dev walks the interface through an update without a release.
const fakeUpdates = !app.isPackaged && process.env.FRAGFINDER_FAKE_UPDATE === "1";
function fakeUpdate(step) {
  const version = "9.9.9";
  if (step === "check") {
    sendUpdate({ status: "checking" });
    setTimeout(() => sendUpdate({ status: "available", version }), 800);
  } else if (step === "download") {
    let percent = 0;
    const timer = setInterval(() => {
      percent += 20;
      if (percent < 100) return sendUpdate({ status: "downloading", version, percent });
      clearInterval(timer);
      sendUpdate({ status: "ready", version });
    }, 400);
    sendUpdate({ status: "downloading", version, percent: 0 });
  }
}

function checkForUpdates(manual = false) {
  if (["downloading", "ready", "checking"].includes(updateState.status)) return sendUpdate(updateState);
  if (fakeUpdates) return fakeUpdate("check");
  if (manual) {
    sendUpdate({ status: "checking" });
    manualCheckUntil = Date.now() + MIN_CHECK_MS;
  }
  const u = updater();
  if (!u) return sendUpdate({ status: "idle", checked: true });
  u.checkForUpdates().catch(() => {});
}

function downloadUpdate() {
  if (updateState.status !== "available") return;
  if (fakeUpdates) return fakeUpdate("download");
  const u = updater();
  if (!u) return;
  sendUpdate({ status: "downloading", version: updateState.version, percent: 0 });
  u.downloadUpdate().catch(() => {});
}

function installUpdate() {
  if (updateState.status !== "ready") return;
  if (fakeUpdates) return sendUpdate({ status: "idle", checked: true });
  updater()?.quitAndInstall();
}

// ---------- Lifecycle ----------

app.on("second-instance", () => show());

app.whenReady().then(async () => {
  if (!isFirstInstance) return;
  await loadState();
  serveApp();
  registerIpc();
  setMenu();
  createWindow();
  win.webContents.on("did-finish-load", () => win?.webContents.send("update:state", updateState));
  await applyPrefs();
  void pruneUnpacked(UNPACKED_DIR);
});

app.on("activate", () => {
  if (BrowserWindow.getAllWindows().length === 0) createWindow();
});

app.on("window-all-closed", () => {
  if (process.platform !== "darwin" && !(prefs().tray && tray)) app.quit();
});

app.on("before-quit", () => {
  quitting = true;
  watcher.stop();
  for (const controller of jobs.values()) controller.abort();
});

// Exposes window.fragfinderDesktop (typed in web/src/lib/desktop.ts) to the page.
// The page runs sandboxed with no Node access; this is its only way to reach the app.

const { contextBridge, ipcRenderer, webUtils } = require("electron");

contextBridge.exposeInMainWorld("fragfinderDesktop", {
  platform: process.platform,
  info: () => ipcRenderer.invoke("app:info"),
  pathForFile: (file) => {
    try {
      return webUtils.getPathForFile(file);
    } catch {
      return "";
    }
  },
  analyze: (jobId, path) => ipcRenderer.invoke("demo:analyze", jobId, path),
  cancel: (jobId) => ipcRenderer.send("demo:cancel", jobId),
  pickFolder: () => ipcRenderer.invoke("demo:pick-folder"),
  pickFiles: () => ipcRenderer.invoke("demo:pick-files"),
  listFolder: (path, recursive) => ipcRenderer.invoke("demo:list-folder", path, recursive),
  findDemoFolders: () => ipcRenderer.invoke("demo:find-folders"),
  saveText: (defaultName, text) => ipcRenderer.invoke("file:save", defaultName, text),
  saveFile: (defaultName, data) => ipcRenderer.invoke("file:save", defaultName, data),
  refsForPaths: (paths) => ipcRenderer.invoke("demo:refs", paths),
  demoUrl: (path) => `app://fragfinder/__demo/${encodeURIComponent(path)}`,
  steamAccounts: () => ipcRenderer.invoke("steam:accounts"),
  openInCs2: (path) => ipcRenderer.invoke("cs2:open", path),
  getPrefs: () => ipcRenderer.invoke("prefs:get"),
  setPrefs: (patch) => ipcRenderer.invoke("prefs:set", patch),
  pickWatchFolder: () => ipcRenderer.invoke("watch:pick-folder"),
  onWatchedDemo: (callback) => {
    const listener = (_event, ref) => callback(ref);
    ipcRenderer.on("watch:demo", listener);
    return () => ipcRenderer.removeListener("watch:demo", listener);
  },
  notify: (title, body) => ipcRenderer.send("notify", title, body),
  showInFolder: (path) => ipcRenderer.send("shell:show-in-folder", path),
  openExternal: (url) => ipcRenderer.send("shell:open-external", url),
  clearCache: () => ipcRenderer.invoke("app:clear-cache"),
  setTheme: (theme) => ipcRenderer.send("window:theme", theme),
  onUpdate: (callback) => {
    const listener = (_event, state) => callback(state);
    ipcRenderer.on("update:state", listener);
    return () => ipcRenderer.removeListener("update:state", listener);
  },
  checkForUpdates: (manual) => ipcRenderer.send("update:check", Boolean(manual)),
  downloadUpdate: () => ipcRenderer.send("update:download"),
  installUpdate: () => ipcRenderer.send("update:install"),
});

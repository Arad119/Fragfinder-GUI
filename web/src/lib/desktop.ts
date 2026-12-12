// The bridge the desktop app (Electron, see ../../../electron/preload.cjs) exposes to the page.
// On the website it is undefined, and everything runs in the browser.

import type { DemoMatch } from "../engine/types.ts";

export interface DesktopDemoRef {
  path: string;
  name: string;
  size: number;
  lastModified: number;
}

export interface DemoFolder {
  label: string;
  path: string;
  count: number;
  /** Whether the demos in subfolders count too. */
  recursive: boolean;
}

export type UpdateState =
  /** checked: a check finished and found nothing newer. */
  | { status: "idle"; checked?: boolean }
  | { status: "checking" }
  /** error: the last download attempt failed. */
  | { status: "available"; version: string; error?: string }
  | { status: "downloading"; version: string; percent: number }
  | { status: "ready"; version: string }
  | { status: "error"; message: string };

export interface SteamAccount {
  steamId: string;
  name: string;
  mostRecent: boolean;
}

/** Desktop-only preferences, kept by the app itself (it needs them before the page loads). */
export interface DesktopPrefs {
  watch: boolean;
  watchFolder: string | null;
  notify: boolean;
  tray: boolean;
  startWithComputer: boolean;
}

export interface DesktopInfo {
  version: string;
  platform: string;
  analyzerVersion: string;
}

export interface DesktopBridge {
  /** process.platform of the computer: "win32" | "darwin" | "linux". */
  platform: string;
  info(): Promise<DesktopInfo>;
  /** Absolute path of a File from a drop or a file input. */
  pathForFile(file: File): string;
  /** Analyzes a demo with the native cs-demo-analyzer. Rejects with a readable message. */
  analyze(jobId: string, path: string): Promise<DemoMatch>;
  cancel(jobId: string): void;
  pickFolder(): Promise<DesktopDemoRef[] | null>;
  pickFiles(): Promise<DesktopDemoRef[] | null>;
  /** Lists the demos in a folder, and in its subfolders when recursive. */
  listFolder(path: string, recursive: boolean): Promise<DesktopDemoRef[]>;
  /** The CS2 / CS:GO demo folders found in the Steam libraries on this computer. */
  findDemoFolders(): Promise<DemoFolder[]>;
  saveText(defaultName: string, text: string): Promise<string | null>;
  /** Save dialog for any file; the extension of defaultName picks the file type. */
  saveFile(defaultName: string, data: string | Uint8Array): Promise<string | null>;
  /** Demos for dropped paths: folders are listed, archives unpacked. */
  refsForPaths(paths: string[]): Promise<DesktopDemoRef[]>;
  /** URL the page can fetch a demo from (only demos the user added). */
  demoUrl(path: string): string;
  steamAccounts(): Promise<SteamAccount[]>;
  /** Starts CS2 with the demo. Returns the playdemo command, for when CS2 was already running. */
  openInCs2(path: string): Promise<{ command: string }>;
  getPrefs(): Promise<DesktopPrefs>;
  setPrefs(patch: Partial<DesktopPrefs>): Promise<DesktopPrefs>;
  pickWatchFolder(): Promise<string | null>;
  onWatchedDemo(callback: (ref: DesktopDemoRef) => void): () => void;
  notify(title: string, body: string): void;
  showInFolder(path: string): void;
  openExternal(url: string): void;
  /** Clears the app's download and code caches (photos, flags). Older app versions lack it. */
  clearCache?(): Promise<void>;
  setTheme(theme: "light" | "dark"): void;
  onUpdate(callback: (state: UpdateState) => void): () => void;
  /** manual: the user clicked Check, so the result waits a moment and is always shown. */
  checkForUpdates(manual?: boolean): void;
  /** Downloads the available update. Only happens when the user asks for it. */
  downloadUpdate(): void;
  /** Restarts into the downloaded update. */
  installUpdate(): void;
}

declare global {
  interface Window {
    fragfinderDesktop?: DesktopBridge;
  }
}

export const desktop: DesktopBridge | undefined = typeof window !== "undefined" ? window.fragfinderDesktop : undefined;
export const isDesktop = Boolean(desktop);

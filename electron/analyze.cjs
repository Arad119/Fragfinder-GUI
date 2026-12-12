// Runs the native cs-demo-analyzer (csda) on one demo and turns its JSON export into the slim
// match model the page uses (web/src/engine/types.ts, DemoMatch). Plain Node: no Electron APIs,
// so scripts/smoke-desktop.mjs can use it too.

const { spawn } = require("node:child_process");
const fs = require("node:fs/promises");
const path = require("node:path");
const os = require("node:os");
const { Worker } = require("node:worker_threads");

// Worker threads cannot load files from inside the app.asar archive: the converter is unpacked next to it.
const WORKER_PATH = path.join(__dirname, "convert-worker.cjs").replace(`app.asar${path.sep}`, `app.asar.unpacked${path.sep}`);

const BIN_NAME = process.platform === "win32" ? "csda.exe" : "csda";

/** The analyzer binary: next to the app when installed, from node_modules in development. */
function analyzerPath(resourcesPath, isPackaged) {
  if (isPackaged) return path.join(resourcesPath, "bin", BIN_NAME);
  const platform = { win32: "windows", darwin: "darwin", linux: "linux" }[process.platform];
  return path.join(path.dirname(require.resolve("@akiver/cs-demo-analyzer/package.json")), "dist", "bin", `${platform}-${process.arch}`, BIN_NAME);
}

function analyzerVersion() {
  return require("@akiver/cs-demo-analyzer/package.json").version;
}

/** Reads the file signature: "PBDEMS2" for CS2, "HL2DEMO" for CS:GO. */
async function detectGame(demoPath) {
  const handle = await fs.open(demoPath, "r");
  try {
    const { buffer, bytesRead } = await handle.read(Buffer.alloc(8), 0, 8, 0);
    const magic = buffer.subarray(0, bytesRead).toString("latin1");
    if (magic.startsWith("PBDEMS2")) return "CS2";
    if (magic.startsWith("HL2DEMO")) return "CSGO";
    return null;
  } finally {
    await handle.close();
  }
}

function runAnalyzer(binary, args, signal) {
  return new Promise((resolve, reject) => {
    const child = spawn(binary, args, { windowsHide: true, stdio: ["ignore", "ignore", "pipe"] });
    let stderr = "";
    child.stderr.on("data", (chunk) => {
      stderr = (stderr + chunk).slice(-4000);
    });
    const onAbort = () => child.kill();
    signal?.addEventListener("abort", onAbort, { once: true });
    child.on("error", (err) => {
      signal?.removeEventListener("abort", onAbort);
      reject(err.code === "ENOENT" ? new Error("The demo analyzer is missing. Reinstall Fragfinder.") : err);
    });
    child.on("close", (code) => {
      signal?.removeEventListener("abort", onAbort);
      if (signal?.aborted) return reject(new Error("Cancelled"));
      if (code === 0) return resolve();
      const lines = stderr.trim().split(/\r?\n/).filter(Boolean);
      reject(new Error(lines.at(-1) || `The demo analyzer stopped with code ${code}`));
    });
  });
}

/** Parses and converts the export off the main thread: CS2 exports can be tens of megabytes. */
function convertInWorker(jsonPath) {
  return new Promise((resolve, reject) => {
    const worker = new Worker(WORKER_PATH, { workerData: { jsonPath } });
    worker.once("message", (msg) => (msg.error ? reject(new Error(msg.error)) : resolve(msg.match)));
    worker.once("error", reject);
    worker.once("exit", (code) => code !== 0 && reject(new Error(`Converting the analysis failed (${code})`)));
  });
}

/**
 * @param {string} demoPath
 * @param {{ binary: string, signal?: AbortSignal, inline?: boolean }} options
 */
async function analyzeDemo(demoPath, { binary, signal, inline = false }) {
  const game = await detectGame(demoPath).catch((err) => {
    throw new Error(err.code === "ENOENT" ? "The demo file no longer exists" : `Couldn't read the demo (${err.code ?? err.message})`);
  });
  if (!game) throw new Error("This file is not a CS:GO or CS2 demo");

  const outDir = await fs.mkdtemp(path.join(os.tmpdir(), "fragfinder-"));
  try {
    // Source "valve" matches what the website's engine does (and the previous desktop app).
    await runAnalyzer(binary, ["-demo-path", demoPath, "-output", outDir, "-format", "json", "-source", "valve", "-minify"], signal);
    const jsonFile = (await fs.readdir(outDir)).find((f) => f.endsWith(".json"));
    if (!jsonFile) throw new Error("The demo analyzer produced no output");
    const jsonPath = path.join(outDir, jsonFile);
    if (inline) {
      const { convertFile } = require("./convert.cjs");
      return await convertFile(jsonPath);
    }
    return await convertInWorker(jsonPath);
  } finally {
    await fs.rm(outDir, { recursive: true, force: true }).catch(() => {});
  }
}

module.exports = { analyzeDemo, analyzerPath, analyzerVersion, detectGame };

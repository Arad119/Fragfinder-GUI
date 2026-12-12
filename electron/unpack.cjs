// Compressed demos and archives -> plain .dem files the analyzer can read.
//
// FACEIT hands out .dem.gz and .dem.zst, HLTV .rar archives (often several maps in one), and
// people zip demos. They are unpacked once into userData/unpacked/<id>/ and reused while the
// archive is unchanged; folders not used for a week are removed on start.

const crypto = require("node:crypto");
const fs = require("node:fs");
const fsp = require("node:fs/promises");
const path = require("node:path");
const { pipeline } = require("node:stream/promises");
const zlib = require("node:zlib");

const ARCHIVE = /\.(gz|zst|zip|rar)$/i;
const DONE = ".fragfinder-done";
const KEEP_DAYS = 7;

const isArchive = (p) => ARCHIVE.test(p);

async function unpackGzipOrZstd(file, outDir) {
  const name = path.basename(file).replace(/\.(gz|zst)$/i, "").replace(/(\.dem)?$/i, ".dem");
  const out = path.join(outDir, name);
  if (/\.gz$/i.test(file)) {
    await pipeline(fs.createReadStream(file), zlib.createGunzip(), fs.createWriteStream(out));
  } else if (typeof zlib.createZstdDecompress === "function") {
    await pipeline(fs.createReadStream(file), zlib.createZstdDecompress(), fs.createWriteStream(out));
  } else {
    const { decompress } = require("fzstd");
    await fsp.writeFile(out, decompress(await fsp.readFile(file)));
  }
  return [out];
}

async function unpackZip(file, outDir) {
  const { unzip } = require("fflate");
  const data = await fsp.readFile(file);
  const entries = await new Promise((resolve, reject) =>
    unzip(data, { filter: (f) => /\.dem$/i.test(f.name) }, (err, result) => (err ? reject(err) : resolve(result))),
  );
  const out = [];
  for (const [name, bytes] of Object.entries(entries)) {
    const target = path.join(outDir, path.basename(name));
    await fsp.writeFile(target, bytes);
    out.push(target);
  }
  return out;
}

async function unpackRar(file, outDir) {
  const { createExtractorFromFile } = require("node-unrar-js");
  const extractor = await createExtractorFromFile({ filepath: file, targetPath: outDir, filenameTransform: (name) => path.basename(name) });
  const { files } = extractor.extract({ files: (header) => /\.dem$/i.test(header.name) });
  const out = [];
  for (const f of files) if (!f.fileHeader.flags.directory) out.push(path.join(outDir, path.basename(f.fileHeader.name)));
  return out;
}

/** Unpacks one archive (or reuses an earlier unpack) and returns the paths of the demos in it. */
async function unpackArchive(file, rootDir) {
  const stat = await fsp.stat(file);
  const id = crypto.createHash("sha1").update(`${path.resolve(file).toLowerCase()}|${stat.size}|${stat.mtimeMs}`).digest("hex").slice(0, 16);
  const outDir = path.join(rootDir, id);
  const marker = path.join(outDir, DONE);
  if (fs.existsSync(marker)) {
    await fsp.utimes(outDir, new Date(), new Date()).catch(() => {});
    return (await fsp.readdir(outDir)).filter((n) => /\.dem$/i.test(n)).map((n) => path.join(outDir, n));
  }
  await fsp.rm(outDir, { recursive: true, force: true });
  await fsp.mkdir(outDir, { recursive: true });
  try {
    const lower = file.toLowerCase();
    const demos = lower.endsWith(".zip") ? await unpackZip(file, outDir) : lower.endsWith(".rar") ? await unpackRar(file, outDir) : await unpackGzipOrZstd(file, outDir);
    await fsp.writeFile(marker, file);
    return demos;
  } catch (err) {
    await fsp.rm(outDir, { recursive: true, force: true }).catch(() => {});
    throw new Error(`Couldn't unpack ${path.basename(file)}: ${err?.message ?? err}`);
  }
}

/** Removes unpacked folders that weren't used for a week. */
async function pruneUnpacked(rootDir) {
  let entries;
  try {
    entries = await fsp.readdir(rootDir, { withFileTypes: true });
  } catch {
    return;
  }
  const cutoff = Date.now() - KEEP_DAYS * 24 * 60 * 60 * 1000;
  for (const e of entries) {
    if (!e.isDirectory()) continue;
    const dir = path.join(rootDir, e.name);
    const stat = await fsp.stat(dir).catch(() => null);
    if (stat && stat.mtimeMs < cutoff) await fsp.rm(dir, { recursive: true, force: true }).catch(() => {});
  }
}

module.exports = { isArchive, unpackArchive, pruneUnpacked };

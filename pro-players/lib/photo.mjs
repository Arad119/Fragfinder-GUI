import fs from "node:fs";
import sharp from "sharp";
import { get } from "./http.mjs";

// Every photo in playerImages/ is a player photo saved from HLTV, stored exactly as HLTV serves
// it. Most are 400 x 417 PNGs with a transparent background, but some older ones are smaller;
// that is fine. The only change ever made is converting a photo that is not a PNG to PNG, with
// the same pixels and size.
//
// HLTV does not allow scripts to download from it, so the photo is saved by a person in their
// browser and then either attached to a GitHub issue (the workflow downloads it from GitHub) or,
// when running the scripts locally, given as a file path.
const MAX_BYTES = 5 * 1024 * 1024;

/**
 * The link inside what GitHub puts in an issue when an image is dropped into it:
 * `<img alt="…" src="https://github.com/user-attachments/assets/…">`, `![…](https://…)`, or the bare link.
 */
export function photoLink(text) {
  const t = String(text ?? "").trim();
  return t.match(/<img\b[^>]*\bsrc=["']([^"']+)["']/i)?.[1] ?? t.match(/!\[[^\]]*\]\(([^)\s]+)\)/)?.[1] ?? t;
}

/** True for an image attached to an issue or comment on GitHub. */
export function isGitHubAttachment(link) {
  try {
    const url = new URL(link);
    if (url.protocol !== "https:") return false;
    if (url.hostname === "github.com") return url.pathname.startsWith("/user-attachments/assets/");
    return url.hostname === "user-images.githubusercontent.com" || url.hostname === "private-user-images.githubusercontent.com";
  } catch {
    return false;
  }
}

const isHltv = (link) => /^https?:\/\/([a-z0-9-]+\.)*hltv\.org\//i.test(link);

/**
 * Reads a photo: an image attached on GitHub, or (when allowLocal) a file saved from HLTV.
 * Links to anywhere else, HLTV included, are refused with what to do instead.
 */
export async function loadPhoto(source, { allowLocal = true } = {}) {
  const link = photoLink(source);
  if (/^[a-z]+:\/\//i.test(link)) {
    if (isHltv(link)) throw new Error("HLTV does not allow downloads by scripts: save the photo in your browser (right-click → Save image as…) and drag the file into the issue instead of the link");
    if (!isGitHubAttachment(link)) throw new Error("photos must be HLTV photos attached on GitHub: save the photo from the player's HLTV page and drag the file into the issue");
    // The workflow's token, for repositories where attachments need it. Sent to github.com only;
    // fetch drops it when the download redirects to GitHub's file storage.
    const auth = process.env.GITHUB_TOKEN && new URL(link).hostname === "github.com" ? { Authorization: `Bearer ${process.env.GITHUB_TOKEN}` } : {};
    const res = await get(link, { accept: "image/png,image/*", headers: auth });
    if (!res.ok) throw new Error(`GitHub answered HTTP ${res.status} for the attached photo`);
    const buf = Buffer.from(await res.arrayBuffer());
    if (buf.length > MAX_BYTES) throw new Error("the photo is larger than 5 MB");
    return buf;
  }
  if (!allowLocal) throw new Error("attach the photo to the issue (drag the file in) rather than giving a file name");
  return fs.readFileSync(link);
}

/**
 * The PNG to store. A PNG is kept byte for byte, whatever its size. Another image format (an HLTV
 * photo saved as JPEG or WebP) is converted to PNG without resizing or other changes, and says so
 * in `note`. Anything that is not an image is refused.
 */
export async function makePhoto(input) {
  const meta = await sharp(input, { failOn: "error" }).metadata().catch(() => null);
  if (!meta?.width || !meta.height) throw new Error("could not read the photo; save the player photo from their HLTV page and attach that file");
  if (meta.format === "png") return { png: Buffer.from(input) };
  const png = await sharp(input).png({ compressionLevel: 9 }).toBuffer();
  return { png, note: `Converted from ${meta.format.toUpperCase()} to PNG (${meta.width} x ${meta.height}, unchanged).` };
}

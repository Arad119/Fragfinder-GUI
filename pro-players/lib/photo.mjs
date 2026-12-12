import fs from "node:fs";
import sharp from "sharp";
import { get } from "./http.mjs";

// Every photo in playerImages/ is a player photo saved from HLTV: a 400 x 417 PNG with a
// transparent background. Only those are accepted, so the list looks the same everywhere.
//
// HLTV does not allow scripts to download from it, so the photo is saved by a person in their
// browser and then either attached to a GitHub issue (the workflow downloads it from GitHub) or,
// when running the scripts locally, given as a file path.
export const WIDTH = 400;
export const HEIGHT = 417;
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
 * The PNG to store. A 400 x 417 PNG with transparency (an HLTV player photo as saved from the
 * page) is kept byte for byte. A transparent PNG of another size is scaled to fit 400 x 417,
 * standing on the bottom edge like the rest, and says so in `note`. Anything else is refused.
 */
export async function makePhoto(input) {
  const meta = await sharp(input, { failOn: "error" }).metadata().catch(() => null);
  if (!meta?.width || !meta.height) throw new Error("could not read the photo");
  if (meta.format !== "png" || !meta.hasAlpha) throw new Error("this is not an HLTV player photo (those are PNGs with a transparent background); save the large photo from the player's HLTV page");
  if (meta.width === WIDTH && meta.height === HEIGHT) return { png: Buffer.from(input) };
  const png = await sharp(input)
    .resize(WIDTH, HEIGHT, { fit: "contain", position: "bottom", background: { r: 0, g: 0, b: 0, alpha: 0 } })
    .png({ compressionLevel: 9 })
    .toBuffer();
  return { png, note: `Scaled from ${meta.width} x ${meta.height} to ${WIDTH} x ${HEIGHT}.` };
}

import { useState } from "react";

// Waits before each new try. jsDelivr sometimes answers a photo it has to fetch from GitHub with
// an error instead of the image (hundreds load at once while scrolling), and that clears up within
// seconds; a few spaced tries ride it out where a single quick one often failed too.
const RETRY_DELAYS_MS = [1500, 4000, 10000];

/**
 * An image from a CDN that is tried again after a failed load, so a dropped or refused request
 * doesn't leave a card without its picture. Each try has its own address (`retry=N`), so neither
 * the browser nor the CDN hands back the failed answer.
 */
export function useRetryingSrc(src: string) {
  const [attempt, setAttempt] = useState(0);
  const [state, setState] = useState<"loading" | "ok" | "missing">(src ? "loading" : "missing");
  // A new src starts over. This happens during render, not in an effect: an effect runs after the
  // image is in the page, and a cached image can finish loading before it, which would leave the
  // picture hidden for good (seen after clearing a search, when every photo is cached).
  const [forSrc, setForSrc] = useState(src);
  if (forSrc !== src) {
    setForSrc(src);
    setAttempt(0);
    setState(src ? "loading" : "missing");
  }
  const onError = () => {
    if (attempt < RETRY_DELAYS_MS.length) setTimeout(() => setAttempt((a) => (a === attempt ? a + 1 : a)), RETRY_DELAYS_MS[attempt]);
    else setState("missing");
  };
  const url = attempt === 0 ? src : `${src}${src.includes("?") ? "&" : "?"}retry=${attempt}`;
  // An image that is already complete when it reaches the page counts as loaded.
  const ref = (el: HTMLImageElement | null) => {
    if (el?.complete && el.naturalWidth > 0) setState((s) => (s === "loading" ? "ok" : s));
  };
  return { url, state, ref, onLoad: () => setState("ok"), onError };
}

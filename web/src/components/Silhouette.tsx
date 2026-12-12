import { SILHOUETTE_URL } from "../lib/proPlayers";

/** The player silhouette, for players without a photo. Coloured by the surrounding text colour. */
export function Silhouette({ className = "" }: { className?: string }) {
  return <span className={`silhouette ${className}`} aria-hidden="true" style={{ WebkitMaskImage: `url(${SILHOUETTE_URL})`, maskImage: `url(${SILHOUETTE_URL})` }} />;
}

import { useEffect, useRef, type ReactNode } from "react";

interface Props {
  children: ReactNode;
  /** The element's own class: it sets the width; the text gets "…" when it doesn't fit. */
  className?: string;
  title?: string;
  as?: "span" | "div" | "strong" | "small";
}

/**
 * Text cut off with "…" that scrolls to show the rest while you hover it, or the row it is in.
 * Text that fits stays still.
 */
export function Marquee({ children, className = "", title, as: Tag = "span" }: Props) {
  const ref = useRef<HTMLElement>(null);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const host = el.closest<HTMLElement>("li, tr, .player-card, .demo-group-head, .suggestion") ?? el;
    const start = () => {
      const over = el.scrollWidth - el.clientWidth;
      if (over < 2) return;
      el.style.setProperty("--mq-shift", `-${over + 6}px`);
      // About 45 px per second, never rushed.
      el.style.setProperty("--mq-time", `${Math.max(1.6, over / 45 + 1.2).toFixed(2)}s`);
      el.classList.add("is-marquee");
    };
    const stop = () => el.classList.remove("is-marquee");
    host.addEventListener("mouseenter", start);
    host.addEventListener("mouseleave", stop);
    return () => {
      host.removeEventListener("mouseenter", start);
      host.removeEventListener("mouseleave", stop);
    };
  }, []);

  return (
    <Tag ref={ref as never} className={`marquee ${className}`} title={title}>
      <span className="marquee-text">{children}</span>
    </Tag>
  );
}

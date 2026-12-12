import { AlertCircle, Check, RotateCcw, X, Zap, History } from "lucide-react";
import { isDesktop } from "../lib/desktop.ts";
import { AnimatePresence, motion } from "motion/react";
import { formatBytes, formatDuration } from "../lib/files.ts";
import type { DemoEntry } from "../lib/useAnalysis.ts";
import { DemoName } from "./DemoName.tsx";

interface Props {
  demos: DemoEntry[];
  onRemove: (id: string) => void;
  onRetry: (id: string, useGo?: boolean) => void;
}

function StatusIcon({ demo }: { demo: DemoEntry }) {
  if (demo.status === "done") return <Check size={14} strokeWidth={2.5} />;
  if (demo.status === "error") return <AlertCircle size={14} />;
  if (demo.status === "running") return <span className="spinner" />;
  return <span className="dot" />;
}

export function DemoList({ demos, onRemove, onRetry }: Props) {
  return (
    <ul className="demo-list">
      <AnimatePresence initial={false}>
        {demos.map((d) => {
          const game = d.match?.game === "CSGO" ? "CS:GO" : d.match?.game;
          return (
            <motion.li
              key={d.id}
              layout
              initial={{ opacity: 0, y: 6 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, x: -12, transition: { duration: 0.15 } }}
              transition={{ type: "spring", stiffness: 500, damping: 38 }}
              className={`demo-item status-${d.status}`}
            >
              <div className="demo-status">
                <StatusIcon demo={d} />
              </div>
              <div className="demo-main">
                <DemoName className="demo-name" libKey={d.cacheKey} fileName={d.name} hint={d.path ?? d.fileName} />
                <div className="demo-meta">
                  {d.status === "done" && d.match ? (
                    <>
                      <span>{d.match.map.replace(/^de_/, "")}</span>
                      <span>{game}</span>
                      <span>{d.match.rounds.length} rounds</span>
                      {d.fromLibrary ? (
                        <span className="demo-time" title="Analyzed before: opened from your library">
                          <History size={11} /> remembered
                        </span>
                      ) : (
                        <span className="demo-time" title={d.engine === "rust" ? "Parsed with the fast CS2 engine" : d.engine === "native" ? "Parsed with cs-demo-analyzer" : "Parsed with cs-demo-analyzer (WebAssembly)"}>
                          {d.engine === "rust" && <Zap size={11} />}
                          {formatDuration(d.ms ?? 0)}
                        </span>
                      )}
                    </>
                  ) : d.status === "error" ? (
                    <span className="demo-error" title={d.error}>
                      {d.error}
                    </span>
                  ) : (
                    <>
                      <span>{formatBytes(d.size)}</span>
                      <span>{d.status === "running" ? `${d.stage} · ${Math.round(d.progress * 100)}%` : "Waiting"}</span>
                    </>
                  )}
                </div>
                {(d.status === "running" || d.status === "queued") && (
                  <div className="progress">
                    <motion.div
                      className={`progress-bar${d.status === "queued" ? " is-idle" : ""}`}
                      animate={{ width: `${Math.max(d.status === "running" ? 4 : 0, d.progress * 100)}%` }}
                      transition={{ ease: "easeOut", duration: 0.3 }}
                    />
                  </div>
                )}
              </div>
              <div className="demo-actions">
                {d.status === "error" && (
                  <button className="icon-btn" title={isDesktop ? "Try again" : "Retry with cs-demo-analyzer"} aria-label="Retry" onClick={() => onRetry(d.id, true)}>
                    <RotateCcw size={15} />
                  </button>
                )}
                <button className="icon-btn" title="Remove" aria-label={`Remove ${d.name}`} onClick={() => onRemove(d.id)}>
                  <X size={15} />
                </button>
              </div>
            </motion.li>
          );
        })}
      </AnimatePresence>
    </ul>
  );
}

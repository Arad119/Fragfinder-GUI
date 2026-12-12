import { Pencil } from "lucide-react";
import { useState } from "react";
import { renameDemo, useDemoNames } from "../lib/demoNames.ts";
import { Marquee } from "./Marquee.tsx";

/** A demo's name that can be edited in place. */
export function DemoName({ libKey, fileName, className, hint }: { libKey: string; fileName: string; className?: string; hint?: string }) {
  const names = useDemoNames();
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState("");
  const custom = names[libKey];
  if (editing) {
    const done = (save: boolean) => {
      if (save) renameDemo(libKey, draft === fileName ? "" : draft);
      setEditing(false);
    };
    return (
      <input
        className="rename-input"
        value={draft}
        autoFocus
        aria-label="Demo name"
        placeholder={fileName}
        onChange={(e) => setDraft(e.target.value)}
        onFocus={(e) => e.currentTarget.select()}
        onBlur={() => done(true)}
        onKeyDown={(e) => {
          e.stopPropagation();
          if (e.key === "Enter") done(true);
          else if (e.key === "Escape") {
            e.nativeEvent.stopImmediatePropagation();
            done(false);
          }
        }}
      />
    );
  }
  return (
    <span className="demo-name-edit">
      <Marquee className={className} title={custom ? `${custom}\nFile: ${hint ?? fileName}` : hint ?? fileName}>{custom ?? fileName}</Marquee>
      <button
        className="icon-btn small rename-btn"
        title="Rename (only in Fragfinder: the file keeps its name)"
        aria-label="Rename demo"
        onClick={(e) => {
          e.stopPropagation();
          setDraft(custom ?? fileName);
          setEditing(true);
        }}
      >
        <Pencil size={12} />
      </button>
    </span>
  );
}


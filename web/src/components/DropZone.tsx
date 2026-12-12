import { ArrowRight, FileUp, FolderOpen, HardDrive } from "lucide-react";
import { motion } from "motion/react";
import { useRef, useState, type DragEvent } from "react";
import type { DemoFolder } from "../lib/desktop.ts";
import { filesFromDrop } from "../lib/files.ts";

interface Props {
  onFiles: (files: File[]) => void;
  compact?: boolean;
  /** Desktop app: native pickers instead of file inputs. */
  onPickFolder?: () => void;
  onPickFiles?: () => void;
  /** Desktop app: demo folders found on this computer. */
  folders?: DemoFolder[];
  onOpenFolder?: (folder: DemoFolder) => void;
}

export function DropZone({ onFiles, compact = false, onPickFolder, onPickFiles, folders = [], onOpenFolder }: Props) {
  const [dragging, setDragging] = useState(false);
  const depth = useRef(0);
  const folderInput = useRef<HTMLInputElement>(null);
  const fileInput = useRef<HTMLInputElement>(null);

  const onDrop = async (e: DragEvent) => {
    e.preventDefault();
    depth.current = 0;
    setDragging(false);
    onFiles(await filesFromDrop(e.dataTransfer));
  };

  const pick = (input: HTMLInputElement | null) => {
    if (!input) return;
    input.value = "";
    input.click();
  };

  const suggestions = folders.filter((f) => f.count > 0);

  return (
    <motion.div
      layout
      className={`dropzone${dragging ? " is-dragging" : ""}${compact ? " is-compact" : ""}`}
      onDragEnter={(e) => {
        e.preventDefault();
        depth.current++;
        setDragging(true);
      }}
      onDragOver={(e) => e.preventDefault()}
      onDragLeave={() => {
        depth.current = Math.max(0, depth.current - 1);
        if (depth.current === 0) setDragging(false);
      }}
      onDrop={onDrop}
    >
      {!compact && (
        <div className="dropzone-art" aria-hidden>
          <div className="dropzone-icon">
            <FileUp size={22} strokeWidth={1.75} />
          </div>
        </div>
      )}
      {!compact && (
        <div className="dropzone-text">
          <strong>Drop demos or a folder here</strong>
          <span>.dem files from CS2 or CS:GO, also zipped or .rar</span>
        </div>
      )}
      <div className="dropzone-actions">
        <button type="button" className="btn btn-primary" onClick={() => (onPickFolder ? onPickFolder() : pick(folderInput.current))}>
          <FolderOpen size={16} /> {compact ? "Add folder" : "Choose folder"}
        </button>
        <button type="button" className="btn btn-ghost" onClick={() => (onPickFiles ? onPickFiles() : pick(fileInput.current))}>
          <FileUp size={16} /> {compact ? "Add files" : "Choose files"}
        </button>
      </div>
      {!compact && suggestions.length > 0 && (
        <div className="dropzone-suggestions">
          <span className="section-label">Found on this PC</span>
          {suggestions.map((f) => (
            <button key={f.path} type="button" className="suggestion" onClick={() => onOpenFolder?.(f)} title={f.path}>
              <HardDrive size={15} />
              <span className="suggestion-label">{f.label}</span>
              <span className="suggestion-count">
                {f.count} demo{f.count === 1 ? "" : "s"}
              </span>
              <ArrowRight size={14} className="suggestion-arrow" />
            </button>
          ))}
        </div>
      )}
      {!onPickFolder && (
        <input ref={folderInput} type="file" hidden webkitdirectory="" multiple onChange={(e) => onFiles([...(e.target.files ?? [])])} />
      )}
      {!onPickFiles && <input ref={fileInput} type="file" hidden multiple accept=".dem,.gz,.zst,.zip,.rar" onChange={(e) => onFiles([...(e.target.files ?? [])])} />}
    </motion.div>
  );
}

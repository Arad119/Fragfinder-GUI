// A minimal read-only `fs` for Go's WebAssembly runtime (wasm_exec.js), backed by in-memory
// readers. cs-demo-analyzer opens demos by path, so each demo is registered under a fake path.
//
// In a worker, readers use FileReaderSync on slices of the user's File, so a 500 MB demo is
// streamed in chunks instead of being copied into memory at once.

/** Only exists inside workers (not part of the DOM lib). */
declare const FileReaderSync: { new (): { readAsArrayBuffer(blob: Blob): ArrayBuffer } };

export type ReadAt = (position: number, length: number) => Uint8Array;

interface OpenFile {
  path: string;
  position: number;
}

export interface GoFs {
  register(path: string, size: number, readAt: ReadAt, onRead?: (bytesRead: number) => void): void;
  unregister(path: string): void;
  fs: Record<string, unknown>;
}

const enoent = (path: string) => Object.assign(new Error(`ENOENT: no such file, ${path}`), { code: "ENOENT" });
const ebadf = () => Object.assign(new Error("EBADF: bad file descriptor"), { code: "EBADF" });
const enosys = () => Object.assign(new Error("not implemented"), { code: "ENOSYS" });

export function createGoFs(): GoFs {
  const entries = new Map<string, { size: number; readAt: ReadAt; onRead?: (n: number) => void; maxRead: number }>();
  const fds = new Map<number, OpenFile>();
  let nextFd = 100;
  const decoder = new TextDecoder();
  let pendingOutput = "";

  const statFor = (size: number) => ({
    dev: 0,
    ino: 0,
    mode: 0o100444, // regular file, read-only
    nlink: 1,
    uid: 0,
    gid: 0,
    rdev: 0,
    size,
    blksize: 4096,
    blocks: Math.ceil(size / 512),
    atimeMs: 0,
    mtimeMs: 0,
    ctimeMs: 0,
    isDirectory: () => false,
  });

  const fs: Record<string, any> = {
    constants: { O_RDONLY: 0, O_WRONLY: 1, O_RDWR: 2, O_CREAT: 64, O_EXCL: 128, O_TRUNC: 512, O_APPEND: 1024, O_DIRECTORY: 65536 },
    writeSync(_fd: number, buf: Uint8Array) {
      pendingOutput += decoder.decode(buf);
      const nl = pendingOutput.lastIndexOf("\n");
      if (nl !== -1) {
        console.debug("[analyzer]", pendingOutput.slice(0, nl));
        pendingOutput = pendingOutput.slice(nl + 1);
      }
      return buf.length;
    },
    write(fd: number, buf: Uint8Array, offset: number, length: number, position: number | null, cb: (e: Error | null, n?: number) => void) {
      if (fd === 1 || fd === 2) {
        cb(null, fs.writeSync(fd, buf.subarray(offset, offset + length)));
        return;
      }
      void position;
      cb(enosys());
    },
    open(path: string, flags: number, _mode: number, cb: (e: Error | null, fd?: number) => void) {
      if (flags & 3) return cb(enosys()); // read-only
      if (!entries.has(path)) return cb(enoent(path));
      const fd = nextFd++;
      fds.set(fd, { path, position: 0 });
      cb(null, fd);
    },
    close(fd: number, cb: (e: Error | null) => void) {
      fds.delete(fd);
      cb(null);
    },
    fstat(fd: number, cb: (e: Error | null, s?: unknown) => void) {
      const f = fds.get(fd);
      if (!f) return cb(ebadf());
      cb(null, statFor(entries.get(f.path)!.size));
    },
    stat(path: string, cb: (e: Error | null, s?: unknown) => void) {
      const entry = entries.get(path);
      if (!entry) return cb(enoent(path));
      cb(null, statFor(entry.size));
    },
    lstat(path: string, cb: (e: Error | null, s?: unknown) => void) {
      fs.stat(path, cb);
    },
    read(fd: number, buffer: Uint8Array, offset: number, length: number, position: number | null, cb: (e: Error | null, n?: number) => void) {
      const f = fds.get(fd);
      const entry = f && entries.get(f.path);
      if (!f || !entry) return cb(ebadf());
      const pos = position ?? f.position;
      const len = Math.max(0, Math.min(length, entry.size - pos));
      try {
        if (len > 0) buffer.set(entry.readAt(pos, len), offset);
      } catch (err) {
        return cb(Object.assign(new Error(String(err)), { code: "EIO" }));
      }
      if (position === null) f.position = pos + len;
      if (entry.onRead && pos + len > entry.maxRead) {
        entry.maxRead = pos + len;
        entry.onRead(entry.maxRead);
      }
      cb(null, len);
    },
    fsync(_fd: number, cb: (e: Error | null) => void) {
      cb(null);
    },
  };

  for (const name of ["chmod", "chown", "fchmod", "fchown", "ftruncate", "lchown", "link", "mkdir", "readdir", "readlink", "rename", "rmdir", "symlink", "truncate", "unlink", "utimes"]) {
    fs[name] = (...args: unknown[]) => (args[args.length - 1] as (e: Error) => void)(enosys());
  }

  return {
    register(path, size, readAt, onRead) {
      entries.set(path, { size, readAt, onRead, maxRead: 0 });
    },
    unregister(path) {
      entries.delete(path);
    },
    fs,
  };
}

/** Synchronous, chunked reader over a Blob for use inside a worker. */
export function blobReader(blob: Blob, chunkSize = 8 * 1024 * 1024): ReadAt {
  const reader = new FileReaderSync();
  let chunkStart = -1;
  let chunk = new Uint8Array(0);
  return (position, length) => {
    if (position >= chunkStart && position + length <= chunkStart + chunk.length) {
      return chunk.subarray(position - chunkStart, position - chunkStart + length);
    }
    if (length > chunkSize) {
      return new Uint8Array(reader.readAsArrayBuffer(blob.slice(position, position + length)));
    }
    chunkStart = position;
    chunk = new Uint8Array(reader.readAsArrayBuffer(blob.slice(position, Math.min(blob.size, position + chunkSize))));
    return chunk.subarray(0, length);
  };
}

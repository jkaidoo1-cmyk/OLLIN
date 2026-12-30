/**
 * Safe JSON file saves for the built-in file store.
 *
 * A save writes a temporary file in the same folder, forces it to disk, then
 * renames it over the target file. A crash or a full disk in the middle of a
 * save leaves the old file intact. A reader never sees a half-written file.
 *
 * A lock file guards read-modify-write cycles, so two saves at the same time
 * do not drop each other's changes. The lock also works across processes on
 * the same machine.
 */

import {
  closeSync,
  existsSync,
  fsyncSync,
  openSync,
  readFileSync,
  renameSync,
  statSync,
  unlinkSync,
  writeSync,
} from "node:fs";
import { randomBytes } from "node:crypto";
import { basename, dirname, join } from "node:path";

/** A lock older than this is treated as left behind by a crashed process. */
const LOCK_STALE_MS = 30_000;
/** How long a save waits for the lock before it gives up. */
const LOCK_TIMEOUT_MS = 10_000;
const LOCK_RETRY_MS = 10;

// Short synchronous sleep without busy-waiting the CPU.
const sleepCell = new Int32Array(new SharedArrayBuffer(4));
function sleep(ms: number): void {
  Atomics.wait(sleepCell, 0, 0, ms);
}

/**
 * Write a JSON file so that the target is never partly written.
 * Throws on failure (for example a read-only folder); the old file stays.
 */
export function writeJsonFileSafe(path: string, value: unknown): void {
  const text = JSON.stringify(value, null, 2);
  const tmp = join(
    dirname(path),
    `.${basename(path)}.${process.pid}.${randomBytes(6).toString("hex")}.tmp`
  );
  let fd: number | null = null;
  try {
    fd = openSync(tmp, "w");
    writeSync(fd, text, null, "utf8");
    fsyncSync(fd);
    closeSync(fd);
    fd = null;
    renameWithRetry(tmp, path);
  } catch (err) {
    if (fd !== null) {
      try { closeSync(fd); } catch { /* ignore */ }
    }
    try { unlinkSync(tmp); } catch { /* ignore */ }
    throw err;
  }
}

/**
 * Windows can refuse a rename while another process has the target open for
 * reading (EPERM/EACCES/EBUSY). Wait a little and try again; Linux never
 * hits this. The old file stays intact if every try fails.
 */
function renameWithRetry(from: string, to: string): void {
  for (let attempt = 0; ; attempt++) {
    try {
      renameSync(from, to);
      return;
    } catch (err) {
      const code = (err as NodeJS.ErrnoException).code;
      const retryable = code === "EPERM" || code === "EACCES" || code === "EBUSY";
      if (!retryable || attempt >= 100) throw err;
      sleep(10);
    }
  }
}

/**
 * Run `fn` while holding the lock for `path`. `fn` must be synchronous and
 * short. It must not call withJsonFileLock or updateJsonFile for the same file.
 */
export function withJsonFileLock<T>(path: string, fn: () => T): T {
  const lockPath = `${path}.lock`;
  const deadline = Date.now() + LOCK_TIMEOUT_MS;
  let fd: number | null = null;
  while (fd === null) {
    try {
      fd = openSync(lockPath, "wx");
    } catch (err) {
      if ((err as NodeJS.ErrnoException).code !== "EEXIST") throw err;
      try {
        if (Date.now() - statSync(lockPath).mtimeMs > LOCK_STALE_MS) {
          unlinkSync(lockPath);
          continue;
        }
      } catch { /* lock was just released — try again */ }
      if (Date.now() > deadline) {
        throw new Error(`Timed out waiting for the write lock on ${basename(path)}`);
      }
      sleep(LOCK_RETRY_MS);
    }
  }
  try {
    try { writeSync(fd, String(process.pid)); } catch { /* ignore */ }
    return fn();
  } finally {
    try { closeSync(fd); } catch { /* ignore */ }
    try { unlinkSync(lockPath); } catch { /* ignore */ }
  }
}

/**
 * Locked read-modify-write of a JSON file. Reads the file fresh inside the
 * lock, applies `mutate`, and saves the result with writeJsonFileSafe.
 * Throws if the file exists but cannot be read as JSON, so a damaged file is
 * never replaced by the fallback value.
 */
export function updateJsonFile<T>(
  path: string,
  fallback: T,
  mutate: (current: T) => T
): T {
  return withJsonFileLock(path, () => {
    let current = fallback;
    if (existsSync(path)) {
      current = JSON.parse(readFileSync(path, "utf-8")) as T;
    }
    const next = mutate(current);
    writeJsonFileSafe(path, next);
    return next;
  });
}

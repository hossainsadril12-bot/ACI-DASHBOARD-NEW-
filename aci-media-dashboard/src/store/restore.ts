import fs from "node:fs/promises";
import { existsSync } from "node:fs";
import { randomUUID } from "node:crypto";
import os from "node:os";
import path from "node:path";
import { createClient } from "@libsql/client";
import { APP_ID, STORE_FILE, toFileUrl } from "./client";
import { fileStamp } from "./backup";

const NOT_BACKUP = "This is not a Media Mind backup file.";
export const SIGN_INS_KEPT = "The backup's old sign-ins could not be cleared, so nothing was restored. Keep the app stopped and restore again.";
export const NEWER_BACKUP = "This backup was made by a newer version of Media Mind. Update the app first, then restore.";

/** The `when` of the newest migration this app ships. Drizzle stores it as created_at in __drizzle_migrations. */
async function appNewestMigration(): Promise<number> {
  return newestMigration(JSON.parse(await fs.readFile(path.join(process.cwd(), "drizzle-store", "meta", "_journal.json"), "utf8")));
}

/** The newest `when` in a Drizzle journal. Throws on an empty or broken journal, which would otherwise make every backup look newer. */
export function newestMigration(journal: unknown): number {
  const entries = (journal as { entries?: unknown } | null)?.entries;
  const whens = Array.isArray(entries) ? entries.map((e) => (e as { when?: unknown } | null)?.when) : [];
  if (whens.length === 0 || !whens.every((w): w is number => typeof w === "number" && Number.isFinite(w) && w > 0)) {
    throw new Error("The app's migration list is missing or broken.");
  }
  return Math.max(...whens);
}

/** Signs everyone out of the restored store: a backup's sessions and sign-in locks are old ones (a person switched off since
 *  could otherwise come back with a session it kept), so every session and lock is cleared. The file is left out of
 *  WAL mode so the change is in the one file; the app turns WAL back on when it opens the store. */
async function clearSignIns(file: string): Promise<void> {
  const c = createClient({ url: toFileUrl(file) });
  try {
    await c.execute("PRAGMA journal_mode = DELETE");
    const r = await c.execute("SELECT name FROM sqlite_master WHERE type = 'table' AND name IN ('admin_session', 'login_lock')");
    const tables = new Set(r.rows.map((x) => String(x.name)));
    await c.batch([...tables].map((t) => (t === "admin_session" ? "DELETE FROM admin_session" : "DELETE FROM login_lock")), "write");
  } finally {
    c.close();
  }
}

/** `<base>.db`, or `<base>-2.db` and so on while a store or its -wal or -shm file already has the name. A rename takes
 *  the place of an existing file without a word, so a second restore in the same minute would lose the live data. */
function freeName(base: string): string {
  for (let n = 1; ; n++) {
    const file = `${base}${n === 1 ? "" : `-${n}`}.db`;
    if (["", "-wal", "-shm"].every((ext) => !existsSync(file + ext))) return file;
  }
}

/** Replaces the store file with a backup, with every session and sign-in lock cleared. Run only while the app is stopped.
 *  On any failure the data folder is left as it was. */
export async function restoreBackupFile(dataDir: string, backupPath: string, now: Date = new Date()): Promise<{ previous: string | null }> {
  const head = Buffer.alloc(16);
  const fh = await fs.open(backupPath, "r");
  try {
    await fh.read(head, 0, 16, 0);
  } finally {
    await fh.close();
  }
  if (head.toString("latin1") !== "SQLite format 3\u0000") throw new Error(NOT_BACKUP);

  const check = createClient({ url: toFileUrl(backupPath) });
  let backupNewest: number;
  try {
    const r = await check.execute("SELECT value FROM meta WHERE key = 'app'");
    if (r.rows[0]?.value !== APP_ID) throw new Error(NOT_BACKUP);
    const m = await check.execute("SELECT max(created_at) AS t FROM __drizzle_migrations");
    backupNewest = Number(m.rows[0]?.t);
  } catch {
    throw new Error(NOT_BACKUP);
  } finally {
    check.close();
  }
  // An empty migrations table gives 0 and a text value gives NaN; neither is a real backup.
  if (!Number.isFinite(backupNewest) || backupNewest <= 0) throw new Error(NOT_BACKUP);
  if (backupNewest > (await appNewestMigration())) throw new Error(NEWER_BACKUP);

  // The backup is signed out in a scratch copy first, so the data folder changes only once that worked. The copy is
  // then copied into place (not moved): the libsql client can hold a closed file open on Windows, which blocks a move
  // or a delete but not a read. Its name is one the backup temp sweep removes, should it still be held here.
  const clean = path.join(os.tmpdir(), `media-mind-backup-${randomUUID()}.db`);
  try {
    await fs.copyFile(backupPath, clean);
    await clearSignIns(clean);
  } catch {
    await fs.rm(clean, { force: true }).catch(() => {});
    throw new Error(SIGN_INS_KEPT);
  }

  const target = path.join(dataDir, STORE_FILE);
  let previous: string | null = null;
  const moved: string[] = [];
  try {
    if (existsSync(target)) {
      previous = freeName(path.join(dataDir, `media-mind.before-restore-${fileStamp(now)}`));
      await fs.rename(target, previous);
      moved.push("");
      for (const ext of ["-wal", "-shm"]) {
        if (existsSync(target + ext)) {
          await fs.rename(target + ext, previous + ext);
          moved.push(ext);
        }
      }
    }
    try {
      await fs.copyFile(clean, target);
    } catch (e) {
      // Put the old store back so a failed restore never leaves the app without data.
      await fs.rm(target, { force: true });
      if (previous) for (const ext of moved) await fs.rename(previous + ext, target + ext);
      throw e;
    }
  } finally {
    await fs.rm(clean, { force: true }).catch(() => {});
  }
  return { previous };
}

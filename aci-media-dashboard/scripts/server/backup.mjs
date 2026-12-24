// The nightly backup. `--once` makes one checked copy, prunes and exits (0, or 1 when it failed). Without it, the same
// runs every night at 02:30 in Dhaka. Needs MEDIA_MIND_DATA_DIR and BACKUP_DIR.
// A copy is written as partial-<id>.db, checked, and only then given its real name. Nothing is deleted before that.
import { randomUUID } from "node:crypto";
import fs from "node:fs/promises";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";
import { createClient } from "@libsql/client";
import { copyName, keepers, msUntilNextRun } from "./retention.mjs";

const PARTIAL = /^partial-[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}\.db(-journal)?$/;
const STALE_MS = 24 * 60 * 60 * 1000;

/** @param {string} name */
function folder(name) {
  const value = process.env[name]?.trim();
  if (!value) throw new Error(`${name} is not set.`);
  return path.resolve(value);
}

/** Writes a consistent copy of the live store. Safe while the app runs. @param {string} source @param {string} target */
async function copyStore(source, target) {
  await fs.access(source); // Opening a missing file would create an empty store.
  const live = createClient({ url: "file:" + source.split(path.sep).join("/"), timeout: 30_000 });
  try {
    await live.execute({ sql: "VACUUM INTO ?", args: [target] });
  } finally {
    live.close();
  }
}

/** Throws unless the file is a whole, undamaged Media Mind store. Node's own SQLite lets go of the file on close. @param {string} file */
function checkCopy(file) {
  const copy = new DatabaseSync(file, { readOnly: true });
  try {
    const found = Object.values(copy.prepare("PRAGMA integrity_check").get() ?? {})[0];
    if (found !== "ok") throw new Error(`The copy is damaged. SQLite says: ${found}`);
    if (copy.prepare("SELECT value FROM meta WHERE key = 'app'").get()?.value !== "media-mind") throw new Error("The copy is not a Media Mind store.");
  } finally {
    copy.close();
  }
}

/** Makes sure the copy is on the disk before it gets its real name. @param {string} file */
async function flush(file) {
  const handle = await fs.open(file, "r+");
  try {
    await handle.sync();
  } finally {
    await handle.close();
  }
}

/** Removes old copies, and half-made files a stopped run left over a day ago. Runs only after a good copy. @param {string} dir @param {Date} now */
async function prune(dir, now) {
  const names = await fs.readdir(dir);
  const keep = keepers(names, now);
  for (const name of names) {
    const file = path.join(dir, name);
    try {
      const old = PARTIAL.test(name) ? now.getTime() - (await fs.stat(file)).mtimeMs > STALE_MS : !keep.has(name);
      if (!old) continue;
      await fs.rm(file);
      console.log(`Old backup removed: ${name}`);
    } catch (e) {
      console.error(`Could not remove ${name}: ${e instanceof Error ? e.message : e}`);
    }
  }
}

/** One backup. Returns false when it failed; then every older copy is still there. @returns {Promise<boolean>} */
async function backup() {
  let partial;
  try {
    const source = path.join(folder("MEDIA_MIND_DATA_DIR"), "media-mind.db");
    const dir = folder("BACKUP_DIR");
    await fs.access(dir);
    partial = path.join(dir, `partial-${randomUUID()}.db`);
    const now = new Date();
    await copyStore(source, partial);
    checkCopy(partial);
    await flush(partial);
    const name = copyName(now);
    await fs.rename(partial, path.join(dir, name)); // A second copy in the same minute takes the place of the first.
    console.log(`Backup made: ${name}`);
    await prune(dir, now);
    return true;
  } catch (e) {
    if (partial) for (const ext of ["", "-journal"]) await fs.rm(partial + ext, { force: true }).catch(() => {});
    console.error(`Backup failed, older backups were kept: ${e instanceof Error ? e.message : e}`);
    return false;
  }
}

async function main() {
  process.umask(0o077); // Only the app user may read a backup.
  if (process.argv.includes("--once")) {
    process.exitCode = (await backup()) ? 0 : 1;
    return;
  }
  for (;;) {
    const wait = msUntilNextRun(new Date());
    console.log(`Next backup in ${Math.round(wait / 60_000)} minutes, at 02:30 Dhaka time.`);
    await new Promise((resolve) => setTimeout(resolve, wait + 1000)); // One second late, so a timer that fires early does not run twice.
    await backup();
  }
}

main();

import { spawn } from "node:child_process";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { createClient } from "@libsql/client";
import { afterEach, describe, expect, it } from "vitest";
import { getActiveData, publishVersion } from "../../src/store/datasets";
import { openStore, STORE_FILE, toFileUrl, type Store } from "../../src/store/client";

// Runs the real script as its own process, as the backup service does, on temp folders only.
const SCRIPT = path.join(process.cwd(), "scripts", "server", "backup.mjs");
const GOOD_NAME = /^media-mind-\d{4}-\d\d-\d\dT\d\d-\d\d\.db$/;
const OLD = ["media-mind-2025-01-05T02-30.db", "media-mind-2025-01-06T02-30.db"];

const dirs: string[] = [];
const stores: Store[] = [];
afterEach(async () => {
  for (const s of stores.splice(0)) s.$client.close();
  for (const d of dirs.splice(0)) {
    // Windows can keep a file handle open briefly; a leftover temp folder is harmless.
    await fs.rm(d, { recursive: true, force: true }).catch((e: NodeJS.ErrnoException) => {
      if (e.code !== "EBUSY" && e.code !== "EPERM") throw e;
    });
  }
});

async function folders() {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), "mm-nightly-test-"));
  dirs.push(root);
  const data = path.join(root, "data");
  const backups = path.join(root, "backups");
  await fs.mkdir(data);
  await fs.mkdir(backups);
  return { data, backups };
}
async function liveStore(data: string) {
  const store = await openStore(toFileUrl(path.join(data, STORE_FILE)));
  stores.push(store);
  return store;
}
const publish = (store: Store, data: string) =>
  publishVersion(store, { datasetKey: "billing", kind: "billing", label: data, source: "upload", summary: {}, data, file: { name: "b.xlsx", bytes: Buffer.from(data) } });
/** Two copies from January 2025: a good run removes the older one, so its survival shows that nothing was pruned. */
const addOldCopies = (backups: string) => Promise.all(OLD.map((n) => fs.writeFile(path.join(backups, n), "old copy")));

function once(data: string, backups: string): Promise<{ code: number | null; out: string }> {
  return new Promise((resolve, reject) => {
    const child = spawn(process.execPath, [SCRIPT, "--once"], { env: { ...process.env, MEDIA_MIND_DATA_DIR: data, BACKUP_DIR: backups } });
    let out = "";
    child.stdout.on("data", (b) => (out += b));
    child.stderr.on("data", (b) => (out += b));
    child.on("error", reject);
    child.on("close", (code) => resolve({ code, out }));
  });
}

describe("backup.mjs --once", () => {
  it("makes one checked copy that opens as a store, then prunes only names it knows", async () => {
    const { data, backups } = await folders();
    await publish(await liveStore(data), "billing-v1");
    await addOldCopies(backups);
    await fs.writeFile(path.join(backups, "notes.txt"), "mine");

    const r = await once(data, backups);
    expect(r.out).toContain("Backup made");
    expect(r.code).toBe(0);
    const names = await fs.readdir(backups);
    expect(names).toContain("notes.txt");
    expect(names).toContain(OLD[1]); // newest of January 2025
    expect(names).not.toContain(OLD[0]);
    const made = names.filter((n) => GOOD_NAME.test(n) && !OLD.includes(n));
    expect(made).toHaveLength(1);
    expect(names).toHaveLength(3); // no half-made file left
    if (process.platform !== "win32") expect((await fs.stat(path.join(backups, made[0]))).mode & 0o777).toBe(0o600);

    const copy = await openStore(toFileUrl(path.join(backups, made[0])));
    stores.push(copy);
    expect((await getActiveData(copy, "billing"))?.data).toBe("billing-v1");
  });

  it("copies a store that is being written to, WAL pages included", async () => {
    const { data, backups } = await folders();
    const store = await liveStore(data);
    await publish(store, "before");
    let writing = true;
    let writes = 0;
    const writer = (async () => {
      while (writing) {
        await publish(store, `during-${writes}`);
        writes++;
        await new Promise((r) => setTimeout(r, 1)); // libsql works in-process: without a pause the script's exit is never seen
      }
    })();
    const r = await once(data, backups);
    writing = false;
    await writer;
    expect(r.code, r.out).toBe(0);
    expect(writes).toBeGreaterThan(0);

    const [name] = await fs.readdir(backups);
    const copy = await openStore(toFileUrl(path.join(backups, name)));
    stores.push(copy);
    expect((await copy.$client.execute("PRAGMA integrity_check")).rows[0].integrity_check).toBe("ok");
    expect((await getActiveData(copy, "billing"))?.data).toMatch(/^(before|during-\d+)$/);
  });

  it("two runs in one minute leave one good copy per minute and no half-made file", async () => {
    const { data, backups } = await folders();
    await publish(await liveStore(data), "billing-v1");
    const [a, b] = await Promise.all([once(data, backups), once(data, backups)]);
    // Linux, where the server runs, replaces a file at any moment. Windows may refuse one of two runs that do it at once.
    const refused = [a, b].filter((run) => process.platform === "win32" && run.code === 1 && /EPERM.*rename/.test(run.out));
    expect(refused.length).toBeLessThan(2);
    for (const run of [a, b]) if (!refused.includes(run)) expect(run.code, run.out).toBe(0);
    const names = await fs.readdir(backups);
    // One name, or two when the clock passed a minute between the runs.
    expect(names.length === 1 || names.length === 2).toBe(true);
    for (const n of names) {
      expect(n).toMatch(GOOD_NAME);
      const copy = await openStore(toFileUrl(path.join(backups, n)));
      stores.push(copy);
      expect((await getActiveData(copy, "billing"))?.data).toBe("billing-v1");
    }
  });

  const broken: [string, (data: string) => Promise<void>][] = [
    ["is missing", async () => {}],
    ["is not a database", (data) => fs.writeFile(path.join(data, STORE_FILE), "not a database at all, just text ".repeat(200))],
    ["is a database of something else", async (data) => {
      const c = createClient({ url: toFileUrl(path.join(data, STORE_FILE)) });
      await c.execute("CREATE TABLE x(a)");
      c.close();
    }],
    ["has damaged pages", async (data) => {
      const file = path.join(data, STORE_FILE);
      const c = createClient({ url: toFileUrl(file) });
      await c.execute("CREATE TABLE meta(key TEXT PRIMARY KEY, value TEXT)");
      await c.execute("INSERT INTO meta VALUES ('app', 'media-mind')");
      await c.execute("CREATE TABLE t(a INTEGER PRIMARY KEY, b TEXT)");
      await c.execute("WITH RECURSIVE n(i) AS (SELECT 1 UNION ALL SELECT i+1 FROM n WHERE i < 2000) INSERT INTO t SELECT i, hex(randomblob(50)) FROM n");
      c.close();
      const bytes = await fs.readFile(file);
      bytes.fill(0xff, bytes.length / 2, bytes.length / 2 + 8192);
      await fs.writeFile(file, bytes);
    }],
    ["holds a row that breaks its own rules", async (data) => {
      // VACUUM INTO copies such a row without a word: only the check of the copy sees it.
      const c = createClient({ url: toFileUrl(path.join(data, STORE_FILE)) });
      await c.execute("CREATE TABLE meta(key TEXT PRIMARY KEY, value TEXT)");
      await c.execute("INSERT INTO meta VALUES ('app', 'media-mind')");
      await c.execute("CREATE TABLE t(a INTEGER)");
      await c.execute("INSERT INTO t VALUES (NULL)");
      await c.execute("PRAGMA writable_schema = ON");
      await c.execute("UPDATE sqlite_schema SET sql = 'CREATE TABLE t(a INTEGER NOT NULL)' WHERE name = 't'");
      c.close();
    }],
  ];
  it.each(broken)("exits 1 and deletes nothing when the store %s", async (_what, make) => {
    const { data, backups } = await folders();
    await make(data);
    await addOldCopies(backups);
    const r = await once(data, backups);
    expect(r.code).toBe(1);
    expect(r.out).toContain("Backup failed");
    expect((await fs.readdir(backups)).sort()).toEqual(OLD); // both old copies, and no half-made file
    if (_what.includes("breaks its own rules")) expect(r.out).toContain("NULL value in t.a"); // SQLite's own words
    if (_what === "is missing") expect(await fs.readdir(data)).toEqual([]); // a missing store is not created
  });

  it("exits 1 when the backups folder is missing", async () => {
    const { data, backups } = await folders();
    await publish(await liveStore(data), "billing-v1");
    const r = await once(data, path.join(backups, "nope"));
    expect(r.code).toBe(1);
    expect(r.out).toContain("Backup failed");
  });

  it("removes a half-made file left by a stopped run, but not a fresh one", async () => {
    const { data, backups } = await folders();
    await publish(await liveStore(data), "billing-v1");
    const stale = "partial-11111111-1111-4111-8111-111111111111.db";
    const fresh = "partial-22222222-2222-4222-8222-222222222222.db";
    for (const n of [stale, fresh]) await fs.writeFile(path.join(backups, n), "half");
    const twoDaysAgo = new Date(Date.now() - 2 * 86_400_000);
    await fs.utimes(path.join(backups, stale), twoDaysAgo, twoDaysAgo);
    const r = await once(data, backups);
    expect(r.code, r.out).toBe(0);
    const names = await fs.readdir(backups);
    expect(names).toContain(fresh);
    expect(names).not.toContain(stale);
  });
});

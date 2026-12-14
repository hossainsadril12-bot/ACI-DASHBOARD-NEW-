import { eq } from "drizzle-orm";
import { setting } from "@/store/schema";
import type { Store, StoreTx } from "@/store/client";
import { DUMMY_HASH, hashPassword, isBcryptHash, verifyPassword } from "./password";
import { generateCode, isWellFormedCode, normaliseCode } from "./recovery-code";

export const ADMIN_PASSWORD_KEY = "admin.passwordHash";
export const RECOVERY_HASH_KEY = "admin.recoveryHash";
export const RECOVERY_MADE_AT_KEY = "admin.recoveryMadeAt";

type Db = Store | StoreTx;

async function read(store: Db, key: string): Promise<unknown> {
  const row = await store.query.setting.findFirst({ where: eq(setting.key, key) });
  return row?.value;
}

async function write(store: Db, key: string, value: string | number, updatedAt: Date): Promise<void> {
  await store
    .insert(setting)
    .values({ key, value, updatedAt })
    .onConflictDoUpdate({ target: setting.key, set: { value, updatedAt } });
}

/** The live admin password hash: the stored one when it is a real bcrypt hash, else the env one. */
export async function getAdminPasswordHash(store: Db, envHash: string): Promise<string> {
  const v = await read(store, ADMIN_PASSWORD_KEY);
  return typeof v === "string" && isBcryptHash(v) ? v : envHash;
}

export async function setAdminPassword(store: Db, hash: string, now: Date): Promise<void> {
  await write(store, ADMIN_PASSWORD_KEY, hash, now);
}

export async function getRecoveryStatus(store: Db): Promise<{ madeAt: Date } | null> {
  const hash = await read(store, RECOVERY_HASH_KEY);
  const madeAt = await read(store, RECOVERY_MADE_AT_KEY);
  if (typeof hash !== "string" || !isBcryptHash(hash) || typeof madeAt !== "number") return null;
  return { madeAt: new Date(madeAt) };
}

/** A new code replaces any old one. Returns the plain normalised code; only its hash is stored. */
export async function makeRecoveryCode(store: Db, now: Date): Promise<string> {
  const code = generateCode();
  await write(store, RECOVERY_HASH_KEY, await hashPassword(code), now);
  await write(store, RECOVERY_MADE_AT_KEY, now.getTime(), now);
  return code;
}

/**
 * Always exactly one bcrypt compare, whether or not a code is stored or the input is well formed.
 * `hash` is the stored hash that matched (for a one-use compare-and-swap), else null.
 */
export async function checkRecoveryCode(store: Db, input: string): Promise<{ ok: boolean; hash: string | null }> {
  const stored = await read(store, RECOVERY_HASH_KEY);
  const hash = typeof stored === "string" && isBcryptHash(stored) ? stored : null;
  const code = normaliseCode(input);
  const wellFormed = isWellFormedCode(code);
  const matched = await verifyPassword(wellFormed ? code : "", hash ?? DUMMY_HASH);
  return hash !== null && wellFormed && matched ? { ok: true, hash } : { ok: false, hash: null };
}

import { createHash, randomBytes } from "node:crypto";
import { and, eq, gt, isNull, lte, ne } from "drizzle-orm";
import { adminSession } from "@/store/schema";
import type { Store, StoreTx } from "@/store/client";

export const SESSION_COOKIE = "mm_admin";
export const SESSION_COOKIE_OPTIONS = { httpOnly: true, secure: true, sameSite: "lax", path: "/" } as const;
export const SESSION_MS = 8 * 60 * 60 * 1000;

const hashToken = (token: string) => createHash("sha256").update(token).digest("hex");
const usable = (token: string | undefined): token is string => !!token && token.length <= 100;

/** A new session. `staffId` null = the admin. */
export async function createSession(
  store: Store,
  now: Date = new Date(),
  staffId: string | null = null,
): Promise<{ token: string; expiresAt: Date }> {
  await store.delete(adminSession).where(lte(adminSession.expiresAt, now));
  const token = randomBytes(32).toString("base64url");
  const expiresAt = new Date(now.getTime() + SESSION_MS);
  await store.insert(adminSession).values({ tokenHash: hashToken(token), staffId, createdAt: now, expiresAt });
  return { token, expiresAt };
}

/** Whose session this is (staffId null = the admin), or null when there is none. */
export async function getSession(
  store: Store,
  token: string | undefined,
  now: Date = new Date(),
): Promise<{ staffId: string | null } | null> {
  if (!usable(token)) return null;
  const row = await store.query.adminSession.findFirst({
    where: and(eq(adminSession.tokenHash, hashToken(token)), gt(adminSession.expiresAt, now)),
    columns: { staffId: true },
  });
  return row ? { staffId: row.staffId ?? null } : null;
}

/** True only for an ADMIN session (staffId null). A person's session never makes isAdmin() true. */
export async function isValidSession(store: Store, token: string | undefined, now: Date = new Date()): Promise<boolean> {
  if (!usable(token)) return false;
  const row = await store.query.adminSession.findFirst({
    where: and(eq(adminSession.tokenHash, hashToken(token)), gt(adminSession.expiresAt, now), isNull(adminSession.staffId)),
    columns: { tokenHash: true },
  });
  return row !== undefined;
}

export async function deleteSession(store: Store, token: string | undefined): Promise<void> {
  if (token) await store.delete(adminSession).where(eq(adminSession.tokenHash, hashToken(token)));
}

/** Ends every session of one person. The admin's sessions are never touched. */
export async function deleteSessionsFor(store: Store, staffId: string): Promise<void> {
  await store.delete(adminSession).where(eq(adminSession.staffId, staffId));
}

/** Ends every ADMIN session (staffId null), except the one token given. Staff sessions are never touched. */
export async function deleteAdminSessions(store: Store | StoreTx, exceptToken?: string): Promise<void> {
  const admin = isNull(adminSession.staffId);
  await store
    .delete(adminSession)
    .where(exceptToken && usable(exceptToken) ? and(admin, ne(adminSession.tokenHash, hashToken(exceptToken))) : admin);
}

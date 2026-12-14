import { describe, expect, it } from "vitest";
import { createTestStore } from "@/store/test-store";
import { adminSession, staff } from "@/store/schema";
import {
  SESSION_COOKIE_OPTIONS,
  SESSION_MS,
  createSession,
  deleteAdminSessions,
  deleteSession,
  deleteSessionsFor,
  getSession,
  isValidSession,
} from "./session";

const t0 = new Date("2026-11-15T10:00:00Z");

describe("admin sessions", () => {
  it("accepts a fresh token and stores only its hash", async () => {
    const store = await createTestStore();
    const { token, expiresAt } = await createSession(store, t0);
    expect(expiresAt).toEqual(new Date(t0.getTime() + SESSION_MS));
    expect(await isValidSession(store, token, t0)).toBe(true);
    const rows = await store.select().from(adminSession);
    expect(rows).toHaveLength(1);
    expect(rows[0].tokenHash).not.toBe(token);
  });

  it("rejects missing, unknown, over-long and expired tokens", async () => {
    const store = await createTestStore();
    const { token } = await createSession(store, t0);
    expect(await isValidSession(store, undefined, t0)).toBe(false);
    expect(await isValidSession(store, "nope", t0)).toBe(false);
    expect(await isValidSession(store, "x".repeat(500), t0)).toBe(false);
    expect(await isValidSession(store, token, new Date(t0.getTime() + SESSION_MS))).toBe(false);
  });

  it("signs out by deleting the session", async () => {
    const store = await createTestStore();
    const { token } = await createSession(store, t0);
    await deleteSession(store, token);
    expect(await isValidSession(store, token, t0)).toBe(false);
  });

  it("clears expired sessions when a new one is made", async () => {
    const store = await createTestStore();
    await createSession(store, t0);
    await createSession(store, new Date(t0.getTime() + SESSION_MS + 1));
    expect(await store.select().from(adminSession)).toHaveLength(1);
  });
});

describe("sessions per person", () => {
  async function storeWithPeople() {
    const store = await createTestStore();
    const row = { name: "P", passwordHash: "h", role: "viewer" as const, sections: [] };
    await store.insert(staff).values([{ ...row, id: "ACI-1" }, { ...row, id: "ACI-2" }]);
    return store;
  }

  it("a staff session is not an admin session", async () => {
    const store = await storeWithPeople();
    const person = await createSession(store, t0, "ACI-1");
    const admin = await createSession(store, t0);
    expect(await isValidSession(store, person.token, t0)).toBe(false);
    expect(await isValidSession(store, admin.token, t0)).toBe(true);
  });

  it("getSession says whose session it is, and refuses bad or expired tokens", async () => {
    const store = await storeWithPeople();
    const person = await createSession(store, t0, "ACI-1");
    const admin = await createSession(store, t0);
    expect(await getSession(store, person.token, t0)).toEqual({ staffId: "ACI-1" });
    expect(await getSession(store, admin.token, t0)).toEqual({ staffId: null });
    expect(await getSession(store, undefined, t0)).toBeNull();
    expect(await getSession(store, "nope", t0)).toBeNull();
    expect(await getSession(store, "x".repeat(500), t0)).toBeNull();
    expect(await getSession(store, person.token, new Date(t0.getTime() + SESSION_MS))).toBeNull();
  });

  it("deleteSessionsFor ends only that person's sessions", async () => {
    const store = await storeWithPeople();
    const a = await createSession(store, t0, "ACI-1");
    const b = await createSession(store, t0, "ACI-1");
    const other = await createSession(store, t0, "ACI-2");
    const admin = await createSession(store, t0);
    await deleteSessionsFor(store, "ACI-1");
    expect(await getSession(store, a.token, t0)).toBeNull();
    expect(await getSession(store, b.token, t0)).toBeNull();
    expect(await getSession(store, other.token, t0)).toEqual({ staffId: "ACI-2" });
    expect(await getSession(store, admin.token, t0)).toEqual({ staffId: null });
  });
});

describe("session cookie options", () => {
  it("pins httpOnly, secure, sameSite lax and path /", () => {
    expect(SESSION_COOKIE_OPTIONS).toEqual({ httpOnly: true, secure: true, sameSite: "lax", path: "/" });
  });
});

describe("deleteAdminSessions", () => {
  it("ends admin sessions, keeps staff sessions and the excepted one", async () => {
    const store = await createTestStore();
    await store.insert(staff).values({ id: "ACI-1", name: "P", passwordHash: "h", role: "viewer", sections: [] });
    const person = await createSession(store, t0, "ACI-1");
    const a1 = await createSession(store, t0);
    const a2 = await createSession(store, t0);
    const keep = await createSession(store, t0);
    await deleteAdminSessions(store, keep.token);
    expect(await isValidSession(store, a1.token, t0)).toBe(false);
    expect(await isValidSession(store, a2.token, t0)).toBe(false);
    expect(await isValidSession(store, keep.token, t0)).toBe(true);
    expect(await getSession(store, person.token, t0)).toEqual({ staffId: "ACI-1" });
    await deleteAdminSessions(store);
    expect(await isValidSession(store, keep.token, t0)).toBe(false);
    expect(await getSession(store, person.token, t0)).toEqual({ staffId: "ACI-1" });
  });
});

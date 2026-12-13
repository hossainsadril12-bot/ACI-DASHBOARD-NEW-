import { and, eq, inArray } from "drizzle-orm";
import { ValidationError } from "@/server/errors";
import { hashPassword, verifyPassword } from "@/auth/password";
import { SECTION_KEYS, type SectionKey } from "@/auth/sections";
import { adminSession, business, setting, staff } from "./schema";
import type { Store, StoreTx } from "./client";

export type StaffRole = "editor" | "viewer";
/** A person, never with the password hash. */
export type Staff = {
  id: string;
  name: string;
  role: StaffRole;
  active: boolean;
  mustChange: boolean;
  sections: SectionKey[];
  businesses: string[] | null;
  createdAt: Date;
  updatedAt: Date;
};
export type StaffInput = { name: string; role: StaffRole; sections: SectionKey[]; businesses: string[] | null };

/** changeOwnPassword's refusal for a wrong current password (or a switched-off person); the action counts these. */
export const WRONG_CURRENT_PASSWORD = "Your current password is wrong.";

const REQUIRE_SIGN_IN = "require_sign_in";
const ID_RE = /^[A-Z0-9._-]{2,40}$/;
const ROLES: readonly string[] = ["editor", "viewer"];

/** Every column except the hash. */
const PUBLIC_COLUMNS = {
  id: true,
  name: true,
  role: true,
  active: true,
  mustChange: true,
  sections: true,
  businesses: true,
  createdAt: true,
  updatedAt: true,
} as const;

const PUBLIC_ROW = {
  id: staff.id,
  name: staff.name,
  role: staff.role,
  active: staff.active,
  mustChange: staff.mustChange,
  sections: staff.sections,
  businesses: staff.businesses,
  createdAt: staff.createdAt,
  updatedAt: staff.updatedAt,
};

/** Trim and upper-case a typed staff ID; null when it is not 2 to 40 of A-Z 0-9 . _ - */
export function normStaffId(raw: string): string | null {
  const id = raw.trim().toUpperCase();
  return ID_RE.test(id) ? id : null;
}

/** At least 12 characters (as hashPassword wants) and at most 72 bytes (bcrypt's limit; a Bangla letter is 3 bytes). */
function checkPassword(password: string): void {
  if (typeof password !== "string" || password.length < 12 || Buffer.byteLength(password, "utf8") > 72) {
    throw new ValidationError("Use a password of at least 12 characters and at most 72 bytes.");
  }
}

/** Ends every session of one person, inside the caller's transaction. */
async function endSessionsTx(tx: StoreTx, staffId: string): Promise<void> {
  await tx.delete(adminSession).where(eq(adminSession.staffId, staffId));
}

/** Checks name, role, sections and businesses; returns the cleaned values. */
async function cleanInput(store: Store, input: StaffInput): Promise<StaffInput> {
  const name = typeof input.name === "string" ? input.name.trim() : "";
  if (name.length < 1 || name.length > 80) throw new ValidationError("Name must be 1 to 80 characters.");
  if (!ROLES.includes(input.role)) throw new ValidationError("Role must be Editor or Viewer.");
  if (!Array.isArray(input.sections) || input.sections.some((s) => !(SECTION_KEYS as readonly string[]).includes(s))) {
    throw new ValidationError("Unknown section.");
  }
  const sections = SECTION_KEYS.filter((k) => input.sections.includes(k));
  let businesses: string[] | null = null;
  if (input.businesses !== null) {
    if (!Array.isArray(input.businesses) || input.businesses.length === 0) {
      throw new ValidationError("Pick at least one business, or all businesses.");
    }
    if (input.businesses.some((slug) => typeof slug !== "string")) throw new ValidationError("Unknown business.");
    const wanted = [...new Set(input.businesses)];
    const found = await store.select({ slug: business.slug }).from(business).where(inArray(business.slug, wanted));
    if (found.length !== wanted.length) throw new ValidationError("Unknown business.");
    businesses = wanted;
  }
  return { name, role: input.role, sections, businesses };
}

function idOrThrow(raw: string): string {
  const id = typeof raw === "string" ? normStaffId(raw) : null;
  if (!id) throw new ValidationError("No person with that staff ID.");
  return id;
}

export async function getStaff(store: Store, id: string): Promise<Staff | null> {
  const norm = normStaffId(id);
  if (!norm) return null;
  const row = await store.query.staff.findFirst({ where: eq(staff.id, norm), columns: PUBLIC_COLUMNS });
  return row ?? null;
}

/** For sign-in only. Never send the hash anywhere. */
export async function getStaffHash(store: Store, id: string): Promise<{ hash: string; active: boolean } | null> {
  const norm = normStaffId(id);
  if (!norm) return null;
  const row = await store.query.staff.findFirst({ where: eq(staff.id, norm), columns: { passwordHash: true, active: true } });
  return row ? { hash: row.passwordHash, active: row.active } : null;
}

/** Ordered by name, ignoring case (as the catalog lists are), then by id. */
export async function listStaff(store: Store): Promise<Staff[]> {
  const rows = await store.query.staff.findMany({ columns: PUBLIC_COLUMNS });
  return rows.sort((a, b) => a.name.localeCompare(b.name) || a.id.localeCompare(b.id));
}

export async function createStaff(
  store: Store,
  input: StaffInput & { id: string; password: string },
  adminUser: string,
): Promise<Staff> {
  const id = typeof input.id === "string" ? normStaffId(input.id) : null;
  if (!id) throw new ValidationError("Staff ID must be 2 to 40 letters, digits, dots, dashes or underscores.");
  if (id === adminUser.trim().toUpperCase()) throw new ValidationError("That staff ID is taken.");
  const clean = await cleanInput(store, input);
  checkPassword(input.password);
  if (await getStaff(store, id)) throw new ValidationError("That staff ID is already used.");
  const passwordHash = await hashPassword(input.password);
  const at = new Date();
  const [row] = await store
    .insert(staff)
    .values({ id, ...clean, passwordHash, mustChange: true, active: true, createdAt: at, updatedAt: at })
    .onConflictDoNothing()
    .returning(PUBLIC_ROW);
  if (!row) throw new ValidationError("That staff ID is already used.");
  return row;
}

export async function updateStaff(store: Store, id: string, input: StaffInput): Promise<Staff> {
  const norm = idOrThrow(id);
  const clean = await cleanInput(store, input);
  const [row] = await store
    .update(staff)
    .set({ ...clean, updatedAt: new Date() })
    .where(eq(staff.id, norm))
    .returning(PUBLIC_ROW);
  if (!row) throw new ValidationError("No person with that staff ID.");
  return row;
}

/** Switching a person off also ends all their sessions. */
export async function setStaffActive(store: Store, id: string, active: boolean): Promise<void> {
  const norm = idOrThrow(id);
  await store.transaction(async (tx) => {
    const [row] = await tx
      .update(staff)
      .set({ active: active === true, updatedAt: new Date() })
      .where(eq(staff.id, norm))
      .returning({ id: staff.id });
    if (!row) throw new ValidationError("No person with that staff ID.");
    if (active !== true) await endSessionsTx(tx, norm);
  });
}

/** The admin gives a new password: the person must change it, and their sessions end. */
export async function setStaffPassword(store: Store, id: string, password: string): Promise<void> {
  const norm = idOrThrow(id);
  checkPassword(password);
  if (!(await getStaff(store, norm))) throw new ValidationError("No person with that staff ID.");
  // Hash before the transaction: bcrypt is slow and must not hold the write lock.
  const passwordHash = await hashPassword(password);
  await store.transaction(async (tx) => {
    const [row] = await tx
      .update(staff)
      .set({ passwordHash, mustChange: true, updatedAt: new Date() })
      .where(eq(staff.id, norm))
      .returning({ id: staff.id });
    if (!row) throw new ValidationError("No person with that staff ID.");
    await endSessionsTx(tx, norm);
  });
}

/** The person sets their own password. All their sessions end; the caller makes a new one. */
export async function changeOwnPassword(store: Store, id: string, current: string, next: string): Promise<void> {
  const norm = idOrThrow(id);
  const found = await getStaffHash(store, norm);
  const ok = found !== null && found.active && typeof current === "string" && (await verifyPassword(current, found.hash));
  if (!found || !ok) throw new ValidationError(WRONG_CURRENT_PASSWORD);
  checkPassword(next);
  if (next === current) throw new ValidationError("Use a new password, not the one you were given.");
  const passwordHash = await hashPassword(next);
  await store.transaction(async (tx) => {
    // Only while the hash is still the one checked and the person is still on.
    const [row] = await tx
      .update(staff)
      .set({ passwordHash, mustChange: false, updatedAt: new Date() })
      .where(and(eq(staff.id, norm), eq(staff.passwordHash, found.hash), eq(staff.active, true)))
      .returning({ id: staff.id });
    if (!row) throw new ValidationError("Your password was changed elsewhere. Sign in again.");
    await endSessionsTx(tx, norm);
  });
}

/** "Require sign-in": off by default, so visitors read every page as today. */
export async function getRequireSignIn(store: Store): Promise<boolean> {
  const row = await store.query.setting.findFirst({ where: eq(setting.key, REQUIRE_SIGN_IN) });
  return row?.value === true;
}

export async function setRequireSignIn(store: Store, on: boolean): Promise<void> {
  const value = on === true;
  const updatedAt = new Date();
  await store
    .insert(setting)
    .values({ key: REQUIRE_SIGN_IN, value, updatedAt })
    .onConflictDoUpdate({ target: setting.key, set: { value, updatedAt } });
}


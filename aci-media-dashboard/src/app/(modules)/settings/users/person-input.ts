import { z } from "zod";
import { SECTION_KEYS, type SectionKey } from "@/auth/sections";
import { PICK_A_BRAND, UNKNOWN_BRAND, normStaffId, type BrandAccess, type StaffInput } from "@/store/staff";

// 7.1: reading the person form. Pure. The store checks everything again (business slugs against the catalog,
// password length in bytes, the staff ID's format and that it is free); the actions name the field of its refusals.

/** The menu groups, as the person form and the people table name them. */
export const SECTION_LABELS: Readonly<Record<SectionKey, string>> = {
  home: "Home",
  campaign: "Campaign Performance",
  plan: "Plan",
  spend: "Media Spend",
  channel: "Channel Wise Spend",
  billing: "Billing & Statement",
};

export type PersonField = "id" | "name" | "role" | "sections" | "businesses" | "brands" | "password";
export type Parsed<T> = { ok: true; value: T } | { ok: false; error: string; field?: PersonField };

export const ID_MESSAGE = "Staff ID must be 2 to 40 letters, digits, dots, dashes or underscores.";
export const PASSWORD_MESSAGE = "Use a password of at least 12 characters and at most 72 bytes.";
export const ON_OFF_MESSAGE = "Pick on or off.";
export const SIGN_IN_LOCKED = "This server requires sign-in, so it stays on.";

const one = (fd: FormData, key: string): unknown => {
  const all = fd.getAll(key);
  return all.length === 1 ? all[0] : undefined;
};

/** At least 12 characters and at most 72 bytes (bcrypt's limit; a Bangla letter is 3 bytes), so the refusal shows under
 *  the password field. A UTF-8 byte count is never below the UTF-16 length, so the length check comes first and cheap. */
const Password = z.string().min(12).refine((s) => s.length <= 72 && new TextEncoder().encode(s).length <= 72);
const Fields = z.object({
  name: z.string().trim().min(1, "Name must be 1 to 80 characters.").max(80, "Name must be 1 to 80 characters."),
  role: z.enum(["editor", "viewer"], "Pick Editor or Viewer."),
  sections: z.array(z.enum(SECTION_KEYS, "Pick sections from the list.")).max(SECTION_KEYS.length, "Pick sections from the list."),
  access: z.enum(["all", "some"], "Pick all businesses, or some."),
  businesses: z.array(z.string().min(1).max(80)).max(200),
});
const FIELD_OF: Record<string, PersonField> = { name: "name", role: "role", sections: "sections", access: "businesses", businesses: "businesses" };

/** The staff ID from a form: one value, trimmed and upper-cased, else null. */
export function formStaffId(fd: FormData): string | null {
  const raw = one(fd, "id");
  return typeof raw === "string" ? normStaffId(raw) : null;
}

export const BRAND_MODE_MESSAGE = "Pick all brands, or some.";
const BRAND_ID = /^\d{1,9}$/;
const MAX_BRAND_TICKS = 2000;

/**
 * The brand list from the form, for the businesses already read: each business has a radio `brands-<slug>` ("all",
 * the default, or "some") and, for "some", tick boxes `brand` = "<slug>:<id>". Ticks under All brands, or for a business
 * not ticked, are ignored. The store checks every id against the catalog and the business again.
 */
export function parseBrands(fd: FormData, businesses: readonly string[] | null): Parsed<BrandAccess> {
  if (businesses === null) return { ok: true, value: null };
  const ticks = fd.getAll("brand");
  if (ticks.length > MAX_BRAND_TICKS || ticks.some((v) => typeof v !== "string")) return { ok: false, error: UNKNOWN_BRAND, field: "brands" };
  const lists: [string, number[]][] = [];
  for (const slug of businesses) {
    const modes = fd.getAll(`brands-${slug}`);
    if (modes.length === 0 || (modes.length === 1 && modes[0] === "all")) continue;
    if (modes.length !== 1 || modes[0] !== "some") return { ok: false, error: BRAND_MODE_MESSAGE, field: "brands" };
    const ids: number[] = [];
    for (const v of ticks as string[]) {
      if (!v.startsWith(`${slug}:`)) continue;
      const raw = v.slice(slug.length + 1);
      if (!BRAND_ID.test(raw)) return { ok: false, error: UNKNOWN_BRAND, field: "brands" };
      ids.push(Number(raw));
    }
    if (ids.length === 0) return { ok: false, error: PICK_A_BRAND, field: "brands" };
    lists.push([slug, [...new Set(ids)]]);
  }
  // fromEntries makes own keys only, whatever the slug text.
  return { ok: true, value: lists.length ? Object.fromEntries(lists) : null };
}

/** Name, role, sections, businesses and brands. "All businesses" ignores any business or brand ticks. */
export function parsePersonFields(fd: FormData): Parsed<StaffInput> {
  const parsed = Fields.safeParse({
    name: one(fd, "name"),
    role: one(fd, "role"),
    sections: fd.getAll("sections"),
    access: one(fd, "access"),
    businesses: fd.getAll("businesses"),
  });
  if (!parsed.success) {
    const issue = parsed.error.issues[0];
    const field = FIELD_OF[String(issue.path[0])] ?? "name";
    const error = field === "businesses" && issue.path[0] === "businesses" ? "Unknown business." : issue.message;
    return { ok: false, error, field };
  }
  const { name, role, sections, access, businesses } = parsed.data;
  if (access === "some" && businesses.length === 0) {
    return { ok: false, error: "Pick at least one business, or all businesses.", field: "businesses" };
  }
  const mine = access === "all" ? null : [...new Set(businesses)];
  const brands = parseBrands(fd, mine);
  if (!brands.ok) return brands;
  return { ok: true, value: { name, role, sections: [...new Set(sections)], businesses: mine, brands: brands.value } };
}

/** A password from a form (first or new). The store checks its length in bytes again. */
export function parsePassword(fd: FormData): Parsed<string> {
  const parsed = Password.safeParse(one(fd, "password"));
  return parsed.success ? { ok: true, value: parsed.data } : { ok: false, error: PASSWORD_MESSAGE, field: "password" };
}

/** "true" or "false", exactly. */
export function parseOnOff(fd: FormData, key: string): Parsed<boolean> {
  const raw = one(fd, key);
  return raw === "true" || raw === "false" ? { ok: true, value: raw === "true" } : { ok: false, error: ON_OFF_MESSAGE };
}

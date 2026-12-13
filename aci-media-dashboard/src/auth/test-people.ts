import type { Store } from "@/store/client";
import { staff } from "@/store/schema";
import type { SectionKey } from "./sections";
import { SESSION_COOKIE, createSession } from "./session";

// Test-only: a real staff row and a real session, put in the mocked cookie jar. Never used by app code.

export type TestPerson = {
  id?: string;
  role: "editor" | "viewer";
  sections?: SectionKey[];
  businesses?: string[] | null;
  mustChange?: boolean;
  active?: boolean;
};

export async function signInAsStaff(store: Store, jar: Map<string, string>, p: TestPerson): Promise<void> {
  const id = p.id ?? "ACI-1";
  await store.insert(staff).values({
    id, name: "Rahim", passwordHash: "bcrypt:unused", role: p.role, sections: p.sections ?? [],
    businesses: p.businesses ?? null, mustChange: p.mustChange ?? false, active: p.active ?? true,
  });
  jar.set(SESSION_COOKIE, (await createSession(store, new Date(), id)).token);
}

export async function signInAsAdmin(store: Store, jar: Map<string, string>): Promise<void> {
  jar.set(SESSION_COOKIE, (await createSession(store)).token);
}

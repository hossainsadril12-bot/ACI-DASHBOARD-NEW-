import { cookies } from "next/headers";
import { getStore } from "@/store/client";
import { ValidationError } from "@/server/errors";
import { can } from "./policy";
import { canEnterData, getPerson } from "./access";
import { SESSION_COOKIE, isValidSession } from "./session";

export const NOT_ADMIN_MESSAGE = "Only the admin can change data. Please sign in.";
export const NOT_ALLOWED_MESSAGE = "You do not have access to do this.";

export class NotAdminError extends ValidationError {
  constructor() {
    super(NOT_ADMIN_MESSAGE);
    this.name = "NotAdminError";
  }
}

/** True when this request carries a valid admin session. Reads cookies(), so call it inside a Suspense boundary. */
export async function isAdmin(): Promise<boolean> {
  const token = (await cookies()).get(SESSION_COOKIE)?.value;
  return isValidSession(await getStore(), token);
}

/** The first line of every write. Viewers get NotAdminError, which actions turn into the plain refusal message. */
export async function requireAdmin(): Promise<void> {
  const viewer = (await isAdmin()) ? ({ kind: "admin" } as const) : ({ kind: "viewer" } as const);
  if (!can(viewer, "write")) throw new NotAdminError();
}

/** The first line of every data-entry write (uploads, manual entries). The admin or an editor; visitors get NotAdminError. */
export async function requireDataEntry(): Promise<void> {
  const person = await getPerson();
  if (canEnterData(person)) return;
  if (person.kind === "staff") throw new ValidationError(NOT_ALLOWED_MESSAGE);
  throw new NotAdminError();
}

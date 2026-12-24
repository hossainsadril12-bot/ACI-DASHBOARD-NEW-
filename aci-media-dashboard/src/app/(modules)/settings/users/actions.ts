"use server";

import { revalidatePath } from "next/cache";
import { requireAdmin } from "@/auth/admin";
import { toActionError, type ActionState } from "@/server/action-state";
import { ValidationError } from "@/server/errors";
import { assertStoreEnv } from "@/store/assert-store-env";
import { getStore } from "@/store/client";
import { BRANDS_NEED_BUSINESSES, PICK_A_BRAND, UNKNOWN_BRAND, createStaff, getStaff, setRequireSignIn, setStaffActive, setStaffPassword, signInForced, updateStaff } from "@/store/staff";
import { ID_MESSAGE, PASSWORD_MESSAGE, SIGN_IN_LOCKED, formStaffId, parseOnOff, parsePassword, parsePersonFields, type PersonField } from "./person-input";

// 7.1 User Settings. Every action checks the admin first, then reads the form; the store checks every value again.

export type UsersState = ActionState & { message?: string; field?: PersonField };

const PAGE = "/settings/users";
const NO_PERSON = "No person with that staff ID.";

/** The store's refusals that belong to one field, so the form shows them under it. Anything else shows under the form. */
const STORE_FIELD: Readonly<Record<string, PersonField>> = {
  "That staff ID is taken.": "id",
  "That staff ID is already used.": "id",
  [ID_MESSAGE]: "id",
  "Name must be 1 to 80 characters.": "name",
  "Role must be Editor or Viewer.": "role",
  "Unknown section.": "sections",
  "Unknown business.": "businesses",
  "Pick at least one business, or all businesses.": "businesses",
  [UNKNOWN_BRAND]: "brands",
  [PICK_A_BRAND]: "brands",
  [BRANDS_NEED_BUSINESSES]: "brands",
  [PASSWORD_MESSAGE]: "password",
};

/** A refusal from the person form's actions, with its field when the store named one. */
function formError(e: unknown): UsersState {
  const state: UsersState = toActionError(e);
  const field = state.error === null ? undefined : STORE_FIELD[state.error];
  return field ? { ...state, field } : state;
}

const done = (message: string): UsersState => {
  revalidatePath(PAGE);
  return { error: null, ok: true, message };
};

/** A person the admin already made: the ID from the form, or the plain refusal. */
async function existingId(fd: FormData): Promise<{ id: string; name: string }> {
  const id = formStaffId(fd);
  const found = id ? await getStaff(await getStore(), id) : null;
  if (!found) throw new ValidationError(NO_PERSON);
  return { id: found.id, name: found.name };
}

export async function addPersonAction(_: UsersState, fd: FormData): Promise<UsersState> {
  try {
    await requireAdmin();
    const id = formStaffId(fd);
    if (!id) return { error: ID_MESSAGE, field: "id" };
    const fields = parsePersonFields(fd);
    if (!fields.ok) return { error: fields.error, field: fields.field };
    const password = parsePassword(fd);
    if (!password.ok) return { error: password.error, field: password.field };
    // The admin's own user name can never be a staff ID (sign-in tells them apart by it).
    const { adminUser } = assertStoreEnv(process.env);
    const person = await createStaff(await getStore(), { ...fields.value, id, password: password.value }, adminUser);
    return done(`Added ${person.name}. They set their own password at first sign-in.`);
  } catch (e) {
    return formError(e);
  }
}

export async function editPersonAction(_: UsersState, fd: FormData): Promise<UsersState> {
  try {
    await requireAdmin();
    const id = formStaffId(fd);
    if (!id) return { error: NO_PERSON };
    const fields = parsePersonFields(fd);
    if (!fields.ok) return { error: fields.error, field: fields.field };
    const person = await updateStaff(await getStore(), id, fields.value);
    return done(`Saved ${person.name}.`);
  } catch (e) {
    return formError(e);
  }
}

export async function setPersonActiveAction(_: UsersState, fd: FormData): Promise<UsersState> {
  try {
    await requireAdmin();
    const active = parseOnOff(fd, "active");
    if (!active.ok) return { error: active.error };
    const { id, name } = await existingId(fd);
    await setStaffActive(await getStore(), id, active.value);
    return done(`${name} is switched ${active.value ? "on" : "off"}.`);
  } catch (e) {
    return toActionError(e);
  }
}

export async function givePasswordAction(_: UsersState, fd: FormData): Promise<UsersState> {
  try {
    await requireAdmin();
    const password = parsePassword(fd);
    if (!password.ok) return { error: password.error, field: password.field };
    const { id, name } = await existingId(fd);
    await setStaffPassword(await getStore(), id, password.value);
    return done(`New password given. ${name} sets their own at next sign-in.`);
  } catch (e) {
    return formError(e);
  }
}

export async function setRequireSignInAction(_: UsersState, fd: FormData): Promise<UsersState> {
  try {
    await requireAdmin();
    const on = parseOnOff(fd, "on");
    if (!on.ok) return { error: on.error };
    if (!on.value && signInForced()) return { error: SIGN_IN_LOCKED };
    await setRequireSignIn(await getStore(), on.value);
    return done(on.value ? "Require sign-in is on. Everyone must sign in." : "Require sign-in is off. Anyone can read every page.");
  } catch (e) {
    return toActionError(e);
  }
}

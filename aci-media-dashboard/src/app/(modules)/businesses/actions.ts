"use server";

import { revalidatePath } from "next/cache";
import { requireAdmin } from "@/auth/admin";
import { getStore } from "@/store/client";
import {
  createBrand, createBusiness, getCatalog, renameBrand, renameBusiness, setAtlCategory, setAtlHidden, setBrandHidden, setBusinessHidden,
  type CatalogCompetitor,
} from "@/store/catalog";
import { renameCompetitor, restoreCompetitor, setCompetitorHidden, skipCompetitor } from "@/store/competitors";
import type { Store } from "@/store/client";
import { ValidationError } from "@/server/errors";
import { toActionError, type ActionState } from "@/server/action-state";

/**
 * Refreshes the list page and every business page under it.
 * The pages sit in the (modules) route group, so the group must be in the path.
 */
const done = (): ActionState => {
  revalidatePath("/(modules)/businesses", "layout");
  return { error: null, ok: true };
};

const text = (fd: FormData, key: string): string => {
  const v = fd.get(key);
  return typeof v === "string" ? v : "";
};

const hiddenOf = (fd: FormData) => text(fd, "hidden") === "true";

function brandIdOf(fd: FormData): number {
  const id = Number(text(fd, "id"));
  if (!Number.isSafeInteger(id) || id < 1) throw new ValidationError("That brand doesn't exist.");
  return id;
}

/** One name per line; blank lines dropped. The store cleans and checks the names. */
const linesOf = (s: string) => s.split(/\r?\n/).filter((l) => l.trim() !== "");

export async function createBusinessAction(_: ActionState, fd: FormData): Promise<ActionState> {
  try {
    await requireAdmin();
    await createBusiness(await getStore(), text(fd, "name"));
    return done();
  } catch (e) {
    return toActionError(e);
  }
}

export async function renameBusinessAction(_: ActionState, fd: FormData): Promise<ActionState> {
  try {
    await requireAdmin();
    await renameBusiness(await getStore(), text(fd, "slug"), text(fd, "name"));
    return done();
  } catch (e) {
    return toActionError(e);
  }
}

export async function setBusinessHiddenAction(_: ActionState, fd: FormData): Promise<ActionState> {
  try {
    await requireAdmin();
    await setBusinessHidden(await getStore(), text(fd, "slug"), hiddenOf(fd));
    return done();
  } catch (e) {
    return toActionError(e);
  }
}

export async function createBrandAction(_: ActionState, fd: FormData): Promise<ActionState> {
  try {
    await requireAdmin();
    await createBrand(await getStore(), text(fd, "businessSlug"), text(fd, "name"));
    return done();
  } catch (e) {
    return toActionError(e);
  }
}

export async function renameBrandAction(_: ActionState, fd: FormData): Promise<ActionState> {
  try {
    await requireAdmin();
    await renameBrand(await getStore(), brandIdOf(fd), text(fd, "name"));
    return done();
  } catch (e) {
    return toActionError(e);
  }
}

export async function setBrandHiddenAction(_: ActionState, fd: FormData): Promise<ActionState> {
  try {
    await requireAdmin();
    await setBrandHidden(await getStore(), brandIdOf(fd), hiddenOf(fd));
    return done();
  } catch (e) {
    return toActionError(e);
  }
}

export async function setAtlCategoryAction(_: ActionState, fd: FormData): Promise<ActionState> {
  try {
    await requireAdmin();
    await setAtlCategory(await getStore(), text(fd, "slug"), {
      businessSlug: text(fd, "businessSlug"),
      ownBrands: linesOf(text(fd, "ownBrands")),
    });
    return done();
  } catch (e) {
    return toActionError(e);
  }
}

export async function setAtlHiddenAction(_: ActionState, fd: FormData): Promise<ActionState> {
  try {
    await requireAdmin();
    await setAtlHidden(await getStore(), text(fd, "slug"), hiddenOf(fd));
    return done();
  } catch (e) {
    return toActionError(e);
  }
}

/** A competitor action's result: the toast line on success. */
export type CompetitorState = ActionState & { message?: string };

/** Competitor rules change the ATL numbers, so the ATL page and Home's ATL tile refresh too. */
const competitorDone = (message?: string): CompetitorState => {
  done();
  revalidatePath("/atl");
  revalidatePath("/");
  return message === undefined ? { error: null, ok: true } : { error: null, ok: true, message };
};

/**
 * The competitor the form names, only if it sits under the TV category the form names and that category belongs to
 * the business on the page. Anything else is "doesn't exist", so a crafted id or slug can't reach another business.
 */
async function competitorOf(store: Store, fd: FormData): Promise<CatalogCompetitor> {
  const missing = new ValidationError("That competitor doesn't exist.");
  // Digits only first: Number() alone would read "0x7", "7e0", " 7 ", "7.0" and "+7" as 7.
  const raw = text(fd, "id");
  if (!/^\d+$/.test(raw)) throw missing;
  const id = Number(raw);
  if (!Number.isSafeInteger(id) || id < 1) throw missing;
  const atlSlug = text(fd, "atlSlug");
  const catalog = await getCatalog(store);
  const competitor = catalog.competitors.find((c) => c.id === id && c.atlSlug === atlSlug);
  const atl = catalog.atl.find((x) => x.slug === atlSlug && x.businessSlug === text(fd, "businessSlug"));
  if (!competitor || !atl) throw missing;
  return competitor;
}

export async function renameCompetitorAction(_: CompetitorState, fd: FormData): Promise<CompetitorState> {
  try {
    await requireAdmin();
    const store = await getStore();
    const c = await competitorOf(store, fd);
    const { merged } = await renameCompetitor(store, c.id, text(fd, "name"));
    if (!merged) return competitorDone("Renamed.");
    const into = (await getCatalog(store)).competitorOf(c.atlSlug, text(fd, "name"));
    return competitorDone(`Merged into ${into?.name ?? text(fd, "name").trim()}.`);
  } catch (e) {
    return toActionError(e);
  }
}

export async function setCompetitorHiddenAction(_: CompetitorState, fd: FormData): Promise<CompetitorState> {
  try {
    await requireAdmin();
    const store = await getStore();
    const c = await competitorOf(store, fd);
    await setCompetitorHidden(store, c.id, hiddenOf(fd));
    return competitorDone();
  } catch (e) {
    return toActionError(e);
  }
}

/** Delete in the UI: the store skips the competitor, so its row and numbers drop out and future files skip it. */
export async function deleteCompetitorAction(_: CompetitorState, fd: FormData): Promise<CompetitorState> {
  try {
    await requireAdmin();
    const store = await getStore();
    const c = await competitorOf(store, fd);
    await skipCompetitor(store, c.id);
    return competitorDone(`"${c.name}" deleted.`);
  } catch (e) {
    return toActionError(e);
  }
}

export async function restoreCompetitorAction(_: CompetitorState, fd: FormData): Promise<CompetitorState> {
  try {
    await requireAdmin();
    const store = await getStore();
    const c = await competitorOf(store, fd);
    await restoreCompetitor(store, c.id);
    return competitorDone(`"${c.name}" restored.`);
  } catch (e) {
    return toActionError(e);
  }
}

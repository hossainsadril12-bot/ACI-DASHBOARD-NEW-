import { and, eq, sql } from "drizzle-orm";
import { ValidationError } from "@/server/errors";
import { cleanName, findCompetitorName, isNotName, normName } from "./catalog";
import { atlCategory, atlCompetitor, atlCompetitorName } from "./schema";
import type { Store, StoreTx } from "./client";

const noCompetitor = () => new ValidationError("That competitor doesn't exist.");

async function getCompetitor(db: StoreTx, id: number) {
  const [row] = await db.select().from(atlCompetitor).where(eq(atlCompetitor.id, id)).limit(1);
  if (!row) throw noCompetitor();
  return row;
}

/**
 * Fixes a competitor's spelling; the old spelling keeps matching. One of the category's own brands is refused.
 * If the new name is a spelling of another competitor of the same category, this one merges into it:
 * every spelling moves over and this one is deleted. A hidden one can be merged into; a deleted (skipped) one is
 * refused until it is restored. Blank, "Others", "Total" and "All" are refused.
 */
export async function renameCompetitor(store: Store, id: number, name: string): Promise<{ merged: boolean }> {
  if (isNotName(name)) throw new ValidationError("That name can't be used.");
  const clean = cleanName(name);
  const norm = normName(clean);
  return store.transaction(async (tx) => {
    const c = await getCompetitor(tx, id);
    const [atl] = await tx.select({ ownBrands: atlCategory.ownBrands }).from(atlCategory).where(eq(atlCategory.slug, c.atlSlug)).limit(1);
    if (atl?.ownBrands.some((b) => normName(b) === norm)) throw new ValidationError("That is one of our brands.");
    const match = await findCompetitorName(tx, c.atlSlug, norm);
    if (match && match.competitorId !== id) {
      const target = await getCompetitor(tx, match.competitorId);
      if (target.skippedAt) throw new ValidationError("That name was deleted. Restore it first.");
      await tx.update(atlCompetitorName).set({ competitorId: match.competitorId }).where(eq(atlCompetitorName.competitorId, id));
      await tx.delete(atlCompetitor).where(eq(atlCompetitor.id, id));
      return { merged: true };
    }
    await tx.update(atlCompetitor).set({ name: clean, normName: norm }).where(eq(atlCompetitor.id, id));
    if (match) {
      await tx
        .update(atlCompetitorName)
        .set({ name: clean })
        .where(and(eq(atlCompetitorName.atlSlug, c.atlSlug), eq(atlCompetitorName.normName, norm)));
    } else {
      await tx.insert(atlCompetitorName).values({ atlSlug: c.atlSlug, normName: norm, name: clean, competitorId: id });
    }
    return { merged: false };
  });
}

async function setFields(store: Store, id: number, fields: { hidden: boolean } | { skippedAt: null }) {
  const rows = await store.update(atlCompetitor).set(fields).where(eq(atlCompetitor.id, id)).returning({ id: atlCompetitor.id });
  if (rows.length === 0) throw noCompetitor();
}

/** Hidden: off every brand list of the ATL page; its numbers still count. */
export async function setCompetitorHidden(store: Store, id: number, hidden: boolean): Promise<void> {
  await setFields(store, id, { hidden });
}

/** Delete in the UI: the name and its numbers are dropped when the page reads them, and future files skip it. */
export async function skipCompetitor(store: Store, id: number): Promise<void> {
  // Skipping again keeps the first skip time.
  const rows = await store
    .update(atlCompetitor)
    .set({ skippedAt: sql`coalesce(${atlCompetitor.skippedAt}, ${Date.now()})` })
    .where(eq(atlCompetitor.id, id))
    .returning({ id: atlCompetitor.id });
  if (rows.length === 0) throw noCompetitor();
}

/** Brings a skipped competitor and its numbers back. */
export async function restoreCompetitor(store: Store, id: number): Promise<void> {
  await setFields(store, id, { skippedAt: null });
}

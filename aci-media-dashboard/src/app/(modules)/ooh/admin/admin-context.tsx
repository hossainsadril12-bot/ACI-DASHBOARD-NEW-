"use client";

import { createContext, useCallback, useContext, useMemo, useState, type ReactNode } from "react";
import { businessFromPairs } from "@/lib/ooh/business";
import type { OohSite } from "@/lib/ooh/site";

// The admin's editing state on 2.3: the version the page was built from, the businesses a new brand can go under, the
// brand → business lookup (slice A's rule), the stored sites (full precision, for the form) and which dialog is open.
// Viewers get no provider value, so useOohAdmin() is null and no admin control renders.

export type AdminBusiness = { slug: string; name: string };
export type OohAdminData = {
  baseVersionId: number | null;
  /** Visible businesses, for Add it. */
  businesses: AdminBusiness[];
  /** brandBusinessPairs: normalised brand name → business name. */
  brandBusiness: [string, string][];
  sites: OohSite[];
};
/** `awaitVersion`: the edit form for a site this page just added waits for the refresh that brings that version. */
export type AdminDialog =
  | { kind: "master" } | { kind: "paste" } | { kind: "add" }
  | { kind: "edit"; siteId: string; photos?: boolean; awaitVersion?: number };

export type OohAdmin = {
  /** The version every write is checked against: the page's, or the one this page's own last write made. */
  baseVersionId: number | null;
  /** The version the page itself shows (moves only with a refresh); `sites` are that version's. */
  pageVersionId: number | null;
  businesses: AdminBusiness[];
  sites: OohSite[];
  brands: ReadonlyMap<string, string>;
  /** Slice A's rule: the business of the first brand on the list, else null. Never a guess. */
  businessOf(brandText: string): string | null;
  /** After a write: later writes from this page start from the version it made. */
  noteVersion(versionId: number): void;
  dialog: AdminDialog | null;
  open(d: AdminDialog): void;
  close(): void;
};

const Ctx = createContext<OohAdmin | null>(null);

export function OohAdminProvider({ data, children }: { data: OohAdminData | null; children: ReactNode }) {
  const prop = data?.baseVersionId ?? null;
  // A refresh brings the page's new version and replaces the one noted here.
  const [base, setBase] = useState({ prop, value: prop });
  if (base.prop !== prop) setBase({ prop, value: prop });
  const [dialog, setDialog] = useState<AdminDialog | null>(null);

  const pairs = data?.brandBusiness;
  const brands = useMemo(() => new Map(pairs ?? []), [pairs]);
  const noteVersion = useCallback((v: number) => setBase((b) => ({ ...b, value: v })), []);
  const close = useCallback(() => setDialog(null), []);
  const businessOf = useCallback((text: string) => businessFromPairs(text, brands), [brands]);

  const value = useMemo<OohAdmin | null>(() => (data ? {
    baseVersionId: base.value, pageVersionId: data.baseVersionId, businesses: data.businesses, sites: data.sites, brands, businessOf, noteVersion, dialog, open: setDialog, close,
  } : null), [data, base.value, brands, businessOf, noteVersion, dialog, close]);
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

/** The admin's editing state, or null for a viewer. */
export function useOohAdmin(): OohAdmin | null {
  return useContext(Ctx);
}

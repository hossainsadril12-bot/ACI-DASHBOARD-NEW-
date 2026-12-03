"use client";

import { useOohAdmin } from "./admin-context";
import { MasterDialog } from "./master-dialog";
import { PasteDialog } from "./paste-dialog";
import { SiteFormDialog } from "./site-form-dialog";

/** The one open admin dialog, mounted only while open so each opens fresh. Nothing for a viewer. */
export function OohAdminDialogs() {
  const admin = useOohAdmin();
  const d = admin?.dialog;
  if (!admin || !d) return null;
  switch (d.kind) {
    case "master": return <MasterDialog onClose={admin.close} />;
    case "paste": return <PasteDialog onClose={admin.close} />;
    case "add": return <SiteFormDialog siteId={null} onClose={admin.close} />;
    case "edit": return <SiteFormDialog key={d.siteId} siteId={d.siteId} focusPhotos={d.photos} awaitVersion={d.awaitVersion} onClose={admin.close} />;
  }
}

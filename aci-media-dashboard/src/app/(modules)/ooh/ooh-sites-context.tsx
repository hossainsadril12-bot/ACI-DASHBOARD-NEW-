import type { ReactNode } from "react";
import type { OohSiteView } from "@/lib/pages/ooh";

// Stub for Task 6, which makes this the client context the map, the sites table and the site pop-up share.
// For now it only renders what it wraps.

export function OohSitesProvider({ children }: { sites: OohSiteView[]; children: ReactNode }) {
  return <>{children}</>;
}

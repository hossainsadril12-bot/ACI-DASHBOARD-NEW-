"use client";

import { usePathname } from "next/navigation";

// Marks the page container for the page-appear motion in globals.css. Next keys this template by the first segment
// only, so /billing/vendors -> /billing/ooh would not remount it; the pathname key does, and the motion replays on
// every page change. Search params (filters, tabs) keep the key, so the page does not replay on a filter change.
export default function Template({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  return <div key={pathname} data-page-enter="">{children}</div>;
}

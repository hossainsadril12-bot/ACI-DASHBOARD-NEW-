import type { Metadata } from "next";
import { Suspense } from "react";
import { connection } from "next/server";
import { isAdmin } from "@/auth/admin";
import { PageSkeleton } from "@/components/data/page-skeleton";
import { PRD_PAGES } from "@/components/shell/nav-items";
import { PageHeader } from "@/components/shell/page-header";
import { roleView } from "@/lib/pages/settings";
import { MyAccessBody } from "./my-access";

// 7.3 My Access: the role (Admin or Viewer) and every PRD page, all open while per-person access is switched off.

export const metadata: Metadata = { title: "My Access" };

export default function Page() {
  return (
    <>
      <PageHeader title="7.3 My Access" subtitle="What you can see and change in this dashboard" />
      <Suspense fallback={<PageSkeleton label="Loading my access" />}>
        <MyAccess />
      </Suspense>
    </>
  );
}

async function MyAccess() {
  await connection();
  return <MyAccessBody role={roleView(await isAdmin())} pages={PRD_PAGES} />;
}

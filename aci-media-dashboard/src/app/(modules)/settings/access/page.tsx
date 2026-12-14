import type { Metadata } from "next";
import { Suspense } from "react";
import { connection } from "next/server";
import { getPerson, visibleHrefs } from "@/auth/access";
import { PageHeader } from "@/components/shell/page-header";
import { roleView } from "@/lib/pages/settings";
import { getCatalog } from "@/store/catalog";
import { getStore } from "@/store/client";
import { MyAccessBody, adminRecovery, myAccessPages } from "./my-access";
import { MyAccessSkeleton } from "../skeletons";

// 7.3 My Access: the role (Admin, Editor or Viewer), a person's businesses, and the pages they can open.

export const metadata: Metadata = { title: "My Access" };

export default function Page() {
  return (
    <>
      <PageHeader title="7.3 My Access" subtitle="What you can see and change in this dashboard" />
      <Suspense fallback={<MyAccessSkeleton />}>
        <MyAccess />
      </Suspense>
    </>
  );
}

async function MyAccess() {
  await connection();
  const store = await getStore();
  const [person, catalog] = await Promise.all([getPerson(), getCatalog(store)]);
  const recovery = await adminRecovery(person, store); // needs the person, so it cannot join the Promise.all above
  return <MyAccessBody role={roleView(person, catalog.businesses, catalog.brands)} pages={myAccessPages(visibleHrefs(person))} recovery={recovery} />;
}

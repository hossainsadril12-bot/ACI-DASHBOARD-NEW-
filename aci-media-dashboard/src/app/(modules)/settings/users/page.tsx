import type { Metadata } from "next";
import { Suspense } from "react";
import { PageSkeleton } from "@/components/data/page-skeleton";
import { PageHeader } from "@/components/shell/page-header";
import { UsersContent } from "./users-content";

// 7.1 User Settings (admin only): Require sign-in, and the people who sign in with a staff ID.

export const metadata: Metadata = { title: "User Settings" };

export default function Page() {
  return (
    <>
      <PageHeader title="7.1 User Settings" subtitle="Who can sign in and what each person sees" />
      <Suspense fallback={<PageSkeleton label="Loading people" />}>
        <UsersContent />
      </Suspense>
    </>
  );
}

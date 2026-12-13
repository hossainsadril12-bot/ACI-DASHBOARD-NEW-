import type { ComponentProps } from "react";
import { connection } from "next/server";
import { getPerson, visibleHrefs } from "@/auth/access";
import { Sidebar } from "./sidebar";

/** The links shown until the person is known: a visitor's (every page but 7.1 User Settings). A visitor's menu never
 *  changes; the admin gains 7.1; a signed-in person's own list replaces it. Nothing a visitor may not see shows early. */
const visitorLinks = visibleHrefs({ kind: "visitor" });
export const SIDEBAR_FALLBACK: string[] = visitorLinks === "all" ? [] : [...visitorLinks];

/** The sidebar with the menu links this person may see. Reads the session cookie, so the layout renders it inside
 *  <Suspense> with a fallback sidebar that shows SIDEBAR_FALLBACK. */
export async function PersonSidebar(props: Omit<ComponentProps<typeof Sidebar>, "visible">) {
  await connection();
  const visible = visibleHrefs(await getPerson());
  return <Sidebar {...props} visible={visible === "all" ? "all" : [...visible]} />;
}

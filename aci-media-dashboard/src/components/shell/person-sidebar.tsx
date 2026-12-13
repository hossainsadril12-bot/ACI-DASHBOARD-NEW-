import type { ComponentProps } from "react";
import { connection } from "next/server";
import { getPerson, visibleHrefs } from "@/auth/access";
import { Sidebar } from "./sidebar";

/** The sidebar with the menu links this person may see. Reads the session cookie, so the layout renders it inside
 *  <Suspense> with a fallback sidebar that shows no links (no flash of pages the person cannot open). */
export async function PersonSidebar(props: Omit<ComponentProps<typeof Sidebar>, "visible">) {
  await connection();
  const visible = visibleHrefs(await getPerson());
  return <Sidebar {...props} visible={visible === "all" ? "all" : [...visible]} />;
}

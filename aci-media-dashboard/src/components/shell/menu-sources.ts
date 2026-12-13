import { canGetSourceFiles, getPerson } from "@/auth/access";
import type { BusinessScope } from "@/lib/business-scope";
import { getStore } from "@/store/client";
import { pageSources, type DownloadPageId, type SourceItem } from "@/server/download/sources";

/** The Source Excel entries for a page's Download menu, under the page's business scope. None at all for a person
 *  limited to some businesses: the original files hold every business. The source route refuses them too. */
export async function getMenuSources(
  page: DownloadPageId, ctx: Parameters<typeof pageSources>[2], scope: BusinessScope,
): Promise<SourceItem[]> {
  if (!canGetSourceFiles(await getPerson())) return [];
  return pageSources(await getStore(), page, ctx, scope);
}

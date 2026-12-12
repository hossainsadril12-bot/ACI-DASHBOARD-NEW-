import { createElement, type ComponentProps } from "react";

// Unit-test helper: `Table` keeps its `phone` prop off the DOM, so static markup cannot show which columns a page put
// on its phone cards. This wraps the real Table so the markup carries them as `data-phone-keys`.
// Use: vi.mock("@/components/ui/table", async (orig) => (await import("@/lib/test-support/phone-keys")).phoneKeysModule(await orig()));
// then phoneKeysIn(renderToStaticMarkup(...)).

type TableModule = typeof import("@/components/ui/table");

/** The real table module, with a Table that also writes its phone keys: "1,2,3", "all", or "default" when none; and
 *  its title column as `data-phone-title` when it picks one. */
export function phoneKeysModule(real: TableModule): TableModule {
  function Table({ phone, ...props }: ComponentProps<TableModule["Table"]>) {
    const keys = phone?.keys === undefined ? "default" : String(phone.keys);
    const title = phone?.title === undefined ? undefined : String(phone.title);
    return createElement(real.Table, { ...props, phone, "data-phone-keys": keys, "data-phone-title": title } as ComponentProps<TableModule["Table"]>);
  }
  return { ...real, Table };
}

/** Every Table's phone keys in the markup, in document order. */
export const phoneKeysIn = (html: string): string[] => [...html.matchAll(/data-phone-keys="([^"]*)"/g)].map((m) => m[1]);

/** The phone keys of the table carrying `data-testid="id"`, or of the first table inside the element that does (the
 *  scroll box a `container` test id lands on). Null when there is no such element, or its table is not the shared Table. */
export function phoneKeysAt(html: string, id: string): string | null {
  return tableAttr(html, id, "data-phone-keys");
}

/** The title column of the table phoneKeysAt finds, or null when it keeps the default (the first column). */
export function phoneTitleAt(html: string, id: string): string | null {
  return tableAttr(html, id, "data-phone-title");
}

function tableAttr(html: string, id: string, name: string): string | null {
  const at = html.indexOf(`data-testid="${id}"`);
  if (at < 0) return null;
  const table = /<table\b[^>]*>/.exec(html.slice(html.lastIndexOf("<", at)));
  return table ? (new RegExp(`${name}="([^"]*)"`).exec(table[0])?.[1] ?? null) : null;
}

import type { ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { expect, it, vi } from "vitest";
import { QuickActions } from "./quick-actions";

const h = vi.hoisted(() => ({ pushed: [] as string[], clicks: [] as (() => void)[] }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: (href: string) => { h.pushed.push(href); } }) }));
// The menu is closed in static markup, so its parts are drawn in place here, and each item's click is kept.
vi.mock("@/components/ui/dropdown-menu", () => {
  const Part = ({ children }: { children?: ReactNode }) => <div>{children}</div>;
  return {
    DropdownMenu: Part, DropdownMenuContent: Part, DropdownMenuGroup: Part, DropdownMenuTrigger: Part, DropdownMenuSeparator: () => <hr />,
    DropdownMenuLabel: ({ children }: { children?: ReactNode }) => <h2>{children}</h2>,
    DropdownMenuItem: ({ children, onClick, className }: { children?: ReactNode; onClick: () => void; className?: string }) => {
      h.clicks.push(onClick);
      return <p className={className}>{children}</p>;
    },
  };
});

it("offers exactly New campaign, Upload data and Manual entry, each opening its page", () => {
  const html = renderToStaticMarkup(<QuickActions />);
  expect(html).toContain("<h2>Go to</h2>");
  const items = [...html.matchAll(/<p class="([^"]*)">([\s\S]*?)<\/p>/g)];
  expect(items.map((m) => m[2].replace(/<[^>]+>/g, ""))).toEqual(["New campaign", "Upload data", "Manual entry"]);
  for (const [, classes] of items) expect(classes.split(" ")).toContain("max-sm:min-h-11"); // 44 px on a phone
  h.clicks.forEach((click) => click());
  expect(h.pushed).toEqual(["/plan?new=campaign", "/data-entry", "/data-entry?tab=manual"]);
});

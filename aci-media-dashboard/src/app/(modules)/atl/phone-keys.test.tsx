import type { ReactNode } from "react";
import { describe, expect, it, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { phoneKeysAt } from "@/lib/test-support/phone-keys";
import { Detail } from "./detail";
import { Overview } from "./overview";
import { opensRow } from "./row-link";
import { testView } from "./test-view";

vi.mock("@/components/ui/table", async (orig) => (await import("@/lib/test-support/phone-keys")).phoneKeysModule(await orig()));
vi.mock("@/components/ui/form-select", async () => (await import("@/lib/test-support/form-select-spy")).spyModule());
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: () => {} }) }));
vi.mock("next/link", () => ({
  default: ({ href, children, ...p }: { href: string; prefetch?: boolean; children?: ReactNode }) => <a href={href} {...p}>{children}</a>,
}));

// Phone cards (under 640 px) on 2.1, by column index (0 is the card title: the category, or the brand).

describe("2.1 phone keys", () => {
  it("overview: business, GRP, spend, SOV and SOV rank (SOE, the leader and category spend behind Show all)", () => {
    const v = testView({});
    expect(phoneKeysAt(renderToStaticMarkup(<Overview view={v} />), "atl-overview")).toBe("1,2,3,4,6");
  });
  it("competitive set: GRP, spend, SOV and SOE", () => {
    const v = testView({});
    expect(phoneKeysAt(renderToStaticMarkup(<Detail view={v} detail={v.detail!} />), "atl-set")).toBe("1,3,4,5");
  });
});

describe("2.1 a tap on an overview card", () => {
  const click = (target: EventTarget) => ({ button: 0, metaKey: false, ctrlKey: false, shiftKey: false, altKey: false, defaultPrevented: false, target });
  /** A fake target: closest() answers whether it sits in the phone Show all cell. */
  const inMore = (yes: boolean) => ({ closest: (sel: string) => (yes && /\[data-slot=["']?phone-more["']?\]/.test(sel) ? {} : null) }) as unknown as EventTarget;

  it("opens the category from a field (positive control)", () => {
    expect(opensRow(click(inMore(false)), "")).toBe(true);
  });
  it("never opens it from Show all: the cell, its label or its face", () => {
    expect(opensRow(click(inMore(true)), "")).toBe(false);
  });
});

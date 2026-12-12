import type { ReactNode } from "react";
import { describe, expect, it, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { phoneKeysIn, phoneTitleAt } from "@/lib/test-support/phone-keys";
import { OohBody } from "./ooh/ooh-body";
import { OverviewBody } from "./overview/overview-body";
import { SheetBody } from "./sheet/sheet-body";
import { VendorBody } from "./vendors/vendor-body";
import { byTestId } from "./test-html";
import { oohView, overviewView, sheetView, vendorView } from "./test-view";

vi.mock("@/components/ui/table", async (orig) => (await import("@/lib/test-support/phone-keys")).phoneKeysModule(await orig()));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: () => {} }) }));
vi.mock("next/link", () => ({
  default: ({ href, prefetch, children, ...p }: { href: string; prefetch?: boolean; children?: ReactNode }) =>
    <a href={href} data-prefetch={String(prefetch)} {...p}>{children}</a>,
}));

// Phone cards (under 640 px): the columns each billing table shows on the card face, by column index (0 is the title).

describe("billing phone keys", () => {
  it("5.1: By media and By business show every figure (PO value, billed, unbilled, billed %)", () => {
    const html = renderToStaticMarkup(<OverviewBody view={overviewView()} />);
    expect(phoneKeysIn(html)).toEqual(["1,2,3,4", "1,2,3,4"]);
  });
  it("5.2: the statement shows brand(s), PO amount, billed, unbilled, running unbilled; all vendors show every figure", () => {
    const html = renderToStaticMarkup(<VendorBody view={vendorView({ vendor: "Alpha Media" })} />);
    expect(phoneKeysIn(byTestId(html, "vs-statement")!)).toEqual(["4,6,7,8,11"]);
    expect(phoneKeysIn(byTestId(html, "vs-vendors")!)).toEqual(["1,2,3,4,5"]);
  });
  it("5.3: the sheet shows vendor, brand, month, PO amount (incl. VAT) and unbilled", () => {
    expect(phoneKeysIn(renderToStaticMarkup(<SheetBody view={sheetView()} />))).toEqual(["1,3,4,8,16"]);
  });
  it("5.4: the statement shows vendor, PO amount, bill amount, brand and status", () => {
    expect(phoneKeysIn(renderToStaticMarkup(<OohBody view={oohView()} />))).toEqual(["1,4,5,10,17"]);
  });
  it("5.4: the statement card is titled by the vendor (column 1), not the SL", () => {
    expect(phoneTitleAt(renderToStaticMarkup(<OohBody view={oohView()} />), "ob-table")).toBe("1");
  });
});

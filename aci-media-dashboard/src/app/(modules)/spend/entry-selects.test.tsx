import { describe, expect, it, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { renderSpied } from "@/lib/test-support/form-select-spy";
import { Dialog } from "@/components/ui/dialog";
import { EntryForm } from "./spend-entries";
import { BillForm } from "../billing/bills-table";
import { AdForm } from "../competitors/ad-log";
import { MediaForm } from "../competitors/media-entries";
import { EntryForm as DigitalForm } from "../digital/digital-entries";

vi.mock("@/components/ui/form-select", async () => (await import("@/lib/test-support/form-select-spy")).spyModule());
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh() {}, push() {} }) }));

const opt = [{ id: 1, name: "A" }];
const inDialog = (el: React.ReactNode) => renderToStaticMarkup(<Dialog open>{el}</Dialog>);
const noop = () => {};

// A dialog form select sits beside 40px Inputs, so it fills its field at the default height.
const fills = (p: { className?: string; size?: string }) => {
  expect(p.className).toMatch(/\bw-full\b/);
  expect(p.size ?? "default").toBe("default");
};

describe("dialog form selects fill their field", () => {
  it("spend", () => {
    const { props } = renderSpied(() => inDialog(<EntryForm entry={null} month="2026-01" brands={opt} channels={opt} stations={opt} vendors={opt} onDone={noop} />));
    for (const n of ["Spend brand", "Spend channel", "Spend TV station", "Spend vendor"]) fills(props(n));
  });
  it("bills", () => {
    const { props } = renderSpied(() => inDialog(<BillForm bill={null} vendors={opt} brands={opt} month="2026-01" onDone={noop} />));
    for (const n of ["Bill vendor", "Bill brand", "Bill status"]) fills(props(n));
  });
  it("competitor ads and media", () => {
    const a = renderSpied(() => inDialog(<AdForm entry={null} brandId={1} rivals={opt} onDone={noop} />));
    for (const n of ["Ad rival", "Ad platform choice"]) fills(a.props(n));
    const m = renderSpied(() => inDialog(<MediaForm entry={null} brandId={1} month="2026-01" subjects={[{ rivalId: 1, name: "A" }]} onDone={noop} />));
    for (const n of ["Media name", "Media type"]) fills(m.props(n));
  });
  it("digital", () => {
    const { props } = renderSpied(() => inDialog(<DigitalForm entry={null} month="2026-01" brands={opt} platforms={opt} onDone={noop} />));
    for (const n of ["Digital brand", "Digital platform"]) fills(props(n));
  });
});

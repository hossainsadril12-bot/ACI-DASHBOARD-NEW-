import type { ReactNode } from "react";
import { describe, expect, it, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { hiddenValue, renderSpied } from "@/lib/test-support/form-select-spy";
import type { OohView } from "@/lib/pages/ooh";
import { FyPicker } from "./ooh-controls";

vi.mock("@/components/ui/form-select", async () => (await import("@/lib/test-support/form-select-spy")).spyModule());
vi.mock("next/link", () => ({ default: ({ href, children }: { href: string; children?: ReactNode }) => <a href={href}>{children}</a> }));

// Only the fields FyPicker reads.
const view = (n: number, fyStart = 2025, metric = "") =>
  ({ fyStart, metric, fyOptions: Array.from({ length: n }, (_, i) => ({ value: 2026 - i, label: `FY ${2026 - i}` })) }) as unknown as OohView;

describe("FyPicker", () => {
  it("up to four FYs are links, no dropdown", () => {
    const html = renderToStaticMarkup(<FyPicker view={view(4)} />);
    expect(html).not.toContain('data-slot="select-trigger"');
  });
  it("more than four FYs are a GET form with a design-system dropdown named fy", () => {
    const r = renderSpied(() => renderToStaticMarkup(<FyPicker view={view(6)} />));
    expect(r.html).toMatch(/<form[^>]*action="\/ooh"/);
    expect(r.html).not.toContain("<select");
    expect(r.html).toMatch(/<label[^>]*>\s*Financial year\s*<button[^>]*data-slot="select-trigger"/);
    expect(hiddenValue(r.html, "fy")).toBe("2025");
    expect(r.options("fy")[0]).toEqual(["2026", "FY 2026"]);
    expect(r.options("fy")).toHaveLength(6);
  });
});

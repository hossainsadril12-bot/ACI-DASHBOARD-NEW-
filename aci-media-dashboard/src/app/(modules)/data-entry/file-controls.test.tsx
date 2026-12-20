import { describe, expect, it, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { NewBrands, NewBusinesses } from "./file-controls";
import type { RowDraft } from "./logic";
import type { FilePreview } from "@/server/ingest";

const text = (html: string) => html.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim();
const brand = (name: string) => ({ name, business: "Acme", suggestion: null, ticked: false, fullName: name, pick: "" });
const draft = (names: string[]): RowDraft =>
  ({ business: null, bizNames: [], businesses: [], atl: null, brands: names.map(brand), type: null } as unknown as RowDraft);
const button = (html: string, label: string) => (html.match(/<button[^>]*>[\s\S]*?<\/button>/g) ?? []).find((b) => text(b) === label) ?? "";
const brands = (names: string[]) =>
  renderToStaticMarkup(<NewBrands draft={draft(names)} known={[]} businesses={[]} disabled={false} fileBusiness="Acme" onDone={vi.fn()} />);

describe("NewBrands odd names", () => {
  it("shows why an odd brand looks odd", () => {
    expect(text(brands(["Lux", "Sav1on"]))).toContain("Looks odd: a number inside a word");
  });
  it("Tick all is off when every shown brand is odd, on when one is fine", () => {
    expect(button(brands(["Sav1on"]), "Tick all")).toContain('disabled=""');
    expect(button(brands(["Sav1on", "Lux"]), "Tick all")).not.toContain('disabled=""');
  });
  it("says how many odd brands Tick all leaves out, and nothing when there are none", () => {
    expect(text(brands(["Sav1on", "Lux", "Dett@l"]))).toContain("2 names look odd and were left out of Add all.");
    expect(text(brands(["Lux"]))).not.toContain("left out");
  });
});

describe("NewBusinesses odd names", () => {
  const preview = (names: string[]) => ({ newBusinesses: names.map((name) => ({ name })), knownBusinesses: [] }) as unknown as FilePreview;
  const bizDraft = (names: string[]) => ({ ...draft([]), bizNames: names }) as RowDraft;
  const render = (names: string[]) =>
    renderToStaticMarkup(<NewBusinesses preview={preview(names)} draft={bizDraft(names)} businesses={[]} disabled={false} onDraft={vi.fn()} />);
  it("marks an odd new business and says Add all left it out", () => {
    const t = text(render(["Acme", "Sav1on"]));
    expect(t).toContain("Looks odd: a number inside a word");
    expect(t).toContain("1 name looks odd and was left out of Add all.");
    expect(button(render(["Acme", "Sav1on"]), "Add as new")).not.toBe("");
  });
  it("hides Add all as new when every new name is odd", () => {
    const html = render(["Sav1on", "Lu,x"]);
    expect(button(html, "Add all as new")).toBe("");
    expect(text(html)).toContain("2 names look odd and were left out of Add all.");
  });
});

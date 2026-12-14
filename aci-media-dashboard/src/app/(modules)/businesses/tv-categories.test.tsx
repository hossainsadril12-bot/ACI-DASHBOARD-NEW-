import { describe, expect, it, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import type { CatalogCompetitor } from "@/store/catalog";
import { Dialog } from "@/components/ui/dialog";
import { CompetitorList, TvCategories, type TvCategory } from "./tv-categories";
import { DeleteForm, MENU_HINTS, RenameForm, mergeTarget } from "./competitor-controls";

vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));
vi.mock("./actions", () => Object.fromEntries(
  ["renameCompetitorAction", "setCompetitorHiddenAction", "deleteCompetitorAction", "restoreCompetitorAction"].map((n) => [n, vi.fn()]),
));

const comp = (id: number, name: string, extra: Partial<CatalogCompetitor> = {}): CatalogCompetitor =>
  ({ id, atlSlug: "savlon-soap", name, hidden: false, skippedAt: null, names: [name], ...extra });

const SEVEN = [
  comp(1, "Dettol", { names: ["Dettol", "Detol"] }),
  comp(2, "Lifebuoy", { hidden: true }),
  comp(3, "Lux"),
  comp(4, "Meril"),
  comp(5, "Sandalina"),
  comp(6, "Tibet"),
  comp(7, "Keya"),
];
/** A dialog's form, rendered inside a (closed) Dialog root, which its title and Cancel need. */
const inDialog = (form: React.ReactElement) => renderToStaticMarkup(<Dialog>{form}</Dialog>);

const CATEGORY: TvCategory = { slug: "savlon-soap", name: "Savlon Soap", hidden: false, ownBrands: ["Savlon", "Savlon Fresh"], competitors: SEVEN };

describe("TV categories card", () => {
  it("lists each category closed, with our brands, its competitor count, and the admin's actions", () => {
    const html = renderToStaticMarkup(
      <TvCategories businessSlug="toiletries" admin categories={[{ ...CATEGORY, actions: <span>ROW-ACTIONS</span> }]} />,
    );
    expect(html).toContain('data-testid="atl-table"');
    expect(html).toMatch(/<button[^>]*aria-expanded="false"[^>]*>.*Savlon Soap<\/button>/);
    expect(html).toContain("Savlon, Savlon Fresh");
    expect(html).toContain(">7<");
    expect(html).toContain("ROW-ACTIONS");
    expect(html).not.toContain("Dettol"); // closed: no competitors yet
  });

  it("leaves the actions column out for everyone but the admin", () => {
    const html = renderToStaticMarkup(<TvCategories businessSlug="toiletries" admin={false} categories={[CATEGORY]} />);
    expect(html).not.toContain(">Actions<");
  });
});

describe("an open category's competitors", () => {
  const list = (admin: boolean) => renderToStaticMarkup(<CompetitorList businessSlug="toiletries" admin={admin} category={CATEGORY} />);

  it("shows our brand first, then the first 5 competitors and Show N more", () => {
    const html = list(true);
    expect(html.indexOf("Savlon, Savlon Fresh")).toBeLessThan(html.indexOf("Dettol"));
    expect(html).toContain("Our brand");
    for (const name of ["Dettol", "Lifebuoy", "Lux", "Meril", "Sandalina"]) expect(html).toContain(name);
    expect(html).not.toContain("Tibet");
    expect(html).not.toContain("Keya");
    expect(html).toMatch(/<button[^>]*>Show 2 more<\/button>/);
  });

  it("shows other spellings and the Hidden badge", () => {
    const html = list(true);
    expect(html).toContain("Also matches: Detol");
    expect(html).toMatch(/Lifebuoy<\/span>.*Hidden/);
  });

  it("gives the admin one menu per competitor, and nobody else any", () => {
    expect(list(true).match(/aria-label="Actions for [^"]+"/g)).toHaveLength(5);
    expect(list(false)).not.toContain("Actions for");
  });

  it("says when the category has no competitors", () => {
    const html = renderToStaticMarkup(<CompetitorList businessSlug="toiletries" admin category={{ ...CATEGORY, competitors: [] }} />);
    expect(html).toContain("No competitors yet.");
    expect(html).not.toContain("Show ");
  });
});

describe("competitor controls", () => {
  it("menu hints are the spec's lines", () => {
    expect(MENU_HINTS).toEqual({
      rename: "Fix the spelling. Same names merge.",
      hide: "Off the ATL page. Numbers still count.",
      delete: "Only for junk or misread rows.",
    });
  });

  it("finds the other competitor a typed name would merge into, by any spelling", () => {
    expect(mergeTarget(SEVEN, 3, "  DETTOL ")?.name).toBe("Dettol");
    expect(mergeTarget(SEVEN, 3, "detol")?.name).toBe("Dettol");
    expect(mergeTarget(SEVEN, 1, "Detol")).toBeNull(); // its own spelling: a plain rename
    expect(mergeTarget(SEVEN, 3, "Lux Soap")).toBeNull();
    expect(mergeTarget(SEVEN, 3, "")).toBeNull();
  });

  it("the rename form starts with the name and a plain Save", () => {
    const html = inDialog(
      <RenameForm competitor={SEVEN[2]} siblings={SEVEN} fields={{ id: "3", atlSlug: "savlon-soap", businessSlug: "toiletries" }} onDone={() => {}} />,
    );
    expect(html).toContain("Rename Lux");
    expect(html).toMatch(/<input[^>]*name="name"[^>]*value="Lux"/);
    expect(html).toMatch(/<button type="submit"[^>]*>Save<\/button>/);
    expect(html).toContain('name="atlSlug" value="savlon-soap"');
    expect(html).toContain('name="businessSlug" value="toiletries"');
  });

  it("the rename form offers Rename and merge when the name is another competitor's", () => {
    const html = inDialog(
      <RenameForm competitor={SEVEN[2]} siblings={SEVEN} fields={{ id: "3", atlSlug: "savlon-soap", businessSlug: "toiletries" }} onDone={() => {}} initialName="Detol" />,
    );
    expect(html).toContain("Same name as Dettol. They will merge into one.");
    expect(html).toMatch(/<button type="submit"[^>]*>Rename and merge<\/button>/);
  });

  it("the delete dialog says what Delete does and points at Hide, with a red Delete", () => {
    const html = inDialog(
      <DeleteForm competitor={SEVEN[2]} fields={{ id: "3", atlSlug: "savlon-soap", businessSlug: "toiletries" }} onDone={() => {}} />,
    );
    expect(html).toContain("Delete the &quot;Lux&quot; row?");
    expect(html).toContain("Use this only for junk or misread rows. Only want it off the ATL page? Use Hide instead.");
    expect(html).toMatch(/<button type="submit"[^>]*bg-destructive[^>]*>Delete<\/button>/);
  });
});

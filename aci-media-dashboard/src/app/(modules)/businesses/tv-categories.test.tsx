import { describe, expect, it, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import type { CatalogCompetitor } from "@/store/catalog";
import { Dialog } from "@/components/ui/dialog";
import { filterRows, type SearchRow } from "@/components/ui/table-search";
import { CompetitorList, PANEL_ROW_PROPS, TvCategories, firstNewlyShown, followParent, type TvCategory } from "./tv-categories";
import {
  DeleteForm, MENU_HINTS, RenameForm, dialogReturnFocus, hiddenLine, hideItem, mergeTarget, renameView,
} from "./competitor-controls";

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

/** A deleted (skipped) competitor of the same category. */
const SKIPPED = [comp(8, "Junk Row", { skippedAt: new Date("2026-12-10T06:00:00Z"), names: ["Junk Row", "Junk"] })];

const CATEGORY: TvCategory = {
  slug: "savlon-soap", name: "Savlon Soap", hidden: false, ownBrands: ["Savlon", "Savlon Fresh"], competitors: SEVEN, skipped: SKIPPED,
};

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

  it("has a polite live region, empty until a Hide or Show from the menu fills it", () => {
    expect(list(true)).toMatch(/<p aria-live="polite" class="sr-only"><\/p>/);
  });

  it("after Show N more, focus goes to the first competitor it brought in", () => {
    expect(firstNewlyShown(SEVEN, 5)).toBe(6); // Tibet, the 6th
    expect(firstNewlyShown(SEVEN, 7)).toBeNull(); // nothing new
  });

  it("says when the category has no competitors", () => {
    const html = renderToStaticMarkup(<CompetitorList businessSlug="toiletries" admin category={{ ...CATEGORY, competitors: [] }} />);
    expect(html).toContain("No competitors yet.");
    expect(html).not.toContain("Show ");
  });
});

describe("an open category's row under a table search", () => {
  /** A plain `<tr>` stand-in: its text, and the data-* attributes as a dataset. */
  const row = (text: string, attrs: Record<string, string> = {}): SearchRow & { hidden: boolean } => ({
    hidden: false,
    textContent: text,
    dataset: Object.fromEntries(Object.keys(attrs).map((k) => [k.replace(/^data-/, "").replace(/-(\w)/g, (_, c: string) => c.toUpperCase()), attrs[k]])),
    querySelectorAll: () => [],
  });
  const rows = () => {
    const savlon = row("Savlon Soap Savlon 7");
    const panel = row("Savlon Our brand Dettol Lux Meril", PANEL_ROW_PROPS);
    const neem = row("Neem Soap Neem 1");
    return { savlon, panel, neem, all: [savlon, panel, neem] };
  };

  it("hides with its category when the search filters the category out, and is not counted", () => {
    const { savlon, panel, all } = rows();
    expect(filterRows(all, "neem")).toEqual({ shown: 1, total: 2 });
    followParent(panel, savlon);
    expect(panel.hidden).toBe(true);
  });

  it("shows with its category when the category matches, and is not counted", () => {
    const { savlon, panel, all } = rows();
    expect(filterRows(all, "savlon")).toEqual({ shown: 1, total: 2 });
    followParent(panel, savlon);
    expect(panel.hidden).toBe(false);
  });

  it("does not show on its own when only a competitor inside it matches", () => {
    const { savlon, panel, all } = rows();
    expect(filterRows(all, "lux")).toEqual({ shown: 0, total: 2 });
    followParent(panel, savlon);
    expect(panel.hidden).toBe(true);
  });

  it("shows again when the search is cleared", () => {
    const { savlon, panel, all } = rows();
    filterRows(all, "neem");
    followParent(panel, savlon);
    expect(filterRows(all, "")).toEqual({ shown: 2, total: 2 });
    followParent(panel, savlon);
    expect(panel.hidden).toBe(false);
  });
});

describe("competitor controls", () => {
  it("menu hints are the spec's lines, and Show has its own", () => {
    expect(MENU_HINTS).toEqual({
      rename: "Fix the spelling. Same names merge.",
      hide: "Off the ATL page. Numbers still count.",
      show: "Back on the ATL page.",
      delete: "Only for junk or misread rows.",
    });
  });

  it("the Hide item reads Hide on a shown competitor and Show, with its own hint, on a hidden one", () => {
    expect(hideItem(false)).toEqual({ label: "Hide", hint: "Off the ATL page. Numbers still count." });
    expect(hideItem(true)).toEqual({ label: "Show", hint: "Back on the ATL page." });
  });

  it("a Hide or Show from the menu is announced in plain words", () => {
    expect(hiddenLine("Lux", true)).toBe('"Lux" hidden.');
    expect(hiddenLine("Lux", false)).toBe('"Lux" shown.');
  });

  it("a dialog gives focus back to the row's menu on Cancel, and to the category's button once the row is gone", () => {
    const trigger = { id: "trigger" };
    const home = { id: "home" };
    expect(dialogReturnFocus(false, trigger, home)).toBe(trigger);
    expect(dialogReturnFocus(true, trigger, home)).toBe(home);
    expect(dialogReturnFocus(true, trigger, null)).toBe(true); // no button: Base UI's own default
    expect(dialogReturnFocus(false, null, home)).toBe(true);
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

  it("the rename form offers Rename and merge when the typed name is another competitor's", () => {
    expect(renameView([...SEVEN, ...SKIPPED], 3, "Detol")).toEqual({
      hint: "Same name as Dettol. They will merge into one.", submit: "Rename and merge", blocked: false,
    });
  });

  it("the rename form says a deleted name must be restored first, and blocks Save, by any of its spellings", () => {
    for (const typed of ["junk row", " JUNK "]) {
      expect(renameView([...SEVEN, ...SKIPPED], 3, typed)).toEqual({ hint: "That name was deleted. Restore it first.", submit: "Save", blocked: true });
    }
  });

  it("the rename form keeps the plain hint and Save for a new name", () => {
    expect(renameView([...SEVEN, ...SKIPPED], 3, "Lux Soap")).toEqual({ hint: MENU_HINTS.rename, submit: "Save", blocked: false });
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

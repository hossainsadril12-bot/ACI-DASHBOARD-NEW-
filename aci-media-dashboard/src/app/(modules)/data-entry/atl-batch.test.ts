import { describe, expect, it } from "vitest";
import type { FilePreview } from "@/server/ingest";
import type { AtlLive } from "@/store/datasets";
import { NEW_BUSINESS, emptyDraft, type RowDraft } from "./logic";
import {
  addAllSetup, applyNames, namesFileCount, atlCardData, atlChips, atlLines, footNote, isSetup, lastUploadLine, nameRows, readyAfterNames, readyIndexes, setupCounts, statusCounts,
  brandsDone, brandsTotal, addOneCompetitor, oddInRows, oddLeftOut, categoriesDone, confirmCategories, guessedDrafts, otherFiles, plural, refusedCategories, setupBrandRows, setupTableRows, undoSetup,
} from "./atl-batch";

const preview = (over: Partial<FilePreview> = {}): FilePreview => ({
  index: 0, fileName: "atl.xlsx", sizeBytes: 10, sha256: "x",
  detection: { status: "sure", type: "atl" }, type: "atl",
  label: "ATL", summary: "4 months", datasetKey: "atl:soap",
  rowCount: 12, warnings: [], errors: [], canPublish: true, blockReason: null, status: "ready", latestMonth: null, atlListNames: [],
  business: null, businessSource: null, needsBusiness: false,
  newBusinesses: [], newCategory: null, newBrands: [], knownBusinesses: [], knownBrands: [], newCompetitors: [], atlCategory: null, pendingChanges: [], ...over,
});
const draft = (over: Partial<RowDraft> = {}): RowDraft => ({ ...emptyDraft(), ...over });

describe("atl lines", () => {
  it("lines show status, rows, month and the reason", () => {
    const lines = atlLines([
      preview({ status: "ready", atlCategory: { name: "Savlon Soap", ownBrands: [] }, rowCount: 212, latestMonth: "Oct'26" }),
      preview({ status: "needs", atlCategory: { name: "Diaper", ownBrands: [] }, newCompetitors: ["Molfix", "Huggies"], blockReason: "2 new brands to check" }),
      preview({ status: "blocked", errors: ["The Dash Board sheet is missing in this file."] }),
    ], ["a.xlsx", "b.xlsx", "rice.xlsx"]);
    expect(lines.map((l) => [l.category, l.status, l.newNames, l.reason])).toEqual([
      ["Savlon Soap", "ready", 0, null], ["Diaper", "needs", 2, null], ["rice.xlsx", "blocked", 0, "The Dash Board sheet is missing in this file."],
    ]);
    expect(lines[0]).toMatchObject({ index: 0, rows: 212, month: "Oct'26", note: null });
    expect(statusCounts(lines)).toEqual({ ready: 1, needs: 1, blocked: 1 });
  });

  it("a blocked file with no error gives its block reason, a ready file its first warning, a new category its title", () => {
    const lines = atlLines([
      preview({ status: "blocked", blockReason: "Same file twice." }),
      preview({ status: "ready", atlCategory: { name: "Rice", ownBrands: [] }, warnings: ["Same file as the one in use.", "Other"] }),
      preview({ status: "needs", newCategory: { title: "Lux Soap", suggestion: { business: null, ownBrands: [] }, brands: [] }, newCompetitors: ["A"] }),
    ], ["x.xlsx", "rice.xlsx", "lux.xlsx"]);
    expect(lines.map((l) => [l.category, l.reason, l.note, l.newNames])).toEqual([
      ["x.xlsx", "Same file twice.", null, 0],
      ["Rice", null, "Same file as the one in use.", 0],
      ["Lux Soap", null, null, 0],
    ]);
  });

  it("readyIndexes lists the ready files only", () => {
    expect(readyIndexes([preview({ status: "ready" }), preview({ status: "needs" }), preview({ status: "ready" }), preview({ status: "blocked" })])).toEqual([0, 2]);
  });

  it("footNote for needs, for blocked only, and none", () => {
    const line = (category: string, status: "ready" | "needs" | "blocked") => ({ index: 0, category, status, rows: 1, month: null, newNames: 0, reason: null, note: null });
    const live = (c: string) => (c === "Rice" ? "Sep'26" : null);
    expect(footNote([line("A", "ready"), line("B", "needs"), line("Rice", "blocked")], live))
      .toBe("Ready files can go live now. The rest keep last month's data until sorted.");
    expect(footNote([line("A", "ready"), line("Rice", "blocked")], live)).toBe("Rice will be left out. Its Sep'26 data stays live.");
    expect(footNote([line("Oil", "blocked")], live)).toBe("Oil will be left out.");
    expect(footNote([line("A", "ready")], live)).toBe("");
  });
});

describe("atl names", () => {
  const diaper = preview({ status: "needs", atlCategory: { name: "Diaper", ownBrands: [] }, newCompetitors: ["Radhuni", "Pampers"], atlListNames: ["Molfix", "Pampers"] });
  const spices = preview({ status: "needs", atlCategory: { name: "Spices", ownBrands: [] }, newCompetitors: ["radhuni"], atlListNames: ["Rupchanda", "molfix"] });

  it("a name in two files is one row with both categories' choices", () => {
    const ready = preview({ status: "ready", atlCategory: { name: "Rice", ownBrands: [] }, newCompetitors: ["Zed"], atlListNames: ["Zed"] });
    const unknown = preview({ status: "needs", newCompetitors: ["Nobody"], atlListNames: ["Nobody"] });
    expect(nameRows([diaper, spices, ready, unknown])).toEqual([
      {
        key: "radhuni", name: "Radhuni", categories: ["Diaper", "Spices"],
        options: [{ value: "Molfix", label: "Molfix" }, { value: "Pampers", label: "Pampers" }, { value: "Rupchanda", label: "Rupchanda" }],
      },
      { key: "pampers", name: "Pampers", categories: ["Diaper"], options: [{ value: "Molfix", label: "Molfix" }, { value: "Pampers", label: "Pampers" }] },
    ]);
  });

  it("applyNames gives each file only its own names", () => {
    const d = preview({ status: "needs", atlCategory: { name: "Diaper", ownBrands: [] }, newCompetitors: ["Molfix", "Huggies"] });
    const choices = [
      { name: "Molfix", action: "competitor" as const, target: null },
      { name: "Huggies", action: "same" as const, target: "Pampers" },
      { name: "Radhuni", action: "own" as const, target: null },
    ];
    const out = applyNames([draft(), draft()], [d, spices], choices);
    expect(out[0].names).toEqual([choices[0], choices[1]]);
    expect(out[1].names).toEqual([choices[2]]);
  });

  it("applyNames keeps earlier decisions on a second pass and replaces by name", () => {
    const p = preview({ status: "needs", atlCategory: { name: "Diaper", ownBrands: [] }, newCompetitors: ["Huggies Dry"] });
    const earlier = { name: "Molfix", action: "own" as const, target: null };
    const second = [
      { name: "Huggies Dry", action: "same" as const, target: "Huggies" },
      { name: "Radhuni", action: "own" as const, target: null },
    ];
    const out = applyNames([draft({ names: [earlier] })], [p], second);
    expect(out[0].names).toEqual([earlier, second[0]]);
    const again = applyNames(out, [p], [{ name: "molfix", action: "competitor", target: null }]);
    expect(again[0].names).toEqual([{ name: "molfix", action: "competitor", target: null }, second[0]]);
  });

  it("namesFileCount counts only files with new names to decide", () => {
    const none = preview({ status: "ready", atlCategory: { name: "Soap", ownBrands: [] } });
    const one = preview({ status: "needs", atlCategory: { name: "Diaper", ownBrands: [] }, newCompetitors: ["Molfix"] });
    expect(namesFileCount([none, none, one, none, preview({ status: "blocked" })])).toBe(1);
  });
});

describe("atl setup", () => {
  const lux = preview({
    status: "needs", newCategory: { title: "Lux Soap", suggestion: { business: "Toiletries", ownBrands: ["Lux"] }, brands: ["Lux", "Lifebuoy"] },
    newBrands: [{ name: "Lux", business: null, suggestion: null }], newCompetitors: ["Lifebuoy", "Dettol"],
  });
  const savlon = preview({ status: "ready", atlCategory: { name: "Savlon Soap", ownBrands: [] } });
  const brand = { name: "Lux", business: null, suggestion: null, ticked: false, fullName: "Lux", pick: "" };
  const luxDraft = draft({ atl: { title: "Lux Soap", business: { value: NEW_BUSINESS, newName: "Toiletries" }, ownBrands: ["Lux"] }, brands: [brand] });

  it("setup counts and Add all", () => {
    expect(isSetup([lux, savlon], [luxDraft, draft()])).toBe(true);
    expect(isSetup([savlon], [draft()])).toBe(false);
    expect(isSetup([savlon], [luxDraft])).toBe(true); // a category set up stays in setup after Confirm
    expect(setupCounts([lux, savlon], [luxDraft, draft()])).toEqual({ categories: 1, newBusinesses: 1, needBusiness: 0, brands: 2, ours: 1, competitors: 2 });
    expect(setupCounts([lux], [draft()])).toEqual({ categories: 1, newBusinesses: 0, needBusiness: 1, brands: 2, ours: 0, competitors: 2 });
    const out = addAllSetup([luxDraft, draft()], [lux, savlon]);
    expect(out[0].competitors).toEqual(["Lifebuoy", "Dettol"]);
    expect(out[0].brands.map((b) => b.ticked)).toEqual([true]);
    expect(out[1]).toEqual(draft());
  });

  it("Add all leaves odd competitors and odd brands alone", () => {
    const brand = (name: string) => ({ name, business: null, suggestion: null, ticked: false, fullName: name, pick: "" });
    const d = draft({ atl: { name: "Soap", ownBrands: [] } as never, brands: [brand("Savlon"), brand("Sav1on")] });
    const out = addAllSetup([d], [preview({ newCompetitors: ["Lux", "12345"] })]);
    expect(out[0].competitors).toEqual(["Lux"]);
    expect(out[0].brands.map((b) => [b.name, b.ticked])).toEqual([["Savlon", true], ["Sav1on", false]]);
  });
});

describe("odd names in first setup", () => {
  const brand = (name: string) => ({ name, business: null, suggestion: null, ticked: false, fullName: name, pick: "" });
  const atlOf = { title: "Lux Soap", business: { value: "toiletries", newName: "" }, ownBrands: ["Lux"] };
  const read = (names: string[]) => preview({ status: "needs", atlCategory: { name: "Lux Soap", ownBrands: ["Lux"] }, newCompetitors: names });

  it("brands are done after Add all even when an odd competitor and an odd brand were left out", () => {
    const d = [draft({ atl: atlOf, brands: [brand("Savlon"), brand("Sav1on")] })];
    const p = [read(["Lifebuoy", "12345"])];
    expect(brandsDone(d, p)).toBe(false);
    const after = addAllSetup(d, p);
    expect(after[0].competitors).toEqual(["Lifebuoy"]);
    expect(after[0].brands.map((b) => b.ticked)).toEqual([true, false]);
    expect(brandsDone(after, p)).toBe(true);
    expect(brandsDone(undoSetup(after, p), p)).toBe(false);
  });

  it("brands are done when every offered name is odd, though Add all had nothing to add", () => {
    const d = [draft({ atl: atlOf })];
    const p = [read(["12345"])];
    expect(brandsDone(d, p)).toBe(true);
  });

  it("a normal name still has to be taken", () => {
    const p = [read(["Lifebuoy", "12345"])];
    expect(brandsDone([draft({ atl: atlOf, addedAll: true })], p)).toBe(false);
  });

  it("counts the odd names Add all leaves out, odd competitors and odd brands, once each, and not the ones taken one by one", () => {
    const d = [draft({ atl: atlOf, brands: [brand("Savlon"), brand("Sav1on"), brand("12345")] })];
    const p = [read(["Lifebuoy", "12345", "Dett@l"])];
    expect(oddLeftOut(p, d)).toBe(3); // 12345 (also a brand) once, Dett@l, Sav1on
    const one = addOneCompetitor(d, p, "Lux Soap", "Dett@l");
    expect(one[0].competitors).toEqual(["Dett@l"]);
    expect(oddLeftOut(p, one)).toBe(2);
    expect(addOneCompetitor(one, p, "Lux Soap", "Dett@l")[0].competitors).toEqual(["Dett@l"]);
    expect(oddInRows(setupBrandRows(p, d))).toBe(2); // 12345, Dett@l: brands are not in the rows
    expect(oddInRows(setupBrandRows(p, one))).toBe(1);
    expect(addOneCompetitor(d, p, "Rice", "Dett@l")).toEqual(d);
  });
});

describe("atl chips", () => {
  const catalog = [
    { slug: "soap", name: "Savlon Soap", businessSlug: "toiletries" },
    { slug: "rice", name: "Rice", businessSlug: "food" },
    { slug: "salt", name: "Salt", businessSlug: "food" },
    { slug: "diaper", name: "Diaper", businessSlug: "baby" },
  ];
  const at = (hhmm: string) => new Date(`2026-12-14T${hhmm}:00Z`);
  const live: AtlLive[] = [
    { datasetKey: "atl:salt", months: ["2026-07", "2026-08"], createdAt: at("11:00") },
    { datasetKey: "atl:diaper", months: ["2026-10"], createdAt: at("12:00") },
    { datasetKey: "atl:rice", months: ["2026-09"], createdAt: at("11:59") },
    { datasetKey: "atl:soap", months: ["2026-09", "2026-10"], createdAt: at("12:00") },
  ];

  it("last batch is a chain: a 13 file publish then a 2 file publish two minutes later counts 2", () => {
    const slugs = Array.from({ length: 15 }, (_, i) => `c${i}`);
    const cat = slugs.map((slug) => ({ slug, name: slug, businessSlug: "food" }));
    const base = new Date("2026-12-14T10:00:00Z").getTime();
    const data: AtlLive[] = slugs.map((slug, i) => ({
      datasetKey: `atl:${slug}`, months: ["2026-10"],
      createdAt: new Date(base + (i < 13 ? i * 200 : 120_000 + (i - 13) * 300)),
    }));
    const chips = atlChips(data, cat, null);
    expect(chips.filter((c) => c.fresh).map((c) => c.slug)).toEqual(["c13", "c14"]);
    expect(lastUploadLine(chips, data, new Date("2026-12-14T13:00:00Z"))).toContain("Last upload: 2 files,");
  });

  it("a batch whose versions are a few seconds apart counts them all; a gap over 60 seconds ends it", () => {
    const cat = ["a", "b", "c", "d"].map((slug) => ({ slug, name: slug, businessSlug: "food" }));
    const t = (s: number) => new Date(Date.UTC(2026, 11, 14, 10, 0, s));
    const data: AtlLive[] = [
      { datasetKey: "atl:a", months: ["2026-10"], createdAt: t(100) },
      { datasetKey: "atl:b", months: ["2026-10"], createdAt: t(95) },
      { datasetKey: "atl:c", months: ["2026-10"], createdAt: t(40) },
      { datasetKey: "atl:d", months: ["2026-10"], createdAt: t(-21) },
    ];
    expect(atlChips(data, cat, null).map((c) => c.fresh)).toEqual([true, true, true, false]);
    data[2].createdAt = t(34);
    expect(atlChips(data, cat, null).map((c) => c.fresh)).toEqual([true, true, false, false]);
  });

  it("chips: month, fresh within the last batch, scope", () => {
    const scope = { slugs: ["toiletries", "food"], name: "Your businesses" };
    const chips = atlChips(live, catalog, scope);
    expect(chips).toEqual([
      { slug: "soap", name: "Savlon Soap", month: "Oct'26", fresh: true },
      { slug: "rice", name: "Rice", month: "Sep'26", fresh: true },
      { slug: "salt", name: "Salt", month: "Aug'26", fresh: false },
    ]);
    expect(atlChips(live, catalog, null).map((c) => c.slug)).toEqual(["soap", "rice", "salt", "diaper"]);
    const later = new Date("2026-12-15T05:00:00Z");
    expect(lastUploadLine(chips, live, later)).toBe("Last upload: 2 files, 14 Dec 2026, 18:00. See Upload History for the files.");
    expect(lastUploadLine(chips.slice(0, 1), live, later)).toBe("Last upload: 1 file, 14 Dec 2026, 18:00. See Upload History for the files.");
    expect(lastUploadLine([], live, later)).toBeNull();
  });

  it("last upload says today on the same Dhaka day", () => {
    const chips = atlChips(live, catalog, null);
    expect(lastUploadLine(chips, live, new Date("2026-12-14T13:00:00Z"))).toBe("Last upload: 3 files, today 18:00. See Upload History for the files.");
    expect(lastUploadLine(chips.slice(0, 1), live, new Date("2026-12-14T13:00:00Z"))).toBe("Last upload: 1 file, today 18:00. See Upload History for the files.");
  });

  it("last upload follows the Dhaka midnight (UTC 18:00 starts the next day)", () => {
    const one: AtlLive[] = [{ datasetKey: "atl:soap", months: ["2026-10"], createdAt: new Date("2026-12-14T18:30:00Z") }];
    const chips = atlChips(one, catalog, null);
    expect(lastUploadLine(chips, one, new Date("2026-12-14T17:59:00Z"))).toBe("Last upload: 1 file, 15 Dec 2026, 00:30. See Upload History for the files.");
    expect(lastUploadLine(chips, one, new Date("2026-12-14T18:45:00Z"))).toBe("Last upload: 1 file, today 00:30. See Upload History for the files.");
  });

  it("chips for a single-business scope and an empty scope", () => {
    expect(atlChips(live, catalog, { slug: "food", name: "Food" }).map((c) => c.slug)).toEqual(["rice", "salt"]);
    expect(atlChips(live, catalog, { slug: "nothing", name: "None" })).toEqual([]);
    expect(atlChips([], catalog, null)).toEqual([]);
  });
});

describe("atlCardData", () => {
  const catalog = [
    { slug: "soap", name: "Savlon Soap", businessSlug: "toiletries" },
    { slug: "rice", name: "Rice", businessSlug: "food" },
  ];
  const live: AtlLive[] = [
    { datasetKey: "atl:soap", months: ["2026-10"], createdAt: new Date("2026-12-14T12:00:00Z") },
    { datasetKey: "atl:rice", months: ["2026-09"], createdAt: new Date("2026-12-14T11:00:00Z") },
  ];
  const biz = [{ slug: "toiletries", name: "Toiletries" }, { slug: "food", name: "Food" }];

  it("a person scoped to one business gets only that business's chips and no other category name", () => {
    const out = atlCardData(live, catalog, { slug: "food", name: "Food" }, true, biz);
    expect(out.chips.map((c) => c.slug)).toEqual(["rice"]);
    expect(JSON.stringify(out)).not.toContain("Savlon Soap");
  });

  it("a viewer gets no business names; a person who can enter gets them", () => {
    expect(atlCardData(live, catalog, null, false, biz).businesses).toEqual([]);
    expect(atlCardData(live, catalog, null, true, biz).businesses).toEqual(biz);
  });

  it("null scope shows every chip and the last upload line", () => {
    const out = atlCardData(live, catalog, null, true, biz);
    expect(out.chips.map((c) => c.slug)).toEqual(["soap", "rice"]);
    expect(out.lastUpload).toContain("Last upload");
  });
});

describe("ready after names", () => {
  const asking = (names: string[]) => preview({ status: "needs", atlCategory: { name: "Diaper", ownBrands: [] }, newCompetitors: names });
  it("counts ready files and files waiting only on new names", () => {
    const list = [
      preview({ status: "ready" }),
      asking(["Molfix"]),
      preview({ status: "needs", newCategory: { title: "Lux", suggestion: { business: null, ownBrands: [] }, brands: [] }, newCompetitors: ["Dettol"] }),
      preview({ status: "needs", atlCategory: { name: "Rice", ownBrands: [] }, newCompetitors: [] }),
      preview({ status: "blocked", atlCategory: { name: "Tea", ownBrands: [] }, newCompetitors: ["X"] }),
    ];
    expect(readyAfterNames(list)).toBe(2);
  });
});

describe("atl first setup", () => {
  const BIZ = [{ slug: "toiletries", name: "Toiletries" }, { slug: "food", name: "Food" }];
  // Before Confirm: the server asks for the category and offers no competitors yet.
  const luxNew = preview({
    status: "needs", canPublish: false, datasetKey: null, fileName: "lux.xlsx",
    newCategory: { title: "Lux Soap", suggestion: { business: "Toiletries", ownBrands: ["Lux"] }, brands: ["Lux", "Lifebuoy", "Others", "Dettol", "lifebuoy"] },
  });
  const teaNew = preview({
    status: "needs", canPublish: false, datasetKey: null, fileName: "tea.xlsx",
    newCategory: { title: "Tea", suggestion: { business: null, ownBrands: [] }, brands: ["Ispahani", "Seylon"] },
  });
  // After Confirm: the server reads the file under the new category and offers the rest as competitors.
  const luxRead = preview({
    status: "ready", fileName: "lux.xlsx", atlCategory: { name: "Lux Soap", ownBrands: ["Lux"] }, newCompetitors: ["Lifebuoy", "Dettol"],
    newBrands: [{ name: "Lux", business: "Toiletries", suggestion: null }],
  });
  const savlon = preview({ status: "ready", atlCategory: { name: "Savlon Soap", ownBrands: [] } });
  const luxAtl = { title: "Lux Soap", business: { value: "toiletries", newName: "" }, ownBrands: ["Lux"] };

  it("table rows: guessed business and own brands, file brands without Others or repeats, competitor count", () => {
    const rows = setupTableRows([luxNew, savlon, teaNew], [draft(), draft(), draft()], BIZ);
    expect(rows).toEqual([
      { index: 0, name: "Lux Soap", business: { value: "toiletries", newName: "" }, ownBrands: ["Lux"], fileBrands: ["Lux", "Lifebuoy", "Dettol"], competitors: 2 },
      { index: 2, name: "Tea", business: { value: "", newName: "" }, ownBrands: [], fileBrands: ["Ispahani", "Seylon"], competitors: 2 },
    ]);
  });

  it("table rows after Confirm keep the answers and rebuild the file brands from what the server offers", () => {
    const rows = setupTableRows([luxRead], [draft({ atl: { ...luxAtl, business: { value: NEW_BUSINESS, newName: "Soaps" } } })], BIZ);
    expect(rows).toEqual([
      { index: 0, name: "Lux Soap", business: { value: NEW_BUSINESS, newName: "Soaps" }, ownBrands: ["Lux"], fileBrands: ["Lux", "Lifebuoy", "Dettol"], competitors: 2 },
    ]);
    // After Add all the server offers nothing more: the names come from the draft.
    const added = setupTableRows([{ ...luxRead, newCompetitors: [] }], [draft({ atl: luxAtl, competitors: ["Lifebuoy", "Dettol"] })], BIZ);
    expect(added[0].fileBrands).toEqual(["Lux", "Lifebuoy", "Dettol"]);
  });

  it("guessed drafts fill the guesses for the counts, never a confirmed answer", () => {
    const out = guessedDrafts([luxNew, savlon, luxRead], [draft(), draft(), draft({ atl: luxAtl })], BIZ);
    expect(out[0].atl).toEqual({ title: "Lux Soap", business: { value: "toiletries", newName: "" }, ownBrands: ["Lux"] });
    expect(out[1].atl).toBeNull();
    expect(out[2].atl).toBe(luxAtl);
    expect(setupCounts([luxNew, teaNew], guessedDrafts([luxNew, teaNew], [draft(), draft()], BIZ))).toMatchObject({ categories: 2, needBusiness: 1 });
  });

  it("categories are done only when every new category has a business, an own brand and the server took it", () => {
    expect(categoriesDone([draft(), draft()], [luxNew, savlon])).toBe(false); // guesses are not answers
    expect(categoriesDone([draft({ atl: luxAtl }), draft()], [luxNew, savlon])).toBe(false); // waiting on the preview
    expect(categoriesDone([draft({ atl: luxAtl }), draft()], [luxRead, savlon])).toBe(true);
    expect(categoriesDone([draft({ atl: { ...luxAtl, ownBrands: [] } })], [luxRead])).toBe(false);
    expect(categoriesDone([draft({ atl: { ...luxAtl, business: { value: NEW_BUSINESS, newName: "  " } } })], [luxRead])).toBe(false);
    expect(categoriesDone([draft()], [savlon])).toBe(false); // nothing to set up
  });

  it("brands are done once Add all took every offered name, before and after the files are read again", () => {
    const d = [draft({ atl: luxAtl }), draft()];
    expect(brandsDone(d, [luxRead, savlon])).toBe(false);
    const after = addAllSetup(d, [luxRead, savlon]);
    expect(brandsDone(after, [luxRead, savlon])).toBe(true);
    expect(brandsDone(after, [{ ...luxRead, newCompetitors: [] }, savlon])).toBe(true);
    expect(brandsDone(undoSetup(after, [luxRead, savlon]), [luxRead, savlon])).toBe(false);
    expect(brandsDone([draft()], [luxNew])).toBe(false); // categories first
  });

  it("brand rows: category, our brands, every competitor name offered or added", () => {
    const rows = setupBrandRows([luxRead, savlon, luxNew], [draft({ atl: luxAtl }), draft(), draft()]);
    expect(rows).toEqual([{ category: "Lux Soap", ours: ["Lux"], names: ["Lifebuoy", "Dettol"], taken: [] }]);
    const added = setupBrandRows([{ ...luxRead, newCompetitors: [] }], [draft({ atl: luxAtl, competitors: ["Lifebuoy", "Dettol"] })]);
    expect(added[0].names).toEqual(["Lifebuoy", "Dettol"]);
  });

  it("Confirm writes each draft's atl with the file's title and leaves the others", () => {
    const out = confirmCategories([draft(), draft(), draft()], [luxNew, savlon, teaNew], [
      { index: 0, business: { value: "toiletries", newName: "" }, ownBrands: ["Lux"] },
      { index: 2, business: { value: NEW_BUSINESS, newName: "Beverage" }, ownBrands: ["Ispahani"] },
    ]);
    expect(out[0].atl).toEqual(luxAtl);
    expect(out[1]).toEqual(draft());
    expect(out[2].atl).toEqual({ title: "Tea", business: { value: NEW_BUSINESS, newName: "Beverage" }, ownBrands: ["Ispahani"] });
  });

  it("Undo takes back the competitors and the brand ticks of the setup files", () => {
    const brand = { name: "Lux", business: null, suggestion: null, ticked: false, fullName: "Lux", pick: "" };
    const added = addAllSetup([draft({ atl: luxAtl, brands: [brand] })], [luxRead]);
    expect(added[0].brands[0].ticked).toBe(true);
    const out = undoSetup(added, [luxRead]);
    expect(out[0].competitors).toEqual([]);
    expect(out[0].brands[0].ticked).toBe(false);
  });
});

describe("atl first setup review fixes", () => {
  const BIZ = [{ slug: "toiletries", name: "Toiletries" }];
  const luxAtl = { title: "Lux Soap", business: { value: "toiletries", newName: "" }, ownBrands: ["Lux", "Lifebuoy"] };
  const luxNew = preview({
    status: "needs", canPublish: false, datasetKey: null, fileName: "lux.xlsx",
    newCategory: { title: "Lux Soap", suggestion: { business: "Toiletries", ownBrands: ["Lux"] }, brands: ["Lux", "Lifebuoy", "Others", "Dettol"] },
  });
  // The server's rule for a new category (ingest.ts): it offers the file's brands that are not ours, minus the names Add all took.
  const serve = (own: string[], comps: string[]) => preview({
    status: "ready", fileName: "lux.xlsx", atlCategory: { name: "Lux Soap", ownBrands: own },
    newCompetitors: ["Lux", "Lifebuoy", "Dettol"].filter((n) => !own.includes(n) && !comps.includes(n)),
  });
  const line = (index: number, status: "ready" | "needs" | "blocked") => ({ index, category: `C${index}`, status, rows: 1, month: null, newNames: 0, reason: null, note: null });

  it("other files: the files with no new category that are not ready", () => {
    const diaper = preview({ status: "needs", atlCategory: { name: "Diaper", ownBrands: [] }, newCompetitors: ["Molfix"] });
    const rice = preview({ status: "blocked", errors: ["Bad sheet."] });
    const savlon = preview({ status: "ready", atlCategory: { name: "Savlon Soap", ownBrands: [] } });
    const lines = [line(0, "needs"), line(1, "needs"), line(2, "blocked"), line(3, "ready"), line(4, "ready")];
    const out = otherFiles(lines, [luxNew, diaper, rice, savlon, serve(["Lux"], [])], [draft(), draft(), draft(), draft(), draft({ atl: luxAtl })]);
    expect(out.map((l) => l.index)).toEqual([1, 2]);
  });

  it("two setup files for one new category, both blocked after Confirm, show under Other files with the reason; removing one leaves the other", () => {
    const reason = "Two files are for Lux Soap. Remove one.";
    const twin = (fileName: string) => ({ ...serve(["Lux"], []), fileName, status: "blocked" as const, canPublish: false, blockReason: reason });
    const previews = [twin("lux-a.xlsx"), twin("lux-b.xlsx"), preview({ status: "ready", atlCategory: { name: "Savlon Soap", ownBrands: [] } })];
    const drafts = [draft({ atl: luxAtl }), draft({ atl: luxAtl }), draft()];
    const lines = atlLines(previews, previews.map((p) => p.fileName));
    const out = otherFiles(lines, previews, drafts);
    expect(out.map((l) => [l.index, l.status, l.reason])).toEqual([[0, "blocked", reason], [1, "blocked", reason]]);
    expect(refusedCategories(drafts, previews)).toEqual([]);
    // Remove the first: the list is read again without it.
    const keep = (_: unknown, i: number) => i !== 0;
    const left = otherFiles(atlLines(previews.filter(keep), ["lux-b.xlsx", "savlon.xlsx"]), previews.filter(keep), drafts.filter(keep));
    expect(left.map((l) => [l.category, l.reason])).toEqual([["Lux Soap", reason]]);
  });

  it("the new brands pill counts ours and competitors found in the setup files, before Confirm and after Add all", () => {
    const before = setupCounts([luxNew], guessedDrafts([luxNew], [draft()], BIZ));
    expect(before.brands).toBe(3); // Lux, Lifebuoy, Dettol: the preview lists no newBrands yet
    const confirmed = [draft({ atl: luxAtl })];
    expect(setupCounts([serve(luxAtl.ownBrands, [])], confirmed).brands).toBe(3);
    const added = addAllSetup(confirmed, [serve(luxAtl.ownBrands, [])]);
    const after = serve(luxAtl.ownBrands, added[0].competitors);
    expect(setupCounts([after], added).brands).toBe(3);
    expect(brandsTotal(setupBrandRows([after], added))).toBe(3); // the brands view title agrees
  });

  it("Add all after a re-Confirm with one fewer own brand ends done, not flipping between subsets", () => {
    let d = [draft({ atl: luxAtl })];
    let p = [serve(luxAtl.ownBrands, [])];
    d = addAllSetup(d, p);
    p = [serve(d[0].atl!.ownBrands, d[0].competitors)];
    expect(brandsDone(d, p)).toBe(true);
    d = confirmCategories(d, p, [{ index: 0, business: luxAtl.business, ownBrands: ["Lux"] }]);
    p = [serve(["Lux"], d[0].competitors)];
    expect(p[0].newCompetitors).toEqual(["Lifebuoy"]);
    expect(brandsDone(d, p)).toBe(false);
    d = addAllSetup(d, p);
    p = [serve(["Lux"], d[0].competitors)];
    expect(d[0].competitors).toEqual(["Dettol", "Lifebuoy"]);
    expect(brandsDone(d, p)).toBe(true);
  });

  it("Confirm drops from the competitors a name that became one of our brands", () => {
    const d = [draft({ atl: { ...luxAtl, ownBrands: ["Lux"] }, competitors: ["Lifebuoy", "Dettol"] })];
    const out = confirmCategories(d, [serve(["Lux"], ["Lifebuoy", "Dettol"])], [{ index: 0, business: luxAtl.business, ownBrands: ["Lux", "lifebuoy"] }]);
    expect(out[0].competitors).toEqual(["Dettol"]);
  });

  it("refused categories: a confirmed category the server did not take, with its reason", () => {
    const d = [draft({ atl: luxAtl }), draft({ atl: luxAtl }), draft(), draft({ atl: luxAtl })];
    const blocked = { ...luxNew, status: "blocked" as const, errors: [], blockReason: "Bad sheet." };
    // A blocked file shows under Other files with its reason instead, never twice.
    expect(refusedCategories(d, [luxNew, serve(["Lux"], []), luxNew, blocked])).toEqual([
      { index: 0, name: "Lux Soap", reason: "This category was not taken. Check its business." },
    ]);
    expect(refusedCategories([draft()], [luxNew])).toEqual([]); // nothing confirmed yet
  });

  it("brands are done only once Add all was pressed, even when every brand is ours", () => {
    const allOurs = preview({ status: "ready", atlCategory: { name: "Lux Soap", ownBrands: ["Lux"] }, newCompetitors: [] });
    const brand = { name: "Lux", business: null, suggestion: null, ticked: false, fullName: "Lux", pick: "" };
    const d = [draft({ atl: { ...luxAtl, ownBrands: ["Lux"] }, brands: [brand] })];
    expect(brandsDone(d, [allOurs])).toBe(false);
    const added = addAllSetup(d, [allOurs]);
    expect(added[0].brands[0].ticked).toBe(true);
    expect(brandsDone(added, [allOurs])).toBe(true);
    expect(brandsDone(undoSetup(added, [allOurs]), [allOurs])).toBe(false);
    // No new brand and nothing offered: Add all is still the step that finishes it.
    const bare = [draft({ atl: { ...luxAtl, ownBrands: ["Lux"] } })];
    expect(brandsDone(bare, [allOurs])).toBe(false);
    expect(brandsDone(addAllSetup(bare, [allOurs]), [allOurs])).toBe(true);
  });

  it("the names box counts only files that wait on names, not a setup file's offer", () => {
    const diaper = preview({ status: "needs", atlCategory: { name: "Diaper", ownBrands: [] }, newCompetitors: ["Molfix"] });
    expect(namesFileCount([serve(["Lux"], []), diaper])).toBe(1);
  });

  it("plural gives the singular for one", () => {
    expect(plural(1, "file", "files")).toBe("1 file");
    expect(plural(3, "file", "files")).toBe("3 files");
  });
});

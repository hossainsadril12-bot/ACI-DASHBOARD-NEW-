import { describe, expect, it } from "vitest";
import type { FilePreview } from "@/server/ingest";
import type { AtlLive } from "@/store/datasets";
import { NEW_BUSINESS, emptyDraft, type RowDraft } from "./logic";
import {
  addAllSetup, applyNames, namesFileCount, atlCardData, atlChips, atlLines, footNote, isSetup, lastUploadLine, nameRows, readyAfterNames, readyIndexes, setupCounts, statusCounts,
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
    expect(setupCounts([lux, savlon], [luxDraft, draft()])).toEqual({ categories: 1, newBusinesses: 1, needBusiness: 0, brands: 1, ours: 1, competitors: 2 });
    expect(setupCounts([lux], [draft()])).toEqual({ categories: 1, newBusinesses: 0, needBusiness: 1, brands: 1, ours: 0, competitors: 2 });
    const out = addAllSetup([luxDraft, draft()], [lux, savlon]);
    expect(out[0].competitors).toEqual(["Lifebuoy", "Dettol"]);
    expect(out[0].brands.map((b) => b.ticked)).toEqual([true]);
    expect(out[1]).toEqual(draft());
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
    { datasetKey: "atl:rice", months: ["2026-09"], createdAt: at("11:55") },
    { datasetKey: "atl:soap", months: ["2026-09", "2026-10"], createdAt: at("12:00") },
  ];

  it("chips: month, fresh within 10 minutes, scope", () => {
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

import { describe, expect, it } from "vitest";
import { readOohSites, type OohSiteRow } from "@/lib/ingest/readers/ooh-sites";
import { openWorkbook } from "@/lib/ingest/workbook";
import { answerKey, clientFile, hasClientFiles, makeXlsx } from "@/lib/ingest/test-workbooks";
import { normName } from "@/lib/names-normal";
import { ValidationError } from "../../server/errors";
import { OOH_SITES_KEY, siteFromRow, type OohSite } from "./site";
import {
  BAD_COST, COORD_MESSAGE, DUPLICATE_PHOTO, END_BEFORE_START, LOCATION_REQUIRED, MAX_PHOTOS, NO_SUCH_SITE, OUTSIDE_MAP, SiteFieldsSchema,
  TOO_MANY_PHOTOS, addPhoto, addSites, deleteSite, editSite, mergeMaster, parsePaste, removePhoto, setPin, sitesVersion,
  unknownBrands, type SiteFields,
} from "./edits";

const MASTER = "ACI_CB_Media_Billboard_Master_Sheet_02_Nov_Updated_2026.xlsx";

// His SL 28 row as Excel puts it on the clipboard: the brand cell has line breaks, so it is quoted; rows end in \r\n.
const SL28 =
  "28\tNilkhet\t\"Twinkle Baby Dipaer/\nFreedom Sanitary Napkin/\nSavlon Respect Adult Diaper\"\tW 20' x H 10' \t01-Jan-2025\t31-Dec-2026\t 1,742,250 \tGazzali\t23.7321\t90.3852";

const counter = (prefix = "n") => { let i = 0; return () => `${prefix}${++i}`; };

const fields = (over: Partial<SiteFields> = {}): SiteFields => ({
  sl: 1, location: "Trishal, Mymensingh", city: "", brand: "ACI Pure Salt", size: "W 10' x H 5'",
  start: "2026-11-01", end: "2026-11-30", cost: 1000, vendor: "V", lat: 24.5, lng: 90.4, ...over,
});
const site = (id: string, over: Partial<OohSite> = {}): OohSite => ({ id, ...fields(), photos: [], ...over });
const row = (over: Partial<OohSiteRow> = {}): OohSiteRow => ({
  sl: 1, location: "Trishal, Mymensingh", brand: "ACI Pure Salt", size: "S", start: "2026-11-01", end: "2026-11-30",
  cost: 500, vendor: "V", lat: 24.5, lng: 90.4, ...over,
});

const messageOf = (input: unknown): string | undefined => {
  const r = SiteFieldsSchema.safeParse(input);
  return r.success ? undefined : r.error.issues[0].message;
};
const throwsWith = (fn: () => unknown, message: string) => {
  let caught: unknown;
  try { fn(); } catch (e) { caught = e; }
  expect(caught).toBeInstanceOf(ValidationError);
  expect((caught as Error).message).toBe(message);
};

describe("SiteFieldsSchema", () => {
  it("accepts a full site and trims text", () => {
    const r = SiteFieldsSchema.parse(fields({ location: "  Nilkhet  ", city: " Dhaka ", brand: " B ", size: " S ", vendor: " V " }));
    expect(r).toEqual(fields({ location: "Nilkhet", city: "Dhaka", brand: "B", size: "S", vendor: "V" }));
  });

  it("accepts blanks: null sl, cost, pin and empty dates", () => {
    const blank = fields({ sl: null, cost: null, lat: null, lng: null, start: "", end: "" });
    expect(SiteFieldsSchema.parse(blank)).toEqual(blank);
  });

  it("needs a location of 1 to 200 characters", () => {
    expect(messageOf(fields({ location: "   " }))).toBe(LOCATION_REQUIRED);
    expect(messageOf(fields({ location: "x".repeat(200) }))).toBeUndefined();
    expect(messageOf(fields({ location: "x".repeat(201) }))).toBe("Location is too long (200 characters at most).");
  });

  it("caps city and size at 120, vendor at 200, brand at 500", () => {
    expect(messageOf(fields({ city: "x".repeat(120), size: "x".repeat(120), vendor: "x".repeat(200), brand: "x".repeat(500) }))).toBeUndefined();
    expect(messageOf(fields({ city: "x".repeat(121) }))).toBe("City is too long (120 characters at most).");
    expect(messageOf(fields({ size: "x".repeat(121) }))).toBe("Size is too long (120 characters at most).");
    expect(messageOf(fields({ vendor: "x".repeat(201) }))).toBe("Vendor is too long (200 characters at most).");
    expect(messageOf(fields({ brand: "x".repeat(501) }))).toBe("Brand is too long (500 characters at most).");
  });

  it("takes sl as a whole number 0 to 100000", () => {
    expect(messageOf(fields({ sl: 0 }))).toBeUndefined();
    expect(messageOf(fields({ sl: 100000 }))).toBeUndefined();
    const slMessage = "SL must be a whole number from 0 to 100000.";
    expect(messageOf(fields({ sl: 100001 }))).toBe(slMessage);
    expect(messageOf(fields({ sl: -1 }))).toBe(slMessage);
    expect(messageOf(fields({ sl: 1.5 }))).toBe(slMessage);
    expect(messageOf(fields({ sl: Number.NaN }))).toBe(slMessage);
  });

  it("takes dates as \"\" or a real ISO date", () => {
    expect(messageOf(fields({ start: "2026-02-30" }))).toBe("Dates must be real dates (yyyy-mm-dd).");
    expect(messageOf(fields({ end: "3/11/2026" }))).toBe("Dates must be real dates (yyyy-mm-dd).");
  });

  it("refuses an end before the start", () => {
    expect(messageOf(fields({ start: "2026-11-10", end: "2026-11-09" }))).toBe(END_BEFORE_START);
    expect(messageOf(fields({ start: "2026-11-10", end: "2026-11-10" }))).toBeUndefined();
    expect(messageOf(fields({ start: "", end: "2026-11-09" }))).toBeUndefined();
  });

  it("refuses a negative cost and caps it at 1e12", () => {
    expect(messageOf(fields({ cost: -1 }))).toBe(BAD_COST);
    expect(messageOf(fields({ cost: 0 }))).toBeUndefined();
    expect(messageOf(fields({ cost: 1e12 }))).toBeUndefined();
    expect(messageOf(fields({ cost: 1e12 + 1 }))).toBe("Cost is too large.");
  });

  it("gives a plain message, never zod's own text, when a value has the wrong type", () => {
    const bad = (over: Record<string, unknown>) => messageOf({ ...fields(), ...over });
    expect(bad({ cost: "5" })).toBe(BAD_COST);
    expect(bad({ start: 5 })).toBe("Dates must be real dates (yyyy-mm-dd).");
    expect(bad({ end: null })).toBe("Dates must be real dates (yyyy-mm-dd).");
    expect(bad({ location: 5 })).toBe(LOCATION_REQUIRED);
    expect(bad({ location: undefined })).toBe(LOCATION_REQUIRED);
    expect(bad({ city: 5 })).toBe("City must be text.");
    expect(bad({ brand: null })).toBe("Brand must be text.");
    expect(bad({ size: [] })).toBe("Size must be text.");
    expect(bad({ vendor: undefined })).toBe("Vendor must be text.");
    expect(bad({ sl: "1" })).toBe("SL must be a whole number from 0 to 100000.");
    expect(bad({ lat: "23", lng: 90 })).toBe(COORD_MESSAGE);
    expect(messageOf(null)).toBe("Some values could not be saved. Check them and try again.");
    expect(messageOf("x")).toBe("Some values could not be saved. Check them and try again.");
  });

  it("gives the coordinate message for every lat/lng problem", () => {
    expect(messageOf(fields({ lat: 20, lng: 88 }))).toBeUndefined();
    expect(messageOf(fields({ lat: 27, lng: 93 }))).toBeUndefined();
    expect(messageOf(fields({ lat: 19.99 }))).toBe(COORD_MESSAGE);
    expect(messageOf(fields({ lat: 27.01 }))).toBe(COORD_MESSAGE);
    expect(messageOf(fields({ lng: 87.99 }))).toBe(COORD_MESSAGE);
    expect(messageOf(fields({ lng: 93.01 }))).toBe(COORD_MESSAGE);
    expect(messageOf(fields({ lat: 23, lng: null }))).toBe(COORD_MESSAGE);
    expect(messageOf(fields({ lat: null, lng: 90 }))).toBe(COORD_MESSAGE);
  });
});

describe("mergeMaster", () => {
  it("adds every row to an empty list, in order, with new ids", () => {
    const r = mergeMaster([], [row({ sl: 1, location: "A" }), row({ sl: 2, location: "B" })], counter());
    expect(r).toMatchObject({ updated: 0, added: 2, kept: 0 });
    expect(r.sites.map((s) => [s.id, s.sl, s.location])).toEqual([["n1", 1, "A"], ["n2", 2, "B"]]);
  });

  it("updates by SL, keeping id and photos, and takes the sheet's fields", () => {
    const existing = [site("a", { sl: 7, location: "Old", cost: 1, photos: ["p1"] })];
    const r = mergeMaster(existing, [row({ sl: 7, location: "New", cost: 900 })], counter());
    expect(r).toMatchObject({ updated: 1, added: 0, kept: 0 });
    expect(r.sites[0]).toMatchObject({ id: "a", sl: 7, location: "New", cost: 900, photos: ["p1"] });
  });

  it("falls back to the location (normName) when no SL matches", () => {
    const existing = [site("a", { sl: null, location: "Nilkhet Moar" })];
    const r = mergeMaster(existing, [row({ sl: 99, location: "  NILKHET   moar " })], counter());
    expect(r).toMatchObject({ updated: 1, added: 0, kept: 0 });
    expect(r.sites[0].id).toBe("a");
  });

  it("a row whose SL matches no site but whose location does gives that site the new SL", () => {
    const existing = [site("a", { sl: 3, location: "Nilkhet Moar" })];
    const r = mergeMaster(existing, [row({ sl: 99, location: "nilkhet moar" })], counter());
    expect(r).toMatchObject({ updated: 1, added: 0, kept: 0 });
    expect(r.sites[0]).toMatchObject({ id: "a", sl: 99 });
  });

  it("a row with no SL that matches by location keeps the site's SL", () => {
    const existing = [site("a", { sl: 7, location: "Nilkhet Moar" })];
    const r = mergeMaster(existing, [row({ sl: "", location: "Nilkhet Moar", cost: 5 })], counter());
    expect(r).toMatchObject({ updated: 1, added: 0, kept: 0 });
    expect(r.sites[0]).toMatchObject({ id: "a", sl: 7, cost: 5 });
  });

  it("prefers an SL match over a location match made by an earlier row", () => {
    const existing = [site("a", { sl: 14, location: "Natullahbad" })];
    const r = mergeMaster(existing, [row({ sl: "", location: "Natullahbad" }), row({ sl: 14, location: "Natullahbad", cost: 77 })], counter());
    expect(r).toMatchObject({ updated: 1, added: 1, kept: 0 });
    expect(r.sites[0]).toMatchObject({ id: "a", sl: 14, cost: 77 });
    expect(r.sites[1]).toMatchObject({ id: "n1", sl: null });
  });

  it("matches an existing site at most once; a second matching row is new", () => {
    const existing = [site("a", { sl: 3, location: "X" })];
    const r = mergeMaster(existing, [row({ sl: 3, location: "X" }), row({ sl: 3, location: "X", cost: 2 })], counter());
    expect(r).toMatchObject({ updated: 1, added: 1, kept: 0 });
    expect(r.sites.map((s) => s.id)).toEqual(["a", "n1"]);
  });

  it("keeps sites not in the sheet, in their order, with new sites at the end", () => {
    const existing = [site("a", { sl: 1, location: "A" }), site("b", { sl: 2, location: "B" }), site("c", { sl: 3, location: "C" })];
    const r = mergeMaster(existing, [row({ sl: 3, location: "C" }), row({ sl: 9, location: "Z" }), row({ sl: 1, location: "A" })], counter());
    expect(r).toMatchObject({ updated: 2, added: 1, kept: 1 });
    expect(r.sites.map((s) => s.id)).toEqual(["a", "b", "c", "n1"]);
  });

  it("keeps a site's city when the sheet has none, and takes the sheet's city when it has one", () => {
    const existing = [site("a", { sl: 1, city: "Dhaka" }), site("b", { sl: 2, city: "Khulna" })];
    const r = mergeMaster(existing, [row({ sl: 1 }), row({ sl: 2, city: "Jessore" })], counter());
    expect(r.sites.map((s) => s.city)).toEqual(["Dhaka", "Jessore"]);
  });

  it("does not change the list it was given", () => {
    const existing = [site("a", { sl: 1, cost: 1 })];
    const copy = structuredClone(existing);
    mergeMaster(existing, [row({ sl: 1, cost: 2 })], counter());
    expect(existing).toEqual(copy);
  });
});

describe("parsePaste", () => {
  const line = (...cells: (string | number)[]) => cells.join("\t");
  const good = (over: Partial<Record<"sl" | "loc" | "brand" | "size" | "start" | "end" | "amt" | "vendor" | "lat" | "lng", string>> = {}) => {
    const c = { sl: "1", loc: "Nilkhet", brand: "Savlon Soap", size: "W 20' x H 10'", start: "2026-11-01", end: "2026-11-30", amt: "5000", vendor: "V", lat: "23.73", lng: "90.39", ...over };
    return line(c.sl, c.loc, c.brand, c.size, c.start, c.end, c.amt, c.vendor, c.lat, c.lng);
  };

  it("reads a row in the column order Sl, Location, Brand, Size, Start, End, Amount, Vendor, Latitude, Longitude", () => {
    expect(parsePaste(good())).toEqual({
      rows: [{ sl: 1, location: "Nilkhet", city: "", brand: "Savlon Soap", size: "W 20' x H 10'", start: "2026-11-01", end: "2026-11-30", cost: 5000, vendor: "V", lat: 23.73, lng: 90.39 }],
      skipped: [],
    });
  });

  it("skips a heading line silently and ignores blank lines", () => {
    const heading = line("Sl. No", "OOH Location", "Brand", "Size", "Start", "End", "Amount", "Vendor", "Latitude", "Longitude");
    const r = parsePaste([heading, good(), "", "   ", good({ sl: "2" }), ""].join("\r\n"));
    expect(r.rows.map((x) => x.sl)).toEqual([1, 2]);
    expect(r.skipped).toEqual([]);
  });

  it("keeps a first line whose Latitude is a number even if its location says location and it has no Sl", () => {
    const r = parsePaste(good({ sl: "", loc: "Location Moar" }));
    expect(r.rows.map((x) => [x.sl, x.location])).toEqual([[null, "Location Moar"]]);
    expect(r.skipped).toEqual([]);
  });

  it("does not drop a heading-like line that isn't the first line: it is skipped with the SL message", () => {
    const heading = line("Sl. No", "OOH Location", "Brand", "Size", "Start", "End", "Amount", "Vendor", "Latitude", "Longitude");
    const r = parsePaste([good(), heading].join("\n"));
    expect(r.rows).toHaveLength(1);
    expect(r.skipped).toEqual([{ line: 2, text: heading, reason: "SL isn't a number." }]);
  });

  it("keeps a first line whose Sl is a number even with no pin and location in its name", () => {
    const r = parsePaste(good({ sl: "5", loc: "New Location Moar", lat: "", lng: "" }));
    expect(r.rows).toHaveLength(1);
    expect(r.rows[0]).toMatchObject({ sl: 5, location: "New Location Moar", lat: null, lng: null });
    expect(r.skipped).toEqual([]);
  });

  it("skips a heading that comes after blank lines", () => {
    const heading = line("Sl. No", "OOH Location", "Brand", "Size", "Start", "End", "Amount", "Vendor", "Latitude", "Longitude");
    const r = parsePaste(["", "  \t ", heading, good()].join("\n"));
    expect(r.rows.map((x) => x.sl)).toEqual([1]);
    expect(r.skipped).toEqual([]);
  });

  it("reads his SL 28 row, whose quoted brand cell has line breaks, as one site", () => {
    const heading = line("Sl. No", "OOH Location", "Present display/Brand", "Size", "Bill Board Period ", "", "Present Amount (inc. VAT)", "Vendor", "Latitude", "Longitude");
    const r = parsePaste([heading, SL28, good({ sl: "29" }), ""].join("\r\n"));
    expect(r.skipped).toEqual([]);
    expect(r.rows).toHaveLength(2);
    // Stored as the master-sheet reader stores SL 28 (read from his sheet with readOohSites): brand parts joined with " / ",
    // and the dates 2025-01-01 to 2026-12-31.
    expect(r.rows[0]).toEqual({
      sl: 28, location: "Nilkhet", city: "", brand: "Twinkle Baby Dipaer / Freedom Sanitary Napkin / Savlon Respect Adult Diaper",
      size: "W 20' x H 10'", start: "2025-01-01", end: "2026-12-31", cost: 1742250, vendor: "Gazzali", lat: 23.7321, lng: 90.3852,
    });
    expect(r.rows[1].sl).toBe(29);
  });

  it("stores a pasted brand the same way the master-sheet reader does", () => {
    const r = parsePaste(good({ brand: "\"  A/B /  C/ \"" }));
    expect(r.rows[0].brand).toBe("A / B / C");
  });

  it("reads \"\" inside a quoted cell as one quote, and keeps tabs inside quotes", () => {
    const r = parsePaste(good({ vendor: "\"Ad \"\"Noor\"\"\tLtd\"" }));
    expect(r.skipped).toEqual([]);
    expect(r.rows[0]).toMatchObject({ vendor: "Ad \"Noor\"\tLtd", lat: 23.73, lng: 90.39 });
  });

  it("gives a skipped row the text line it starts on, after a quoted cell with line breaks", () => {
    const r = parsePaste([SL28, good({ loc: "" })].join("\r\n"));
    expect(r.rows).toHaveLength(1);
    expect(r.skipped).toEqual([{ line: 4, text: good({ loc: "" }), reason: "No location." }]);
  });

  it("reads a quote that never closes as plain text", () => {
    const r = parsePaste(good({ loc: "\"Nilkhet" }));
    expect(r.rows.map((x) => x.location)).toEqual(["\"Nilkhet"]);
  });

  it("reads yyyy-mm-dd, d/m/yyyy, dd/mm/yyyy and dd-Mon-yyyy dates (month name in any case)", () => {
    const r = parsePaste([
      good({ start: "3/11/2026", end: "05/12/2026" }),
      good({ start: "01-Jan-2025", end: "31-Dec-2026" }),
      good({ start: "1-feb-2026", end: "15-SEP-2026" }),
      good({ start: "2026-11-01", end: "" }),
    ].join("\n"));
    expect(r.skipped).toEqual([]);
    expect(r.rows.map((x) => [x.start, x.end])).toEqual([
      ["2026-11-03", "2026-12-05"], ["2025-01-01", "2026-12-31"], ["2026-02-01", "2026-09-15"], ["2026-11-01", ""],
    ]);
  });

  it("skips a row with a date it can't read, with the plain date message, never a silent blank", () => {
    const bad = ["Nov 3 2026", "31/02/2026", "2026-02-30", "31-Feb-2026", "01-Sept-2026", "01-Jan-25"];
    const r = parsePaste(bad.map((d, k) => (k % 2 ? good({ end: d }) : good({ start: d }))).join("\n"));
    expect(r.rows).toEqual([]);
    expect(r.skipped.map((s) => s.reason)).toEqual(bad.map(() => "Dates must be real dates (yyyy-mm-dd)."));
  });

  it("squeezes spaces and line breaks in location and size, and drops a trailing \".\" from location", () => {
    const r = parsePaste(good({ loc: "\"  Sonadanga Truck\r\nTerminal,   Khulna. \"", size: "\"W 65'  x\nH 7' \"" }));
    expect(r.skipped).toEqual([]);
    expect(r.rows[0]).toMatchObject({ location: "Sonadanga Truck Terminal, Khulna", size: "W 65' x H 7'" });
  });

  it("treats a location of just \".\" as no location", () => {
    expect(parsePaste(good({ loc: "." })).skipped.map((s) => s.reason)).toEqual(["No location."]);
  });

  it("stores location and size exactly as the master-sheet reader does", () => {
    const loc = "  Nilkhet\n  Moar,  Dhaka. ";
    const size = " W 20'  x\nH 10' ";
    const heading = ["Sl. No", "OOH Location", "Present display/Brand", "Size", "Start", "End", "Amount", "Vendor", "Latitude", "Longitude"];
    const wb = openWorkbook(new Uint8Array(makeXlsx([{ name: "S", rows: [heading, [1, loc, "B", size, "", "", 5, "V", 23.7, 90.4]] }])));
    const read = readOohSites(wb).data[0];
    const pasted = parsePaste(good({ loc: `"${loc}"`, size: `"${size}"` })).rows[0];
    expect([pasted.location, pasted.size]).toEqual([read.location, read.size]);
    expect(read.location).toBe("Nilkhet Moar, Dhaka");
  });

  it("rounds cost to 2 decimals and reads SL 0 as blank, as the master-sheet reader does", () => {
    const heading = ["Sl. No", "OOH Location", "Present display/Brand", "Size", "Start", "End", "Amount", "Vendor", "Latitude", "Longitude"];
    const wb = openWorkbook(new Uint8Array(makeXlsx([{ name: "S", rows: [heading, [0, "Nilkhet", "B", "S", "", "", 1234.567, "V", 23.7, 90.4]] }])));
    const read = siteFromRow(readOohSites(wb).data[0], "");
    const pasted = parsePaste(good({ sl: "0", amt: "1,234.567" })).rows[0];
    expect([pasted.sl, pasted.cost]).toEqual([read.sl, read.cost]);
    expect([pasted.sl, pasted.cost]).toEqual([null, 1234.57]);
    expect(parsePaste(good({ amt: "99.994" })).rows[0].cost).toBe(99.99);
  });

  it("skips a row whose Latitude or Longitude is there but isn't a number; both blank is no pin", () => {
    const r = parsePaste([good({ lat: "abc" }), good({ lng: "N/A" }), good({ lat: "x", lng: "y" }), good({ lat: "", lng: "" })].join("\n"));
    expect(r.skipped.map((s) => [s.line, s.reason])).toEqual([
      [1, "Latitude isn't a number."], [2, "Longitude isn't a number."], [3, "Latitude isn't a number."],
    ]);
    expect(r.rows).toHaveLength(1);
    expect(r.rows[0]).toMatchObject({ lat: null, lng: null });
  });

  it("reads numbers with commas and spaces", () => {
    const r = parsePaste([good({ amt: "1,20,000", sl: "1,234" }), good({ amt: " 1 742 250 " }), good({ amt: "" })].join("\n"));
    expect(r.rows.map((x) => [x.sl, x.cost])).toEqual([[1234, 120000], [1, 1742250], [1, null]]);
  });

  it("skips a row whose Amount or Sl is there but isn't a number", () => {
    const r = parsePaste([good({ amt: "Tk 5000" }), good({ sl: "12a" }), good()].join("\n"));
    expect(r.skipped.map((s) => [s.line, s.reason])).toEqual([[1, "Amount isn't a number."], [2, "SL isn't a number."]]);
    expect(r.rows).toHaveLength(1);
  });

  it("skips a row with no location", () => {
    const r = parsePaste([good(), good({ loc: "  " })].join("\n"));
    expect(r.rows).toHaveLength(1);
    expect(r.skipped).toEqual([{ line: 2, text: good({ loc: "  " }), reason: "No location." }]);
  });

  it("skips a row whose latitude/longitude is outside Bangladesh or only half given", () => {
    const text = [good({ lat: "10" }), good({ lng: "" }), good({ lat: "", lng: "" })].join("\n");
    const r = parsePaste(text);
    expect(r.skipped.map((s) => [s.line, s.reason])).toEqual([
      [1, "Latitude/longitude outside Bangladesh."], [2, "Latitude/longitude outside Bangladesh."],
    ]);
    expect(r.rows).toHaveLength(1);
    expect(r.rows[0]).toMatchObject({ lat: null, lng: null });
  });

  it("skips a row the field rules refuse, with the rule's message", () => {
    const r = parsePaste(good({ start: "10/11/2026", end: "2026-11-09" }));
    expect(r.rows).toEqual([]);
    expect(r.skipped).toEqual([{ line: 1, text: good({ start: "10/11/2026", end: "2026-11-09" }), reason: END_BEFORE_START }]);
  });
});

describe("site edits", () => {
  const list = () => [site("a", { sl: 1, location: "A", photos: ["p1"] }), site("b", { sl: 2, location: "B" })];

  it("addSites appends new sites with fresh ids and no photos", () => {
    const r = addSites(list(), [fields({ location: "C" }), fields({ location: "D" })], counter("x"));
    expect(r.map((s) => [s.id, s.location, s.photos])).toEqual([["a", "A", ["p1"]], ["b", "B", []], ["x1", "C", []], ["x2", "D", []]]);
  });

  it("addSites and editSite ignore a stray id or photos in the fields", () => {
    const stray = { ...fields({ location: "C" }), id: "a", photos: ["evil"] } as SiteFields;
    const added = addSites(list(), [stray], counter("x"));
    expect(added[2]).toMatchObject({ id: "x1", location: "C", photos: [] });
    const edited = editSite(list(), "b", stray);
    expect(edited[1]).toMatchObject({ id: "b", location: "C", photos: [] });
    expect(edited[0]).toMatchObject({ id: "a", photos: ["p1"] });
  });

  it("no edit changes the list it was given", () => {
    const before = list();
    const copy = structuredClone(before);
    addSites(before, [fields()], counter());
    editSite(before, "a", fields({ location: "Z" }));
    deleteSite(before, "a");
    setPin(before, "a", 23, 90);
    addPhoto(before, "a", "p2");
    removePhoto(before, "a", "p1");
    expect(before).toEqual(copy);
  });

  it("editSite replaces the fields but keeps id and photos", () => {
    const before = list();
    const r = editSite(before, "a", fields({ sl: 5, location: "A2", cost: 42 }));
    expect(r[0]).toEqual({ id: "a", ...fields({ sl: 5, location: "A2", cost: 42 }), photos: ["p1"] });
    expect(r[1]).toEqual(before[1]);
    expect(before[0].location).toBe("A");
  });

  it("deleteSite removes the site and returns it", () => {
    const r = deleteSite(list(), "a");
    expect(r.sites.map((s) => s.id)).toEqual(["b"]);
    expect(r.removed.id).toBe("a");
  });

  it("setPin saves the point to 6 decimals", () => {
    const r = setPin(list(), "b", 23.123456789, 90.987654321);
    expect(r[1]).toMatchObject({ lat: 23.123457, lng: 90.987654 });
  });

  it("setPin refuses a point outside the Bangladesh box", () => {
    throwsWith(() => setPin(list(), "a", 20.4, 90), OUTSIDE_MAP);
    throwsWith(() => setPin(list(), "a", 23, 92.81), OUTSIDE_MAP);
    expect(setPin(list(), "a", 20.5, 92.8)[0]).toMatchObject({ lat: 20.5, lng: 92.8 });
  });

  it("addPhoto appends up to 4 photos, then refuses", () => {
    let s = list();
    for (const p of ["p2", "p3", "p4"]) s = addPhoto(s, "a", p);
    expect(s[0].photos).toEqual(["p1", "p2", "p3", "p4"]);
    expect(MAX_PHOTOS).toBe(4);
    throwsWith(() => addPhoto(s, "a", "p5"), TOO_MANY_PHOTOS);
  });

  it("addPhoto refuses a photo id already on the site", () => {
    expect(DUPLICATE_PHOTO).toBe("That photo is already on this site.");
    throwsWith(() => addPhoto(list(), "a", "p1"), DUPLICATE_PHOTO);
    expect(addPhoto(list(), "b", "p1")[1].photos).toEqual(["p1"]);
  });

  it("removePhoto drops the photo id, and refuses one not on the site", () => {
    expect(removePhoto(list(), "a", "p1")[0].photos).toEqual([]);
    throwsWith(() => removePhoto(list(), "b", "p1"), NO_SUCH_SITE);
  });

  it("every edit refuses an unknown site id", () => {
    throwsWith(() => editSite(list(), "zz", fields()), NO_SUCH_SITE);
    throwsWith(() => deleteSite(list(), "zz"), NO_SUCH_SITE);
    throwsWith(() => setPin(list(), "zz", 23, 90), NO_SUCH_SITE);
    throwsWith(() => addPhoto(list(), "zz", "p9"), NO_SUCH_SITE);
    throwsWith(() => removePhoto(list(), "zz", "p1"), NO_SUCH_SITE);
  });
});

describe("unknownBrands", () => {
  it("lists brands the list doesn't know, once each by normName, first spelling, first-seen order", () => {
    const brandOf = (n: string) => (normName(n) === "known" ? { name: "Known" } : null);
    const r = unknownBrands([{ brand: "Known / Beta" }, { brand: "alpha/ BETA" }, { brand: "  Alpha  " }, { brand: "" }], brandOf);
    expect(r).toEqual(["Beta", "alpha"]);
  });
});

describe("sitesVersion", () => {
  it("builds the version for the ooh-sites dataset", () => {
    expect(sitesVersion([site("a"), site("b")], "Edited A.", ["w"])).toEqual({
      datasetKey: OOH_SITES_KEY, kind: "ooh-sites", label: "OOH sites, 2 sites",
      summary: { summary: "Edited A.", months: [], rowCount: 2, warnings: ["w"] }, data: [site("a"), site("b")],
    });
  });

  it("says 1 site, and no warnings by default", () => {
    const v = sitesVersion([site("a")], "Added.");
    expect(v.label).toBe("OOH sites, 1 site");
    expect(v.summary.warnings).toEqual([]);
  });
});

describe.skipIf(!hasClientFiles)("mergeMaster and unknownBrands on his master sheet", () => {
  const rows = () => readOohSites(openWorkbook(new Uint8Array(clientFile(MASTER)))).data;

  it("adds his 40 sites to an empty list", () => {
    const r = mergeMaster([], rows(), counter());
    expect(r).toMatchObject({ updated: 0, added: 40, kept: 0 });
    const key = Object.values(answerKey<Record<string, { sl: number; location: string }>>("sites.json")).sort((a, b) => a.sl - b.sl);
    expect(r.sites.map((s) => s.location)).toEqual(key.map((k) => k.location));
  });

  it("merging his sheet again updates all 40, keeps every id and a photo on SL 1", () => {
    const first = mergeMaster([], rows(), counter("a")).sites;
    const sl1 = first.find((s) => s.sl === 1)!;
    const withPhoto = addPhoto(first, sl1.id, "photo1");
    const again = mergeMaster(withPhoto, rows(), counter("b"));
    expect(again).toMatchObject({ updated: 40, added: 0, kept: 0 });
    expect(again.sites.map((s) => s.id)).toEqual(first.map((s) => s.id));
    expect(again.sites.find((s) => s.sl === 1)!.photos).toEqual(["photo1"]);
  });

  it("a sheet without SL 40 updates 39 and keeps SL 40", () => {
    const first = mergeMaster([], rows(), counter("a")).sites;
    const r = mergeMaster(first, rows().filter((x) => x.sl !== 40), counter("b"));
    expect(r).toMatchObject({ updated: 39, added: 0, kept: 1 });
    expect(r.sites.map((s) => s.id)).toEqual(first.map((s) => s.id));
  });

  it("a row with no SL updates the site with the same location (case and spaces differ)", () => {
    const first = mergeMaster([], rows(), counter("a")).sites;
    const target = first.find((s) => s.sl === 5)!; // "Mirar Bazar, Dhk-Ctg Highway, Comilla"
    const changed = { ...rows()[4], sl: "" as const, location: "  MIRAR   bazar, dhk-ctg HIGHWAY,  comilla ", cost: 123 };
    const r = mergeMaster(first, [changed], counter("b"));
    expect(r).toMatchObject({ updated: 1, added: 0, kept: 39 });
    expect(r.sites.find((s) => s.id === target.id)).toMatchObject({ cost: 123 });
  });

  it("a pasted SL 28 row stores what the master-sheet reader stores for SL 28", () => {
    const read = rows().find((x) => x.sl === 28)!;
    const pasted = parsePaste(SL28).rows[0];
    expect(pasted).toEqual({ ...read, city: "" });
    expect([read.start, read.end]).toEqual(["2025-01-01", "2026-12-31"]);
  });

  it("unknownBrands lists his five unknown brands in first-seen order", () => {
    const sites = mergeMaster([], rows(), counter()).sites;
    const brandOf = (n: string) => (normName(n) === "aci pure salt" ? { name: "ACI Pure Salt" } : null);
    // Read by hand from his sheet: SL 15 Savlon All Brand; SL 28 Twinkle / Freedom / Savlon Respect; SL 35 Savlon Soap.
    expect(unknownBrands(sites, brandOf)).toEqual([
      "Savlon All Brand", "Twinkle Baby Dipaer", "Freedom Sanitary Napkin", "Savlon Respect Adult Diaper", "Savlon Soap",
    ]);
  });
});

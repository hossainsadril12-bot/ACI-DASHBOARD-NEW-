import { describe, expect, it } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import type { NameRow } from "./atl-batch";
import { AtlNamesBox, canFinish, defaultPicks, sameOptions, seedPicks, toChoices } from "./atl-names-box";

const text = (html: string) => html.replace(/<[^>]+>/g, " ").replace(/&#x27;/g, "'").replace(/\s+/g, " ").trim();
const opts = (...n: string[]) => n.map((v) => ({ value: v, label: v }));
const ROWS: NameRow[] = [
  { key: "molfix", name: "Molfix", categories: ["Diaper"], options: opts("Huggies", "Molfix") },
  { key: "huggies dry", name: "Huggies Dry", categories: ["Diaper", "Wipes"], options: opts("Huggies", "Huggies Dry") },
];
const render = (rows = ROWS, files = 2) => renderToStaticMarkup(<AtlNamesBox rows={rows} files={files} readyCount={3} onBack={() => {}} onDone={() => {}} />);

describe("names box odd names", () => {
  it("marks an odd new name with its reason and leaves a fine one alone", () => {
    const t = text(render([{ key: "sav1on", name: "Sav1on", categories: ["Diaper"], options: [] }, ROWS[0]]));
    expect(t.match(/Looks odd/g)).toHaveLength(1);
    expect(t).toContain("Looks odd: a number inside a word");
  });
});

describe("names box choices", () => {
  it("every row starts as a new competitor and Done is open", () => {
    const picks = defaultPicks(ROWS);
    expect(toChoices(ROWS, picks)).toEqual([
      { name: "Molfix", action: "competitor", target: null },
      { name: "Huggies Dry", action: "competitor", target: null },
    ]);
    expect(canFinish(ROWS, picks)).toBe(true);
  });

  it("Same as needs a pick before Done opens, then gives the target", () => {
    const picks = { ...defaultPicks(ROWS), "huggies dry": { action: "same" as const, target: null } };
    expect(canFinish(ROWS, picks)).toBe(false);
    const done = { ...picks, "huggies dry": { action: "same" as const, target: "Huggies" } };
    expect(canFinish(ROWS, done)).toBe(true);
    expect(toChoices(ROWS, done)[1]).toEqual({ name: "Huggies Dry", action: "same", target: "Huggies" });
  });

  it("a target left over from Same as is dropped for other actions", () => {
    const picks = { ...defaultPicks(ROWS), molfix: { action: "own" as const, target: "Huggies" } };
    expect(toChoices(ROWS, picks)[0]).toEqual({ name: "Molfix", action: "own", target: null });
  });

  it("a row never offers its own name as Same as", () => {
    expect(sameOptions(ROWS[0]).map((o) => o.value)).toEqual(["Huggies"]);
    expect(sameOptions({ ...ROWS[0], name: " MOLFIX " }).map((o) => o.value)).toEqual(["Huggies"]);
  });
});

describe("names box", () => {
  it("shows the title, the line, each brand with its categories and the choices", () => {
    const t = text(render());
    expect(t).toContain("2 new brands in 2 files");
    expect(t).toContain("Decide each brand once. It is used in every file it appears in.");
    expect(t).toContain("Molfix");
    expect(t).toContain("Found in Diaper");
    expect(t).toContain("Found in Diaper, Wipes");
    expect(t).toContain("New competitor");
    expect(t).toContain("Our brand");
    expect(t).toContain("Same as");
    expect(t).toContain("Back to the list");
    expect(t).toContain("Done, 3 files ready");
  });

  it("uses singular forms", () => {
    const t = text(renderToStaticMarkup(<AtlNamesBox rows={[ROWS[0]]} files={1} readyCount={1} onBack={() => {}} onDone={() => {}} />));
    expect(t).toContain("1 new brand in 1 file");
    expect(t).not.toContain("1 new brands");
    expect(t).toContain("Done, 1 file ready");
  });

  it("each row's choices are a radio group labelled with the brand and New competitor is checked", () => {
    const html = render();
    expect(html).toContain('role="radiogroup"');
    expect(html).toMatch(/aria-labelledby="[^"]+"/);
    expect((html.match(/type="radio"/g) ?? []).length).toBe(6);
    expect((html.match(/checked=""/g) ?? []).length).toBe(2);
  });

  it("the other-categories note is not shown until Same as is picked", () => {
    expect(render()).not.toContain("In the other categories");
  });
});

describe("names box seeded from earlier answers", () => {
  const decided = [{ name: "molfix", action: "competitor" as const, target: null }, { name: "Huggies Dry", action: "same" as const, target: "Huggies" }];
  it("going Back and sorting again keeps the answers already given", () => {
    const picks = seedPicks(ROWS, decided);
    expect(picks).toEqual({ molfix: { action: "competitor", target: null }, "huggies dry": { action: "same", target: "Huggies" } });
    expect(canFinish(ROWS, picks)).toBe(true);
    expect(seedPicks(ROWS, [])).toEqual(defaultPicks(ROWS));
  });
  it("the Done answers are the brief's example", () => {
    expect(toChoices(ROWS, seedPicks(ROWS, decided))).toEqual([
      { name: "Molfix", action: "competitor", target: null },
      { name: "Huggies Dry", action: "same", target: "Huggies" },
    ]);
  });
  it("a seeded Same as on a 2-category row shows the other-categories line and the picked brand", () => {
    const html = renderToStaticMarkup(<AtlNamesBox rows={ROWS} files={2} readyCount={2} decided={decided} onBack={() => {}} onDone={() => {}} />);
    const t = text(html);
    expect(t).toContain("In the other categories it is added as a new competitor.");
    expect(t).toContain("Huggies");
    expect(t).not.toContain("No other brands to pick.");
  });
  it("a Same as row with no other brands says so", () => {
    const lone: NameRow = { key: "molfix", name: "Molfix", categories: ["Diaper"], options: opts("Molfix") };
    const html = renderToStaticMarkup(<AtlNamesBox rows={[lone]} files={1} readyCount={1} decided={[{ name: "Molfix", action: "same", target: null }]} onBack={() => {}} onDone={() => {}} />);
    expect(text(html)).toContain("No other brands to pick.");
  });
});

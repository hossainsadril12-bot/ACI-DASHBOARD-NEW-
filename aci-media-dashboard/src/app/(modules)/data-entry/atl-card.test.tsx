import { describe, expect, it, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { UPLOAD_CARDS } from "@/lib/ingest/cards";
import type { FilePreview } from "@/server/ingest";
import type { AtlChip, AtlLine } from "./atl-batch";
import { AtlCard, dialogView, leftOutLine, namesBack, publishForm, readyBatch } from "./atl-card";
import type { CardState } from "./cards-state";
import { emptyDraft } from "./logic";

vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: vi.fn() }) }));

const text = (html: string) => html.replace(/<[^>]+>/g, " ").replace(/&#x27;/g, "'").replace(/\s+/g, " ").trim();
const STATE: CardState = { id: "atl", card: UPLOAD_CARDS.find((c) => c.type === "atl")!, title: "ATL (TV) performance", business: null, nowShowing: "nothing yet" };
const CHIPS: AtlChip[] = [
  { slug: "soap", name: "Savlon Soap", month: "Oct'26", fresh: true },
  { slug: "rice", name: "Rice", month: "Sep'26", fresh: false },
];
const LAST = "Last upload: 1 file, today 11:40. See Upload History for the files.";
const render = (over: { chips?: AtlChip[]; lastUpload?: string | null; canEnter?: boolean } = {}) =>
  renderToStaticMarkup(<AtlCard state={STATE} chips={over.chips ?? CHIPS} lastUpload={over.lastUpload === undefined ? LAST : over.lastUpload}
    businesses={[]} canEnter={over.canEnter ?? true} />);
/** The markup of the chip for this TV category. */
const chip = (html: string, name: string) => html.split('data-testid="atl-chip"').find((s) => s.includes(`>${name}<`)) ?? "";

describe("AtlCard", () => {
  it("shows the title, the line, and one chip per TV category with its name and live month", () => {
    const html = render();
    const t = text(html);
    expect(t).toContain("ATL (TV) performance");
    expect(t).toContain("Dash Board files, one per TV category. Updates Home and ATL Media Performance.");
    expect(t).toContain("In use: 2 TV categories");
    expect(html.match(/data-testid="atl-chip"/g)).toHaveLength(2);
    expect(text(chip(html, "Savlon Soap"))).toContain("Savlon Soap Oct'26");
    expect(text(chip(html, "Rice"))).toContain("Rice Sep'26");
    expect(html).not.toMatch(/[—–]/);
  });

  it("a month that went live in the last upload is green; an older one is not", () => {
    const html = render();
    expect(chip(html, "Savlon Soap")).toMatch(/bg-success[^>]*>Oct&#x27;26</);
    expect(chip(html, "Rice")).not.toContain("bg-success");
  });

  it("chips are 2 columns on a phone and 3 on a wide screen", () => {
    expect(render()).toMatch(/data-testid="atl-chips" class="[^"]*grid-cols-2[^"]*lg:grid-cols-3/);
  });

  it("the drop area names the chip count, has Choose files for several .xlsx files, and the last upload line", () => {
    const html = render();
    const t = text(html);
    expect(t).toContain("Drop the Dash Board files here All 2 at once, or only the ones that changed. Choose files");
    expect(t).toContain(LAST);
    expect(html).toMatch(/<input[^>]*type="file"[^>]*accept="\.xlsx"[^>]*multiple=""/);
  });

  it("no categories yet: no chips, the line says nothing is uploaded yet, the drop line has no number", () => {
    const html = render({ chips: [], lastUpload: null });
    const t = text(html);
    expect(html).not.toContain('data-testid="atl-chip"');
    expect(t).toContain("In use: nothing yet");
    expect(t).toContain("All at once, or only the ones that changed.");
    expect(t).not.toContain("Last upload");
  });

  it("one category in use: no drop line at all, no empty element", () => {
    const html = render({ chips: CHIPS.slice(0, 1) });
    const t = text(html);
    expect(t).toContain("In use: 1 TV category");
    expect(t).not.toContain("at once");
    expect(t).toContain("Drop the Dash Board files here Choose files");
    expect(html).not.toContain("<p class=\"text-sm text-muted-foreground\"></p>");
  });

  it("a person who cannot enter data sees the chips only: no drop area, no Choose files", () => {
    const html = render({ canEnter: false });
    expect(html.match(/data-testid="atl-chip"/g)).toHaveLength(2);
    expect(text(html)).not.toContain("Choose files");
    expect(text(html)).not.toContain("Drop the Dash Board files here");
    expect(html).not.toContain('type="file"');
  });
});

const preview = (status: FilePreview["status"]) => ({ status }) as FilePreview;
const line = (category: string, status: AtlLine["status"]): AtlLine => ({ index: 0, category, status, rows: 1, month: null, newNames: 0, reason: null, note: null });

describe("first setup views", () => {
  it("a batch with a new TV category shows the setup steps, the table or the brands view; otherwise the list or the names box", () => {
    expect(dialogView("list", true)).toBe("setup");
    expect(dialogView("names", true)).toBe("names"); // Sort it on an other file opens the names box during setup
    expect(dialogView("setup", true)).toBe("setup");
    expect(dialogView("categories", true)).toBe("categories");
    expect(dialogView("brands", true)).toBe("brands");
    expect(dialogView("list", false)).toBe("list");
    expect(dialogView("names", false)).toBe("names");
    expect(dialogView("categories", false)).toBe("list");
    expect(dialogView("setup", false)).toBe("list");
  });

  it("the names box goes back to the setup steps during setup, and to the list otherwise", () => {
    expect(namesBack(true)).toBe("setup");
    expect(namesBack(false)).toBe("list");
    expect(dialogView(namesBack(true), true)).toBe("setup");
  });
});

describe("Publish N ready", () => {
  it("sends only the ready files and their drafts", () => {
    const files = ["a", "b", "c"].map((n) => new File(["x"], `${n}.xlsx`));
    const drafts = [emptyDraft(), { ...emptyDraft(), competitors: ["Lux"] }, emptyDraft()];
    const out = readyBatch(files, drafts, [preview("needs"), preview("ready"), preview("blocked")]);
    expect(out.files.map((f) => f.name)).toEqual(["b.xlsx"]);
    expect(out.drafts).toEqual([drafts[1]]);
  });

  it("says which TV categories were left out, or nothing when every file went", () => {
    expect(leftOutLine([line("Soap", "ready"), line("Rice", "blocked")])).toBe("Left out: Rice.");
    expect(leftOutLine([line("Soap", "ready"), line("Diaper", "needs"), line("Rice", "blocked")])).toBe("Left out: Diaper, Rice.");
    expect(leftOutLine([line("Soap", "ready")])).toBeNull();
  });

  it("the form Publish posts holds only the ready file and its draft; every file when all are ready", () => {
    const files = ["a", "b", "c"].map((n) => new File(["x"], `${n}.xlsx`));
    const drafts = [{ ...emptyDraft(), competitors: ["Lux"] }, emptyDraft(), emptyDraft()];
    const form = publishForm(files, drafts, [preview("ready"), preview("blocked"), preview("needs")], [], "atl");
    expect((form.getAll("files") as File[]).map((f) => f.name)).toEqual(["a.xlsx"]);
    expect(form.get("type-0")).toBe("atl");
    expect(form.has("type-1")).toBe(false);
    expect(JSON.parse(form.get("decisions-0") as string)).toMatchObject({ competitors: ["Lux"] });
    expect(form.has("decisions-1")).toBe(false);
    const all = publishForm(files, drafts, [preview("ready"), preview("ready"), preview("ready")], [], "atl");
    expect((all.getAll("files") as File[]).map((f) => f.name)).toEqual(["a.xlsx", "b.xlsx", "c.xlsx"]);
  });
});

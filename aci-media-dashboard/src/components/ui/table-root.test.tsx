import { describe, expect, it } from "vitest";
import fs from "node:fs";
import path from "node:path";
import { createRef, type ComponentProps } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow, TableSearchField } from "./table";
import { withoutPhoneMore } from "@/lib/test-support/table-html";
import { phoneMoreText, stayInCell } from "./phone-more-client";

type Container = NonNullable<ComponentProps<typeof Table>["container"]>;

/** The innermost `selector { body }` rules of a CSS text (comments dropped; an @layer's rules come out flat). */
const rules = (css: string) =>
  [...css.replace(/\/\*[\s\S]*?\*\//g, "").matchAll(/([^{}]+)\{([^{}]*)\}/g)].flatMap((m) =>
    splitTop(m[1], ",").map((selector) => ({ selector: selector.trim(), body: m[2] })),
  );
/** Splits at a character outside any brackets. */
function splitTop(s: string, at: string | ((c: string) => boolean)): string[] {
  const hit = typeof at === "string" ? (c: string) => c === at : at;
  const out = [""];
  let depth = 0;
  for (const c of s) {
    if (c === "(" || c === "[") depth++;
    if (c === ")" || c === "]") depth--;
    if (depth === 0 && hit(c)) out.push("");
    else out[out.length - 1] += c;
  }
  return out;
}
/** The rules that set a display other than none on a cell: their subject (the last compound) is a td, a th, or a cell
 *  the phone code marks (data-phone-role, data-label). The Show all cell is the one allowed. */
const showsCells = (css: string) =>
  rules(css).filter((r) => {
    const subject = splitTop(r.selector, (c) => /[\s>~+]/.test(c)).filter(Boolean).pop() ?? "";
    const cell = /^(td|th)\b|^:is\(\s*(td|th)|\[data-phone-role|\[data-label/.test(subject);
    // A cell's ::before (its label) is not the cell.
    return cell && !/::(before|after)/.test(subject) && /display:\s*(?!none)\S/.test(r.body) && !subject.includes("phone-more");
  });

describe("table container props", () => {
  it("take no ref: the scroll box's ref is the table's own (for the gliding highlight), so a caller's would be dropped", () => {
    // @ts-expect-error `ref` is not a container prop (checked by tsc --noEmit)
    const box: Container = { ref: createRef<HTMLDivElement>(), className: "max-h-[640px]" };
    expect(box.className).toBe("max-h-[640px]");
  });
});

describe("table row highlight source", () => {
  it("the row highlight moves by transform, not top or left, and no longer reuses the sidebar's pillTransition", () => {
    const src = fs.readFileSync(path.join(process.cwd(), "src/components/ui/table-root.tsx"), "utf8");
    expect(src).toContain("rowGlideAnimate(hover.box)");
    expect(src).toContain("rowGlideTransition(reduce, hover.appear)");
    expect(src).not.toContain("pillTransition");
  });
});

describe("phone cards: the Show all cell on every TableRow", () => {
  const html = renderToStaticMarkup(
    <Table phone={{ keys: [1, 2] }}>
      <TableHeader><TableRow><TableHead>Brand</TableHead><TableHead>Spend</TableHead></TableRow></TableHeader>
      <TableBody><TableRow><TableCell>Lux</TableCell><TableCell>10</TableCell></TableRow></TableBody>
    </Table>,
  );
  const more = /<td([^>]*data-slot="phone-more"[^>]*)>(.*?)<\/td>/.exec(html);
  /** A class list with the HTML escapes undone (`&amp;`, `&#x27;`). */
  const classList = (attrs: string) => attrs.match(/class="([^"]*)"/)![1].replace(/&amp;/g, "&").replace(/&#x27;/g, "'").split(" ");

  it("header cells head a column (scope=col): the Show all cell after them must not turn the last into a row header", () => {
    // Chromium reads a th followed by a td in its row as a row header without a scope; the header row ends with the
    // hidden Show all td, so its last heading became a "rowheader" (getByRole("columnheader") no longer found it).
    const heads = [...html.matchAll(/<th\b[^>]*>/g)].map((m) => m[0]);
    expect(heads).toHaveLength(2);
    for (const th of heads) expect(th).toContain('scope="col"');
    expect(renderToStaticMarkup(<table><thead><tr><TableHead scope="row">A</TableHead></tr></thead></table>)).toContain('scope="row"');
  });
  it("every raw th in a TableRow says scope=col too (the shared TableRow ends every row with the Show all td)", () => {
    const walk = (dir: string): string[] => fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
      const p = path.join(dir, e.name);
      return e.isDirectory() ? walk(p) : /\.tsx$/.test(e.name) && !/\.test\.tsx$/.test(e.name) ? [p] : [];
    });
    const bare = walk(path.join(process.cwd(), "src")).flatMap((f) => {
      const src = fs.readFileSync(f, "utf8");
      return [...src.matchAll(/<TableRow\b[\s\S]*?<\/TableRow>/g)].flatMap((row) =>
        [...row[0].matchAll(/<th\b[^>]*>/g)].filter((th) => !/\bscope=/.test(th[0])).map((th) => `${path.relative(process.cwd(), f)}: ${th[0]}`));
    });
    expect(bare).toEqual([]);
  });
  it("appends one lean cell after the row's own cells: no classes, its look lives once in globals.css", () => {
    expect(more).not.toBeNull();
    expect(html.match(/data-slot="phone-more"/g), "one per row, the header row too").toHaveLength(2);
    expect(more![0]).toBe('<td data-slot="phone-more"><label><input type="checkbox"/>Show all</label></td>');
    expect(Buffer.byteLength(more![0]), "a few dozen bytes a row, so 2,956 sheet lines stay light").toBeLessThanOrEqual(90);
    expect(html).toMatch(/<td[^>]*data-slot="table-cell"[^>]*>10<\/td><td[^>]*data-slot="phone-more"/);
  });
  it("holds a checkbox named by real words on its face (Show all, Show less when open): what is shown is its name", () => {
    expect(more![2]).toMatch(/<label[^>]*>\s*<input[^>]*type="checkbox"/);
    // Real text in the label names the checkbox (CSS content left the accessibility tree saying "on").
    expect(more![2].replace(/<[^>]*>/g, ""), "a real text node").toBe("Show all");
    expect(more![2]).not.toMatch(/aria-label|aria-labelledby|aria-hidden/);
    expect(phoneMoreText(false)).toBe("Show all");
    expect(phoneMoreText(true)).toBe("Show less");
  });
  it("a tap on Show all stays in its cell: it never reaches the row's own click (plan's row opens a dialog)", () => {
    const src = fs.readFileSync(path.join(process.cwd(), "src/components/ui/phone-more-client.tsx"), "utf8");
    // One shared handler on the cell (no per-row closure); PhoneMoreCellOnPhone draws this same cell.
    expect(src).toContain('<td data-slot="phone-more" onClick={stayInCell}>');
    expect(src).toMatch(/export function PhoneMoreCellOnPhone\(\) \{\s*return usePhone\(\) \? <PhoneMoreCell \/> : null/);
    // It stops the bubble only: no preventDefault, so the label still ticks its checkbox.
    const calls: string[] = [];
    const tap = { stopPropagation: () => calls.push("stop"), preventDefault: () => calls.push("prevent") };
    stayInCell(tap);
    expect(calls).toEqual(["stop"]);
    // A handler is not markup: the server cell is unchanged (the 5.3 sheet's size budget).
    expect(more![0]).not.toMatch(/onclick/i);
  });
  it("the words follow the checkbox: its change sets the open state the label reads", () => {
    const src = fs.readFileSync(path.join(process.cwd(), "src/components/ui/phone-more-client.tsx"), "utf8");
    expect(src.split(/\r?\n/)[0]).toBe('"use client"');
    expect(src).toMatch(/onChange=\{\(e\) => setOpen\(e\.currentTarget\.checked\)\}/);
    expect(src).toMatch(/\{phoneMoreText\(open\)\}/);
  });
  it("the words start from the checkbox's own state (a form restore on back navigation ticks it before hydration)", () => {
    const src = fs.readFileSync(path.join(process.cwd(), "src/components/ui/phone-more-client.tsx"), "utf8");
    const cell = src.slice(src.indexOf("export function PhoneMoreCell("), src.indexOf("export function PhoneMoreCellOnPhone"));
    expect(cell).toMatch(/useLayoutEffect\(\(\) => \{\s*if \(box\.current\?\.checked\) setOpen\(true\)\s*\}, \[\]\)/);
    expect(cell).toMatch(/<input ref=\{box\} type="checkbox"/);
  });
  it("keeps the phone prop off the DOM", () => {
    expect(html).not.toMatch(/<table[^>]*\sphone=/);
  });
  it("leaves the search toolbar's row count alone: 9 rows show it, 8 do not", () => {
    const body = (n: number) => Array.from({ length: n }, (_, i) => <TableRow key={i}><TableCell>Row {i}</TableCell></TableRow>);
    const search = /<input[^>]*type="search"/;
    expect(renderToStaticMarkup(<Table><TableBody>{body(9)}</TableBody></Table>)).toMatch(search);
    expect(renderToStaticMarkup(<Table><TableBody>{body(8)}</TableBody></Table>)).not.toMatch(search);
  });
  it("the header's last-cell rounding skips the hidden cell (a plain last: would now never match)", () => {
    const th = classList(html.match(/<th ([^>]*)>/)![1]);
    expect(th.filter((c) => c.startsWith("last:"))).toEqual([]);
    expect(th).toEqual(expect.arrayContaining([
      "[&:not(:has(~:not([data-slot=phone-more])))]:rounded-r-md",
      "[&:not(:has(~:not([data-slot=phone-more])))]:border-r",
    ]));
  });
});

describe("phone cards: Table wiring", () => {
  const src = fs.readFileSync(path.join(process.cwd(), "src/components/ui/table-root.tsx"), "utf8");
  it("labels the table in a layout effect while the phone query matches, re-labelling on row changes", () => {
    expect(src).toMatch(/useLayoutEffect\(\(\) => \{[\s\S]*?watchPhoneTable\(/);
    expect(src).toContain("window.matchMedia(PHONE_QUERY)");
    // characterData too: a header's text changed in place relabels the cards.
    const phone = src.slice(src.indexOf("watchPhoneTable(table"));
    // attributes, filtered: a row's own keys or title changed in place relabels its card (the phone code's own writes
    // are other attributes, so it never loops).
    expect(phone).toMatch(/observe\(table, \{ childList: true, subtree: true, characterData: true, attributes: true, attributeFilter: \[ROW_KEYS, ROW_TITLE, COL_HIDDEN\] \}\)/);
    expect(src).toMatch(/import \{[^}]*\bROW_KEYS\b[^}]*\bROW_TITLE\b[^}]*\} from "\.\/table-phone"/);
  });
  it("a Show all tap (its words change) re-runs neither the phone labels nor the search: both observers skip it", () => {
    const observers = [...src.matchAll(/new MutationObserver\(([^\n]*)\)/g)].map((m) => m[1]);
    expect(observers).toHaveLength(2);
    for (const o of observers) expect(o).toBe("(records) => { if (changesRows(records)) apply() }");
    expect(src).toMatch(/import \{[^}]*\bchangesRows\b[^}]*\} from "\.\/table-phone"/);
  });
  it("hides the hidden cell from the search's column count via columnCount", () => {
    expect(src).toContain("columnCount(");
  });
  it("passes the caller's title column to the phone labels, and re-labels when it changes", () => {
    expect(src).toMatch(/const phoneTitle = phone\?\.title \?\? 0/);
    const effect = src.slice(src.indexOf("watchPhoneTable(table"));
    expect(effect).toMatch(/^watchPhoneTable\(table, keysFrom\(phoneKeys\), \{[\s\S]*?\}, phoneTitle\)/);
    expect(effect).toMatch(/\}, \[phoneKeys, phoneTitle\]\)/);
  });
  it("the gliding highlight reads a row's facts with rowFacts (so data-no-glide is honoured)", () => {
    expect(src).toMatch(/glidesOnRow\(rowFacts\(row, table\)\)/);
  });
});

describe("phone cards: the card CSS", () => {
  const css = fs.readFileSync(path.join(process.cwd(), "src/app/globals.css"), "utf8");
  const block = /@media \(width < 40rem\) \{([\s\S]*?)\n\}/.exec(css)?.[1] ?? "";
  it("lives only under 640 px", () => {
    expect(block).toContain("table[data-phone-table]");
    expect(css.replace(block, "").replace(/\/\*[\s\S]*?\*\//g, ""), "no rule outside the phone block").not.toContain("data-phone-table");
  });
  it("turns rows into two-column grid cards, the title across the top, labels from data-label", () => {
    expect(block).toMatch(/tbody > tr[^{]*\{[^}]*display: grid/);
    expect(block).toMatch(/grid-template-columns: 1fr 1fr/);
    expect(block).toMatch(/\[data-phone-role="title"\][^{]*\{[^}]*grid-column: 1 \/ -1/);
    expect(block).toMatch(/content: attr\(data-label\)/);
  });
  it("hides the more fields until Show all is checked, only in rows that have Show all, and shows the Show all cell only on rows with more", () => {
    expect(block).toMatch(/tr:has\(> \[data-slot="phone-more"\]\):not\(:has\(> \[data-slot="phone-more"\] input:checked\)\) > \[data-phone-role="more"\][^{]*\{[^}]*display: none/);
    const hides = rules(block).filter((r) => /display:\s*none/.test(r.body) && r.selector.includes('[data-phone-role="more"]'));
    expect(hides.length, "positive control").toBeGreaterThan(0);
    for (const r of hides) expect(r.selector, "a row with no Show all cell never hides a field").toContain('tr:has(> [data-slot="phone-more"])');
    expect(block).toMatch(/tr\[data-phone-more\] > td\[data-slot="phone-more"\][^{]*\{[^}]*display: block/);
  });
  it("switches off sticky cells, fixed widths, nowrap and the gliding highlight inside cards", () => {
    expect(block).toMatch(/position: static/);
    expect(block).toMatch(/min-width: 0/);
    expect(block).toMatch(/white-space: normal/);
    expect(block).toMatch(/\[data-slot="table-row-hover"\][^{]*\{[^}]*display: none/);
  });
  it("never sets display on a cell (td, th, a role or label), except the Show all cell, so a column the Columns menu hides stays hidden", () => {
    // Positive control: the checker catches a rule that would reveal a hidden column.
    expect(showsCells("table[data-phone-table] > tbody > tr > :is(td, th) { display: block; }")).toHaveLength(1);
    expect(showsCells('table[data-phone-table] tr > [data-phone-role="key"] { display: grid; }')).toHaveLength(1);
    expect(showsCells(block).map((r) => r.selector)).toEqual([]);
  });
  it("keeps the No rows match row a full-width centred message, not a two-column card", () => {
    const empty = rules(block).filter((r) => r.selector.includes('tbody[data-slot="table-search-empty"] > tr > td'));
    expect(empty.map((r) => r.body).join(";")).toMatch(/grid-column: 1 \/ -1/);
    expect(empty.map((r) => r.body).join(";")).toMatch(/text-align: center/);
    const row = rules(block).filter((r) => /tbody\[data-slot="table-search-empty"\] > tr$/.test(r.selector));
    const body = row.map((r) => r.body).join(";");
    expect(body, "no card border").toMatch(/border: 0/);
    expect(body, "no card background").toMatch(/background: transparent/);
  });
  it("sticky cells take the card's or row's background inside a card, not their own block", () => {
    const sticky = rules(block).find((r) => r.selector.includes('[class*="sticky"]'))!;
    expect(sticky.body).toMatch(/position: static/);
    expect(sticky.body).toMatch(/background-color: transparent/);
  });
  it("a screen-reader-only header's label is read but not seen", () => {
    const sr = rules(block).find((r) => r.selector.includes("[data-label-sr]::before"));
    expect(sr, "a rule for screen-reader-only labels").toBeDefined();
    expect(sr!.body).toMatch(/position: absolute/);
    expect(sr!.body).toMatch(/clip-path: inset\(50%\)/);
    expect(sr!.body).not.toMatch(/display: none|content: none/);
  });
  it("puts the title first in the card, whichever column it is", () => {
    const title = rules(block).filter((r) => /\[data-phone-role="title"\]$/.test(r.selector));
    expect(title.map((r) => r.body).join(";")).toMatch(/order: -1/);
  });
  it("hides a blank field (data-phone-blank) in a card", () => {
    const blank = rules(block).filter((r) => r.selector.includes("[data-phone-blank]"));
    expect(blank.length, "positive control").toBeGreaterThan(0);
    expect(blank.map((r) => r.body).join(";")).toMatch(/display: none/);
    for (const r of blank) expect(r.selector).toMatch(/^table\[data-phone-table\]/);
  });
  it("a field holding an input spans the card and its input fills it (edit tables)", () => {
    const field = rules(block).filter((r) => r.selector.includes(':has([data-slot="input"])'));
    expect(field.length, "positive control").toBeGreaterThan(0);
    expect(field.map((r) => r.body).join(";")).toMatch(/grid-column: 1 \/ -1/);
    // Only tables marked data-phone-edit run the :has test, not every card cell (5.3's sheet has 65,000).
    for (const r of field) expect(r.selector).toMatch(/^table\[data-phone-table\]\[data-phone-edit\] /);
    const input = rules(block).filter((r) => /\[data-slot="input"\]$/.test(r.selector) && !r.selector.includes(":has("));
    const body = input.map((r) => r.body).join(";");
    expect(body).toMatch(/width: 100%/);
    expect(body, "a min-w-24 never pushes it out of the card").toMatch(/min-width: 0/);
    // A number input reads from the left on a full-width card field (text-right is the wide table's).
    const left = input.filter((r) => r.selector.includes("[data-phone-edit]")).map((r) => r.body).join(";");
    expect(left).toMatch(/text-align: left/);
  });
  it("a title cell may carry data-phone-prefix, shown before it on the card (an edit row titled by its SL)", () => {
    const pre = rules(block).filter((r) => r.selector.includes("[data-phone-prefix]"));
    expect(pre.length, "positive control").toBeGreaterThan(0);
    for (const r of pre) expect(r.selector).toMatch(/\[data-phone-role="title"\]\[data-phone-prefix\]::before$/);
    expect(pre.map((r) => r.body).join(";")).toMatch(/content: attr\(data-phone-prefix\) " "/);
  });
  it("uses tokens, never raw hex", () => {
    expect(block).not.toMatch(/#[0-9a-f]{3,6}\b/i);
    expect(block).toContain("var(--border)");
  });
});

describe("phone cards: the lean Show all cell's CSS (outside the phone block)", () => {
  const css = fs.readFileSync(path.join(process.cwd(), "src/app/globals.css"), "utf8").replace(/\/\*[\s\S]*?\*\//g, "");
  const phone = /@media \(width < 40rem\) \{([\s\S]*?)\n\}/.exec(css)?.[1] ?? "";
  const outside = css.replace(phone, "");
  const all = rules(outside);
  const rule = (needle: string) => all.filter((r) => r.selector.endsWith(needle)).map((r) => r.body).join(";");
  const HIDE = /(^|\n)td\[data-slot="phone-more"\] \{\s*display: none;\s*\}/;

  it("is hidden at every width by an unlayered rule, which no utility can undo; only a phone card shows it", () => {
    expect(outside).toMatch(HIDE);
    expect(outside.replace(HIDE, ""), "nothing else outside the phone block shows it").not.toMatch(/phone-more"\][^{,]*\{[^}]*display: (?!none)/);
    expect(phone).toMatch(/table\[data-phone-table\] tr\[data-phone-more\] > td\[data-slot="phone-more"\][^{]*\{[^}]*display: block/);
  });
  it("draws its label as a 44 px full-width button, with a keyboard focus ring, and no words from CSS", () => {
    expect(rule('[data-slot="phone-more"] input')).toMatch(/@apply sr-only/);
    const face = rule('[data-slot="phone-more"] label');
    expect(face).toMatch(/\bh-11\b/);
    expect(face).toMatch(/\bw-full\b/);
    expect(rule('[data-slot="phone-more"] label:has(input:focus-visible)')).toMatch(/ring-3/);
    const own = all.filter((r) => r.selector.includes("phone-more"));
    expect(own.length, "positive control").toBeGreaterThan(2);
    for (const r of own) expect(r.body, r.selector).not.toMatch(/content:/);
  });
});

describe("table search: the Clear search button on a phone", () => {
  const field = (query: string) =>
    renderToStaticMarkup(<TableSearchField label="Search table" query={query} onQueryChange={() => {}} shown={3} total={12} />);
  const classOf = (html: string, tag: string) => (html.match(new RegExp(`<${tag}[^>]*class="([^"]*)"`)) ?? [])[1]?.split(/\s+/) ?? [];
  it("is 44 px under 640 px, flush right in the 44 px input; a desktop keeps its 28 px button", () => {
    const button = classOf(field("lux"), "button");
    expect(button).toEqual(expect.arrayContaining(["max-sm:size-11", "max-sm:right-0", "size-7", "right-1.5"]));
  });
  it("typed text stops short of the button: the input's right padding widens on a phone while a query shows", () => {
    expect(classOf(field("lux"), "input")).toEqual(expect.arrayContaining(["pr-9", "max-sm:pr-12"]));
    const empty = classOf(field(""), "input");
    expect(empty).not.toContain("pr-9");
    expect(empty).not.toContain("max-sm:pr-12");
  });
});

describe("withoutPhoneMore (test support)", () => {
  it("drops only the phone Show all cell, leaving the desktop row's markup", () => {
    const html = renderToStaticMarkup(<table><tbody><TableRow><TableCell>A</TableCell><TableCell>B</TableCell></TableRow></tbody></table>);
    expect(html).toContain('data-slot="phone-more"');
    const desktop = withoutPhoneMore(html);
    expect(desktop).not.toContain("phone-more");
    expect(desktop.match(/<td\b/g)).toHaveLength(2);
    expect(desktop).toMatch(/>B<\/td><\/tr>/);
  });
});

// Owner, 13 Dec: a big table's toolbar carries the Columns menu, beside the search or alone when the search is off.
describe("TableSearchField with a Columns menu", () => {
  const labels = ["Brand", ...Array.from({ length: 11 }, (_, i) => `M${i + 1}`)];
  const columns = { labels, hidden: ["M2", "M3"], setHidden: () => {}, reset: () => {}, isDefault: false, locked: new Set([0]) };
  it("shows the Columns button and how many columns show", () => {
    const html = renderToStaticMarkup(<TableSearchField label="Search" query="" onQueryChange={() => {}} shown={0} total={0} columns={columns} />);
    expect(html).toContain('data-slot="table-columns"');
    expect(html).toContain("Columns");
    expect(html).toContain("10 of 12");
    expect(html).toContain('type="search"');
  });
  it("keeps the Columns button when the search is off", () => {
    const html = renderToStaticMarkup(<TableSearchField search={false} label="Search" query="" onQueryChange={() => {}} shown={0} total={0} columns={columns} />);
    expect(html).toContain('data-slot="table-columns"');
    expect(html).not.toContain('type="search"');
  });
});

// A table known big from its children has its toolbar (and a stand-in Columns button) in the server HTML, so the table
// does not jump down when the menu mounts. A small table has none.
describe("Table: the Columns toolbar in the first HTML", () => {
  const render = (n: number) => renderToStaticMarkup(
    <Table search={false}>
      <TableHeader><TableRow>{Array.from({ length: n }, (_, i) => <TableHead key={i}>{`H${i}`}</TableHead>)}</TableRow></TableHeader>
      <TableBody><TableRow>{Array.from({ length: n }, (_, i) => <TableCell key={i}>{i}</TableCell>)}</TableRow></TableBody>
    </Table>,
  );
  it("is there for a big table", () => {
    expect(render(9)).toContain('data-slot="table-columns-placeholder"');
  });
  it("is not there for a small table", () => {
    expect(render(8)).not.toContain("table-columns");
  });
  it("is off with columns={false}", () => {
    const html = renderToStaticMarkup(
      <Table search={false} columns={false}>
        <TableHeader><TableRow>{Array.from({ length: 12 }, (_, i) => <TableHead key={i}>{`H${i}`}</TableHead>)}</TableRow></TableHeader>
      </Table>,
    );
    expect(html).not.toContain("table-columns");
  });
});

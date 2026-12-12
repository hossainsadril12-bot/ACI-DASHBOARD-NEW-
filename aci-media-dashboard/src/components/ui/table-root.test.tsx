import { describe, expect, it } from "vitest";
import fs from "node:fs";
import path from "node:path";
import { createRef, type ComponentProps } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "./table";
import { withoutPhoneMore } from "@/lib/test-support/table-html";

type Container = NonNullable<ComponentProps<typeof Table>["container"]>;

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

  it("appends one hidden cell after the row's own cells, hidden at every size until the card CSS shows it", () => {
    expect(more).not.toBeNull();
    expect(html.match(/data-slot="phone-more"/g), "one per row, the header row too").toHaveLength(2);
    expect(more![1].match(/class="([^"]*)"/)![1].split(" ")).toEqual(["hidden"]);
    expect(html).toMatch(/<td[^>]*data-slot="table-cell"[^>]*>10<\/td><td[^>]*data-slot="phone-more"/);
  });
  it("holds a labelled, visually hidden checkbox and adds no text to the row (search and copy read the same text)", () => {
    expect(more![2]).toMatch(/<label[^>]*>\s*<input[^>]*type="checkbox"/);
    expect(more![2]).toMatch(/<input[^>]*aria-label="Show all fields"/);
    expect(more![2]).toMatch(/<input[^>]*class="[^"]*\bpeer\b[^"]*\bsr-only\b|<input[^>]*class="[^"]*\bsr-only\b[^"]*\bpeer\b/);
    expect(more![2].replace(/<[^>]*>/g, ""), "no text nodes").toBe("");
  });
  it("draws a 44 px full-width button that reads Show all, and Show less when checked", () => {
    const button = /<span([^>]*)>/.exec(more![2])![1];
    const classes = classList(button);
    expect(classes).toEqual(expect.arrayContaining(["h-11", "w-full", "before:content-['Show_all']", "peer-checked:before:content-['Show_less']", "border-border", "peer-focus-visible:ring-3"]));
    expect(button).toContain('aria-hidden="true"');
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
    expect(src).toMatch(/observe\(table, \{ childList: true, subtree: true \}\)/);
  });
  it("hides the hidden cell from the search's column count via columnCount", () => {
    expect(src).toContain("columnCount(");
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
  it("hides the more fields until Show all is checked, and shows the Show all cell only on rows with more", () => {
    expect(block).toMatch(/:not\(:has\(> \[data-slot="phone-more"\] input:checked\)\) > \[data-phone-role="more"\][^{]*\{[^}]*display: none/);
    expect(block).toMatch(/tr\[data-phone-more\] > td\[data-slot="phone-more"\][^{]*\{[^}]*display: block/);
  });
  it("switches off sticky cells, fixed widths, nowrap and the gliding highlight inside cards", () => {
    expect(block).toMatch(/position: static/);
    expect(block).toMatch(/min-width: 0/);
    expect(block).toMatch(/white-space: normal/);
    expect(block).toMatch(/\[data-slot="table-row-hover"\][^{]*\{[^}]*display: none/);
  });
  it("uses tokens, never raw hex", () => {
    expect(block).not.toMatch(/#[0-9a-f]{3,6}\b/i);
    expect(block).toContain("var(--border)");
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

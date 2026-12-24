import { describe, expect, it } from "vitest";
import fs from "node:fs";
import path from "node:path";

// Phone edit tables: the card CSS spans a field holding an input across the card, and fills it with the input, only in a
// table marked data-phone-edit (globals.css; unmarked, the 5.3 sheet's 65,000 cells never run the :has test). So every
// shared Table whose cells hold an Input must carry the mark, or its inputs sit half width on a phone card.
// A source scan, per Table: its JSX (to its </Table>) plus the bodies of the components it draws that the same file
// defines (a row component such as SourceLine). An Input inside a table cell (TableCell or td) there means the Table is
// an edit table. A row component from another file is not seen; none does that today.

const ROOT = path.join(process.cwd(), "src");
const files = (dir: string): string[] =>
  fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) return files(p);
    return /\.tsx$/.test(e.name) && !/\.test\.tsx$/.test(e.name) ? [p] : [];
  });

const inputInCell = (jsx: string) => [...jsx.matchAll(/<(TableCell|td)\b[\s\S]*?<\/\1>/g)].some((m) => /<Input\b/.test(m[0]));
/** A function component's body in the file: from its declaration to the next top-level function, or the end. */
const bodyOf = (src: string, name: string) => {
  const at = src.search(new RegExp(`\\bfunction ${name}\\(`));
  if (at < 0) return "";
  const rest = src.slice(at + 1);
  const end = rest.search(/\n(export )?function /);
  return end < 0 ? rest : rest.slice(0, end);
};

/** Every shared Table whose cells hold an Input: its file and opening tag. */
const editTables = files(ROOT).flatMap((f) => {
  const src = fs.readFileSync(f, "utf8");
  const file = path.relative(ROOT, f).replace(/\\/g, "/");
  return [...src.matchAll(/<Table\b[^>]*>/g)].flatMap((m) => {
    const close = src.indexOf("</Table>", m.index);
    const jsx = src.slice(m.index, close < 0 ? undefined : close);
    const drawn = [...new Set([...jsx.matchAll(/<([A-Z]\w*)/g)].map((c) => c[1]))].map((name) => bodyOf(src, name));
    return [jsx, ...drawn].some(inputInCell) ? [{ file, tag: m[0] }] : [];
  });
});

describe("phone edit tables", () => {
  it("finds the edit tables (positive control: the FY and channel editors)", () => {
    const found = editTables.map((t) => t.file);
    expect(found).toEqual(expect.arrayContaining([
      "app/(modules)/data-entry/fy-editor.tsx",
      "app/(modules)/data-entry/channel-editor.tsx",
    ]));
  });
  it("every Table whose cells hold an Input carries data-phone-edit", () => {
    const unmarked = editTables.filter((t) => !/\sdata-phone-edit\b/.test(t.tag)).map((t) => `${t.file}: ${t.tag}`);
    expect(unmarked).toEqual([]);
  });
  it("a Table with no Input in its cells is not counted, though its file has an Input beside it (bills list, Plan budgets)", () => {
    for (const file of ["app/(modules)/data-entry/billboard-editor.tsx", "app/(modules)/plan/budget-panel.tsx"]) {
      const src = fs.readFileSync(path.join(ROOT, file), "utf8");
      expect(src, file).toMatch(/<Table\b/);
      expect(src, file).toMatch(/<Input\b/);
      expect(editTables.map((t) => t.file)).not.toContain(file);
    }
  });
});

// Small readers of static markup for the billing render tests.

export const text = (html: string) => html.replace(/<[^>]+>/g, "").replace(/&#x27;/g, "'").replace(/&quot;/g, '"').replace(/&amp;/g, "&").replace(/&lt;/g, "<").replace(/&gt;/g, ">");

/** The element carrying `data-testid="id"` (from `from` on), with everything inside it. */
export function byTestId(html: string, id: string, from = 0): string | null {
  const re0 = new RegExp(`<(\\w+)[^>]*data-testid="${id}"[^>]*>`, "g");
  re0.lastIndex = from;
  const m = re0.exec(html);
  if (!m) return null;
  const start = m.index;
  const re = new RegExp(`<(/?)${m[1]}\\b[^>]*>`, "g");
  re.lastIndex = start;
  let depth = 0;
  for (let x = re.exec(html); x; x = re.exec(html)) {
    depth += x[1] ? -1 : 1;
    if (!depth) return html.slice(start, x.index + x[0].length);
  }
  return html.slice(start);
}

export function allByTestId(html: string, id: string): string[] {
  const out: string[] = [];
  const re = new RegExp(`data-testid="${id}"`, "g");
  for (let m = re.exec(html); m; m = re.exec(html)) out.push(byTestId(html, id, html.lastIndexOf("<", m.index))!);
  return out;
}

// `(?=[\s>])` so <thead> is not taken for a <th>.
export const cells = (row: string) => [...row.matchAll(/<t[dh](?=[\s>])[^>]*>([\s\S]*?)<\/t[dh]>/g)].map((m) => text(m[1]));
export const cellTags = (row: string) => [...row.matchAll(/<t[dh](?=[\s>])[^>]*>/g)].map((m) => m[0]);
export const headings = (table: string) => [...table.matchAll(/<th(?=[\s>])[^>]*>([\s\S]*?)<\/th>/g)].map((m) => text(m[1]));
export const rows = (table: string, id: string) => allByTestId(table, id).map(cells);

// For tests that read a table's server markup cell by cell: every `TableRow` ends with the phone Show all cell
// (table-parts.tsx), hidden at 640 px and up and never a column. Dropping it leaves the markup of the desktop table.

/** The markup with every phone Show all cell removed. It holds no nested cell, so the first `</td>` closes it. */
export function withoutPhoneMore(html: string): string {
  return html.replace(/<td[^>]*data-slot="phone-more"[^>]*>[\s\S]*?<\/td>/g, "");
}

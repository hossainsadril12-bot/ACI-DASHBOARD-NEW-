"use client";

import type { ComponentProps, MouseEvent } from "react";
import { useRouter } from "next/navigation";
import { TableRow } from "@/components/ui/table";

// A table row that opens its page on a click anywhere in it. The row's own link (the name) stays the path without
// script and for a keyboard or screen reader; this only adds the mouse and touch convenience.

type Click = Pick<MouseEvent, "button" | "metaKey" | "ctrlKey" | "shiftKey" | "altKey" | "defaultPrevented"> & { target: EventTarget | null };

/** Things in a row that handle their own click. The phone card's Show all cell (`PhoneMoreCell`) opens the card's
 *  fields, never the page, wherever in the cell the tap lands. */
const OWN_CLICK = "a, button, input, select, textarea, label, summary, [role='button'], [contenteditable='true'], [data-slot='phone-more']";

/** Whether a click on the row opens its page: a plain primary click, not on a link or form control (those do their own
 *  thing, and a modified click on the name link opens a tab), and not the end of a text selection. */
export function opensRow(e: Click, selection: string): boolean {
  if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return false;
  if (selection) return false;
  const t = e.target as Element | null;
  return !(typeof t?.closest === "function" && t.closest(OWN_CLICK));
}

export function ClickableRow({ href, ...props }: ComponentProps<"tr"> & { href: string }) {
  const router = useRouter();
  const onClick = (e: MouseEvent<HTMLTableRowElement>) => {
    if (opensRow(e, window.getSelection()?.toString() ?? "")) router.push(href);
  };
  return <TableRow {...props} onClick={onClick} />;
}

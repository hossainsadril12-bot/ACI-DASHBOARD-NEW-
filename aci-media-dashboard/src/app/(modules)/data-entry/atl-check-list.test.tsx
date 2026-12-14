import { isValidElement, type ReactElement, type ReactNode } from "react";
import { describe, expect, it, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import type { AtlLine } from "./atl-batch";
import { AtlCheckList } from "./atl-check-list";

const text = (html: string) => html.replace(/<[^>]+>/g, " ").replace(/&#x27;/g, "'").replace(/\s+/g, " ").trim();
const line = (over: Partial<AtlLine>): AtlLine => ({ index: 0, category: "Savlon Soap", status: "ready", rows: 212, month: "Oct'26", newNames: 0, reason: null, note: null, ...over });
const LINES: AtlLine[] = [
  line({ index: 0 }),
  line({ index: 1, category: "Diaper", status: "needs", rows: 90, month: "Oct'26", newNames: 2 }),
  line({ index: 2, category: "Rice", status: "blocked", rows: 0, month: null, reason: "The Dash Board sheet is missing in this file." }),
  line({ index: 3, category: "Septex", rows: 1, month: "Sep'26", note: "Same file as the one in use." }),
];
const live = (c: string) => (c === "Rice" ? "Sep'26" : null);
type Props = Parameters<typeof AtlCheckList>[0];
const props = (over: Partial<Props> = {}): Props => ({ lines: LINES, liveMonth: live, busy: false, onSort: vi.fn(), onRemove: vi.fn(), onPublish: vi.fn(), ...over });
const render = (over: Partial<Props> = {}) => renderToStaticMarkup(<AtlCheckList {...props(over)} />);

/** The text of a React node, without rendering it. */
const label = (n: ReactNode): string =>
  typeof n === "string" || typeof n === "number" ? String(n) : Array.isArray(n) ? n.map(label).join("") : isValidElement(n) ? label((n.props as { children?: ReactNode }).children) : "";
/** Every Button in the tree, expanding the list's own parts (not the shared ui components, which use hooks). */
function buttons(n: ReactNode): ReactElement<{ onClick?: () => void; disabled?: boolean; children?: ReactNode }>[] {
  if (Array.isArray(n)) return n.flatMap(buttons);
  if (!isValidElement(n)) return [];
  const el = n as ReactElement<{ children?: ReactNode }>;
  if (el.type === Button) return [el as ReturnType<typeof buttons>[number]];
  if (typeof el.type === "function" && el.type !== Badge) return buttons((el.type as (p: unknown) => ReactNode)(el.props));
  return buttons(el.props.children);
}
const button = (p: Props, name: string) => {
  const found = buttons(AtlCheckList(p)).filter((b) => label(b.props.children) === name);
  expect(found, name).toHaveLength(1);
  return found[0];
};

// The "Check N files" list on the ATL card: one row per file, summary pills, a foot note, Sort and Publish.
describe("AtlCheckList", () => {
  it("shows a pill per non-zero count and one row per file with its category, pill, rows and month", () => {
    const html = render();
    const t = text(html);
    expect(t).toContain("2 ready 1 needs you 1 can't publish");
    expect(t).toContain("Savlon Soap Ready 212 rows · Oct'26");
    expect(t).toContain("Diaper Needs you 90 rows · Oct'26 2 new brands to check Sort it");
    expect(t).toContain("Rice Can't publish 0 rows The Dash Board sheet is missing in this file. Remove");
    expect(t).toContain("Septex Ready 1 row · Sep'26 Same file as the one in use.");
    expect(html.match(/data-testid="atl-line"/g)).toHaveLength(4);
    expect(html).not.toMatch(/[—–]/);
  });

  it("leaves out zero counts from the pills", () => {
    const t = text(render({ lines: [line({ index: 0 }), line({ index: 1, category: "Oil" })] }));
    expect(t.startsWith("2 ready")).toBe(true);
    expect(t).not.toMatch(/need you|needs you|can't publish/);
  });

  it("the reason of a blocked row is red and a ready row's note is muted", () => {
    const html = render();
    expect(html).toMatch(/text-danger-foreground[^>]*>The Dash Board sheet is missing in this file\.</);
    expect(html).toMatch(/text-muted-foreground[^>]*>Same file as the one in use\.</);
  });

  it("Sort it and Sort the N left call onSort; Remove calls onRemove with the file's index", () => {
    const p = props();
    button(p, "Sort it").props.onClick?.();
    button(p, "Sort the 1 left").props.onClick?.();
    expect(p.onSort).toHaveBeenCalledTimes(2);
    button(p, "Remove").props.onClick?.();
    expect(p.onRemove).toHaveBeenCalledWith(2);
  });

  it("Publish N ready publishes; it is disabled at 0 ready and while busy", () => {
    const p = props();
    const publish = button(p, "Publish 2 ready");
    expect(publish.props.disabled).toBe(false);
    publish.props.onClick?.();
    expect(p.onPublish).toHaveBeenCalledTimes(1);
    expect(button(props({ busy: true }), "Publish 2 ready").props.disabled).toBe(true);
    const none = props({ lines: [line({ index: 0, category: "Rice", status: "blocked", reason: "Bad." })] });
    expect(button(none, "Publish 0 ready").props.disabled).toBe(true);
  });

  it("no Sort the N left when nothing needs you", () => {
    const p = props({ lines: [line({ index: 0 }), line({ index: 1, category: "Rice", status: "blocked", reason: "Bad." })] });
    expect(buttons(AtlCheckList(p)).map((b) => label(b.props.children))).toEqual(["Remove", "Publish 1 ready"]);
  });

  it("shows the foot note", () => {
    expect(text(render())).toContain("Ready files can go live now. The rest keep last month's data until sorted.");
    expect(text(render({ lines: [line({ index: 0 }), line({ index: 1, category: "Rice", status: "blocked", reason: "Bad." })] })))
      .toContain("Rice will be left out. Its Sep'26 data stays live.");
  });
});

describe("AtlCheckList publishing and checking states", () => {
  it("while publishing the button reads Publishing… and stays disabled", () => {
    const p = props({ busy: true, publishing: true });
    const b = button(p, "Publishing…");
    expect(b.props.disabled).toBe(true);
    expect(text(render({ busy: true, publishing: true }))).not.toContain("Publish 2 ready");
  });

  it("aria-busy sits on the list while checking, not on a wrapper", () => {
    expect(render({ checking: true })).toMatch(/<ul[^>]*aria-busy="true"/);
    expect(render()).not.toContain('aria-busy="true"');
  });
});

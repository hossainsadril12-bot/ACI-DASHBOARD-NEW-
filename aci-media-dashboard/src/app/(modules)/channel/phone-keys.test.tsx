import { describe, expect, it, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import type { ChannelSheet } from "@/lib/ingest/readers/channel";
import { channelView } from "@/lib/pages/channel";
import { phoneKeysAt, phoneTitleAt } from "@/lib/test-support/phone-keys";
import { ChannelTable } from "./channel-table";

vi.mock("@/components/ui/table", async (orig) => (await import("@/lib/test-support/phone-keys")).phoneKeysModule(await orig()));

// Phone cards (under 640 px): 4.1 to 4.3 show the row's name as the card title (column 1; column 0 is SL), and the
// Total plus the last 3 reported months, by column index (2 to 13 are the months, 14 Total). The months come from the
// page's own "not reported yet" rule (the last month with any spend), never a fixed month.

const z = (...v: number[]) => [...v, ...Array(12 - v.length).fill(0)];
const render = (rows: ChannelSheet["rows"]) =>
  renderToStaticMarkup(<ChannelTable view={channelView({ sheet: { rows, notes: [] }, fyStart: 2026, rows: "all" })} noun="Channel" />);

describe("4.1 to 4.3 phone keys", () => {
  it("Jul to Oct reported: Total, Aug, Sep and Oct; the name is the card title", () => {
    const html = render([{ sl: 1, n: "Asian TV", m: z(1, 2, 0, 3) }, { sl: 2, n: "Late", m: z(0, 0, 0, 5) }]);
    expect(phoneKeysAt(html, "ch-table")).toBe("14,3,4,5");
    expect(phoneTitleAt(html, "ch-table")).toBe("1");
  });
  it("only Jul reported: Total and Jul", () => {
    expect(phoneKeysAt(render([{ sl: 1, n: "Asian TV", m: z(7) }]), "ch-table")).toBe("14,2");
  });
});

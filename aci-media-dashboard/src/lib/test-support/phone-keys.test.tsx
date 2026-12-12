import { describe, expect, it } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import * as real from "@/components/ui/table";
import { phoneKeysAt, phoneKeysIn, phoneKeysModule, phoneTitleAt } from "./phone-keys";

const { Table, TableBody, TableCell, TableRow } = phoneKeysModule(real);
const body = <TableBody><TableRow><TableCell>Lux</TableCell></TableRow></TableBody>;

describe("phone keys test helper", () => {
  it("writes each Table's keys on its table: a list, all, or default when none", () => {
    const html = renderToStaticMarkup(<>
      <Table phone={{ keys: [2, 4] }}>{body}</Table>
      <Table phone={{ keys: "all" }}>{body}</Table>
      <Table>{body}</Table>
    </>);
    expect(phoneKeysIn(html)).toEqual(["2,4", "all", "default"]);
    expect(html).not.toMatch(/\sphone=/);
  });
  it("finds the keys of the table with a test id, or of the table inside the box carrying it", () => {
    const html = renderToStaticMarkup(<>
      <Table data-testid="t1" phone={{ keys: [1] }}>{body}</Table>
      <Table container={{ "data-testid": "box" }} phone={{ keys: [3] }}>{body}</Table>
    </>);
    expect(phoneKeysAt(html, "t1")).toBe("1");
    expect(phoneKeysAt(html, "box")).toBe("3");
    expect(phoneKeysAt(html, "missing")).toBeNull();
  });
  it("gives null for a plain table, never the keys of a later one", () => {
    const html = renderToStaticMarkup(<>
      <table data-testid="plain"><tbody><tr><td>x</td></tr></tbody></table>
      <Table phone={{ keys: [1] }}>{body}</Table>
    </>);
    expect(phoneKeysAt(html, "plain")).toBeNull();
  });
  it("finds the title column a table picked, or null when it keeps the default", () => {
    const html = renderToStaticMarkup(<>
      <Table data-testid="t1" phone={{ keys: [2], title: 1 }}>{body}</Table>
      <Table container={{ "data-testid": "box" }} phone={{ keys: [3] }}>{body}</Table>
    </>);
    expect(phoneTitleAt(html, "t1")).toBe("1");
    expect(phoneTitleAt(html, "box")).toBeNull();
    expect(phoneTitleAt(html, "missing")).toBeNull();
    expect(phoneKeysAt(html, "t1"), "the keys are still found").toBe("2");
  });
});

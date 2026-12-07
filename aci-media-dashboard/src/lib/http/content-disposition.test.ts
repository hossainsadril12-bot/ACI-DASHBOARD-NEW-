import { describe, expect, it } from "vitest";
import { contentDisposition } from "./content-disposition";

describe("contentDisposition", () => {
  it("keeps a plain name", () => {
    expect(contentDisposition("Report.xlsx")).toBe(`attachment; filename="Report.xlsx"; filename*=UTF-8''Report.xlsx`);
  });
  it("keeps a Bangla name in filename* and uses _ in the ASCII filename", () => {
    const cd = contentDisposition("বাংলা.xlsx");
    expect(cd).toMatch(/filename="_+\.xlsx"/);
    expect(cd).toContain("filename*=UTF-8''" + encodeURIComponent("বাংলা.xlsx"));
  });
  it("replaces quotes and backslashes", () => {
    expect(contentDisposition('a"b\\c.xlsx')).toContain('filename="a_b_c.xlsx"');
  });
});

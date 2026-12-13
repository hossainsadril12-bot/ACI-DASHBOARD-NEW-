import { describe, expect, it } from "vitest";
import { businessFilterView } from "./business-filter";

const biz = (n: number, hiddenAt: number[] = []) =>
  Array.from({ length: n }, (_, i) => ({ slug: `b${i}`, name: `Business ${i}`, hidden: hiddenAt.includes(i) }));

describe("businessFilterView", () => {
  it("is none when there are no visible businesses", () => {
    expect(businessFilterView([], undefined).mode).toBe("none");
    expect(businessFilterView(biz(2, [0, 1]), undefined).mode).toBe("none");
  });
  it("uses buttons up to 4 and a dropdown from 5", () => {
    expect(businessFilterView(biz(4), undefined).mode).toBe("buttons");
    expect(businessFilterView(biz(5), undefined).mode).toBe("dropdown");
    expect(businessFilterView(biz(5, [4]), undefined).mode).toBe("buttons"); // counts visible only
  });
  it("leaves hidden businesses out, keeping list order", () => {
    expect(businessFilterView(biz(3, [1]), undefined).options.map((o) => o.slug)).toEqual(["b0", "b2"]);
  });
  it("keeps a saved choice that is still visible, else falls back to All", () => {
    expect(businessFilterView(biz(3), "b2").value).toBe("b2");
    expect(businessFilterView(biz(3, [2]), "b2").value).toBe("");
    expect(businessFilterView(biz(3), "gone").value).toBe("");
    expect(businessFilterView(biz(3), undefined).value).toBe("");
  });
  it("keeps a saved slug whose business was renamed, and shows the new name", () => {
    const renamed = biz(3).map((b) => (b.slug === "b1" ? { ...b, name: "Renamed Co" } : b));
    const view = businessFilterView(renamed, "b1");
    expect(view.value).toBe("b1");
    expect(view.options.find((o) => o.slug === "b1")?.name).toBe("Renamed Co");
  });
});

// Per-person access: a person limited to some businesses only ever sees theirs in the filter.
describe("businessFilterView for a person limited to some businesses", () => {
  it("lists only their businesses, in catalog order, still without hidden ones", () => {
    expect(businessFilterView(biz(5), undefined, ["b3", "b1"]).options.map((o) => o.slug)).toEqual(["b1", "b3"]);
    expect(businessFilterView(biz(5, [3]), undefined, ["b3", "b1", "b4"]).options.map((o) => o.slug)).toEqual(["b1", "b4"]);
  });
  it("drops a saved choice that is not theirs (All of theirs)", () => {
    expect(businessFilterView(biz(5), "b0", ["b1", "b2"]).value).toBe("");
    expect(businessFilterView(biz(5), "b2", ["b1", "b2"]).value).toBe("b2");
  });
  it("hides the filter with one business and picks it", () => {
    expect(businessFilterView(biz(5), undefined, ["b2"])).toEqual({ mode: "none", options: [{ slug: "b2", name: "Business 2" }], value: "b2" });
    expect(businessFilterView(biz(5), "b0", ["b2"]).value).toBe("b2");
  });
  it("is unchanged with null (all businesses)", () => {
    expect(businessFilterView(biz(5), "b0", null)).toEqual(businessFilterView(biz(5), "b0"));
  });
});

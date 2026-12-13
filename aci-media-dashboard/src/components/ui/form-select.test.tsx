import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, describe, expect, it, vi } from "vitest";
import { FormSelect, submitOwningForm } from "./form-select";

const OPTIONS = [
  { value: "a", label: "Alpha" },
  { value: "b", label: "Bravo" },
];
const triggerClasses = (html: string) => (/<button[^>]*class="([^"]*)"/.exec(html)?.[1] ?? "").split(/\s+/);

describe("FormSelect markup", () => {
  it("has the design-system field classes and no gray-300", () => {
    const cls = triggerClasses(renderToStaticMarkup(<FormSelect options={OPTIONS} />));
    for (const c of ["h-10", "rounded-lg", "border-input", "bg-card", "focus-visible:border-ring", "focus-visible:ring-3", "focus-visible:ring-ring/20"]) expect(cls).toContain(c);
    expect(cls).not.toContain("border-gray-300");
    expect(cls).not.toContain("h-8");
  });
  it("size sm is h-8", () => {
    const cls = triggerClasses(renderToStaticMarkup(<FormSelect options={OPTIONS} size="sm" />));
    expect(cls).toContain("h-8");
    expect(cls).not.toContain("h-10");
  });
  it("is a 44 px touch target on a phone in both sizes", () => {
    for (const size of ["default", "sm"] as const) {
      const cls = triggerClasses(renderToStaticMarkup(<FormSelect options={OPTIONS} size={size} />));
      expect(cls, size).toContain("max-sm:min-h-11");
    }
  });
  it("submits name and value through the hidden input", () => {
    const html = renderToStaticMarkup(<FormSelect name="cat" defaultValue="b" options={OPTIONS} />);
    expect(html).toMatch(/<input[^>]*name="cat"[^>]*value="b"|<input[^>]*value="b"[^>]*name="cat"/);
  });
  it("shows the label of the chosen option, not its value", () => {
    const html = renderToStaticMarkup(<FormSelect name="cat" defaultValue="b" options={OPTIONS} />);
    expect(html).toContain("Bravo");
    expect(html).not.toMatch(/data-slot="select-value"[^>]*>b</);
  });
  it("resolves a label from a grouped list", () => {
    const html = renderToStaticMarkup(<FormSelect defaultValue="y" groups={[{ label: "G1", options: [{ value: "x", label: "Ex" }] }, { label: "G2", options: [{ value: "y", label: "Why" }] }]} />);
    expect(html).toContain("Why");
  });
  it("shows the placeholder when nothing is chosen", () => {
    expect(renderToStaticMarkup(<FormSelect options={OPTIONS} placeholder="Pick one" />)).toContain("Pick one");
  });
  it("an empty-value option that is in the list reads as a real choice, not a placeholder", () => {
    const opts = [{ value: "", label: "All brands" }, ...OPTIONS];
    const html = renderToStaticMarkup(<FormSelect name="brand" defaultValue="" options={opts} placeholder="Pick" />);
    const btn = /<button[^>]*>/.exec(html)![0];
    // Base UI marks "" as no value (data-placeholder); the real option must still read in the normal colour.
    expect(btn).toMatch(/data-placeholder/);
    expect(triggerClasses(html)).toContain("data-placeholder:text-foreground");
    expect(triggerClasses(html)).not.toContain("data-placeholder:text-muted-foreground");
    expect(html).toContain("All brands");
    expect(html).toMatch(/<input[^>]*name="brand"[^>]*value=""|<input[^>]*value=""[^>]*name="brand"/);
  });
  it("a value with no matching option stays a placeholder", () => {
    const html = renderToStaticMarkup(<FormSelect defaultValue="" options={OPTIONS} placeholder="Pick" />);
    expect(/<button[^>]*>/.exec(html)![0]).toMatch(/data-placeholder/);
    expect(triggerClasses(html)).toContain("data-placeholder:text-muted-foreground");
    expect(triggerClasses(html)).not.toContain("data-placeholder:text-foreground");
  });
  it("passes id and aria-label to the trigger", () => {
    const html = renderToStaticMarkup(<FormSelect id="f1" aria-label="Pick" options={OPTIONS} />);
    expect(/<button[^>]*\bid="f1"/.test(html)).toBe(true);
    expect(/<button[^>]*aria-label="Pick"/.test(html)).toBe(true);
  });
});

describe("submitOwningForm", () => {
  afterEach(() => vi.useRealTimers());
  const flush = () => vi.runAllTimers();

  it("calls requestSubmit once on the form around the trigger, after the value has been committed", () => {
    vi.useFakeTimers();
    const requestSubmit = vi.fn();
    const trigger = { closest: (sel: string) => (sel === "form" ? { requestSubmit } : null) } as unknown as HTMLElement;
    submitOwningForm(trigger, undefined);
    expect(requestSubmit).not.toHaveBeenCalled();
    flush();
    expect(requestSubmit).toHaveBeenCalledTimes(1);
  });
  it("finds the form by its id when the select sits outside it", () => {
    vi.useFakeTimers();
    const requestSubmit = vi.fn();
    const getElementById = vi.fn(() => ({ requestSubmit }));
    vi.stubGlobal("document", { getElementById });
    try {
      submitOwningForm({ closest: () => null } as unknown as HTMLElement, "f-9");
      flush();
    } finally {
      vi.unstubAllGlobals();
    }
    expect(getElementById).toHaveBeenCalledWith("f-9");
    expect(requestSubmit).toHaveBeenCalledTimes(1);
  });
  it("does nothing without a form", () => {
    vi.useFakeTimers();
    expect(() => {
      submitOwningForm({ closest: () => null } as unknown as HTMLElement, undefined);
      flush();
    }).not.toThrow();
  });
});

import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { Tabs, TabsList, TabsTrigger } from "./tabs";

const list = (variant?: "default" | "line") =>
  renderToStaticMarkup(
    <Tabs defaultValue="a">
      <TabsList variant={variant}>
        <TabsTrigger value="a">A</TabsTrigger>
        <TabsTrigger value="b">B</TabsTrigger>
      </TabsList>
    </Tabs>,
  );
const triggers = (html: string) => [...html.matchAll(/<button[^>]*>[\s\S]*?<\/button>/g)].map((m) => m[0]);
const markerClasses = (html: string) => (/<span[^>]*data-slot="tabs-marker"[^>]*class="([^"]*)"|<span[^>]*class="([^"]*)"[^>]*data-slot="tabs-marker"/.exec(html) ?? []).slice(1).find(Boolean)?.split(" ") ?? [];

describe("tabs sliding marker", () => {
  it("draws one marker, inside the active tab only", () => {
    const [a, b] = triggers(list());
    expect(a).toContain('data-slot="tabs-marker"');
    expect(b).not.toContain('data-slot="tabs-marker"');
    expect(list().match(/data-slot="tabs-marker"/g)).toHaveLength(1);
  });
  it("moves the card fill and shadow off the tab onto the marker", () => {
    const html = list();
    expect(html).not.toContain("data-active:bg-card");
    expect(html).not.toContain("data-active:shadow-xs");
    expect(markerClasses(html)).toEqual(expect.arrayContaining(["absolute", "-inset-px", "-z-10", "rounded-md", "bg-card", "shadow-xs", "pointer-events-none"]));
  });
  it("keeps the active text colour on the tab, which isolates the marker under its label", () => {
    const [a] = triggers(list());
    const cls = /class="([^"]*)"/.exec(a)![1].split(" ");
    expect(cls).toEqual(expect.arrayContaining(["relative", "isolate", "data-active:text-foreground"]));
  });
  it("slides a 2 px green underline in the line variant", () => {
    const html = list("line");
    expect(html).not.toContain("data-active:shadow-[inset_0_-2px_0_var(--color-primary)]");
    expect(markerClasses(html)).toEqual(expect.arrayContaining(["absolute", "inset-x-0", "bottom-0", "h-0.5", "-z-10", "bg-primary"]));
    expect(markerClasses(html)).not.toContain("bg-card");
  });
});

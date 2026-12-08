import { describe, expect, it } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { Tabs, TabsList, TabsTrigger } from "./tabs";
import { Card } from "./card";
import { Table, TableBody, TableHead, TableHeader, TableRow } from "./table";

describe("tabs", () => {
  it("underlines the active line-variant tab in green", () => {
    const html = renderToStaticMarkup(
      <Tabs defaultValue="a"><TabsList variant="line"><TabsTrigger value="a">A</TabsTrigger></TabsList></Tabs>,
    );
    expect(html).toContain("data-active:shadow-[inset_0_-2px_0_var(--color-primary)]");
  });
  it("puts the default list on an accent track", () => {
    const html = renderToStaticMarkup(<Tabs defaultValue="a"><TabsList><TabsTrigger value="a">A</TabsTrigger></TabsList></Tabs>);
    expect(html).toMatch(/class="[^"]*\bbg-accent\b/);
  });
});

describe("card", () => {
  it("has the Delta Navy border and soft shadow", () => {
    const html = renderToStaticMarkup(<Card>x</Card>);
    for (const c of ["rounded-lg", "border", "border-border", "shadow-[0_1px_2px_rgb(14_42_71/0.05)]"]) expect(html.match(/class="([^"]*)"/)![1].split(" ")).toContain(c);
  });
});

describe("table", () => {
  it("styles the head and row", () => {
    const html = renderToStaticMarkup(
      <Table><TableHeader><TableRow><TableHead>H</TableHead></TableRow></TableHeader><TableBody /></Table>,
    );
    const th = html.match(/<th [^>]*class="([^"]*)"/)![1].split(" ");
    expect(th).toEqual(expect.arrayContaining(["bg-muted", "text-xs", "font-semibold", "text-muted-foreground"]));
    expect(html.match(/<tr [^>]*class="([^"]*)"/)![1].split(" ")).toContain("hover:bg-muted/60");
  });
});

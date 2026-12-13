import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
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
  it("keeps the active text colour on the tab", () => {
    const [a] = triggers(list());
    const cls = /class="([^"]*)"/.exec(a)![1].split(" ");
    expect(cls).toEqual(expect.arrayContaining(["relative", "data-active:text-foreground"]));
  });
  it("stacks every tab's fill under every label: one stacking context on the list, none per tab", () => {
    // A per-tab context lets a later tab's fill, sliding over an earlier tab, paint over its label.
    const html = list();
    const listClasses = /<div[^>]*data-slot="tabs-list"[^>]*class="([^"]*)"|<div[^>]*class="([^"]*)"[^>]*data-slot="tabs-list"/.exec(html)!.slice(1).find(Boolean)!.split(" ");
    expect(listClasses).toContain("isolate");
    for (const t of triggers(html)) expect(/class="([^"]*)"/.exec(t)![1].split(" ")).not.toContain("isolate");
  });
  it("gives each tab list its own marker group, so two lists on one page slide independently", () => {
    const html = renderToStaticMarkup(
      <>
        <Tabs defaultValue="a">
          <TabsList><TabsTrigger value="a">A</TabsTrigger></TabsList>
          <TabsList><TabsTrigger value="b">B</TabsTrigger></TabsList>
        </Tabs>
        <Tabs defaultValue="a">
          <TabsList><TabsTrigger value="a">A</TabsTrigger></TabsList>
        </Tabs>
      </>,
    );
    const ids = [...html.matchAll(/data-slot="tabs-marker"[^>]*data-layout-id="([^"]+)"|data-layout-id="([^"]+)"[^>]*data-slot="tabs-marker"/g)].map((m) => m[1] ?? m[2]);
    expect(ids).toHaveLength(2);
    expect(new Set(ids).size).toBe(ids.length);
  });
  it("slides a 2 px green underline in the line variant", () => {
    const html = list("line");
    expect(html).not.toContain("data-active:shadow-[inset_0_-2px_0_var(--color-primary)]");
    expect(markerClasses(html)).toEqual(expect.arrayContaining(["absolute", "inset-x-0", "bottom-0", "h-0.5", "-z-10", "bg-primary"]));
    expect(markerClasses(html)).not.toContain("bg-card");
  });
  it("keeps the sliding marker when a caller renders the tab as its own element", () => {
    const html = renderToStaticMarkup(
      <Tabs defaultValue="a">
        <TabsList>
          <TabsTrigger value="a" render={<a href="#a" />}>A</TabsTrigger>
          <TabsTrigger value="b" render={<a href="#b" />}>B</TabsTrigger>
        </TabsList>
      </Tabs>,
    );
    // The caller's element renders the tab, and the active one still holds the marker.
    expect(html).toMatch(/<a[^>]*href="#a"[^>]*>A<span[^>]*data-slot="tabs-marker"/);
    expect(html).not.toMatch(/<a[^>]*href="#b"[^>]*>B<span/);
    expect(html.match(/data-slot="tabs-marker"/g)).toHaveLength(1);
  });
  it("keeps the sliding marker when a caller renders the tab with a function", () => {
    const html = renderToStaticMarkup(
      <Tabs defaultValue="a">
        <TabsList>
          <TabsTrigger value="a" render={(props) => <a {...props} href="#a" data-own="" />}>A</TabsTrigger>
        </TabsList>
      </Tabs>,
    );
    expect(html).toMatch(/<a[^>]*href="#a"[^>]*data-own=""[^>]*>A<span[^>]*data-slot="tabs-marker"[^>]*><\/span><\/a>/);
  });
  // base-ui composes its tab ref only on the client (not in server markup), so stand in for its Tab: it hands the render
  // callback a ref of its own, as it does in the browser.
  const withStubbedTab = async (run: (Trigger: typeof TabsTrigger, baseRef: (n: unknown) => void) => void) => {
    const baseRef = vi.fn();
    vi.resetModules();
    vi.doMock("@base-ui/react/tabs", async (importOriginal) => {
      const actual = await importOriginal<typeof import("@base-ui/react/tabs")>();
      const Tab = ({ render }: { render: (props: object, state: object) => React.ReactElement }) =>
        render({ ref: baseRef, children: "A" }, { active: true });
      return { ...actual, Tabs: { ...actual.Tabs, Tab } };
    });
    try {
      const { TabsTrigger: Trigger } = await import("./tabs");
      run(Trigger, baseRef);
    } finally {
      vi.doUnmock("@base-ui/react/tabs");
      vi.resetModules();
    }
  };
  it("gives a caller's ref on a render element the node, and keeps base-ui's ref", async () => {
    await withStubbedTab((Trigger, baseRef) => {
      const own = vi.fn();
      const seen: unknown[] = [];
      function Probe({ ref, children }: React.ComponentProps<"a">) {
        seen.push(ref);
        return <a>{children}</a>;
      }
      renderToStaticMarkup(<Trigger value="a" render={<Probe ref={own} />}>A</Trigger>);
      const node = {};
      const cleanup = (seen[0] as (n: unknown) => () => void)(node);
      expect(own).toHaveBeenCalledWith(node);
      expect(baseRef).toHaveBeenCalledWith(node);
      // React 19 runs the returned cleanup on detach: both refs let go of the node.
      cleanup();
      expect(own).toHaveBeenLastCalledWith(null);
      expect(baseRef).toHaveBeenLastCalledWith(null);
    });
  });
  it("sets an object ref the caller put on a render element", async () => {
    await withStubbedTab((Trigger, baseRef) => {
      const own = { current: null as unknown };
      const seen: unknown[] = [];
      function Probe({ ref, children }: React.ComponentProps<"a">) {
        seen.push(ref);
        return <a>{children}</a>;
      }
      renderToStaticMarkup(<Trigger value="a" render={<Probe ref={own as React.Ref<HTMLAnchorElement>} />}>A</Trigger>);
      const node = {};
      const cleanup = (seen[0] as (n: unknown) => () => void)(node);
      expect(own.current).toBe(node);
      expect(baseRef).toHaveBeenCalledWith(node);
      cleanup();
      expect(own.current).toBeNull();
    });
  });
  it("renders through a lazy-wrapped render element, as a Server Component caller's arrives, and keeps the marker", () => {
    const element = <a href="#a" data-own="" />;
    const lazy = { $$typeof: Symbol.for("react.lazy"), _payload: { status: "fulfilled", value: element }, _init: (p: { value: unknown }) => p.value };
    const html = renderToStaticMarkup(
      <Tabs defaultValue="a">
        <TabsList>
          <TabsTrigger value="a" render={lazy as unknown as React.ReactElement}>A</TabsTrigger>
        </TabsList>
      </Tabs>,
    );
    expect(html).toMatch(/<a[^>]*href="#a"[^>]*>A<span[^>]*data-slot="tabs-marker"/);
  });
  it("needs no shared fallback marker group: base-ui refuses a tab outside a tab list", () => {
    // So every trigger's marker group comes from its own TabsList (no constant id two groups could share).
    expect(() => renderToStaticMarkup(<Tabs defaultValue="a"><TabsTrigger value="a">A</TabsTrigger></Tabs>)).toThrow(/Tabs\.List/);
  });
});

describe("tabs on a phone", () => {
  const listClasses = (html: string) => /<div[^>]*data-slot="tabs-list"[^>]*class="([^"]*)"|<div[^>]*class="([^"]*)"[^>]*data-slot="tabs-list"/.exec(html)!.slice(1).find(Boolean)!.split(" ");
  it("each tab is at least 44 px tall below 640 px, in both variants", () => {
    for (const variant of ["default", "line"] as const) {
      for (const t of triggers(list(variant))) expect(/class="([^"]*)"/.exec(t)![1].split(" "), variant).toContain("max-sm:min-h-11");
    }
  });
  it("the track grows to hold a 44 px tab on a phone and stays 40 px from 640 px", () => {
    const cls = listClasses(list());
    expect(cls).toContain("group-data-horizontal/tabs:h-10");
    expect(cls).toContain("max-sm:group-data-horizontal/tabs:h-auto");
  });
});

import { act, useSyncExternalStore, type ReactNode } from "react";

// Unit-test helper: the test env has no DOM, and static markup renders once, so it cannot show what a component does
// when it renders again. This gives React's own client renderer just enough of a document to mount, update and run
// effects. It is not a browser: no events, no layout. Mock the parts that need more (inputs, menus, dialogs) and call
// the handlers they were given.

class FakeNode {
  parentNode: FakeNode | null = null;
  childNodes: FakeNode[] = [];
  attributes = new Map<string, string>();
  style: Record<string, unknown> = { setProperty(k: string, v: unknown) { this[k] = v; } };
  namespaceURI = "http://www.w3.org/1999/xhtml";
  private text = "";
  constructor(readonly nodeType: number, readonly nodeName: string, readonly ownerDocument: unknown) {}
  get tagName() { return this.nodeName; }
  get firstChild(): FakeNode | null { return this.childNodes[0] ?? null; }
  get lastChild(): FakeNode | null { return this.childNodes.at(-1) ?? null; }
  get nextSibling(): FakeNode | null { return this.parentNode?.childNodes[this.parentNode.childNodes.indexOf(this) + 1] ?? null; }
  get textContent(): string { return this.text + this.childNodes.map((c) => c.textContent).join(""); }
  set textContent(t: string) { this.childNodes = []; this.text = t; }
  get nodeValue() { return this.text; }
  set nodeValue(t: string) { this.text = t; }
  get data() { return this.text; }
  set data(t: string) { this.text = t; }
  appendChild(c: FakeNode) { return this.insertBefore(c, null); }
  insertBefore(c: FakeNode, before: FakeNode | null) {
    c.parentNode?.removeChild(c);
    this.childNodes.splice(before ? this.childNodes.indexOf(before) : this.childNodes.length, 0, c);
    c.parentNode = this;
    return c;
  }
  removeChild(c: FakeNode) {
    this.childNodes.splice(this.childNodes.indexOf(c), 1);
    c.parentNode = null;
    return c;
  }
  setAttribute(k: string, v: string) { this.attributes.set(k, v); }
  removeAttribute(k: string) { this.attributes.delete(k); }
  addEventListener() {}
  removeEventListener() {}
}

/** The address bar the components under test see. `useSearchParams` follows it as Next.js documents for the History API. */
let address = "";
const listeners = new Set<() => void>();
const setAddress = (to: string) => {
  const u = new URL(to, "http://localhost:3000");
  address = u.pathname + u.search;
  listeners.forEach((l) => l());
};
const subscribe = (l: () => void) => { listeners.add(l); return () => void listeners.delete(l); };

export const currentAddress = () => address;

/** For vi.mock("next/navigation"). */
export function useSearchParams(): URLSearchParams {
  const now = useSyncExternalStore(subscribe, () => address, () => address);
  return new URLSearchParams(now.split("?")[1]);
}

/** Mounts the element at an address. `go` is a navigation that keeps the page mounted, as a search-param push does. */
export async function liveRender(at: string, element: () => ReactNode) {
  const doc = new FakeNode(9, "#document", null) as FakeNode & Record<string, unknown>;
  doc.createElement = (t: string) => new FakeNode(1, t.toUpperCase(), doc);
  doc.createElementNS = (_: string, t: string) => new FakeNode(1, t, doc);
  doc.createTextNode = (t: string) => { const n = new FakeNode(3, "#text", doc); n.nodeValue = t; return n; };
  // An EventTarget, so a test can send the window's own events (pagehide).
  const win = Object.assign(new EventTarget(), {
    document: doc, HTMLIFrameElement: class {},
    location: { get href() { return `http://localhost:3000${address}`; } },
    history: { replaceState: (_: unknown, __: string, to: string | URL) => setAddress(String(to)) },
  });
  doc.defaultView = win;
  const before = (["window", "document"] as const).map((key) => [key, Object.getOwnPropertyDescriptor(globalThis, key)] as const);
  Object.assign(globalThis, { window: win, document: doc, IS_REACT_ACT_ENVIRONMENT: true });

  setAddress(at);
  const { createRoot } = await import("react-dom/client");
  const container = new FakeNode(1, "DIV", doc);
  const root = createRoot(container as unknown as Element);
  const draw = () => act(async () => root.render(element()));
  await draw();
  const find = (n: FakeNode, text: string): FakeNode | undefined =>
    n.nodeName === "BUTTON" && n.textContent === text ? n : n.childNodes.map((c) => find(c, text)).find(Boolean);
  /** The latest props of the plain <button> with this text (React keeps an element's props on its node). */
  const propsOf = (text: string) => {
    const button = find(container, text);
    const key = Object.keys(button ?? {}).find((k) => k.startsWith("__reactProps$"));
    if (!button || !key) throw new Error(`no button "${text}"`);
    return (button as unknown as Record<string, Record<string, unknown> & { onClick: () => void }>)[key];
  };
  return {
    text: () => container.textContent,
    button: propsOf,
    /** Calls the click handler of the plain <button> with this text. */
    click: (text: string) => act(async () => propsOf(text).onClick()),
    /** Renders again with what `element` gives now (new props, the same mount). */
    draw,
    go: (to: string) => act(async () => setAddress(to)),
    /** Takes the element away and puts back the window and document that were there before (or none). */
    unmount: async () => {
      await act(async () => root.unmount());
      for (const [key, old] of before) {
        if (old) Object.defineProperty(globalThis, key, old);
        else Reflect.deleteProperty(globalThis, key);
      }
    },
  };
}

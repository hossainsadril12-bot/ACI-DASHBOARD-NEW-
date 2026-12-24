import fs from "node:fs";
import path from "node:path";
import { act, Activity, createRef, StrictMode, useImperativeHandle, type ComponentProps, type ReactNode, type Ref } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, describe, expect, it, vi } from "vitest";
import { liveRender } from "@/lib/test-support/live-render";

// Markup is checked on the real Input. For presses and submits the Input is a stand-in that keeps its latest props and
// hands over a small input node inside a form (the test env has no DOM); the icons are words, so a test sees which one shows.

type InputProps = ComponentProps<"input">;
const h = vi.hoisted(() => ({ live: false, props: {} as Record<string, unknown>, node: null as unknown, mounts: 0 }));
vi.mock("@/components/ui/input", async (original) => {
  const real = await original<typeof import("./input")>();
  const { useEffect } = await import("react");
  function StandIn({ ref, ...props }: InputProps) {
    h.props = props;
    useImperativeHandle(ref as Ref<unknown>, () => h.node);
    useEffect(() => { h.mounts++; }, []);
    return null;
  }
  return { Input: (p: InputProps) => (h.live ? <StandIn {...p} /> : <real.Input {...p} />) };
});
vi.mock("lucide-react", () => ({ Eye: () => "eye", EyeOff: () => "eye-off" }));
const { PasswordInput } = await import("./password-input");

const tag = (html: string, name: string) => new RegExp(`<${name}[^>]*>`).exec(html)?.[0] ?? "";
const classes = (t: string) => (/class="([^"]*)"/.exec(t)?.[1] ?? "").split(/\s+/);

describe("PasswordInput markup", () => {
  const html = renderToStaticMarkup(
    <PasswordInput id="pw" name="password" autoComplete="new-password" required minLength={12} maxLength={200} defaultValue="abc" className="h-8 font-mono" aria-invalid aria-describedby="note" />,
  );

  it("starts hidden, with a real button that cannot submit the form", () => {
    expect(tag(html, "input")).toContain('type="password"');
    expect(tag(html, "button")).toContain('type="button"');
    expect(tag(html, "button")).toContain('aria-label="Show password"');
    expect(html).toContain("eye");
    expect(html).not.toContain("eye-off");
  });

  it("passes every other prop to the input", () => {
    const input = tag(html, "input");
    for (const a of ['id="pw"', 'name="password"', 'autocomplete="new-password"', 'required=""', 'minlength="12"', 'maxlength="200"', 'value="abc"', 'aria-invalid="true"', 'aria-describedby="note"'])
      expect(input.toLowerCase()).toContain(a);
    expect(classes(input)).toEqual(expect.arrayContaining(["h-8", "font-mono"]));
    expect(tag(html, "button")).not.toMatch(/\s(id|name|aria-describedby)=/);
  });

  it("keeps typed text clear of the button, also when the caller sets its own padding", () => {
    for (const cls of [classes(tag(html, "input")), classes(tag(renderToStaticMarkup(<PasswordInput className="pr-2" />), "input"))]) {
      expect(cls).toEqual(expect.arrayContaining(["pr-9", "max-sm:pr-12"]));
      expect(cls).not.toContain("pr-2");
    }
  });

  it("is a 44 px touch target on a phone, and hides Edge's own eye", () => {
    expect(classes(tag(html, "button"))).toContain("max-sm:size-11");
    expect(classes(tag(html, "input"))).toContain("[&amp;::-ms-reveal]:hidden");
  });

  it("keeps the shown text away from spell checkers and automatic capitals", () => {
    const input = tag(html, "input").toLowerCase();
    expect(input).toContain('spellcheck="false"');
    expect(input).toContain('autocapitalize="off"');
    expect(input).toContain('autocorrect="off"');
  });

  it("a disabled input disables the button", () => {
    expect(tag(html, "button")).not.toMatch(/\sdisabled=/);
    const off = renderToStaticMarkup(<PasswordInput disabled />);
    expect(tag(off, "input")).toMatch(/\sdisabled=/);
    expect(tag(off, "button")).toMatch(/\sdisabled=/);
  });
});

/** The box in the page: what the component itself writes to it, in order, before React draws. React's own writes do not
 *  reach it, so a test sets those by hand (`drawn`). */
class BoxNode {
  readonly form = new EventTarget();
  readonly writes: string[] = [];
  private now: { type: string; autocomplete: string | null };
  private text = "";
  constructor(autocomplete: string | null) { this.now = { type: "password", autocomplete }; }
  get type() { return this.now.type; }
  set type(t: string) { this.now.type = t; this.writes.push(`type=${t}`); }
  get value() { return this.text; }
  set value(v: string) { this.text = v; this.writes.push(`value=${v}`); }
  getAttribute(k: string) { return k === "autocomplete" ? this.now.autocomplete : null; }
  setAttribute(k: string, v: string) { if (k === "autocomplete") this.now.autocomplete = v; this.writes.push(`${k}=${v}`); }
  removeAttribute(k: string) { if (k === "autocomplete") this.now.autocomplete = null; this.writes.push(`no ${k}`); }
  /** The box as React leaves it: this type and autocomplete, and what the person typed. */
  drawn(type: string, autocomplete: string | null, typed = this.text) { this.now = { type, autocomplete }; this.text = typed; this.writes.length = 0; }
}

describe("pressing the eye and sending the form", () => {
  let live: Awaited<ReturnType<typeof liveRender>>;
  const mount = async (props: Partial<InputProps> = {}, around: (el: ReactNode) => ReactNode = (el) => el, typed = "") => {
    const node = new BoxNode(props.autoComplete ?? null);
    node.drawn("password", props.autoComplete ?? null, typed);
    Object.assign(h, { live: true, node, mounts: 0 });
    live = await liveRender("/sign-in", () => around(<PasswordInput name="password" {...props} />));
    return { form: node.form, node };
  };
  /** Runs `fire` and gives the box's own writes right after it, before React draws again. */
  const during = async (node: BoxNode, fire: () => void) => {
    let writes: string[] = [];
    await act(async () => { fire(); writes = [...node.writes]; });
    return writes;
  };
  const later = () => act(async () => { await new Promise((r) => setTimeout(r, 20)); });
  afterEach(async () => { await live.unmount(); h.live = false; });

  // Chromium writes a text box's value to its session file on disk unless autocomplete is off.
  it("shown text is never in a box the browser may remember: autocomplete goes off first, and comes back after the type", async () => {
    const { node } = await mount({ autoComplete: "current-password" });
    expect(h.props.autoComplete).toBe("current-password");

    expect(await during(node, () => live.button("eye").onClick())).toEqual(["autocomplete=off"]); // React then sets the type
    expect(h.props).toMatchObject({ type: "text", autoComplete: "off" });

    node.drawn("text", "off");
    expect(await during(node, () => live.button("eye-off").onClick())).toEqual(["type=password", "autocomplete=current-password"]);
    expect(h.props).toMatchObject({ type: "password", autoComplete: "current-password" });
  });

  it("sending the form puts the caller's autocomplete back too, before the browser handles the submit", async () => {
    const { form, node } = await mount({ autoComplete: "new-password" });
    await live.click("eye");
    node.drawn("text", "off", "typed");
    expect(await during(node, () => form.dispatchEvent(new Event("submit")))).toEqual(["type=password", "autocomplete=new-password"]);
    expect(h.props).toMatchObject({ type: "password", autoComplete: "new-password" });
    expect(node.value).toBe("typed"); // the form still has to send it
  });

  it("a box whose caller set no autocomplete is off while shown and has none again when hidden", async () => {
    const { form, node } = await mount();
    await live.click("eye");
    expect(h.props.autoComplete).toBe("off");
    node.drawn("text", "off");
    expect(await during(node, () => form.dispatchEvent(new Event("submit")))).toEqual(["type=password", "no autocomplete"]);
    expect(h.props.autoComplete).toBeUndefined();
  });

  it("leaving the document hides and empties the box at once, so Back cannot bring the password back", async () => {
    const { node } = await mount({ autoComplete: "current-password" });
    await live.click("eye");
    node.drawn("text", "off", "typed");
    await during(node, () => window.dispatchEvent(new Event("pagehide")));
    expect(node).toMatchObject({ type: "password", value: "" });
    expect(node.getAttribute("autocomplete")).toBe("current-password");
    expect(h.props.type).toBe("password");

    const page = window;
    await live.unmount();
    await later();
    node.drawn("text", "off", "typed");
    page.dispatchEvent(new Event("pagehide"));
    expect(node.writes).toEqual([]); // it stopped listening
    await mount(); // for afterEach
  });

  it("a page left inside the app comes back hidden and empty", async () => {
    let mode: "visible" | "hidden" = "visible";
    const { node } = await mount({ autoComplete: "current-password" }, (el) => <Activity mode={mode}>{el}</Activity>);
    await live.click("eye");
    node.drawn("text", "off", "typed");
    mode = "hidden";
    await live.draw();
    await later();
    expect(node).toMatchObject({ type: "password", value: "" });
    mode = "visible";
    await live.draw();
    expect(h.props).toMatchObject({ type: "password", autoComplete: "current-password" });
    expect(live.text()).toBe("eye");
  });

  it("a controlled box is hidden when its page is left, and its value stays its owner's", async () => {
    let mode: "visible" | "hidden" = "visible";
    const { node } = await mount({ value: "typed", onChange: () => {} }, (el) => <Activity mode={mode}>{el}</Activity>, "typed");
    await live.click("eye");
    node.drawn("text", "off", "typed");
    await during(node, () => window.dispatchEvent(new Event("pagehide")));
    expect(node).toMatchObject({ type: "password", value: "typed" });
    mode = "hidden";
    await live.draw();
    await later();
    expect(node).toMatchObject({ type: "password", value: "typed" });
  });

  it("React's second effect run in development keeps what was typed or filled in before the page was ready", async () => {
    const { node } = await mount({ autoComplete: "current-password" }, (el) => <StrictMode>{el}</StrictMode>, "typed early");
    await later();
    expect(h.mounts).toBe(2); // the effects did run twice
    expect(node.value).toBe("typed early");
  });

  it("a press shows the text, a second press hides it, and the box and its value stay", async () => {
    await mount({ value: "typed", onChange: () => {} });
    expect(h.props.type).toBe("password");

    await live.click("eye");
    expect(h.props).toMatchObject({ type: "text", value: "typed", name: "password" });
    expect(live.text()).toBe("eye-off");
    expect(live.button("eye-off")).toMatchObject({ "aria-label": "Hide password", type: "button" });

    await live.click("eye-off");
    expect(h.props).toMatchObject({ type: "password", value: "typed" });
    expect(live.button("eye")).toMatchObject({ "aria-label": "Show password" });
    expect(h.mounts).toBe(1); // the same box all along, so an uncontrolled value stays too
  });

  it("a mouse press leaves the cursor in the box", async () => {
    await mount();
    const preventDefault = vi.fn();
    (live.button("eye").onMouseDown as (e: unknown) => void)({ preventDefault });
    expect(preventDefault).toHaveBeenCalledOnce();
  });

  it("sending the form hides the text before the browser handles the submit, each time", async () => {
    const { form, node } = await mount();
    for (let i = 0; i < 2; i++) { // the second time: a form that stayed on the page after an error
      await live.click("eye");
      expect(h.props.type).toBe("text");
      node.type = "text"; // what React does to the real box
      let atSubmit = "";
      await act(async () => {
        form.dispatchEvent(new Event("submit", { cancelable: true }));
        atSubmit = node.type; // right after the listeners, before React draws again
      });
      expect(atSubmit).toBe("password");
      expect(h.props.type).toBe("password");
      expect(live.button("eye")).toMatchObject({ "aria-label": "Show password" });
    }
  });

  it("is hidden again when the page it is on goes away, and stops listening to the form", async () => {
    const { form, node } = await mount();
    await live.click("eye");
    node.type = "text";
    await live.unmount();
    expect(node.type).toBe("password");
    node.type = "text";
    form.dispatchEvent(new Event("submit"));
    expect(node.type).toBe("text");
    await mount(); // for afterEach
  });

  it("gives a caller's ref the input", async () => {
    const ref = createRef<HTMLInputElement>();
    const { node } = await mount({ ref } as Partial<InputProps>);
    expect(ref.current).toBe(node);
  });
});

describe("every password box a person types in", () => {
  it("uses PasswordInput: the only plain password box left is the hidden placeholder on Change password", () => {
    const src = path.join(process.cwd(), "src");
    const found = fs.readdirSync(src, { recursive: true, encoding: "utf8" })
      .filter((f) => /\.tsx?$/.test(f) && !/\.test\.tsx?$/.test(f))
      .flatMap((f) => fs.readFileSync(path.join(src, f), "utf8").split("\n")
        .filter((line) => /(?<!\.)\btype\s*[=:]\s*\{?\s*["'`]password["'`]/.test(line))
        .map((line) => `${f.replaceAll("\\", "/")}: ${line.trim()}`));
    expect(found).toEqual(['app/change-password/page.tsx: <Input type="password" disabled tabIndex={-1} />']);
  });
});

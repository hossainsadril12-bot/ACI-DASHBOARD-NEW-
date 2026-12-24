import { afterEach, describe, expect, it, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import type { ReactNode } from "react";
import { Dialog } from "@/components/ui/dialog";
import { CodeStep, ConfirmStep, NewCodeDialog, shouldClose } from "./new-code-dialog";

vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: () => {} }) }));
vi.mock("./actions", () => ({ makeRecoveryCodeAction: async () => ({ error: "x" }) }));
const noop = () => {};
afterEach(() => vi.unstubAllGlobals());

// The steps need a Dialog root around them; the popup itself is portalled, so it is not rendered here.
const inDialog = (el: ReactNode) => renderToStaticMarkup(<Dialog open>{el}</Dialog>);
const text = (html: string) => html.replace(/<[^>]+>/g, " ").replace(/&amp;/g, "&").replace(/\s+/g, " ").trim();

describe("NewCodeDialog", () => {
  it("shows a Make a new code button when a code exists, and Make a code when none", () => {
    expect(text(renderToStaticMarkup(<NewCodeDialog hasCode />))).toBe("Make a new code");
    expect(text(renderToStaticMarkup(<NewCodeDialog hasCode={false} />))).toBe("Make a code");
  });

  it("starts closed: nothing of the dialog is in the page", () => {
    expect(renderToStaticMarkup(<NewCodeDialog hasCode />)).not.toContain("Make a new recovery code?");
  });
});

describe("the confirm step", () => {
  it("asks first, with Cancel and Make new code", () => {
    const html = inDialog(<ConfirmStep pending={false} error={null} onMake={noop} />);
    const t = text(html);
    expect(t).toContain("Make a new recovery code?");
    expect(t).toContain("Your current code will stop working.");
    expect(t).toContain("Cancel");
    expect(t).toContain("Make new code");
    expect(html).not.toMatch(/<button[^>]*\sdisabled(=|\s|>)/);
  });

  it("asks for the current password, between the warning and the buttons", () => {
    const html = inDialog(<ConfirmStep pending={false} error={null} onMake={noop} />);
    const input = html.match(/<input[^>]*>/)?.[0] ?? "";
    expect(input).toMatch(/type="password"/);
    expect(input).toMatch(/autoComplete="current-password"|autocomplete="current-password"/i);
    expect(input).toMatch(/\srequired(=|\s|>|\/)/);
    expect(input).not.toMatch(/\saria-invalid=/);
    const id = input.match(/id="([^"]+)"/)?.[1];
    expect(html).toMatch(new RegExp(`<label[^>]*for="${id}"[^>]*>Current password</label>`));
    expect(html.indexOf("Your current code will stop working.")).toBeLessThan(html.indexOf("<input"));
    expect(html.indexOf("<input")).toBeLessThan(html.indexOf("Cancel"));
    expect(html).toMatch(/<button[^>]*type="submit"[^>]*>Make new code/);
  });

  it("leaves the password in its box, not in React, so the box can empty itself when the page is left", () => {
    const input = inDialog(<ConfirmStep pending={false} error={null} onMake={noop} />).match(/<input[^>]*>/)?.[0] ?? "";
    expect(input).toContain('name="password"');
    expect(input).not.toMatch(/\svalue=/);
  });

  it("sends the typed password once, and nothing while a code is being made", () => {
    const form = { password: "typed-in-the-box" };
    vi.stubGlobal("FormData", class { constructor(private of: Record<string, string>) {} get(k: string) { return this.of[k] ?? null; } });
    const onMake = vi.fn(), preventDefault = vi.fn();
    const submit = (pending: boolean) => ConfirmStep({ pending, error: null, onMake }).props.onSubmit({ preventDefault, currentTarget: form });
    submit(true);
    expect(onMake).not.toHaveBeenCalled();
    submit(false);
    expect(onMake).toHaveBeenCalledExactlyOnceWith("typed-in-the-box");
    expect(preventDefault).toHaveBeenCalledTimes(2);
  });

  it("disables the button while it works and shows a refusal as an alert, marking the field", () => {
    const html = inDialog(<ConfirmStep pending error="Only the admin can change data. Please sign in." onMake={noop} />);
    expect(html).toMatch(/<button[^>]*\sdisabled(=|\s|>)[^>]*>Making/);
    expect(html).toMatch(/role="alert"[^>]*>Only the admin can change data\. Please sign in\./);
    expect(html.match(/<input[^>]*>/)?.[0]).toMatch(/aria-invalid="true"/);
  });
});

describe("the code step", () => {
  it("shows the new code, the old-code-stopped note and Done", () => {
    const html = inDialog(<CodeStep code="H9CX4LRB7WTEQ2NZ" onDone={() => {}} />);
    const t = text(html);
    expect(t).toContain("H9CX-4LRB-7WTE-Q2NZ");
    expect(t).toContain("Your old code stopped working just now. Save this one somewhere safe.");
    expect(t).toContain("Done");
  });
});

describe("shouldClose", () => {
  it("while the code is shown, Escape, outside click, focus loss and back are ignored", () => {
    for (const reason of ["escape-key", "outside-press", "focus-out", "close-watcher", "none"]) expect(shouldClose(true, reason)).toBe(false);
  });

  it("while the code is shown, only an explicit close press closes", () => {
    expect(shouldClose(true, "close-press")).toBe(true);
  });

  it("before a code is shown, every way of closing works", () => {
    for (const reason of ["escape-key", "outside-press", "close-press"]) expect(shouldClose(false, reason)).toBe(true);
  });
});

import { describe, expect, it, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import type { ReactNode } from "react";
import { Dialog } from "@/components/ui/dialog";
import { CodeStep, ConfirmStep, NewCodeDialog, shouldClose } from "./new-code-dialog";

vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: () => {} }) }));
vi.mock("./actions", () => ({ makeRecoveryCodeAction: async () => ({ error: "x" }) }));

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
    const html = inDialog(<ConfirmStep pending={false} error={null} onMake={() => {}} />);
    const t = text(html);
    expect(t).toContain("Make a new recovery code?");
    expect(t).toContain("Your current code will stop working.");
    expect(t).toContain("Cancel");
    expect(t).toContain("Make new code");
    expect(html).not.toMatch(/<button[^>]*\sdisabled(=|\s|>)/);
  });

  it("disables the button while it works and shows a refusal as an alert", () => {
    const html = inDialog(<ConfirmStep pending error="Only the admin can change data. Please sign in." onMake={() => {}} />);
    expect(html).toMatch(/<button[^>]*\sdisabled(=|\s|>)[^>]*>Making/);
    expect(html).toMatch(/role="alert"[^>]*>Only the admin can change data\. Please sign in\./);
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

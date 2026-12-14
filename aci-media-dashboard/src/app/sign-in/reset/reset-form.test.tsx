import { describe, expect, it } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { ResetView } from "./reset-form";

const view = (state: Parameters<typeof ResetView>[0]["state"]) => renderToStaticMarkup(<ResetView state={state} pending={false} />);
const invalidIds = (html: string) => [...html.matchAll(/<input[^>]*id="(rs-[a-z]+)"[^>]*aria-invalid="true"/g)].map((m) => m[1]);

describe("Reset admin password form", () => {
  it("shows the fields, help text and button, and a way back", () => {
    const html = view({ error: null });
    for (const t of ["Admin user name", "Recovery code", "New password", "Repeat new password", "Reset password", "Back to sign in",
      "16 letters and numbers. Dashes are optional.", "At least 12 characters."]) expect(html).toContain(t);
    expect(html).toMatch(/href="\/sign-in"/);
    expect(html).not.toContain("Password changed");
  });

  it("marks only the fields the error is about", () => {
    expect(invalidIds(view({ error: "x", invalid: "code" }))).toEqual(["rs-user", "rs-code"]);
    expect(invalidIds(view({ error: "x", invalid: "new" }))).toEqual(["rs-next", "rs-repeat"]);
    expect(invalidIds(view({ error: "x" }))).toEqual([]);
    expect(invalidIds(view({ error: null }))).toEqual([]);
  });

  it("shows the error as an alert in the destructive colour", () => {
    expect(view({ error: "Nope.", invalid: "code" })).toMatch(/role="alert"[^>]*>.*Nope\./);
    expect(view({ error: "Nope." })).toContain("text-destructive");
  });

  it("switches to Password changed only after ok, with Continue disabled until the box is ticked", () => {
    const html = view({ error: null, code: "P3VW8KTN2HQDMX6R" });
    expect(html).toContain("Password changed");
    expect(html).toContain("You&#x27;re signed in here. Every other device was signed out.");
    expect(html).toContain("P3VW-8KTN-2HQD-MX6R");
    expect(html).toContain("I&#x27;ve saved my new code");
    expect(html).toMatch(/<(a|button|span)[^>]*aria-disabled="true"[^>]*>[^<]*Continue/);
    expect(html).not.toMatch(/<a[^>]*href="\/"[^>]*>[^<]*Continue/);
    expect(html).not.toContain("Reset password");
  });
});

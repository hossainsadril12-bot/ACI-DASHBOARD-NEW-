import { describe, expect, it } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { ChangePasswordFields } from "./change-password-form";
import { FormPlaceholder } from "./page";

const invalidIds = (html: string) => [...html.matchAll(/<input[^>]*id="(cp-[a-z]+)"[^>]*aria-invalid="true"/g)].map((m) => m[1]);
const render = (state: Parameters<typeof ChangePasswordFields>[0]["state"]) =>
  renderToStaticMarkup(<ChangePasswordFields state={state} pending={false} />);

describe("Set your own password form", () => {
  it("marks only the fields the error is about", () => {
    expect(invalidIds(render({ error: "The two new passwords are not the same.", invalid: "new" }))).toEqual(["cp-next", "cp-repeat"]);
    expect(invalidIds(render({ error: "Your current password is wrong.", invalid: "current" }))).toEqual(["cp-current"]);
    expect(invalidIds(render({ error: "Too many wrong tries. Try again after 10:20 (Dhaka time)." }))).toEqual([]);
    expect(invalidIds(render({ error: null }))).toEqual([]);
  });

  it("shows the error in the same colour as Sign in", () => {
    const note = render({ error: "Your current password is wrong.", invalid: "current" }).match(/<p id="change-password-note"[^>]*class="([^"]*)"/)![1];
    expect(note.split(" ")).toContain("text-destructive");
    expect(note).not.toMatch(/text-red/);
  });

  it("keeps the form's space while it loads, hidden from screen readers and the keyboard", () => {
    const html = renderToStaticMarkup(<FormPlaceholder />);
    expect(html).toMatch(/^<div[^>]*aria-hidden="true"[^>]*class="[^"]*invisible/);
    expect((html.match(/<input/g) ?? []).length).toBe(3);
    // Never the real form's ids or names, so labels and password managers only ever find the real form.
    expect(html).not.toMatch(/\sid="cp-|\sname="|\sfor="/);
    expect(html).toContain("Save password");
  });
});

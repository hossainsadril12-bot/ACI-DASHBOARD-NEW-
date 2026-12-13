import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { PasswordFields, PersonFields, focusField } from "./person-form";
import type { UsersState } from "./actions";
import type { PersonRow } from "./users-body";

vi.mock("./actions", () => ({ addPersonAction: vi.fn(), editPersonAction: vi.fn(), givePasswordAction: vi.fn() }));

const text = (html: string) => html.replace(/<[^>]+>/g, " ").replace(/&amp;/g, "&").replace(/\s+/g, " ").trim();
const CATALOG = [{ slug: "salt", name: "Salt", hidden: false }];
const KARIM: PersonRow = { id: "ACI-102", name: "Karim", role: "viewer", active: true, mustChange: false, sections: ["home"], businesses: ["salt"] };
const add = (state: UsersState) => renderToStaticMarkup(<PersonFields person={null} catalog={CATALOG} state={state} />);
const live = (html: string) => html.match(/<p aria-live="polite"[^>]*>(.*?)<\/p>/)![1];

describe("PersonForm fields (7.1)", () => {
  it("announces a field's refusal in the form's live region, and shows it under the field", () => {
    const html = add({ error: "That staff ID is taken.", field: "id" });
    expect(text(live(html))).toBe("That staff ID is taken.");
    expect(live(html)).toContain('class="sr-only"');
    const field = html.match(/<div[^>]*data-field="id"[^>]*>.*?<\/div>/)![0];
    expect(field).toContain('aria-invalid="true"');
    expect(text(field)).toContain("That staff ID is taken.");
  });

  it("shows a refusal with no field in the live region, where it is seen", () => {
    const html = add({ error: "Please try again." });
    expect(text(live(html))).toBe("Please try again.");
    expect(live(html)).not.toContain("sr-only");
    expect(html).not.toContain('aria-invalid="true"');
  });

  it("keeps the live region in the markup, empty, before any refusal", () => {
    expect(live(add({ error: null }))).toBe("");
  });

  it("marks every field so focus can move to the one refused", () => {
    const html = add({ error: null });
    expect([...html.matchAll(/data-field="(\w+)"/g)].map((m) => m[1])).toEqual(["id", "name", "password", "role", "sections", "businesses"]);
    const edit = renderToStaticMarkup(<PersonFields person={KARIM} catalog={CATALOG} state={{ error: null }} />);
    expect([...edit.matchAll(/data-field="(\w+)"/g)].map((m) => m[1])).toEqual(["name", "role", "sections", "businesses"]);
    const pw = renderToStaticMarkup(<PasswordFields state={{ error: "Use a password of at least 12 characters and at most 72 bytes.", field: "password" }} />);
    expect(pw).toContain('data-field="password"');
    expect(text(live(pw))).toBe("Use a password of at least 12 characters and at most 72 bytes.");
  });

  it("says under Role that editors upload whole files, for every business", () => {
    const role = add({ error: null }).match(/<fieldset[^>]*data-field="role"[^>]*>.*?<\/fieldset>/)![0];
    expect(text(role)).toContain("Editors upload whole files, for every business.");
  });
});

describe("focusField", () => {
  const fakeForm = (found: boolean) => {
    const focus = vi.fn();
    const asked: string[] = [];
    return { focus, asked, form: { querySelector: (sel: string) => { asked.push(sel); return found ? { focus } : null; } } };
  };

  it("moves focus to the first input of the refused field", () => {
    const f = fakeForm(true);
    focusField(f.form, "businesses");
    expect(f.asked).toEqual(['[data-field="businesses"] input:not([type="hidden"])']);
    expect(f.focus).toHaveBeenCalledOnce();
  });

  it("leaves focus alone for a refusal with no field, or a field not on the form", () => {
    const none = fakeForm(true);
    focusField(none.form, undefined);
    expect(none.focus).not.toHaveBeenCalled();
    const missing = fakeForm(false);
    expect(() => focusField(missing.form, "id")).not.toThrow();
  });
});

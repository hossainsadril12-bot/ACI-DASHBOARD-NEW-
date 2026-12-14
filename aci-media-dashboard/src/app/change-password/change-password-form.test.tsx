import { describe, expect, it, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { ChangePasswordFields } from "./change-password-form";
import { FormPlaceholder } from "./page";
import { OnlyForPeople, PasswordHeader } from "./password-card";

const h = vi.hoisted(() => ({ person: { kind: "visitor" } as { kind: string } }));
class Redirected extends Error {
  constructor(readonly to: string) { super(to); }
}
vi.mock("next/server", () => ({ connection: async () => {} }));
vi.mock("next/navigation", () => ({ redirect: (to: string) => { throw new Redirected(to); }, useRouter: () => ({}) }));
vi.mock("next/link", () => ({ default: ({ href, children, ...p }: { href: string; children?: unknown }) => <a href={href} {...p}>{children as never}</a> }));
vi.mock("@/auth/access", () => ({ getPerson: async () => h.person }));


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

  it("shows the recovery-code note and a Cancel link for the admin only", () => {
    const admin = renderToStaticMarkup(<ChangePasswordFields state={{ error: null }} pending={false} admin />);
    expect(admin).toContain("Your recovery code stays the same.");
    expect(admin).toContain('href="/settings/access"');
    expect(admin).toContain("Cancel");
    const staff = render({ error: null });
    expect(staff).not.toContain("recovery code");
    expect(staff).not.toContain("Cancel");
  });

  it("uses the admin's own title and description", () => {
    const admin = renderToStaticMarkup(<PasswordHeader admin />);
    expect(admin).toContain("Change your password");
    expect(admin).toContain("Use at least 12 characters.");
    expect(admin).not.toContain("the admin gave you");
    const staff = renderToStaticMarkup(<PasswordHeader admin={false} />);
    expect(staff).toContain("Set your own password");
    expect(staff).toContain("not the password the admin gave you");
  });
});

describe("the page body", () => {
  it("shows the admin the form instead of sending them away", async () => {
    h.person = { kind: "admin" };
    const html = renderToStaticMarkup(await OnlyForPeople());
    expect(html).toContain("Change your password");
    expect(html).toContain('id="cp-current"');
    expect(html).toContain("Your recovery code stays the same.");
  });

  it("keeps the staff form and still sends a visitor to Sign in", async () => {
    h.person = { kind: "staff" };
    const html = renderToStaticMarkup(await OnlyForPeople());
    expect(html).toContain("Set your own password");
    expect(html).not.toContain("recovery code");
    h.person = { kind: "visitor" };
    await expect(OnlyForPeople()).rejects.toMatchObject({ to: "/sign-in" });
  });
});

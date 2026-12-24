import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { UsersBody, brandsText, type PersonRow } from "./users-body";

vi.mock("./actions", () => ({
  addPersonAction: vi.fn(), editPersonAction: vi.fn(), setPersonActiveAction: vi.fn(), givePasswordAction: vi.fn(), setRequireSignInAction: vi.fn(),
}));

const text = (html: string) => html.replace(/<[^>]+>/g, " ").replace(/&amp;/g, "&").replace(/\s+/g, " ").trim();
const CATALOG = [
  { slug: "salt", name: "Salt", hidden: false },
  { slug: "foods", name: "Foods", hidden: false },
  { slug: "old", name: "Old Co", hidden: true },
];
const RAHIM: PersonRow = { id: "ACI-101", name: "Rahim Uddin", role: "editor", active: true, mustChange: true, sections: ["spend", "billing"], businesses: null, brands: null };
const KARIM: PersonRow = { id: "ACI-102", name: "Karim", role: "viewer", active: false, mustChange: false, sections: ["home"], businesses: ["foods", "salt"], brands: { salt: [1, 2] } };
const LIMIT_NOTE = "While this is off, anyone who is not signed in can read every page, so business and brand limits only hold when Require sign-in is on.";

const render = (people: PersonRow[], requireSignIn = false, signInLocked = false) =>
  renderToStaticMarkup(<UsersBody people={people} requireSignIn={requireSignIn} signInLocked={signInLocked} catalog={CATALOG} brandCatalog={[]} />);

describe("UsersBody (7.1)", () => {
  it("shows the empty state and the Add person button with no people", () => {
    const html = render([]);
    expect(text(html)).toContain("No people yet. Add the first person.");
    expect(html).not.toContain('data-testid="users-table"');
    expect(text(html)).toContain("Add person");
  });

  it("lists each person: staff ID, name, role, sections, businesses and status", () => {
    const html = render([RAHIM, KARIM]);
    const table = html.slice(html.indexOf('data-testid="users-table"'));
    expect(text(table)).toMatch(/Staff ID Name Role Sections Businesses Brands Status/);
    expect(text(table)).toContain("ACI-101 Rahim Uddin Editor Media Spend, Billing & Statement All All brands On Must set password");
    expect(text(table)).toContain("ACI-102 Karim Viewer Home Salt, Foods 2 brands + 1 whole business Off");
    expect(html).toContain('aria-label="Actions for Rahim Uddin"');
  });

  it("tags only a person who must still set their own password", () => {
    const html = render([RAHIM, KARIM]);
    expect(html.match(/Must set password/g)).toHaveLength(1);
    expect(text(render([KARIM]))).not.toContain("Must set password");
  });

  it("shows the Require sign-in switch in its state, with the line saying what it does", () => {
    const off = render([RAHIM]);
    expect(text(off)).toContain("Off: anyone can read every page without signing in. On: everyone must sign in.");
    expect(off).toMatch(/role="switch"[^>]*aria-checked="false"|aria-checked="false"[^>]*role="switch"/);
    expect(render([RAHIM], true)).toMatch(/role="switch"[^>]*aria-checked="true"|aria-checked="true"[^>]*role="switch"/);
  });

  it("shows the switch on and locked, with one line saying why, when the server requires sign-in", () => {
    const card = (html: string) => html.slice(html.indexOf('data-testid="users-require"'), html.indexOf('data-testid="users-people"'));
    const switchTag = (html: string) => /<[^>]*role="switch"[^>]*>/.exec(html)![0];
    const DISABLED = /aria-disabled="true"|data-disabled|disabled=""/;

    const locked = card(render([RAHIM, KARIM], true, true));
    expect(switchTag(locked)).toContain('aria-checked="true"');
    expect(switchTag(locked)).toMatch(DISABLED);
    expect(text(locked)).toContain("Require sign-in This server requires sign-in, so it stays on. On");
    expect(text(locked)).not.toContain("Off: anyone can read every page");
    const about = /aria-describedby="([^"]+)"/.exec(switchTag(locked))![1];
    expect(locked).toMatch(new RegExp(`id="${about}"[^>]*>This server requires sign-in`));

    // Without the server setting it is as before.
    const free = card(render([RAHIM], true));
    expect(switchTag(free)).not.toMatch(DISABLED);
    expect(text(free)).not.toContain("This server requires sign-in");
  });

  it("warns that business limits need Require sign-in only while it is off and someone is limited", () => {
    expect(text(render([RAHIM, KARIM]))).toContain(LIMIT_NOTE);
    expect(text(render([RAHIM, KARIM], true))).not.toContain(LIMIT_NOTE);
    expect(text(render([RAHIM]))).not.toContain(LIMIT_NOTE);
  });
});

describe("brandsText", () => {
  it("All brands, a count, or a count with whole businesses", () => {
    expect(brandsText({ businesses: null, brands: null })).toBe("All brands");
    expect(brandsText({ businesses: ["salt"], brands: null })).toBe("All brands");
    expect(brandsText({ businesses: ["salt"], brands: { salt: [1] } })).toBe("1 brand");
    expect(brandsText({ businesses: ["salt"], brands: { salt: [1, 2, 3] } })).toBe("3 brands");
    expect(brandsText({ businesses: ["salt", "foods", "rice"], brands: { salt: [1, 2] } })).toBe("2 brands + 2 whole businesses");
  });
});

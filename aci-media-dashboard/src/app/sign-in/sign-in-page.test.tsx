import { describe, expect, it } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { SignInForm } from "./sign-in-form";

describe("Sign in form", () => {
  const html = renderToStaticMarkup(<SignInForm />);
  it("links to the admin reset and tells staff to ask their admin", () => {
    expect(html).toMatch(/<a[^>]*href="\/sign-in\/reset"[^>]*>Forgot admin password\?/);
    expect(html).toContain("Staff: ask your admin to reset your password.");
  });
});

import type { ReactNode } from "react";
import { describe, expect, it, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { ReadOnlyNote } from "./read-only-note";

vi.mock("next/link", () => ({ default: ({ href, children, ...p }: { href: string; children?: ReactNode }) => <a href={href} {...p}>{children}</a> }));

const text = (html: string) => html.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim();

// The note over 6.1 Upload Data and 6.2 Manual Entry for someone who only reads. Editors and the admin get none.
describe("ReadOnlyNote", () => {
  it("asks a visitor to sign in to upload or to edit, with the Sign in link", () => {
    const upload = renderToStaticMarkup(<ReadOnlyNote lock="sign-in" what="upload" />);
    expect(text(upload)).toBe("Sign in to upload. Sign in");
    expect(upload).toContain('href="/sign-in"');
    expect(text(renderToStaticMarkup(<ReadOnlyNote lock="sign-in" what="edit" />))).toBe("Sign in to edit. Sign in");
  });
  it("tells a signed-in person who only reads that their access is read only, with no Sign in link", () => {
    for (const what of ["upload", "edit"] as const) {
      const html = renderToStaticMarkup(<ReadOnlyNote lock="read-only" what={what} />);
      expect(text(html)).toBe("Your access is read only.");
      expect(html).not.toContain("/sign-in");
    }
  });
  it("shows nothing to the admin or an editor, and never says only the admin can change data", () => {
    expect(renderToStaticMarkup(<ReadOnlyNote lock={null} what="upload" />)).toBe("");
    for (const lock of ["sign-in", "read-only"] as const) {
      expect(renderToStaticMarkup(<ReadOnlyNote lock={lock} what="edit" />)).not.toContain("Only the admin");
    }
  });
});

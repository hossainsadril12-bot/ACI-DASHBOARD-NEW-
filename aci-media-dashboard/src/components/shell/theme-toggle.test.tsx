import { describe, expect, it } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { THEME_PROPS } from "./theme-provider";
import { ThemeToggle, ThemeToggleButton, nextTheme } from "./theme-toggle";

const button = (html: string) => html.match(/<button[^>]*>/)?.[0] ?? "";

describe("ThemeToggleButton", () => {
  it("in light mode offers Dark mode with a moon", () => {
    const html = renderToStaticMarkup(<ThemeToggleButton resolvedTheme="light" onToggle={() => {}} />);
    expect(button(html)).toContain('aria-label="Dark mode"');
    expect(html).toContain("lucide-moon");
    expect(html).not.toContain("lucide-sun");
  });

  it("in dark mode offers Light mode with a sun", () => {
    const html = renderToStaticMarkup(<ThemeToggleButton resolvedTheme="dark" onToggle={() => {}} />);
    expect(button(html)).toContain('aria-label="Light mode"');
    expect(html).toContain("lucide-sun");
    expect(html).not.toContain("lucide-moon");
  });

  it("is a 40px target in the top bar", () => {
    const html = renderToStaticMarkup(<ThemeToggleButton resolvedTheme="light" onToggle={() => {}} />);
    expect(button(html)).toMatch(/\bsize-10\b/);
  });

  it("in the phone menu shows its name as text on a 40px row", () => {
    const html = renderToStaticMarkup(<ThemeToggleButton resolvedTheme="dark" onToggle={() => {}} variant="menu" />);
    expect(button(html)).toMatch(/\bmin-h-10\b/);
    expect(button(html)).not.toContain("aria-label");
    expect(html).toContain(">Light mode<");
  });
});

describe("nextTheme", () => {
  it("switches light to dark and dark to light", () => {
    expect(nextTheme("light")).toBe("dark");
    expect(nextTheme("dark")).toBe("light");
  });
  it("goes dark when the theme is not known yet", () => {
    expect(nextTheme(undefined)).toBe("dark");
  });
});

describe("ThemeToggle before it mounts", () => {
  it("renders a neutral placeholder of the same size, with no theme in it", () => {
    for (const variant of ["bar", "menu"] as const) {
      const html = renderToStaticMarkup(<ThemeToggle variant={variant} />);
      expect(html).not.toContain("Dark mode");
      expect(html).not.toContain("Light mode");
      expect(html).not.toContain("lucide-moon");
      expect(html).not.toContain("lucide-sun");
      expect(html).toContain('aria-hidden="true"');
      expect(html).toMatch(variant === "bar" ? /\bsize-10\b/ : /\bmin-h-10\b/);
    }
  });
});

describe("THEME_PROPS", () => {
  it("uses the html class, the aci-theme key and the device setting first", () => {
    expect(THEME_PROPS).toEqual({ attribute: "class", storageKey: "aci-theme", defaultTheme: "system", enableSystem: true, disableTransitionOnChange: true });
  });
});

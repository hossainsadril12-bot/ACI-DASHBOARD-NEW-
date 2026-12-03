import { describe, expect, it } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import type { OohPin } from "@/lib/pages/ooh";
import { Pin, pinLabel } from "./map-pin";

// The focused (amber) pin keeps 3:1 against its white dot in light mode (amber-600) and against a dark dot and edge in
// dark mode (amber-400); the navy pin is unchanged.

const PIN: OohPin = {
  id: "a", x: 10, y: 20, division: "Dhaka", location: "Gulshan", brand: "Savlon Soap", size: "", vendor: "", period: "", costText: "", live: false, photo: null,
};
const draw = (focused: boolean) => renderToStaticMarkup(
  <svg><Pin pin={PIN} s={1} focused={focused} label={false} refOf={() => {}} onOpen={() => {}} onTip={() => {}} onTipEnd={() => {}} /></svg>,
);

describe("pin label", () => {
  it("is the location and brand", () => expect(pinLabel({ location: "Gulshan Circle", brand: "Savlon Soap" })).toBe("Gulshan Circle, Savlon Soap"));
  it("leaves out an empty brand, with no trailing comma", () => {
    expect(pinLabel({ location: "Gulshan Circle", brand: "" })).toBe("Gulshan Circle");
    expect(pinLabel({ location: "Gulshan Circle", brand: "  " })).toBe("Gulshan Circle");
  });
  it("is what the pin announces", () => {
    const html = renderToStaticMarkup(<svg><Pin pin={{ ...PIN, brand: "" }} s={1} focused={false} label={false} refOf={() => {}} onOpen={() => {}} onTip={() => {}} onTipEnd={() => {}} /></svg>);
    expect(html).toContain('aria-label="Gulshan"');
  });
});

describe("map pin", () => {
  it("focused: amber-600 with a white edge and dot; in dark mode amber-400 with a dark edge and dot", () => {
    const html = draw(true);
    const body = html.match(/<path[^>]*>/)![0], dot = html.match(/<circle[^>]*>/)![0];
    expect(body).toMatch(/\bfill-amber-600\b/);
    expect(body).toMatch(/\bstroke-white\b/);
    expect(body).toMatch(/\bdark:fill-amber-400\b/);
    expect(body).toMatch(/\bdark:stroke-slate-950\b/);
    expect(dot).toMatch(/\bfill-white\b/);
    expect(dot).toMatch(/\bdark:fill-slate-950\b/);
  });
  it("not focused: navy with a white edge and dot in both modes", () => {
    const html = draw(false);
    expect(html.match(/<path[^>]*>/)![0]).toMatch(/\bfill-\[#1e2a5a\]/);
    expect(html.match(/<path[^>]*>/)![0]).not.toMatch(/amber/);
    expect(html.match(/<circle[^>]*>/)![0]).toMatch(/\bfill-white\b/);
  });
});

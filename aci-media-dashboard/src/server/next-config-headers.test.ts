import { afterEach, describe, expect, it, vi } from "vitest";
import { modifyRouteRegex } from "next/dist/lib/redirect-status";
import { getPathMatch } from "next/dist/shared/lib/router/utils/path-match";
import nextConfig from "../../next.config";

/**
 * The headers Next sends for a path from `headers()` in next.config, resolved the way its docs describe and its router
 * does (`buildCustomRoute` in next/dist/server/lib/router-utils/filesystem.js builds the same matcher): every entry
 * whose `source` matches applies, in order, and for the same key the last one wins. Next writes these
 * before the route handler runs and then skips a handler header that is already set, so these are the headers that
 * reach the browser. Keys are folded to lower case, as Node's response headers are.
 */
async function effectiveHeaders(pathname: string): Promise<Record<string, string>> {
  const out: Record<string, string> = {};
  for (const entry of (await nextConfig.headers?.()) ?? []) {
    const match = getPathMatch(entry.source, { strict: true, removeUnnamedParams: true, regexModifier: (r) => modifyRouteRegex(r) });
    if (match(pathname) === false) continue;
    for (const { key, value } of entry.headers) out[key.toLowerCase()] = value;
  }
  return out;
}

const SITE_CSP = "frame-ancestors 'none'; base-uri 'self'; form-action 'self'; object-src 'none'; frame-src https://maps.google.com https://www.google.com";
const PHOTO_CSP = "default-src 'none'; img-src 'self'";
const ID = "0123456789abcdef0123456789abcdef";

describe("next.config headers()", () => {
  it("gives a photo by id its own strict CSP, with the site's other security headers", async () => {
    expect(await effectiveHeaders(`/api/ooh/photos/${ID}`)).toEqual({
      "strict-transport-security": "max-age=31536000; includeSubDomains",
      "x-frame-options": "DENY",
      "x-content-type-options": "nosniff",
      "referrer-policy": "same-origin",
      "content-security-policy": PHOTO_CSP,
    });
  });

  it("sets only the CSP in the photo entry; the other headers come from the site-wide entry", async () => {
    const entries = (await nextConfig.headers?.()) ?? [];
    const photo = entries.find((e) => e.source === "/api/ooh/photos/:id");
    expect(photo?.headers).toEqual([{ key: "Content-Security-Policy", value: PHOTO_CSP }]);
    expect(entries.indexOf(photo!)).toBeGreaterThan(entries.findIndex((e) => e.source === "/:path*"));
  });

  it.each(["/", "/ooh", "/data-entry", "/api/ooh/photos"])("keeps the site CSP on %s", async (path) => {
    const h = await effectiveHeaders(path);
    expect(h["content-security-policy"]).toBe(SITE_CSP);
    expect(h["x-frame-options"]).toBe("DENY");
    expect(h["x-content-type-options"]).toBe("nosniff");
  });
});

describe("next.config output", () => {
  afterEach(() => vi.unstubAllEnvs());
  const output = async (flag: string) => {
    vi.stubEnv("BUILD_STANDALONE", flag);
    vi.resetModules();
    return (await import("../../next.config")).default.output;
  };
  it("is standalone only for the server image; dev, tests and next start stay as they are", async () => {
    expect(await output("1")).toBe("standalone");
    expect(await output("")).toBeUndefined();
    expect(await output("0")).toBeUndefined();
  });
});

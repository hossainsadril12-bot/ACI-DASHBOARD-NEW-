import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";
import { clientFile, hasClientFiles, makeXlsx } from "@/lib/ingest/test-workbooks";
import { sitesVersion } from "@/lib/ooh/edits";
import { OOH_SITES_KEY, type OohSite } from "@/lib/ooh/site";
import type { Store } from "@/store/client";
import { STALE_MESSAGE, getActiveData, listHistory, publishVersion } from "@/store/datasets";
import { getFile } from "@/store/files";
import { getPhoto, savePhoto } from "@/store/ooh-photos";
import { createTestStore } from "@/store/test-store";

const h = vi.hoisted(() => ({ store: undefined as unknown as Store, jar: new Map<string, string>(), revalidated: [] as string[], storeCalls: 0 }));
vi.mock("next/headers", () => ({ cookies: async () => ({ get: (n: string) => (h.jar.has(n) ? { name: n, value: h.jar.get(n)! } : undefined) }) }));
vi.mock("next/cache", () => ({ revalidatePath: (p: string) => { h.revalidated.push(p); }, revalidateTag: () => {}, updateTag: () => {} }));
vi.mock("@/store/client", async (o) => ({ ...(await o<typeof import("@/store/client")>()), getStore: async () => { h.storeCalls++; return h.store; } }));

const preview = await import("./master/preview/route");
const publish = await import("./master/publish/route");
const photos = await import("./photos/route");
const photo = await import("./photos/[id]/route");
const { SESSION_COOKIE, createSession } = await import("@/auth/session");
const { NOT_ADMIN_MESSAGE, NOT_ALLOWED_MESSAGE } = await import("@/auth/admin");
const { setRequireSignIn } = await import("@/store/staff");
const { signInAsStaff } = await import("@/auth/test-people");
const { resetNamedRateLimiters } = await import("@/server/rate-limit");

// Expected texts, written out here rather than taken from the code under test.
const INVALID_INPUT = "Some values could not be saved. Check them and try again.";
const NOT_A_PHOTO = "Use a JPG, PNG or WebP photo.";
const PHOTO_TOO_LARGE = "That photo is too large (max 20 MB).";
const CROSS_SITE = "Cross-site upload refused.";
const MASTER = "ACI_CB_Media_Billboard_Master_Sheet_02_Nov_Updated_2026.xlsx";
const PHOTO_CAP = 4 * 1024 * 1024 + 64 * 1024;

const opened: Store[] = [];
afterAll(() => { for (const s of opened.splice(0)) s.$client.close(); });

const hex = (n: number): string => n.toString(16).padStart(32, "0");
const A = hex(0xa);
const site = (id: string, over: Partial<OohSite> = {}): OohSite => ({
  id, sl: 1, location: "Gulshan 1", city: "Dhaka", brand: "", size: "", start: "", end: "", cost: null, vendor: "",
  lat: null, lng: null, photos: [], ...over,
});
const seed = async (sites: OohSite[]) => (await publishVersion(h.store, { ...sitesVersion(sites, "seed"), source: "manual" })).versionId;
const versions = async () => (await listHistory(h.store)).length;

const PNG = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 13, 1, 2, 3]);
const GIF = new Uint8Array([...Buffer.from("GIF89a"), 1, 0, 1, 0, 0, 0]);

async function multipart(fd: FormData) {
  const res = new Response(fd);
  return { type: res.headers.get("content-type")!, body: Buffer.from(await res.arrayBuffer()) };
}
async function post(path: string, fd: FormData, extra: Record<string, string> = {}, length?: string) {
  const { type, body } = await multipart(fd);
  const headers: Record<string, string> = { "content-type": type, host: "app.test", "content-length": length ?? String(body.length), ...extra };
  return new Request(`http://app.test${path}`, { method: "POST", headers, body });
}
/** A request whose body throws if anything reads it. */
function unreadable(path: string, extra: Record<string, string> = {}) {
  const state = { pulled: false };
  const body = new ReadableStream({ pull() { state.pulled = true; throw new Error("body was read"); } }, { highWaterMark: 0 });
  const req = new Request(`http://app.test${path}`, {
    method: "POST", headers: { "content-type": "multipart/form-data; boundary=x", "content-length": "10", host: "app.test", ...extra }, body, duplex: "half",
  } as RequestInit);
  return { req, state };
}
const masterForm = (decisions?: unknown, ...files: File[]) => {
  const fd = new FormData();
  for (const f of files.length ? files : [new File([new Uint8Array(clientFile(MASTER))], MASTER)]) fd.append("files", f);
  if (decisions !== undefined) fd.set("decisions", typeof decisions === "string" ? decisions : JSON.stringify(decisions));
  return fd;
};
const photoForm = (base: number | null, siteId: string, bytes: Uint8Array<ArrayBuffer>, clientType = "image/png") => {
  const fd = new FormData();
  fd.set("siteId", siteId);
  fd.set("baseVersionId", base === null ? "" : String(base));
  fd.set("photo", new File([bytes], "p.png", { type: clientType }));
  return fd;
};
const asAdmin = async () => { h.jar.set(SESSION_COOKIE, (await createSession(h.store)).token); };
const getPhotoRes = (id: string, headers: Record<string, string> = {}) =>
  photo.GET(new Request(`http://app.test/api/ooh/photos/${id}`, { headers }), { params: Promise.resolve({ id }) });

beforeEach(async () => { h.store = await createTestStore(); opened.push(h.store); h.jar.clear(); h.revalidated = []; resetNamedRateLimiters(); });

const POSTS = [
  ["preview", "/api/ooh/master/preview", () => preview.POST],
  ["publish", "/api/ooh/master/publish", () => publish.POST],
  ["photos", "/api/ooh/photos", () => photos.POST],
] as const;

describe("OOH write routes: refusals before the body is read", () => {
  it.each(POSTS)("%s refuses a viewer, never reads the body and changes nothing", async (_name, path, route) => {
    await seed([site(A)]);
    const { req, state } = unreadable(path);
    const res = await route()(req);
    expect(res.status).toBe(403);
    expect(await res.json()).toEqual({ error: NOT_ADMIN_MESSAGE });
    expect(res.headers.get("cache-control")).toBe("no-store");
    expect(state.pulled).toBe(false);
    expect(await versions()).toBe(1);
    expect(h.revalidated).toEqual([]);
  });

  it.each(POSTS)("%s refuses an editor (admin only), never reads the body and changes nothing", async (_name, path, route) => {
    await seed([site(A)]);
    await signInAsStaff(h.store, h.jar, { role: "editor", sections: ["campaign"] });
    const { req, state } = unreadable(path);
    const res = await route()(req);
    expect(res.status).toBe(403);
    expect(await res.json()).toEqual({ error: NOT_ALLOWED_MESSAGE });
    expect(state.pulled).toBe(false);
    expect(await versions()).toBe(1);
  });

  it.each(POSTS)("%s 401s a visitor once Require sign-in is on, before reading the body", async (_name, path, route) => {
    await setRequireSignIn(h.store, true);
    const { req, state } = unreadable(path);
    const res = await route()(req);
    expect(res.status).toBe(401);
    expect(await res.json()).toEqual({ error: "Please sign in." });
    expect(state.pulled).toBe(false);
  });

  it.each(POSTS)("%s refuses a cross-site request from the admin before reading the body", async (_name, path, route) => {
    await asAdmin();
    const { req, state } = unreadable(path, { origin: "http://evil.test" });
    const res = await route()(req);
    expect(res.status).toBe(403);
    expect(await res.json()).toEqual({ error: CROSS_SITE });
    expect(state.pulled).toBe(false);
  });
});

describe("POST /api/ooh/photos", () => {
  it("adds a PNG to the site as a new version, with a same-origin request", async () => {
    await asAdmin();
    const base = await seed([site(A)]);
    const res = await photos.POST(await post("/api/ooh/photos", photoForm(base, A, PNG, "image/gif"), { origin: "http://app.test" }));
    expect(res.status).toBe(200);
    expect(res.headers.get("cache-control")).toBe("no-store");
    const j = await res.json();
    expect(j).toEqual({ error: null, ok: true, versionId: expect.any(Number), photoId: expect.stringMatching(/^[0-9a-f]{32}$/) });
    const active = await getActiveData<OohSite[]>(h.store, OOH_SITES_KEY);
    expect(active?.versionId).toBe(j.versionId);
    expect(active?.data[0].photos).toEqual([j.photoId]);
    expect(await getPhoto(h.store, j.photoId)).toEqual({ type: "image/png", bytes: Buffer.from(PNG) });
    expect(h.revalidated).toEqual(["/ooh", "/data-entry"]);
  });

  it("refuses a GIF, whatever type the browser claims", async () => {
    await asAdmin();
    const base = await seed([site(A)]);
    const res = await photos.POST(await post("/api/ooh/photos", photoForm(base, A, GIF)));
    expect(res.status).toBe(400);
    expect(await res.json()).toEqual({ error: NOT_A_PHOTO });
    expect(await versions()).toBe(1);
  });

  it("refuses a form with no photo file", async () => {
    await asAdmin();
    const base = await seed([site(A)]);
    const fd = photoForm(base, A, PNG);
    fd.set("photo", "not a file");
    const res = await photos.POST(await post("/api/ooh/photos", fd));
    expect(res.status).toBe(400);
    expect(await res.json()).toEqual({ error: NOT_A_PHOTO });
  });

  it("refuses a Content-Length over the photo cap", async () => {
    await asAdmin();
    const base = await seed([site(A)]);
    const res = await photos.POST(await post("/api/ooh/photos", photoForm(base, A, PNG), {}, String(PHOTO_CAP + 1)));
    expect(res.status).toBe(413);
    expect(await res.json()).toEqual({ error: PHOTO_TOO_LARGE });
    expect(await versions()).toBe(1);
  });

  it("cuts off a body that grows past the cap while streaming, whatever it claimed", async () => {
    await asAdmin();
    const chunk = new Uint8Array(1024 * 1024);
    let sent = 0;
    const body = new ReadableStream({ pull(c) { sent++; if (sent > 10) c.close(); else c.enqueue(chunk); } }, { highWaterMark: 0 });
    const req = new Request("http://app.test/api/ooh/photos", {
      method: "POST", headers: { "content-type": "multipart/form-data; boundary=x", "content-length": "1000", host: "app.test" }, body, duplex: "half",
    } as RequestInit);
    const res = await photos.POST(req);
    expect(res.status).toBe(413);
    expect(await res.json()).toEqual({ error: PHOTO_TOO_LARGE });
    expect(sent).toBeLessThan(10);
  });

  it("refuses an unknown site and a stale version with plain messages", async () => {
    await asAdmin();
    const base = await seed([site(A)]);
    const unknown = await photos.POST(await post("/api/ooh/photos", photoForm(base, hex(0xc), PNG)));
    expect(unknown.status).toBe(400);
    expect(await unknown.json()).toEqual({ error: "That site isn't on the list any more. Reload and try again." });
    const stale = await photos.POST(await post("/api/ooh/photos", photoForm(null, A, PNG)));
    expect(stale.status).toBe(400);
    expect(await stale.json()).toEqual({ error: STALE_MESSAGE });
    expect(await versions()).toBe(1);
  });

  it("refuses a base version that isn't a number with the plain message", async () => {
    await asAdmin();
    await seed([site(A)]);
    const fd = photoForm(null, A, PNG);
    fd.set("baseVersionId", "1; DROP TABLE");
    const res = await photos.POST(await post("/api/ooh/photos", fd));
    expect(res.status).toBe(400);
    expect(await res.json()).toEqual({ error: INVALID_INPUT });
  });
});

describe("GET /api/ooh/photos/:id", () => {
  const ID = hex(0xabc77);

  it("serves a stored photo to anyone, with its stored type and safe headers", async () => {
    await savePhoto(h.store, { id: ID, type: "image/png", bytes: Buffer.from(PNG) });
    const res = await getPhotoRes(ID);
    expect(res.status).toBe(200);
    expect(Buffer.from(await res.arrayBuffer())).toEqual(Buffer.from(PNG));
    expect(res.headers.get("content-type")).toBe("image/png");
    expect(res.headers.get("x-content-type-options")).toBe("nosniff");
    // Five minutes, not for good: a person who loses the Campaign section must stop seeing cached photos soon.
    expect(res.headers.get("cache-control")).toBe("private, max-age=300");
    expect(res.headers.get("content-security-policy")).toBe("default-src 'none'; img-src 'self'");
  });

  it("follows the OOH page: a person with Campaign gets it, one without is refused, a visitor needs to sign in when required", async () => {
    await savePhoto(h.store, { id: ID, type: "image/png", bytes: Buffer.from(PNG) });
    await signInAsStaff(h.store, h.jar, { role: "viewer", sections: ["campaign"] });
    expect((await getPhotoRes(ID)).status).toBe(200);
    await signInAsStaff(h.store, h.jar, { id: "ACI-2", role: "editor", sections: ["billing"] });
    const res = await getPhotoRes(ID);
    expect(res.status).toBe(403);
    expect(await res.text()).toBe("You do not have access to this page.");
    h.jar.clear();
    await setRequireSignIn(h.store, true);
    expect((await getPhotoRes(ID)).status).toBe(401);
  });

  it.each([
    ["a short id", "abc"],
    ["upper-case hex", ID.toUpperCase()],
    ["a path", "..%2F..%2Fetc%2Fpasswd"],
    ["33 characters", `${ID}0`],
  ])("404s for %s before opening the store", async (_name, id) => {
    await savePhoto(h.store, { id: ID, type: "image/png", bytes: Buffer.from(PNG) });
    h.storeCalls = 0;
    const res = await getPhotoRes(id);
    expect(res.status).toBe(404);
    expect(await res.text()).toBe("Not found.");
    expect(h.storeCalls).toBe(0);
  });

  it("404s for an unknown id", async () => {
    const res = await getPhotoRes(hex(0x78));
    expect(res.status).toBe(404);
    expect(await res.text()).toBe("Not found.");
    expect(res.headers.get("cache-control")).toBe("no-store");
  });
  // 1200 a minute: an office behind one shared address, each person's page loading up to 40 thumbnails, stays well under.
  it("allows 1200 requests a minute from one client, then refuses with 429 before opening the store", async () => {
    await savePhoto(h.store, { id: ID, type: "image/png", bytes: Buffer.from(PNG) });
    // The client varies the leftmost entry each time; the proxy's appended address is what counts.
    const ip = (i = 0) => ({ "x-forwarded-for": `10.9.${i >> 8}.${i & 255}, 203.0.113.41` });
    for (let i = 0; i < 1199; i++) expect((await getPhotoRes("bad", ip(i))).status).toBe(404);
    expect((await getPhotoRes(ID, ip(1199))).status).toBe(200); // the 1200th
    h.storeCalls = 0;
    const res = await getPhotoRes(ID, ip(1200));
    expect(res.status).toBe(429);
    expect(await res.text()).toBe("Too many requests. Try again in a minute.");
    expect(res.headers.get("cache-control")).toBe("no-store");
    expect(Number(res.headers.get("retry-after"))).toBeGreaterThanOrEqual(1);
    expect(Number(res.headers.get("retry-after"))).toBeLessThanOrEqual(60);
    expect(h.storeCalls).toBe(0);
    // Another client is counted on its own.
    expect((await getPhotoRes(ID, { "x-forwarded-for": "10.9.0.1, 203.0.113.42" })).status).toBe(200);
  });

  it("starts each test with a fresh limit", async () => {
    // The test above used up 203.0.113.41's minute; beforeEach resets the route's limiter.
    await savePhoto(h.store, { id: ID, type: "image/png", bytes: Buffer.from(PNG) });
    expect((await getPhotoRes(ID, { "x-forwarded-for": "203.0.113.41" })).status).toBe(200);
  });
});

describe("master sheet routes", () => {
  it("refuses two files", async () => {
    await asAdmin();
    const book = new File([new Uint8Array(makeXlsx([{ name: "S", rows: [["a"]] }]))], "a.xlsx");
    for (const [route, path] of [[preview.POST, "/api/ooh/master/preview"], [publish.POST, "/api/ooh/master/publish"]] as const) {
      const res = await route(await post(path, masterForm({ baseVersionId: null, newBrands: [] }, book, book)));
      expect(res.status).toBe(400);
      expect(await res.json()).toEqual({ error: "Choose one master sheet." });
    }
    expect(await versions()).toBe(0);
  });

  it("refuses a file that isn't the master sheet", async () => {
    await asAdmin();
    const book = new File([new Uint8Array(makeXlsx([{ name: "S", rows: [["a"]] }]))], "a.xlsx");
    const res = await preview.POST(await post("/api/ooh/master/preview", masterForm(undefined, book)));
    expect(res.status).toBe(400);
    expect(await res.json()).toEqual({ error: "This isn't the Billboard master sheet. Choose the ACI CB Media Billboard Master Sheet (.xlsx)." });
  });
});

describe("master sheet publish refusals, on a small sheet built here", () => {
  const H = ["Sl. No", "OOH Location", "Present display/Brand", "Size", "Bill Board Period", null, "Present Amount (inc. VAT)", "Vendor", "Latitude", "Longitude"];
  const small = () => new File([new Uint8Array(makeXlsx([{ name: "Master File", rows: [H,
    [1, "Trishal, Mymensingh", "ACI Pure Salt", "W 10' x H 6'", null, null, 1000, "Sadaf Ad", 24.5, 90.3],
  ] }]))], "master.xlsx");

  it("publishes the small sheet, so the refusals below are about the decisions", async () => {
    await asAdmin();
    const res = await publish.POST(await post("/api/ooh/master/publish", masterForm({ baseVersionId: null, newBrands: [] }, small())));
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ error: null, ok: true, versionId: expect.any(Number), summary: "Master sheet: 0 updated, 1 new, 0 kept." });
  });

  it.each([
    ["no decisions field", undefined],
    ["decisions that aren't JSON", "{bad json"],
    ["decisions of the wrong shape", { baseVersionId: "x", newBrands: [] }],
  ])("refuses %s with the plain message and writes nothing", async (_name, decisions) => {
    await asAdmin();
    const res = await publish.POST(await post("/api/ooh/master/publish", masterForm(decisions, small())));
    expect(res.status).toBe(400);
    expect(await res.json()).toEqual({ error: INVALID_INPUT });
    expect(await versions()).toBe(0);
    expect(h.revalidated).toEqual([]);
  });

  it("refuses a publish from a stale version", async () => {
    await asAdmin();
    await publish.POST(await post("/api/ooh/master/publish", masterForm({ baseVersionId: null, newBrands: [] }, small())));
    h.revalidated = [];
    const res = await publish.POST(await post("/api/ooh/master/publish", masterForm({ baseVersionId: null, newBrands: [] }, small())));
    expect(res.status).toBe(400);
    expect(await res.json()).toEqual({ error: STALE_MESSAGE });
    expect(await versions()).toBe(1);
    expect(h.revalidated).toEqual([]);
  });
});

describe.skipIf(!hasClientFiles)("master sheet routes with his sheet", () => {
  it("previews his 40 sites as new and writes nothing", async () => {
    await asAdmin();
    const res = await preview.POST(await post("/api/ooh/master/preview", masterForm()));
    expect(res.status).toBe(200);
    expect(res.headers.get("cache-control")).toBe("no-store");
    const j = await res.json();
    expect(j).toMatchObject({ error: null, ok: true, preview: { fileName: MASTER, rows: 40, added: 40, updated: 0, kept: 0, baseVersionId: null } });
    expect(await versions()).toBe(0);
  });

  it("publishes, and Upload History lists it with his file", async () => {
    await asAdmin();
    const res = await publish.POST(await post("/api/ooh/master/publish", masterForm({ baseVersionId: null, newBrands: [] })));
    expect(res.status).toBe(200);
    const j = await res.json();
    expect(j).toEqual({ error: null, ok: true, versionId: expect.any(Number), summary: "Master sheet: 0 updated, 40 new, 0 kept." });
    const [row] = await listHistory(h.store);
    expect(row).toMatchObject({ versionId: j.versionId, datasetKey: OOH_SITES_KEY, source: "upload", fileName: MASTER });
    expect(Buffer.compare((await getFile(h.store, row.fileId!))!.bytes, clientFile(MASTER))).toBe(0);
    expect(h.revalidated).toEqual(["/ooh", "/data-entry"]);
  });
});

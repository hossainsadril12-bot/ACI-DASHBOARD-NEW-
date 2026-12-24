// Checks a running server the way a visitor uses it, over its real address. Only for a server with made-up data:
// it signs in, uploads and publishes a small test file. The workflow runs it against the image behind Caddy.
//   tsx scripts/server/smoke.ts <first|again|restored|closed|limit> <address> <state file>
//   first:    pages, files, sign-in, a large upload, publish, PDF, Excel and backup downloads. Writes the state file.
//   again:    after a restart: the same session and the same data are still there.
//   restored: after a restore: old sessions are gone, sign-in works, the data is there.
//   closed:   a visitor is sent to Sign in from every page, also one who sends Next the key PREVIEW_ID to skip the gate.
//   limit:    a made-up X-Forwarded-For does not get around the sign-in limit. Blocks this address for 10 minutes.
// Signs in with SMOKE_USER and SMOKE_PASSWORD.
import assert from "node:assert/strict";
import { createHash, randomBytes } from "node:crypto";
import fs from "node:fs";
import JSZip from "jszip";
import { makeXlsx } from "../../src/lib/ingest/test-workbooks";

const [mode, address, stateFile] = process.argv.slice(2);
if (!mode || !address || !stateFile) throw new Error("Usage: smoke.ts <first|again|restored|closed|limit> <address> <state file>");
const origin = new URL(address).origin;
const { SMOKE_USER = "", SMOKE_PASSWORD = "" } = process.env;

type State = { cookie: string; sourceSha: string };
let cookie = "";
const ok = (what: string) => console.log(`ok   ${what}`);
const sha = (b: Uint8Array) => createHash("sha256").update(b).digest("hex");
const get = (path: string, init: RequestInit = {}) =>
  fetch(origin + path, { redirect: "manual", ...init, headers: { ...(cookie ? { cookie } : {}), ...(init.headers as Record<string, string> | undefined) } });
async function bytes(path: string, status = 200): Promise<Buffer> {
  const res = await get(path);
  const body = Buffer.from(await res.arrayBuffer());
  assert.equal(res.status, status, `${path}: ${res.status} ${body.subarray(0, 200)}`);
  return body;
}

const unescape = (s: string) => s.replace(/&quot;/g, '"').replace(/&#x27;/g, "'").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&amp;/g, "&");
/** Sends the sign-in form as a browser without JavaScript does: the server action's own hidden fields plus the two boxes. */
async function sendSignIn(user: string, password: string, headers: Record<string, string> = {}): Promise<Response> {
  const html = await (await get("/sign-in")).text();
  const fd = new FormData();
  for (const [input] of html.matchAll(/<input[^>]*type="hidden"[^>]*>/g)) {
    const name = /name="([^"]*)"/.exec(input)?.[1];
    if (name) fd.append(unescape(name), unescape(/value="([^"]*)"/.exec(input)?.[1] ?? ""));
  }
  fd.append("user", user);
  fd.append("password", password);
  return get("/sign-in", { method: "POST", body: fd, headers: { origin, ...headers } });
}
async function signIn() {
  const res = await sendSignIn(SMOKE_USER, SMOKE_PASSWORD);
  assert.equal(res.status, 303, `sign-in answered ${res.status}`);
  const set = res.headers.getSetCookie().find((c) => /httponly/i.test(c)) ?? "";
  assert.match(set, /; *secure/i);
  assert.match(set, /; *samesite=lax/i);
  cookie = set.split(";")[0];
  assert.equal((await get("/api/backup", { method: "HEAD" })).status, 200);
  ok("sign-in works and gives a secure cookie");
}

const PAGES = ["/", "/calendar", "/ooh", "/plan", "/billing/sheet", "/businesses", "/data-entry", "/settings/users"];
/** Open to a visitor: the public pages, and addresses with a dot, which the proxy skips. They show the page frame with no data. */
const FRAME_ONLY = ["/sign-in", "/sign-in/reset", "/no-access", "/a.b", "/businesses/test-business.rsc", "/businesses/test-business.x"];
const DATA = ["Test Business", "Test Brand", "Data updated"];
/** The ways a request can tell Next that it is Next's own (checkIsOnDemandRevalidate, tryGetPreviewData, getPreviouslyRevalidatedTags). */
const selfTrust = (id: string): Record<string, string>[] => [
  { "x-prerender-revalidate": id },
  { "x-prerender-revalidate": id, "x-prerender-revalidate-if-generated": "1" },
  { "x-next-revalidated-tags": "x", "x-next-revalidate-tag-token": id },
  { cookie: `__prerender_bypass=${id}` },
];
/** No visitor reads a page. The setting in the store is never turned on here: the server itself must require sign-in. */
async function closed() {
  const { PREVIEW_ID = "" } = process.env;
  cookie = "";
  const plain: Record<string, string>[] = [{}, { rsc: "1" }];
  for (const trust of [{}, ...(PREVIEW_ID ? selfTrust(PREVIEW_ID) : [])]) {
    for (const page of PAGES) {
      for (const extra of plain) {
        const headers = { ...trust, ...extra };
        const res = await get(page, { headers });
        const body = await res.text();
        const what = `${page} with ${Object.keys(headers).join(", ") || "no extra header"}`;
        assert.equal(res.status, 307, `${what}: ${res.status}`);
        assert.equal(new URL(res.headers.get("location") ?? "", origin).pathname, "/sign-in", what);
        for (const text of DATA) assert.ok(!body.includes(text), `${what} shows "${text}"`);
      }
    }
  }
  for (const file of ["/api/download/calendar/xlsx", "/api/download/source/calendar"]) await bytes(file, 401);
  for (const page of FRAME_ONLY) {
    for (const headers of plain) {
      const body = await (await get(page, { headers })).text();
      for (const text of DATA) assert.ok(!body.includes(text), `${page} shows "${text}"`);
    }
  }
  ok(`a visitor is sent to Sign in and gets no file${PREVIEW_ID ? ", also with a preview key" : ""}`);
}

/** An Activity Calendar with made-up names. `padding` bytes of noise inside the file make it large. */
async function calendar(padding = 0): Promise<File> {
  const book = makeXlsx([{ name: "Nov'26", rows: [
    ["CB Media Activity Nov'26"], ["Business", "Brand", "Media"], [null, null, "TV", "Digital", "Print", "OOH", "Total"],
    ["Test Business", "Test Brand", 1, 0.5, 0, 0, 1.5], ["Grand Total", null, 1, 0.5, 0, 0, 1.5],
  ] }]);
  let out: Uint8Array<ArrayBuffer> = new Uint8Array(book);
  if (padding) {
    const zip = await JSZip.loadAsync(book);
    zip.file("xl/media/noise.bin", randomBytes(padding));
    out = new Uint8Array(await zip.generateAsync({ type: "arraybuffer" }));
  }
  return new File([out], "smoke-calendar.xlsx");
}
async function upload(step: "preview" | "publish", file: File) {
  const fd = new FormData();
  fd.append("files", file);
  fd.append("decisions-0", JSON.stringify({ businesses: [{ name: "Test Business", action: "new" }], brands: [] }));
  const res = await get(`/api/uploads/${step}`, { method: "POST", body: fd, headers: { origin } });
  const body = await res.json();
  assert.equal(res.status, 200, `${step}: ${res.status} ${JSON.stringify(body)}`);
  return body;
}

async function first() {
  const page = await get("/sign-in");
  const html = await page.text();
  assert.equal(page.status, 200);
  assert.match(page.headers.get("strict-transport-security") ?? "", /max-age=\d+/);
  assert.equal(page.headers.get("x-content-type-options"), "nosniff");
  assert.equal(page.headers.get("x-frame-options"), "DENY");
  assert.match(page.headers.get("content-security-policy") ?? "", /frame-ancestors 'none'/);
  ok("Sign in answers with the security headers");
  for (const kind of ["css", "js"]) {
    const path = new RegExp(`/_next/static/[^"\\\\]+\\.${kind}`).exec(html)?.[0];
    assert.ok(path, `no ${kind} file on the page`);
    assert.ok((await bytes(path)).length > 100);
    ok(`${kind} file: ${path}`);
  }
  assert.ok([401, 403].includes((await get("/api/backup")).status), "a visitor must not get a backup");
  ok("a visitor cannot download a backup");
  await closed();

  await signIn();
  const big = await calendar(12 * 1024 * 1024);
  const { previews } = await upload("preview", big);
  assert.equal(previews[0].canPublish, true, JSON.stringify(previews[0]));
  assert.equal(previews[0].sizeBytes, big.size);
  ok(`a ${(big.size / 1024 / 1024).toFixed(1)} MB upload arrives whole`);
  await upload("publish", big);
  ok("publish");

  const pdf = await bytes("/api/download/calendar/pdf");
  assert.equal(pdf.subarray(0, 5).toString(), "%PDF-");
  assert.ok(pdf.includes("/FontFile2") || pdf.includes("/FontFile3"), "the PDF has no embedded font");
  ok(`PDF, ${pdf.length} bytes, fonts inside`);
  const xlsx = await bytes("/api/download/calendar/xlsx");
  assert.ok((await JSZip.loadAsync(xlsx)).file("xl/workbook.xml"));
  ok(`Excel, ${xlsx.length} bytes`);
  const source = await bytes("/api/download/source/calendar");
  assert.equal(sha(source), sha(new Uint8Array(await big.arrayBuffer())));
  ok("the uploaded file comes back byte for byte");
  const backup = await bytes("/api/backup");
  assert.equal(backup.subarray(0, 15).toString(), "SQLite format 3");
  ok(`backup download, ${backup.length} bytes`);
  fs.writeFileSync(stateFile, JSON.stringify({ cookie, sourceSha: sha(source) } satisfies State));
}

const state = () => JSON.parse(fs.readFileSync(stateFile, "utf8")) as State;
async function sameData() {
  assert.equal(sha(await bytes("/api/download/source/calendar")), state().sourceSha);
  assert.equal((await bytes("/api/download/calendar/pdf")).subarray(0, 5).toString(), "%PDF-");
  // The same address shows a visitor no data (closed), so it must show some here.
  assert.ok((await bytes("/a.b", 404)).includes("Data updated"), "the frame has no Data updated line for the admin");
  ok("the data is still there");
}
async function again() {
  cookie = state().cookie;
  assert.equal((await get("/api/backup", { method: "HEAD" })).status, 200);
  ok("the session is still there");
  await sameData();
}
async function restored() {
  cookie = state().cookie;
  assert.notEqual((await get("/api/backup", { method: "HEAD" })).status, 200);
  ok("the old session is gone");
  await closed();
  await signIn();
  await sameData();
}

async function limit() {
  const tooMany = async (n: number) =>
    (await (await sendSignIn(`nobody-${n}`, "wrong-password", { "x-forwarded-for": `203.0.113.${n}`, "x-real-ip": `203.0.113.${n}` })).text()).includes("Too many sign-in tries");
  assert.equal(await tooMany(1), false, "the first try must not be blocked");
  let blockedAt = 0;
  for (let n = 2; n <= 25 && !blockedAt; n++) if (await tooMany(n)) blockedAt = n;
  assert.equal(blockedAt, 21, "a made-up X-Forwarded-For got around the limit");
  ok("the sign-in limit holds against a made-up X-Forwarded-For");
}

const modes: Record<string, () => Promise<void>> = { first, again, restored, closed, limit };
const run = modes[mode];
if (!run) throw new Error(`Unknown mode ${mode}`);
run().catch((e: unknown) => {
  console.error("FAILED", e);
  process.exit(1);
});

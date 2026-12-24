import { spawn } from "node:child_process";
import http from "node:http";
import type { AddressInfo } from "node:net";
import { afterEach, describe, expect, it } from "vitest";
import { SESSION_COOKIE } from "../../src/auth/session";

/** A pretend app that requires sign-in: like the real one it reads its store only when a session cookie comes with the request. */
let server: http.Server;
async function health(app: { storeWorks: boolean; signIn?: number }): Promise<number | null> {
  server = http.createServer((req, res) => {
    const reads = new RegExp(`(^|; )${SESSION_COOKIE}=[^;]+`).test(req.headers.cookie ?? "");
    if (req.url === "/sign-in") res.statusCode = app.signIn ?? 200;
    else if (req.url === "/api/backup" && req.method === "HEAD") res.statusCode = reads && !app.storeWorks ? 500 : 401;
    else res.statusCode = 404;
    res.end();
  });
  await new Promise<void>((r) => server.listen(0, "127.0.0.1", r));
  const { port } = server.address() as AddressInfo;
  const child = spawn(process.execPath, ["scripts/server/health.mjs"], { env: { ...process.env, PORT: String(port) }, stdio: "ignore" });
  return new Promise((r) => child.on("close", r));
}
afterEach(() => new Promise((r) => server.close(r)));

describe("the health check", () => {
  it("passes when Sign in answers and the store can be read", async () => {
    expect(await health({ storeWorks: true })).toBe(0);
  });
  it("fails when the store breaks later, also with sign-in required", async () => {
    expect(await health({ storeWorks: false })).toBe(1);
  });
  it("fails when Sign in does not answer", async () => {
    expect(await health({ storeWorks: true, signIn: 500 })).toBe(1);
  });
});

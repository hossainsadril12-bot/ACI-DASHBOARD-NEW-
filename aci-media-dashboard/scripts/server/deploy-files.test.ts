import fs from "node:fs";
import { describe, expect, it } from "vitest";

// The safety settings of the server package that a later edit could drop without anything else failing.
const file = (name: string) => fs.readFileSync(name, "utf8").replace(/\r/g, "");
const compose = file("deploy/compose.yml");
const caddy = file("deploy/Caddyfile");
/** One service's block in compose.yml. */
const service = (name: string) => new RegExp(`^  ${name}:\n((?:    .*\n|\n)+)`, "m").exec(compose)?.[1] ?? "";

describe("compose.yml", () => {
  it("requires sign-in on the server, whatever the store says", () => {
    expect(service("app")).toMatch(/^ {6}REQUIRE_SIGN_IN: "1"/m);
  });
  it("gives the commands that show a password or a recovery code a service that keeps no log", () => {
    const tools = service("tools");
    expect(tools).toMatch(/^ {4}logging: \{ driver: none \}/m);
    expect(tools).toMatch(/^ {4}profiles: \[tools\]/m);
    expect(tools).toMatch(/^ {4}restart: "no"/m);
  });
  // "up --wait" in update.sh fails on a service whose health check is switched off. tools never starts by itself.
  it("checks the health of the backup service, and never switches a check off in a service that starts by itself", () => {
    expect(service("backup")).toMatch(/^ {4}healthcheck: \{ test: \["CMD", "test", "-w", "\/backups"\] \}/m);
    for (const name of ["app", "backup", "caddy"]) expect(service(name)).not.toContain("disable: true");
  });
  it("opens ports only for caddy", () => {
    expect(compose.match(/^ {4}ports:/gm)).toHaveLength(1);
    expect(service("caddy")).toContain("ports:");
  });
});

describe("Caddyfile", () => {
  it.each(["X-Prerender-Revalidate", "X-Prerender-Revalidate-If-Generated", "X-Next-Revalidated-Tags", "X-Next-Revalidate-Tag-Token"])(
    "drops %s from every request",
    (name) => {
      expect(caddy).toMatch(new RegExp(`^\\s*request_header -${name}$`, "m"));
    },
  );
});

it("pins both base images by digest", () => {
  expect(file("Dockerfile")).toMatch(/^FROM node:[\w.-]+@sha256:[0-9a-f]{64} AS base$/m);
  expect(compose).toMatch(/image: caddy:[\w.-]+@sha256:[0-9a-f]{64}$/m);
});

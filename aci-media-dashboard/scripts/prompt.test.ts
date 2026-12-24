import { spawnSync } from "node:child_process";
import path from "node:path";
import { PassThrough } from "node:stream";
import { describe, expect, it } from "vitest";
import { MISMATCH_MESSAGE } from "../src/app/change-password/messages";
import { verifyPassword } from "../src/auth/password";
import { passwordReader } from "./prompt";

const TYPED = "typed-in-only-here-1";

/** A pretend terminal: what is typed goes in, what the screen shows comes out. */
function terminal() {
  const raw: boolean[] = [];
  const stdin = Object.assign(new PassThrough(), {
    isTTY: true,
    setRawMode: (on: boolean) => {
      raw.push(on);
    },
  });
  const screen: string[] = [];
  const show = (s: string) => {
    screen.push(s);
  };
  return { stdin: stdin as unknown as NodeJS.ReadStream, type: (s: string) => stdin.write(s), show, screen, raw };
}

describe("passwordReader", () => {
  it("on a terminal shows the question but never what is typed, and turns echo back on", async () => {
    const t = terminal();
    const reader = passwordReader(t.stdin, t.show);
    const answer = reader.ask("Password: ");
    t.type(`${TYPED}\r`);
    expect(await answer).toBe(TYPED);
    reader.close();
    expect(t.screen.join("")).toBe("Password: \n");
    expect(t.raw).toEqual([true, false]);
  });

  it("from a pipe takes one line per question", async () => {
    const pipe = new PassThrough();
    const reader = passwordReader(pipe as unknown as NodeJS.ReadStream, () => {});
    pipe.write("one\ntwo\n");
    expect(await reader.ask("a")).toBe("one");
    expect(await reader.ask("b")).toBe("two");
    reader.close();
  });
});

describe("hash-password", () => {
  const run = (input: string) =>
    spawnSync(process.execPath, [path.resolve("node_modules/tsx/dist/cli.mjs"), "scripts/hash-password.ts"], { input, encoding: "utf8" });

  it("still takes one piped line, and prints the setting but not the password", async () => {
    const r = run(`${TYPED}\n`);
    expect(r.status, r.stderr).toBe(0);
    const hash = /^ADMIN_PASSWORD_HASH=(bcrypt:[\w-]+)\n$/.exec(r.stdout)?.[1] ?? "";
    expect(await verifyPassword(TYPED, hash)).toBe(true);
    expect(r.stdout + r.stderr).not.toContain(TYPED);
  });
  it("refuses a short password", () => {
    expect(run("short\n").status).toBe(1);
  });
  it("on a terminal asks twice, shows nothing that is typed, and refuses two different passwords", () => {
    const PRETEND_TERMINAL = "data:text/javascript,process.stdin.isTTY=true;process.stdin.setRawMode=()=>process.stdin;";
    const typed = (input: string) =>
      spawnSync(process.execPath, ["--import", PRETEND_TERMINAL, "--import", "tsx", "scripts/hash-password.ts"], { input, encoding: "utf8" });
    const same = typed(`${TYPED}\r${TYPED}\r`);
    expect(same.status, same.stderr).toBe(0);
    expect(same.stdout).toMatch(/^ADMIN_PASSWORD_HASH=bcrypt:[\w-]+\n$/);
    expect(same.stderr).toContain("Repeat it: ");
    expect(same.stdout + same.stderr).not.toContain(TYPED);
    const different = typed(`${TYPED}\r${TYPED}x\r`);
    expect(different.status).toBe(1);
    expect(different.stdout).toBe("");
    expect(different.stderr).toContain(MISMATCH_MESSAGE);
  });
});

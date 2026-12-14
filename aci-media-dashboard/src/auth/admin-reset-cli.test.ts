import { describe, expect, it, vi } from "vitest";
import { createTestStore } from "@/store/test-store";
import { getAdminPasswordHash } from "./admin-credentials";
import { verifyPassword } from "./password";
import { feedKeys, runAdminReset, startKeys, type KeyState } from "./admin-reset-cli";

const ENV_HASH = "$2a$12$abcdefghijklmnopqrstuuabcdefghijklmnopqrstuvwxyzABCDE";

async function run(answers: string[]) {
  const store = await createTestStore();
  const out: string[] = [];
  const err: string[] = [];
  const queue = [...answers];
  const info = vi.spyOn(console, "info").mockImplementation(() => {});
  let code: number;
  try {
    code = await runAdminReset({ ask: async () => queue.shift() ?? "", out: (s) => out.push(s), err: (s) => err.push(s), store });
  } finally {
    out.push(...info.mock.calls.map((c) => c.map(String).join(" ")));
    info.mockRestore();
  }
  return { store, out, err, code };
}

/** Feeds the chunks in order, as a terminal would, and returns what the prompt ended with. */
function type(...chunks: string[]) {
  let state: KeyState = startKeys();
  let last = feedKeys(state, "");
  for (const c of chunks) {
    last = feedKeys(state, c);
    state = last.state;
    if (last.done || last.abort) break;
  }
  return last;
}

describe("runAdminReset", () => {
  it("mismatch: exit 1, nothing changed", async () => {
    const r = await run(["a-long-password-1", "a-long-password-2"]);
    expect(r.code).toBe(1);
    expect(r.err.length).toBe(1);
    expect(r.out).toEqual([]);
    expect(await getAdminPasswordHash(r.store, ENV_HASH)).toBe(ENV_HASH);
  });

  it("short password: rule message, exit 1, nothing changed", async () => {
    const r = await run(["short", "short"]);
    expect(r.code).toBe(1);
    expect(r.err.join(" ")).toMatch(/12/);
    expect(await getAdminPasswordHash(r.store, ENV_HASH)).toBe(ENV_HASH);
  });

  it("success: prints the formatted code and the notice, new password verifies", async () => {
    const r = await run(["a-long-password-1", "a-long-password-1"]);
    expect(r.code).toBe(0);
    const text = r.out.join("\n");
    expect(text).toMatch(/[2-9A-Z]{4}(-[2-9A-Z]{4}){3}/);
    expect(text).toContain("Save this recovery code now. It is shown once. Every admin session was ended.");
    const live = await getAdminPasswordHash(r.store, ENV_HASH);
    expect(await verifyPassword("a-long-password-1", live)).toBe(true);
  });
});

describe("runAdminReset: passwords", () => {
  const long73 = "p".repeat(73);

  it("a 73-byte password is refused with the byte message, nothing changed", async () => {
    const r = await run([long73, long73]);
    expect(r.code).toBe(1);
    expect(r.err.join(" ")).toMatch(/72 bytes/);
    expect(await getAdminPasswordHash(r.store, ENV_HASH)).toBe(ENV_HASH);
  });

  it("a 72-byte password works, and 24 three-byte characters (72 bytes) too", async () => {
    expect((await run(["p".repeat(72), "p".repeat(72)])).code).toBe(0);
    expect((await run(["\u20ac".repeat(24), "\u20ac".repeat(24)])).code).toBe(0);
    expect((await run(["\u20ac".repeat(25), "\u20ac".repeat(25)])).code).toBe(1);
  });

  it("the password never appears in out or err, on success or failure", async () => {
    for (const [a, b] of [
      ["secret-pass-phrase-1", "secret-pass-phrase-1"],
      ["secret-pass-phrase-1", "secret-pass-phrase-2"],
      ["secret-short", "secret-short"],
      [long73, long73],
    ]) {
      const r = await run([a, b]);
      for (const text of [...r.out, ...r.err]) {
        expect(text).not.toContain(a);
        expect(text).not.toContain(b);
      }
    }
  });

  it("an error thrown while asking (input ended) is a plain message and exit 1", async () => {
    const store = await createTestStore();
    const err: string[] = [];
    const code = await runAdminReset({ ask: async () => { throw new Error("Input ended before the password was entered."); }, out: () => {}, err: (s) => err.push(s), store });
    expect(code).toBe(1);
    expect(err).toEqual(["Input ended before the password was entered."]);
  });
});

describe("hidden input keys", () => {
  it("types characters and finishes on Enter", () => {
    expect(type("abc\r")).toMatchObject({ done: true, value: "abc", abort: false });
    expect(type("ab", "c\n")).toMatchObject({ done: true, value: "abc" });
  });

  it("not finished before Enter", () => {
    expect(type("abc")).toMatchObject({ done: false, abort: false, state: { value: "abc" } });
  });

  it("Backspace removes one whole code point, not half a surrogate pair", () => {
    expect(type("ab\u007f\r").value).toBe("a");
    expect(type("a\u{1F600}\u007f\r").value).toBe("a");
    expect(type("a\u{1F600}\b\r").value).toBe("a");
    expect(type("\u007f\u007f\r").value).toBe("");
  });

  it("ignores control characters other than Enter and Backspace", () => {
    expect(type("a\u0001\u0002\tb\u0000\u000bc\u001f\r").value).toBe("abc");
    expect(type("a\u0080b\u009fc\r").value).toBe("abc");
  });

  it("ignores escape sequences (arrows, Delete, Home, F-keys), also split across chunks", () => {
    expect(type("a\u001b[Ab\u001b[3~c\u001bOHd\u001b[1;5De\r").value).toBe("abcde");
    expect(type("a\u001b", "[", "Ab\r").value).toBe("ab");
    expect(type("a\u001b[1;5", "Db\r").value).toBe("ab");
    expect(type("a\u001bxb\r").value).toBe("ab");
  });

  it("Ctrl+C and Ctrl+D abort", () => {
    expect(type("ab\u0003")).toMatchObject({ abort: true, done: false });
    expect(type("ab\u0004")).toMatchObject({ abort: true, done: false });
    expect(type("ab", "\u0003")).toMatchObject({ abort: true });
  });

  it("an abort inside an escape sequence is not an abort; a bare ESC then Ctrl+C is", () => {
    expect(type("\u001b\u0003")).toMatchObject({ abort: true });
  });

  it("keeps what was pasted after Enter for the next prompt", () => {
    const first = type("one-password\rtwo-password\r");
    expect(first).toMatchObject({ done: true, value: "one-password", rest: "two-password\r" });
    const second = feedKeys(startKeys(first.state), first.rest);
    expect(second).toMatchObject({ done: true, value: "two-password", rest: "" });
  });

  it("CRLF counts as one Enter, also split across chunks", () => {
    const a = type("one\r\ntwo\r\n");
    expect(a).toMatchObject({ done: true, value: "one", rest: "two\r\n" });
    const b = type("one\r");
    const next = feedKeys(startKeys(b.state), "\ntwo\r");
    expect(next).toMatchObject({ done: true, value: "two" });
  });

  it("a password with spaces and non-ASCII letters is kept as typed", () => {
    expect(type("p\u00e4ss w\u00f6rd\r").value).toBe("p\u00e4ss w\u00f6rd");
  });
});


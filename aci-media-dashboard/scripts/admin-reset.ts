import path from "node:path";
import { createInterface } from "node:readline";
import { loadEnvConfig } from "@next/env";
import { assertStoreEnv } from "../src/store/assert-store-env";
import { STORE_FILE, openStore, toFileUrl } from "../src/store/client";
import { feedKeys, runAdminReset, startKeys, type KeyState } from "../src/auth/admin-reset-cli";

const ENDED = "Input ended before the password was entered.";

/** Hidden input on a terminal: nothing is echoed. Ctrl+C and Ctrl+D exit 1. The key handling is feedKeys (tested). */
function hiddenReader(): { ask: (prompt: string) => Promise<string>; close: () => void } {
  const stdin = process.stdin;
  let carry = ""; // Typed or pasted after an Enter: it belongs to the next prompt.
  let state: KeyState = startKeys();
  let failed: Error | null = null;
  let wake: (() => void) | null = null;
  const queue: string[] = [];
  const fail = (e: Error) => {
    failed ??= e;
    wake?.();
  };
  stdin.setEncoding("utf8");
  stdin.on("data", (chunk: string) => {
    queue.push(chunk);
    wake?.();
  });
  stdin.on("end", () => fail(new Error(ENDED)));
  stdin.on("error", () => fail(new Error(ENDED)));

  const ask = async (prompt: string): Promise<string> => {
    process.stderr.write(prompt);
    state = startKeys(state);
    stdin.setRawMode(true);
    stdin.resume();
    try {
      for (;;) {
        if (carry === "") {
          if (queue.length === 0) {
            if (failed) throw failed;
            await new Promise<void>((r) => (wake = r));
            wake = null;
            continue;
          }
          carry = queue.shift()!;
        }
        const r = feedKeys(state, carry);
        state = r.state;
        carry = r.rest;
        if (r.abort) {
          process.stderr.write("\n");
          process.exit(1);
        }
        if (r.done) {
          process.stderr.write("\n");
          return r.value;
        }
      }
    } finally {
      stdin.setRawMode(false);
      stdin.pause();
    }
  };
  return { ask, close: () => stdin.pause() };
}

/** Piped input: one line per answer. */
function lineReader(): { ask: (prompt: string) => Promise<string>; close: () => void } {
  const rl = createInterface({ input: process.stdin });
  const lines: string[] = [];
  const waiting: { resolve: (l: string) => void; reject: (e: Error) => void }[] = [];
  let ended = false;
  rl.on("line", (l) => {
    const w = waiting.shift();
    if (w) w.resolve(l);
    else lines.push(l);
  });
  rl.on("close", () => {
    ended = true;
    while (waiting.length) waiting.shift()!.reject(new Error(ENDED));
  });
  return {
    ask: (prompt) => {
      process.stderr.write(prompt + "\n");
      if (lines.length) return Promise.resolve(lines.shift()!);
      if (ended) return Promise.reject(new Error(ENDED));
      return new Promise((resolve, reject) => waiting.push({ resolve, reject }));
    },
    close: () => rl.close(),
  };
}

async function main() {
  loadEnvConfig(process.cwd());
  const { dataDir } = assertStoreEnv(process.env);
  const store = await openStore(toFileUrl(path.join(dataDir, STORE_FILE)));
  try {
    const reader = process.stdin.isTTY ? hiddenReader() : lineReader();
    try {
      process.exitCode = await runAdminReset({
        ask: reader.ask,
        out: (s) => console.log(s),
        err: (s) => console.error(s),
        store,
      });
    } finally {
      reader.close();
    }
  } finally {
    store.$client.close();
  }
}

main().catch((e: unknown) => {
  console.error(e instanceof Error ? e.message : e);
  process.exit(1);
});

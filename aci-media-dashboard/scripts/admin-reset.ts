import path from "node:path";
import { createInterface } from "node:readline";
import { loadEnvConfig } from "@next/env";
import { assertStoreEnv } from "../src/store/assert-store-env";
import { STORE_FILE, openStore, toFileUrl } from "../src/store/client";
import { runAdminReset } from "../src/auth/admin-reset-cli";

/** Hidden input on a terminal: nothing is echoed. Ctrl+C exits 1. */
function askHidden(prompt: string): Promise<string> {
  return new Promise((resolve) => {
    const stdin = process.stdin;
    process.stderr.write(prompt);
    let value = "";
    stdin.setRawMode(true);
    stdin.resume();
    stdin.setEncoding("utf8");
    const onData = (chunk: string) => {
      for (const ch of chunk) {
        if (ch === "\u0003") {
          process.stderr.write("\n");
          process.exit(1);
        } else if (ch === "\r" || ch === "\n") {
          stdin.setRawMode(false);
          stdin.pause();
          stdin.off("data", onData);
          process.stderr.write("\n");
          resolve(value);
          return;
        } else if (ch === "\u007f" || ch === "\b") {
          value = value.slice(0, -1);
        } else {
          value += ch;
        }
      }
    };
    stdin.on("data", onData);
  });
}

/** Piped input: one line per answer. */
function lineReader(): (prompt: string) => Promise<string> {
  const rl = createInterface({ input: process.stdin });
  const lines: string[] = [];
  const waiting: ((l: string) => void)[] = [];
  let ended = false;
  rl.on("line", (l) => (waiting.shift() ?? ((x: string) => lines.push(x)))(l));
  rl.on("close", () => {
    ended = true;
    while (waiting.length) waiting.shift()!("");
  });
  return (prompt) => {
    process.stderr.write(prompt + "\n");
    if (lines.length) return Promise.resolve(lines.shift()!);
    if (ended) return Promise.resolve("");
    return new Promise((r) => waiting.push(r));
  };
}

async function main() {
  loadEnvConfig(process.cwd());
  const { dataDir } = assertStoreEnv(process.env);
  const store = await openStore(toFileUrl(path.join(dataDir, STORE_FILE)));
  try {
    const ask = process.stdin.isTTY ? askHidden : lineReader();
    const code = await runAdminReset({
      ask,
      out: (s) => console.log(s),
      err: (s) => console.error(s),
      store,
    });
    process.exitCode = code;
  } finally {
    store.$client.close();
  }
}

main().catch((e: unknown) => {
  console.error(e instanceof Error ? e.message : e);
  process.exit(1);
});

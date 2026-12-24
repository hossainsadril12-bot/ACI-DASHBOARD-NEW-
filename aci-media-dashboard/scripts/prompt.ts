import { createInterface } from "node:readline";
import { feedKeys, startKeys, type KeyState } from "../src/auth/admin-reset-cli";

// How the server commands ask for a password: hidden on a terminal, one line per question from a pipe.

const ENDED = "Input ended before the password was entered.";

export type PasswordReader = { ask: (prompt: string) => Promise<string>; close: () => void };

/** Hidden input on a terminal: nothing is echoed. Ctrl+C and Ctrl+D exit 1. The key handling is feedKeys (tested). */
function hiddenReader(stdin: NodeJS.ReadStream, show: (s: string) => void): PasswordReader {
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
    show(prompt);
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
          show("\n");
          process.exit(1);
        }
        if (r.done) {
          show("\n");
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
function lineReader(stdin: NodeJS.ReadStream, show: (s: string) => void): PasswordReader {
  const rl = createInterface({ input: stdin });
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
      show(prompt + "\n");
      if (lines.length) return Promise.resolve(lines.shift()!);
      if (ended) return Promise.reject(new Error(ENDED));
      return new Promise((resolve, reject) => waiting.push({ resolve, reject }));
    },
    close: () => rl.close(),
  };
}

/** The questions go to stderr, so a command's own output stays clean. */
export function passwordReader(
  stdin: NodeJS.ReadStream = process.stdin,
  show: (s: string) => void = (s) => void process.stderr.write(s),
): PasswordReader {
  return stdin.isTTY ? hiddenReader(stdin, show) : lineReader(stdin, show);
}

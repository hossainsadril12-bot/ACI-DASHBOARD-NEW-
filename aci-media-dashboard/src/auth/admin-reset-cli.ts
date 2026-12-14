import type { Store } from "@/store/client";
import { MISMATCH_MESSAGE } from "@/app/change-password/messages";
import { formatCode } from "./recovery-code";
import { checkPasswordRules } from "./password";
import { serverResetAdmin } from "./reset-admin";

export const NOTICE = "Save this recovery code now. It is shown once. Every admin session was ended.";

/** Where the hidden-input reader is: what is typed so far, whether it is inside an escape sequence, and whether the last key was CR. */
export type KeyState = { value: string; esc: "none" | "esc" | "csi" | "ss3"; afterCr: boolean };
export type KeyResult = { state: KeyState; value: string; done: boolean; abort: boolean; rest: string };

/** A fresh prompt. `prev` carries over only "the last key was CR", so a CRLF split across chunks is one Enter. */
export const startKeys = (prev?: KeyState): KeyState => ({ value: "", esc: "none", afterCr: prev?.afterCr ?? false });

/**
 * The pure key handling of the hidden prompt. Enter finishes the line (CRLF is one Enter) and the rest of the chunk is
 * handed back for the next prompt. Ctrl+C and Ctrl+D abort. Backspace removes one whole code point. Other control
 * characters and escape sequences (arrows, Delete, F-keys) are ignored.
 */
export function feedKeys(from: KeyState, chunk: string): KeyResult {
  let { value, esc, afterCr } = from;
  const chars = Array.from(chunk);
  const result = (i: number, done: boolean, abort: boolean): KeyResult => ({
    state: { value, esc, afterCr },
    value,
    done,
    abort,
    rest: chars.slice(i).join(""),
  });
  for (let i = 0; i < chars.length; i++) {
    const ch = chars[i];
    const code = ch.codePointAt(0)!;
    const wasCr = afterCr;
    afterCr = false;
    if (esc !== "none" && code >= 0x20 && code !== 0x7f) {
      // Inside an escape sequence: swallow it up to its last byte.
      if (esc === "esc") esc = ch === "[" ? "csi" : ch === "O" ? "ss3" : "none";
      else if (esc === "ss3") esc = "none";
      else if (code >= 0x40 && code <= 0x7e) esc = "none";
      continue;
    }
    if (esc !== "none") esc = "none"; // A control key ends a broken sequence and is handled as itself.
    if (code === 0x03 || code === 0x04) return result(i + 1, false, true);
    if (ch === "\r" || ch === "\n") {
      if (ch === "\n" && wasCr) continue; // The LF of a CRLF.
      if (ch === "\r" && chars[i + 1] === "\n") return result(i + 2, true, false);
      afterCr = ch === "\r";
      return result(i + 1, true, false);
    }
    if (code === 0x1b) esc = "esc";
    else if (code === 0x7f || code === 0x08) value = Array.from(value).slice(0, -1).join("");
    else if (code < 0x20 || (code >= 0x80 && code <= 0x9f)) continue;
    else value += ch;
  }
  return result(chars.length, false, false);
}

export type AdminResetIo = {
  ask: (prompt: string) => Promise<string>;
  out: (line: string) => void;
  err: (line: string) => void;
  store: Store;
};

/** The IO-free part of `npm run admin:reset`. Returns the exit code. */
export async function runAdminReset({ ask, out, err, store }: AdminResetIo): Promise<number> {
  try {
    const next = await ask("New admin password (12 to 72 characters): ");
    const repeat = await ask("Repeat it: ");
    if (next !== repeat) {
      err(MISMATCH_MESSAGE);
      return 1;
    }
    const problem = checkPasswordRules(next);
    if (problem) {
      err(problem);
      return 1;
    }
    const code = await serverResetAdmin(store, next);
    out(formatCode(code));
    out(NOTICE);
    return 0;
  } catch (e) {
    err(e instanceof Error ? e.message : "The reset failed.");
    return 1;
  }
}

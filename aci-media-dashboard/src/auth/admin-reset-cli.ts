import type { Store } from "@/store/client";
import { MISMATCH_MESSAGE } from "@/app/change-password/messages";
import { formatCode } from "./recovery-code";
import { checkPasswordRules } from "./password";
import { serverResetAdmin } from "./reset-admin";

export const NOTICE = "Save this recovery code now. It is shown once. Every admin session was ended.";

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

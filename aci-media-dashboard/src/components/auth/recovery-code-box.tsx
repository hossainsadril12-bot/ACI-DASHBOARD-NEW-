"use client";

import { useState } from "react";
import { Check, Copy } from "lucide-react";
import { Button } from "@/components/ui/button";
import { formatCode } from "@/auth/recovery-code";

/** A new recovery code, shown once: large mono text anyone can select, a Copy button, and the shown-once warning. */
export function RecoveryCodeBox({ code }: { code: string }) {
  const [copied, setCopied] = useState(false);
  const shown = formatCode(code);
  async function copy() {
    try {
      await navigator.clipboard.writeText(shown);
      setCopied(true);
    } catch {
      setCopied(false); // The code stays on screen to select by hand.
    }
  }
  return (
    <div className="grid gap-3">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-input bg-muted px-4 py-3.5">
        <code data-testid="recovery-code" className="select-all font-mono text-xl font-semibold tracking-wider text-foreground">{shown}</code>
        <Button type="button" variant="outline" onClick={copy}>
          {copied ? <Check aria-hidden /> : <Copy aria-hidden />}
          <span aria-live="polite">{copied ? "Copied" : "Copy"}</span>
        </Button>
      </div>
      <p className="rounded-lg border border-amber-300 bg-amber-50 px-3.5 py-3 text-sm text-amber-900 dark:border-amber-700/60 dark:bg-amber-950/40 dark:text-amber-200">
        This code is shown once. Your old code no longer works.
      </p>
    </div>
  );
}

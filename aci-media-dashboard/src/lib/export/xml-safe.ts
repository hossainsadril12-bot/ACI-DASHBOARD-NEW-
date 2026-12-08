/**
 * Removes the characters XML 1.0 cannot hold: control characters U+0000-0008, 000B, 000C, 000E-001F, U+FFFE, U+FFFF
 * and lone surrogates. Tab, LF and CR stay. One source for the xlsx and pptx writers; escaping & < > is the writer's job.
 */
export function xmlSafe(s: string): string {
  return s
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\uFFFE\uFFFF]/g, "")
    .replace(/[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/g, "");
}

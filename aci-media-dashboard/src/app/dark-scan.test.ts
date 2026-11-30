import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

/**
 * Dark mode source scan (spec: Tests, Unit: a source scan). In the folders below, a fixed light colour
 * (bg-white, or a text/bg/border/divide/ring gray) must have a `dark:` colour of the same kind, with the same
 * variants, in the same class string. Tasks 2 and 3 add their page folders to IN_SCOPE.
 */
const IN_SCOPE = ["src/components/shell", "src/components/data", "src/components/ui", "src/app/(modules)/billing", "src/app/(modules)/data-entry", "src/app/(modules)/businesses", "src/app/(modules)/settings", "src/app/sign-in", "src/app/(modules)/atl", "src/app/(modules)/digital-performance", "src/app/(modules)/influencer", "src/app/(modules)/calendar", "src/app/(modules)/fy-spend", "src/app/(modules)/channel"];

/** Justified exceptions: the file, the class, and why it stays light in dark mode. */
const ALLOW: { file: string; token: string; why: string }[] = [
  ...["bg-white", "text-gray-900", "hover:bg-gray-100", "text-gray-500"].map((token) => ({
    file: "src/components/shell/quick-actions.tsx",
    token,
    why: "the white Quick actions pill sits on the navy sidebar, which looks the same in both themes",
  })),
  ...["src/components/data/stat-card.tsx", "src/components/data/bar-list.tsx"].map((file) => ({
    file,
    token: "bg-gray-300",
    why: "a solid neutral or no-data dot keeps its colour (spec: a solid colour bar or dot is unchanged); it reads on navy too",
  })),
];

const KINDS = ["bg", "text", "border", "divide", "ring"] as const;
const RAW = /^(?:bg-white|(?:text|bg|border|divide|ring)-gray-\d{2,3})(?:\/\d+)?$/;
/** A colour utility (not a size, width or style), so `dark:text-sm` does not count as a pair. */
const COLOUR =
  /^(?:bg|text|border|divide|ring)-(?:card|card-foreground|muted|muted-foreground|foreground|background|border|input|popover|popover-foreground|accent|accent-foreground|secondary|secondary-foreground|primary|primary-foreground|destructive|ring|sidebar[\w-]*|transparent|white|black|current|inherit|[a-z]+-\d{2,3}|\[[^\]]+\])(?:\/\d+)?$/;

/** Splits "dark:hover:bg-muted" into variants and utility, keeping ":" inside [] and () ("[&_svg:not(x)]:size-4"). */
function parts(token: string): { variants: string[]; utility: string } {
  const out: string[] = [];
  let depth = 0;
  let cur = "";
  for (const ch of token) {
    if (ch === "[" || ch === "(") depth++;
    if (ch === "]" || ch === ")") depth--;
    if (ch === ":" && depth === 0) {
      out.push(cur);
      cur = "";
    } else cur += ch;
  }
  return { variants: out, utility: cur };
}

const sameSet = (a: string[], b: string[]) => a.length === b.length && a.every((x) => b.includes(x));

/** The raw light classes in one class string that have no `dark:` colour of the same kind and variants. */
function unpaired(classes: string): string[] {
  const tokens = classes.split(/\s+/).filter(Boolean).map((t) => ({ t, ...parts(t) }));
  return tokens
    .filter(({ variants, utility }) => !variants.includes("dark") && RAW.test(utility))
    .filter(({ variants, utility }) => {
      const kind = KINDS.find((k) => utility.startsWith(`${k}-`))!;
      const want = [...variants, "dark"];
      return !tokens.some((o) => sameSet(o.variants, want) && o.utility.startsWith(`${kind}-`) && COLOUR.test(o.utility));
    })
    .map(({ t }) => t);
}

/** Every string literal in a source file ("…", '…' and `…`), each one a possible class string. */
function literals(source: string): string[] {
  return source.match(/"(?:[^"\\\n]|\\.)*"|'(?:[^'\\\n]|\\.)*'|`(?:[^`\\]|\\.)*`/g)?.map((s) => s.slice(1, -1)) ?? [];
}

function sourceFiles(dir: string): string[] {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
    const p = path.posix.join(dir, e.name);
    if (e.isDirectory()) return sourceFiles(p);
    return /\.tsx?$/.test(e.name) && !/\.test\.tsx?$/.test(e.name) ? [p] : [];
  });
}

describe("unpaired", () => {
  it("flags a light colour with no dark pair", () => {
    expect(unpaired("rounded-lg bg-white p-4")).toEqual(["bg-white"]);
    expect(unpaired("border border-gray-200/80")).toEqual(["border-gray-200/80"]);
    expect(unpaired("divide-y divide-gray-100")).toEqual(["divide-gray-100"]);
    expect(unpaired("ring-1 ring-gray-900/10")).toEqual(["ring-gray-900/10"]);
  });
  it("accepts a light colour with a dark colour of the same kind and variants", () => {
    expect(unpaired("bg-white dark:bg-card")).toEqual([]);
    expect(unpaired("text-gray-600 dark:text-muted-foreground")).toEqual([]);
    expect(unpaired("hover:bg-gray-50 dark:hover:bg-muted")).toEqual([]);
    expect(unpaired("border-gray-300 dark:border-input")).toEqual([]);
  });
  it("does not count a pair of another kind, other variants or a size", () => {
    expect(unpaired("bg-white dark:text-foreground")).toEqual(["bg-white"]);
    expect(unpaired("hover:bg-gray-50 dark:bg-muted")).toEqual(["hover:bg-gray-50"]);
    expect(unpaired("text-gray-600 dark:text-sm")).toEqual(["text-gray-600"]);
    expect(unpaired("border-gray-300 dark:border-2")).toEqual(["border-gray-300"]);
  });
  it("leaves theme tokens and meaning colours alone", () => {
    expect(unpaired("bg-card text-foreground border-border bg-emerald-500 text-white [&_svg:not([class*='size-'])]:size-4")).toEqual([]);
  });
});

describe("literals", () => {
  it("reads double, single and template strings", () => {
    expect(literals(`a("bg-white") + 'text-gray-500' + \`border-gray-200 \${x}\``)).toEqual(["bg-white", "text-gray-500", "border-gray-200 ${x}"]);
  });
});

describe("dark mode source scan", () => {
  const files = IN_SCOPE.flatMap(sourceFiles);
  const found = files.flatMap((file) =>
    literals(fs.readFileSync(file, "utf8")).flatMap((s) => unpaired(s).map((token) => ({ file, token }))),
  );
  const allowed = (f: { file: string; token: string }) => ALLOW.some((a) => a.file === f.file && a.token === f.token);

  it("scans every in-scope folder", () => {
    for (const dir of IN_SCOPE) expect(files.some((f) => f.startsWith(`${dir}/`)), dir).toBe(true);
  });

  it("has no fixed light colour without a dark: pair", () => {
    expect(found.filter((f) => !allowed(f)).map((f) => `${f.file}: ${f.token}`)).toEqual([]);
  });

  it("keeps no stale allowlist entry", () => {
    for (const a of ALLOW) expect(found.some((f) => f.file === a.file && f.token === a.token), `${a.file}: ${a.token}`).toBe(true);
  });
});

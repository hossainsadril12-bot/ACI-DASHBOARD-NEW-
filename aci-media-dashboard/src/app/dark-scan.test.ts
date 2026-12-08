import fs from "node:fs";
import path from "node:path";
import ts from "typescript";
import { describe, expect, it } from "vitest";

/**
 * Dark mode source scan (spec: Tests, Unit: a source scan). In the folders and files below:
 * 1. a fixed light colour (bg-white, or a text/bg/border/side border/divide/ring/fill/stroke gray) must have a `dark:`
 *    colour of the same kind, with the same variants, in the same class string;
 * 2. a plain `dark:` colour must not hide a state colour of the same kind (hover, focus-visible, aria-expanded…): it is
 *    as specific and comes later in the CSS, so the state needs its own `dark:<state>:` colour.
 * Class strings are read with the TypeScript parser, so comments and JSX text never count.
 */
const IN_SCOPE = [
  "src/components/shell", "src/components/data", "src/components/ui",
  "src/app/(modules)/billing", "src/app/(modules)/data-entry", "src/app/(modules)/businesses", "src/app/(modules)/settings", "src/app/sign-in",
  "src/app/(modules)/atl", "src/app/(modules)/digital-performance", "src/app/(modules)/influencer", "src/app/(modules)/calendar",
  "src/app/(modules)/fy-spend", "src/app/(modules)/channel",
  "src/app/(modules)/page.tsx", "src/app/(modules)/home-body.tsx", "src/app/(modules)/error.tsx", "src/app/not-found.tsx",
];

/** Justified exceptions: the file, the class, a piece of the source line the class string starts on, and why. */
const ALLOW: { file: string; token: string; line: string; why: string }[] = [
  ...["bg-white", "text-gray-900", "hover:bg-gray-100", "text-gray-500"].map((token) => ({
    file: "src/components/shell/quick-actions.tsx",
    token,
    line: token === "text-gray-500" ? "<ChevronDown" : "rounded-lg bg-white text-sm",
    why: "the white Quick actions pill sits on the navy sidebar, which looks the same in both themes",
  })),
  {
    file: "src/components/shell/sidebar.tsx",
    token: "hover:bg-white/5",
    line: "relative flex min-h-10",
    why: "a white tint on the navy sidebar row; the sidebar is the same navy in both themes",
  },
  {
    file: "src/components/ui/animated-sidebar.tsx",
    token: "hover:bg-white/5",
    line: "relative flex min-h-10",
    why: "a white tint on the navy sidebar sub row; the sidebar is the same navy in both themes",
  },
  {
    file: "src/components/ui/animated-sidebar.tsx",
    token: "bg-white/5",
    line: "pillClassName=",
    why: "the soft white hover highlight on the navy sidebar; the sidebar is the same navy in both themes",
  },
  ...[
    { file: "src/components/data/stat-card.tsx", token: "bg-gray-300", line: "neutral: { dot:" },
    { file: "src/components/data/stat-card.tsx", token: "stroke-gray-400", line: "neutral: { dot:" },
    { file: "src/components/data/bar-list.tsx", token: "bg-gray-300", line: 'r.value === null ? "bg-gray-300"' },
    { file: "src/app/(modules)/home-body.tsx", token: "bg-gray-400", line: 'Other: "bg-gray-400"' },
    { file: "src/app/(modules)/home-body.tsx", token: "ring-gray-500", line: 'Other: "ring-1' },
  ].map((a) => ({ ...a, why: "a solid neutral, no-data or Other dot or line keeps its colour (spec: a solid colour bar or dot is unchanged); it reads on navy too" })),
];

const LIGHT_KIND = "bg|text|border(?:-[trblxyse])?|divide|ring|fill|stroke";
const OPACITY = "(?:\\/(?:\\d+|\\[[^\\]]+\\]))?";
/** A fixed light colour: white, a gray, or an arbitrary value made from a gray or white theme colour. */
const RAW = new RegExp(`^(?:bg-white|(?:${LIGHT_KIND})-gray-\\d{2,3}|(?:${LIGHT_KIND})-\\[[^\\]]*var\\(--color-(?:gray-\\d{2,3}|white)\\)[^\\]]*\\])${OPACITY}$`);
/** A colour utility (not a size, width or style), so `dark:text-sm` does not count as a pair. */
const COLOUR = new RegExp(
  `^(?:${LIGHT_KIND})-(?:card|card-foreground|muted|muted-strong|muted-foreground|foreground|background|border|input|popover|popover-foreground|accent|accent-foreground|secondary|secondary-foreground|primary|primary-foreground|destructive|ring|sidebar[\\w-]*|transparent|white|black|current|inherit|[a-z]+-\\d{2,3}|\\[[^\\]]+\\])${OPACITY}$`,
);
/** Variants that style another element or a pseudo-element, or only change the screen size: not a state. */
const NOT_STATE = /^(?:sm|md|lg|xl|2xl|max-.+|min-.+|@.*|placeholder|before|after|file|marker|selection|first-line|first-letter|backdrop|print|\*|\*\*|\[.+\])$/;

type Token = { t: string; variants: string[]; utility: string; important: boolean };

/** Splits "dark:hover:bg-muted" into variants and utility, keeping ":" inside [] and () ("[&_svg:not(x)]:size-4"). */
function parts(t: string): Token {
  const variants: string[] = [];
  let depth = 0;
  let cur = "";
  for (const ch of t) {
    if (ch === "[" || ch === "(") depth++;
    if (ch === "]" || ch === ")") depth--;
    if (ch === ":" && depth === 0) {
      variants.push(cur);
      cur = "";
    } else cur += ch;
  }
  const important = /^!|!$/.test(cur);
  return { t, variants, utility: cur.replace(/^!|!$/g, ""), important };
}

const sameSet = (a: string[], b: string[]) => a.length === b.length && a.every((x) => b.includes(x));
const kindOf = (utility: string) => new RegExp(`^(${LIGHT_KIND})-`).exec(utility)?.[1] ?? "";
/** A dark colour of kind `dark` covers a light colour of kind `light`: the same kind, or a whole border over a side. */
const covers = (dark: string, light: string) => dark === light || (dark === "border" && light.startsWith("border-"));

/** The tokens of one class string: those with a raw light colour and no `dark:` colour of the same kind and variants
 *  (an important one needs an important pair), then the state colours a plain `dark:` colour hides. */
function check(classes: string): { unpaired: string[]; masked: string[] } {
  const tokens = classes.split(/\s+/).filter(Boolean).map(parts);
  const darkOf = (variants: string[], kind: string, important = false) =>
    tokens.some((o) => sameSet(o.variants, [...variants, "dark"]) && COLOUR.test(o.utility) && covers(kindOf(o.utility), kind) && (!important || o.important));
  const unpaired = tokens
    .filter(({ variants, utility }) => !variants.includes("dark") && RAW.test(utility))
    .filter(({ variants, utility, important }) => !darkOf(variants, kindOf(utility), important))
    .map(({ t }) => t);
  const masked = tokens
    .filter(({ variants, utility }) => variants.length > 0 && !variants.includes("dark") && variants.every((v) => !NOT_STATE.test(v)) && COLOUR.test(utility))
    .filter(({ variants, utility }) => darkOf([], kindOf(utility)) && !darkOf(variants, kindOf(utility)))
    .map(({ t }) => t);
  return { unpaired, masked };
}
const unpaired = (classes: string) => check(classes).unpaired;
const masked = (classes: string) => check(classes).masked;

/** Every string in a source file that could be a class string, with the line it starts on: string literals (JSX
 *  attribute strings included) and template literals, whose literal parts are read as one string. */
function classStrings(source: string): { text: string; line: number }[] {
  const sf = ts.createSourceFile("scan.tsx", source, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
  const out: { text: string; line: number }[] = [];
  const line = (n: ts.Node) => sf.getLineAndCharacterOfPosition(n.getStart(sf)).line;
  const visit = (n: ts.Node): void => {
    if (ts.isStringLiteral(n) || ts.isNoSubstitutionTemplateLiteral(n)) out.push({ text: n.text, line: line(n) });
    else if (ts.isTemplateExpression(n)) {
      out.push({ text: [n.head.text, ...n.templateSpans.map((s) => s.literal.text)].join(" "), line: line(n) });
      for (const s of n.templateSpans) visit(s.expression);
      return;
    }
    ts.forEachChild(n, visit);
  };
  visit(sf);
  return out;
}
const texts = (source: string) => classStrings(source).map((s) => s.text);

function sourceFiles(p: string): string[] {
  if (fs.statSync(p).isFile()) return [p];
  return fs.readdirSync(p, { withFileTypes: true }).flatMap((e) => {
    const q = path.posix.join(p, e.name);
    if (e.isDirectory()) return sourceFiles(q);
    return /\.tsx?$/.test(e.name) && !/\.test\.tsx?$/.test(e.name) ? [q] : [];
  });
}

describe("unpaired", () => {
  it("flags a light colour with no dark pair", () => {
    expect(unpaired("rounded-lg bg-white p-4")).toEqual(["bg-white"]);
    expect(unpaired("border border-gray-200/80")).toEqual(["border-gray-200/80"]);
    expect(unpaired("divide-y divide-gray-100")).toEqual(["divide-gray-100"]);
    expect(unpaired("ring-1 ring-gray-900/10")).toEqual(["ring-gray-900/10"]);
  });
  it("flags SVG fills and strokes, side borders, important and arbitrary forms", () => {
    expect(unpaired("fill-gray-500 stroke-gray-200")).toEqual(["fill-gray-500", "stroke-gray-200"]);
    expect(unpaired("border-t border-t-gray-200 border-x-gray-300 border-s-gray-100")).toEqual(["border-t-gray-200", "border-x-gray-300", "border-s-gray-100"]);
    expect(unpaired("bg-white! p-2")).toEqual(["bg-white!"]);
    expect(unpaired("bg-white/[0.9] text-gray-500/[.8]")).toEqual(["bg-white/[0.9]", "text-gray-500/[.8]"]);
    expect(unpaired("bg-[linear-gradient(var(--color-gray-300),transparent)]")).toEqual(["bg-[linear-gradient(var(--color-gray-300),transparent)]"]);
  });
  it("accepts a light colour with a dark colour of the same kind and variants", () => {
    expect(unpaired("bg-white dark:bg-card")).toEqual([]);
    expect(unpaired("text-gray-600 dark:text-muted-foreground")).toEqual([]);
    expect(unpaired("hover:bg-gray-50 dark:hover:bg-muted")).toEqual([]);
    expect(unpaired("border-gray-300 dark:border-input")).toEqual([]);
    expect(unpaired("fill-gray-400 dark:fill-muted-foreground stroke-gray-300 dark:stroke-border")).toEqual([]);
    expect(unpaired("border-t-gray-200 dark:border-t-border border-l-gray-200 dark:border-border")).toEqual([]);
    expect(unpaired("bg-white! dark:bg-card!")).toEqual([]);
  });
  it("does not count a pair of another kind, other variants, a size or a weaker important", () => {
    expect(unpaired("bg-white dark:text-foreground")).toEqual(["bg-white"]);
    expect(unpaired("hover:bg-gray-50 dark:bg-muted")).toEqual(["hover:bg-gray-50"]);
    expect(unpaired("text-gray-600 dark:text-sm")).toEqual(["text-gray-600"]);
    expect(unpaired("border-gray-300 dark:border-2")).toEqual(["border-gray-300"]);
    expect(unpaired("border-gray-300 dark:border-t-input")).toEqual(["border-gray-300"]);
    expect(unpaired("bg-white! dark:bg-card")).toEqual(["bg-white!"]);
    expect(unpaired("fill-gray-400 dark:stroke-border")).toEqual(["fill-gray-400"]);
  });
  it("leaves theme tokens and meaning colours alone", () => {
    expect(unpaired("bg-card text-foreground border-border bg-emerald-500 text-white [&_svg:not([class*='size-'])]:size-4")).toEqual([]);
    expect(unpaired("border-transparent border-sky-600 border-emerald-200 border-blue-300")).toEqual([]);
  });
});

describe("masked", () => {
  it("flags a state colour that a plain dark: colour of the same kind hides", () => {
    expect(masked("text-gray-600 hover:text-foreground dark:text-muted-foreground")).toEqual(["hover:text-foreground"]);
    expect(masked("border-gray-300 dark:border-input focus-visible:border-primary")).toEqual(["focus-visible:border-primary"]);
    expect(masked("aria-expanded:bg-muted dark:bg-input/30")).toEqual(["aria-expanded:bg-muted"]);
  });
  it("accepts a state with its own dark: colour, or no plain dark: colour of that kind", () => {
    expect(masked("hover:text-foreground dark:text-muted-foreground dark:hover:text-foreground")).toEqual([]);
    expect(masked("border-gray-300 dark:border-input focus-visible:border-primary dark:focus-visible:border-primary")).toEqual([]);
    expect(masked("bg-card hover:bg-muted text-gray-600 dark:text-muted-foreground")).toEqual([]);
    expect(masked("focus-visible:ring-primary/20 dark:border-input")).toEqual([]);
  });
  it("leaves screen sizes, pseudo-elements and child selectors alone", () => {
    expect(masked("sm:bg-card placeholder:text-gray-400 [&>tr]:bg-muted dark:bg-muted dark:text-foreground dark:placeholder:text-muted-foreground")).toEqual([]);
  });
});

describe("classStrings", () => {
  it("reads double, single and template strings", () => {
    expect(texts(`a("bg-white") + 'text-gray-500' + \`border-gray-200 \${x}\``)).toEqual(["bg-white", "text-gray-500", "border-gray-200  "]);
  });
  it("reads a multi-line JSX attribute string", () => {
    expect(texts(`const a = <div className="p-4\n  bg-white" />;`)).toEqual(["p-4\n  bg-white"]);
  });
  it("reads a quoted string inside a template", () => {
    expect(texts('const c = `p-2 ${x ? "bg-white/90" : ""}`;')).toEqual(["p-2  ", "bg-white/90", ""]);
  });
  it("is not thrown off by an apostrophe in JSX text on the same line", () => {
    expect(texts(`const a = <p>Don't <span className="bg-white">x</span> won't</p>;`)).toEqual(["bg-white"]);
  });
  it("is not thrown off by a lone backtick in a comment, and drops comments and JSX text", () => {
    expect(texts("// a ` mark, bg-white\nconst a = <div className=\"bg-white\">text-gray-500</div>;\nconst t = `p-2`;")).toEqual(["bg-white", "p-2"]);
  });
  it("gives the line each string starts on", () => {
    expect(classStrings('const a = 1;\nconst b = "bg-white";').map((s) => s.line)).toEqual([1]);
  });
});

describe("dark mode source scan", () => {
  const files = IN_SCOPE.flatMap(sourceFiles);
  const found = files.flatMap((file) => {
    const source = fs.readFileSync(file, "utf8");
    const lines = source.split("\n");
    return classStrings(source).flatMap(({ text, line }) => {
      const r = check(text);
      return [...r.unpaired.map((token) => ({ rule: "unpaired", token })), ...r.masked.map((token) => ({ rule: "masked", token }))].map((f) => ({
        ...f, file, at: line + 1, line: lines[line],
      }));
    });
  });
  const allowed = (f: (typeof found)[number]) => f.rule === "unpaired" && ALLOW.some((a) => a.file === f.file && a.token === f.token && f.line.includes(a.line));

  it("scans every in-scope folder and file", () => {
    for (const p of IN_SCOPE) expect(files.some((f) => f === p || f.startsWith(`${p}/`)), p).toBe(true);
  });

  it("has no fixed light colour without a dark: pair", () => {
    expect(found.filter((f) => f.rule === "unpaired" && !allowed(f)).map((f) => `${f.file}:${f.at}: ${f.token}`)).toEqual([]);
  });

  it("has no state colour hidden by a plain dark: colour", () => {
    expect(found.filter((f) => f.rule === "masked").map((f) => `${f.file}:${f.at}: ${f.token}`)).toEqual([]);
  });

  it("draws every Total and grand total row on the one muted-strong band, in both themes", () => {
    const strings = files.flatMap((file) => classStrings(fs.readFileSync(file, "utf8")).map((s) => ({ file, ...s })));
    const old = strings.flatMap(({ file, text, line }) =>
      text.split(/\s+/).filter((t) => /(?:^|:)bg-(?:gray-200|slate-700)$/.test(t)).map((t) => `${file}:${line + 1}: ${t}`));
    expect(old).toEqual([]);
    const band = new Set(strings.filter((s) => s.text.split(/\s+/).includes("bg-muted-strong")).map((s) => s.file));
    for (const f of ["billing/billing-parts.tsx", "billing/chips.tsx", "atl/detail.tsx", "calendar/gantt.tsx", "fy-spend/fy-table.tsx", "channel/channel-table.tsx", "digital-performance/ad-table.tsx"]) {
      expect(band.has(`src/app/(modules)/${f}`), f).toBe(true);
    }
  });

  it("keeps no stale allowlist entry", () => {
    for (const a of ALLOW) {
      const hits = found.filter((f) => allowed(f) && f.file === a.file && f.token === a.token && f.line.includes(a.line));
      expect(hits.length, `${a.file}: ${a.token} (${a.line})`).toBeGreaterThan(0);
    }
  });
});

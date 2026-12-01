import type { ScriptLine } from "./types";

// The client video's language: the captions, the chapter label and the voice all follow it. The demo reads DEMO_LANG
// (default bn); the clip and record scripts take --lang (record's default is en, the delivered video).

export type Lang = "bn" | "en";

/** `value` as a language, or `fallback` when it is unset; anything but bn or en stops the run. */
export function parseLang(value: string | undefined, fallback: Lang): Lang {
  if (value === undefined || value === "") return fallback;
  if (value === "bn" || value === "en") return value;
  throw new Error(`Unknown language "${value}": use bn or en.`);
}

/** `--lang <bn|en>` from the command-line arguments (or `fallback`), and the arguments left over. */
export function langArg(args: readonly string[], fallback: Lang): { lang: Lang; rest: string[] } {
  const i = args.indexOf("--lang");
  if (i < 0) return { lang: fallback, rest: [...args] };
  const value = args[i + 1];
  if (value === undefined || value.startsWith("--")) throw new Error("--lang needs bn or en.");
  return { lang: parseLang(value, fallback), rest: [...args.slice(0, i), ...args.slice(i + 2)] };
}

/** The line's caption and voice text in `lang`. */
export const textOf = (l: Pick<ScriptLine, "bn" | "en">, lang: Lang): string => l[lang];

/** "Chapter 3 / 10", or "অধ্যায় 3 / 10" in Bangla. */
export const chapterLabel = (n: number, lang: Lang, total = 10): string => `${lang === "en" ? "Chapter" : "অধ্যায়"} ${n} / ${total}`;

const WORD = /[A-Za-z0-9]/;
const DIGIT = /[0-9]/;

/**
 * True when `figure` stands in `text` as a whole token: not inside a longer word or number. "26" is not in "Oct'26",
 * "814.46" is not in "1,814.46", "Jul" is not in "Jul'26". A Bangla suffix ("35টি", "Oct'26-এ") and an English
 * possessive ("Hygiene's") still end the token.
 */
export function hasFigure(text: string, figure: string): boolean {
  if (figure === "") return false;
  for (let i = text.indexOf(figure); i >= 0; i = text.indexOf(figure, i + 1)) {
    const before = text[i - 1] ?? "";
    const beforeThat = text[i - 2] ?? "";
    const after = text[i + figure.length] ?? "";
    const afterThat = text[i + figure.length + 1] ?? "";
    // Before: a letter or digit, or a joiner (' . ,) right after one, makes the figure the end of a longer token.
    const joinedBefore = WORD.test(before) || (/['’.,]/.test(before) && WORD.test(beforeThat));
    // After: a letter or digit, or a joiner followed by a digit ("Oct" + "'26", "1,814" + ".46") continues the token.
    const joinedAfter = WORD.test(after) || (/['’.,]/.test(after) && DIGIT.test(afterThat));
    if (!joinedBefore && !joinedAfter) return true;
  }
  return false;
}

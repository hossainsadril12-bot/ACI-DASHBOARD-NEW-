import path from "node:path";
import { langArg, textOf, type Lang } from "../script/lang";
import type { ScriptLine } from "../script/types";

// What the clip and record scripts do for a language: which voice speaks, where the clips go, what the MP4 is named.

/** The Microsoft neural voice for each language (Sadril chose Andrew for the English video). */
export const VOICES: Record<Lang, string> = { bn: "bn-BD-PradeepNeural", en: "en-US-AndrewNeural" };

const clipsDirOf = (videosDir: string, lang: Lang) => path.join(videosDir, `clips-${lang}`);

/** The words each clip speaks: the line's text in `lang`, nothing else. */
export const speechLines = (script: readonly ScriptLine[], lang: Lang) => script.map((l) => ({ id: l.id, text: textOf(l, lang) }));

/** make-clips.ts [--lang bn|en] [clipsDir]: Bangla unless told; the folder is the argument, DEMO_CLIPS_DIR or clips-<lang>. */
export function clipPlan(args: readonly string[], env: Readonly<Record<string, string | undefined>>, videosDir: string) {
  const { lang, rest } = langArg(args, "bn");
  const dir = rest.find((a) => !a.startsWith("--")) ?? env.DEMO_CLIPS_DIR ?? clipsDirOf(videosDir, lang);
  return { lang, voice: VOICES[lang], dir };
}

/** record.ts [--lang bn|en] [--silent]: English unless told; the MP4 is phase3-client-<lang>-<date>. */
export function recordPlan(args: readonly string[], env: Readonly<Record<string, string | undefined>>, videosDir: string, date: string) {
  const { lang, rest } = langArg(args, "en");
  return { lang, silent: rest.includes("--silent"), clipsDir: env.DEMO_CLIPS_DIR ?? clipsDirOf(videosDir, lang), stem: `phase3-client-${lang}-${date}` };
}

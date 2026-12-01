/** One narration line of a client video: the caption on screen and the words the voice says. */
export type ScriptLine = {
  /** kebab-case, unique, e.g. "home-empty". */
  id: string;
  /** 1 to 10. */
  chapter: number;
  /** "card" = the full-screen chapter title; "line" = a caption over the page. */
  kind: "card" | "line";
  /** Bangla caption and voice text. Names on screen and figures stay in English, as the page shows them. */
  bn: string;
  /** English meaning, for Sadril's review only (never shown in the video). */
  en: string;
};

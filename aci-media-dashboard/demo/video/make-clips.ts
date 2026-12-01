import { execFileSync } from "node:child_process";
import path from "node:path";
import { SCRIPT } from "../script/phase3-script";
import { makeClips, retrying } from "./clips";
import { clipPlan, speechLines } from "./plan";

// Makes the voice clips of the Phase 3 script: npx tsx demo/video/make-clips.ts [--lang bn|en] [clipsDir]
// One mp3 per script line (cards too), by the speak-text skill's script and its local openai-edge-tts server, and a
// clips.json with each clip's length (ffprobe). Only the line's words in the chosen language go to the speech service:
// Bangla by bn-BD-PradeepNeural (the default), English by en-US-AndrewNeural. A line whose text has not changed since
// the last run keeps its clip, so a script edit remakes only the edited lines.
// The folder is the argument, or DEMO_CLIPS_DIR, or demo-videos/clips-<lang>. FFmpeg's bin folder is FFMPEG_DIR.

const SPEAK_PY = process.env.SPEAK_PY ?? "C:/Users/Sadri/.claude/skills/speak-text/scripts/speak.py";
const FFMPEG_DIR = process.env.FFMPEG_DIR
  ?? "C:/Users/Sadri/AppData/Local/Microsoft/WinGet/Packages/Gyan.FFmpeg_Microsoft.Winget.Source_8wekyb3d8bbwe/ffmpeg-9.1-full_build/bin";
const { lang, voice, dir } = clipPlan(process.argv.slice(2), process.env, path.resolve(__dirname, "../../../demo-videos"));

const { made, reused } = makeClips(speechLines(SCRIPT, lang), dir, {
  speak: (txt, mp3) => {
    // stdout is the script's "Saved ..." line; errors still reach stderr. The service sometimes sends no audio for a
    // short spell, so each line gets five tries, ten seconds apart. A run that still stops keeps its clips (rerun it).
    retrying(() => execFileSync("python", [SPEAK_PY, "--file", txt, "--out", mp3, "--voice", voice, "--speed", "1.0"], { stdio: ["ignore", "ignore", "inherit"] }), 5, 10_000);
    console.log(`made ${path.basename(mp3)}`);
  },
  seconds: (mp3) => {
    const out = execFileSync(path.join(FFMPEG_DIR, "ffprobe"), ["-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", mp3], { encoding: "utf8" });
    const s = Number(out.trim());
    if (!(s > 0)) throw new Error(`ffprobe gave no length for ${mp3}`);
    return s;
  },
});
console.log(`${made.length} made, ${reused.length} reused, in ${dir} (${lang}, ${voice})`);

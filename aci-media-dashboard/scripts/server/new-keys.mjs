// Gives the server new secret keys at every start, before server.js runs (see entrypoint.sh).
// Next makes three "preview" keys at build time. Whoever knows the first one can skip the page gate in src/proxy.ts
// (header x-prerender-revalidate, or the __prerender_bypass cookie), and the image is public. So the keys in the image
// are never used. Run in the app folder. Exits 1, and the server does not start, when the keys cannot be replaced.
import { randomBytes } from "node:crypto";
import fs from "node:fs";
import path from "node:path";

const DIR = path.resolve(".next");
/** Next's server reads this one. */
const PROPS = path.join(DIR, "server", "preview-props.json");
/** The same keys again, under "preview". */
const MANIFEST = path.join(DIR, "prerender-manifest.json");

const readJson = (file) => JSON.parse(fs.readFileSync(file, "utf8"));
/** Writes a new file and moves it into place, so a stopped start never leaves half a file. */
function writeJson(file, value) {
  fs.writeFileSync(`${file}.new`, JSON.stringify(value));
  fs.renameSync(`${file}.new`, file);
}

/** Every file under `dir` that holds `text`. */
function filesWith(text, dir) {
  return fs.readdirSync(dir, { recursive: true, withFileTypes: true })
    .filter((e) => e.isFile())
    .map((e) => path.join(e.parentPath, e.name))
    .filter((file) => fs.readFileSync(file).includes(text));
}

try {
  const old = readJson(PROPS);
  const manifest = readJson(MANIFEST);
  if (!/^[0-9a-f]{32}$/.test(old.previewModeId ?? "") || !manifest.preview?.previewModeId) throw new Error("Next's key files do not look as expected.");
  const others = filesWith(old.previewModeId, DIR).filter((file) => file !== PROPS && file !== MANIFEST);
  if (others.length > 0) throw new Error(`Another file holds the old key: ${others.join(", ")}`);

  const keys = {
    previewModeId: randomBytes(16).toString("hex"),
    previewModeSigningKey: randomBytes(32).toString("hex"),
    previewModeEncryptionKey: randomBytes(32).toString("hex"),
  };
  writeJson(MANIFEST, { ...manifest, preview: keys });
  writeJson(PROPS, keys);
} catch (e) {
  console.error(`The server does not start, because its keys could not be replaced: ${e instanceof Error ? e.message : e}`);
  process.exit(1);
}

import { isE2eTempStore } from "./temp-store";

/** The run writes to its own temp store (playwright.config.ts) and to nothing else, so it stops if that is not set. */
export default async function globalSetup() {
  if (!isE2eTempStore(process.env.E2E_DATA_DIR)) {
    throw new Error("E2E tests only run on their own media-mind-e2e-* folder in the temp folder. Unset E2E_DATA_DIR and run again.");
  }
}

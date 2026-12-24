import { afterAll } from "vitest";
import { closeTestStores } from "./src/store/open-test-stores";

// Registered before the test file's own hooks, so it runs after them.
afterAll(closeTestStores);

import path from "node:path";
import { loadEnvConfig } from "@next/env";
import { assertStoreEnv } from "../src/store/assert-store-env";
import { STORE_FILE, openStore, toFileUrl } from "../src/store/client";
import { runAdminReset } from "../src/auth/admin-reset-cli";
import { passwordReader } from "./prompt";

async function main() {
  loadEnvConfig(process.cwd());
  const { dataDir } = assertStoreEnv(process.env);
  const store = await openStore(toFileUrl(path.join(dataDir, STORE_FILE)));
  try {
    const reader = passwordReader();
    try {
      process.exitCode = await runAdminReset({
        ask: reader.ask,
        out: (s) => console.log(s),
        err: (s) => console.error(s),
        store,
      });
    } finally {
      reader.close();
    }
  } finally {
    store.$client.close();
  }
}

main().catch((e: unknown) => {
  console.error(e instanceof Error ? e.message : e);
  process.exit(1);
});

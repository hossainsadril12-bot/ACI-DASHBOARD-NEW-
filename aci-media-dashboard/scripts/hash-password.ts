import { createInterface } from "node:readline/promises";
import { hashPassword } from "../src/auth/password";

async function main() {
  const rl = createInterface({ input: process.stdin, output: process.stderr });
  const plain = await rl.question("New admin password (12 to 72 characters): ");
  rl.close();
  console.log(`ADMIN_PASSWORD_HASH=${await hashPassword(plain)}`);
  console.error("Put that line in .env on the server, or in .env.local on a PC (never in git).");
  console.error("This is the password for a brand-new install only. Once a password has been reset or changed, the store keeps it and this line does nothing.");
  console.error("To change the admin password later, use Change password on My Access, or the admin-reset command on the server (npm run admin:reset on a PC).");
}

main().catch((e: unknown) => {
  console.error(e instanceof Error ? e.message : e);
  process.exit(1);
});

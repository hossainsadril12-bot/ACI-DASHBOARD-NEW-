import { MISMATCH_MESSAGE } from "../src/app/change-password/messages";
import { hashPassword } from "../src/auth/password";
import { passwordReader } from "./prompt";

async function main() {
  const reader = passwordReader();
  try {
    const plain = await reader.ask("New admin password (12 to 72 characters): ");
    // Nothing shows while typing, so a terminal asks twice. A pipe gives one line.
    if (process.stdin.isTTY && (await reader.ask("Repeat it: ")) !== plain) throw new Error(MISMATCH_MESSAGE);
    console.log(`ADMIN_PASSWORD_HASH=${await hashPassword(plain)}`);
  } finally {
    reader.close();
  }
  console.error("Put that line in .env on the server, or in .env.local on a PC (never in git).");
  console.error("This is the password for a brand-new install only. Once a password has been reset or changed, the store keeps it and this line does nothing.");
  console.error("To change the admin password later, use Change password on My Access, or the admin-reset command on the server (npm run admin:reset on a PC).");
}

main().catch((e: unknown) => {
  console.error(e instanceof Error ? e.message : e);
  process.exit(1);
});

import bcrypt from "bcryptjs";

export const BCRYPT_COST = 12;
const PREFIX = "bcrypt:";
const BCRYPT_RE = /^\$2[aby]\$\d{2}\$[./A-Za-z0-9]{53}$/;

/** True when `stored` is "bcrypt:" plus base64url of a real bcrypt hash. */
export function isBcryptHash(stored: string): boolean {
  if (!stored.startsWith(PREFIX)) return false;
  return BCRYPT_RE.test(Buffer.from(stored.slice(PREFIX.length), "base64url").toString("utf8"));
}

/** The password rules: at least 12 characters, at most 72 bytes (bcrypt reads no more). Returns the message, or null. */
export function checkPasswordRules(plain: string): string | null {
  if (plain.length < 12) return "Use a password of at least 12 characters.";
  if (Buffer.byteLength(plain, "utf8") > 72) return "Use a password of at most 72 bytes.";
  return null;
}

/** Hash for ADMIN_PASSWORD_HASH. Base64url keeps "$" out of .env files, which would expand it. */
export async function hashPassword(plain: string): Promise<string> {
  const broken = checkPasswordRules(plain);
  if (broken) throw new Error(broken);
  const hash = await bcrypt.hash(plain, BCRYPT_COST);
  return PREFIX + Buffer.from(hash, "utf8").toString("base64url");
}

export async function verifyPassword(plain: string, stored: string): Promise<boolean> {
  if (!isBcryptHash(stored)) return false;
  const hash = Buffer.from(stored.slice(PREFIX.length), "base64url").toString("utf8");
  if (Buffer.byteLength(plain, "utf8") > 72) return false;
  return bcrypt.compare(plain, hash);
}

/**
 * A cost-12 bcrypt hash of a random string nobody kept. An unknown staff ID is checked against it,
 * so it takes as long as a real one and the reply cannot tell an attacker which IDs exist.
 */
export const DUMMY_HASH =
  "bcrypt:JDJiJDEyJC5RY2RJNi81RWloTHRpZ1FvMW8yeC5jeEhMV1hxTWxnTEMyeDBvV3pQYk9qRC84NzZQQzMu";

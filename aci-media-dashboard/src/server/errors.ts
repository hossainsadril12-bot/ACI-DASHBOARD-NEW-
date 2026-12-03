// The class lives in the leaf @/lib/errors so client code can use it; server imports from here keep working.
export { ValidationError } from "@/lib/errors";

export function isUniqueViolation(e: unknown): boolean {
  const err = e as { code?: string; cause?: { code?: string } } | null;
  return err?.code === "23505" || err?.cause?.code === "23505";
}

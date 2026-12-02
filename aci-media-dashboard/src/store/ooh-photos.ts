import { eq } from "drizzle-orm";
import type { Store, StoreTx } from "./client";
import { oohPhoto } from "./schema";

// OOH site photos: bytes in the store so a backup stays one file. Ids are 32 hex characters made on the server.

export const PHOTO_ID_RE = /^[0-9a-f]{32}$/;
export const PHOTO_TYPES = ["image/jpeg", "image/png", "image/webp"] as const;
export type PhotoType = (typeof PHOTO_TYPES)[number];
export const MAX_PHOTO_BYTES = 4 * 1024 * 1024;

export async function savePhoto(db: Store | StoreTx, input: { id: string; type: PhotoType; bytes: Buffer }): Promise<void> {
  await db.insert(oohPhoto).values({ id: input.id, type: input.type, sizeBytes: input.bytes.length, bytes: input.bytes });
}

export async function getPhoto(store: Store, id: string): Promise<{ type: PhotoType; bytes: Buffer } | null> {
  if (!PHOTO_ID_RE.test(id)) return null;
  const [row] = await store.select({ type: oohPhoto.type, bytes: oohPhoto.bytes }).from(oohPhoto).where(eq(oohPhoto.id, id)).limit(1);
  return row ? { type: row.type as PhotoType, bytes: row.bytes } : null;
}

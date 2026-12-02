import { describe, expect, it } from "vitest";
import { createTestStore } from "./test-store";
import { getPhoto, MAX_PHOTO_BYTES, savePhoto } from "./ooh-photos";

const ID = "0123456789abcdef0123456789abcdef";
const png = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1, 2, 3]);

describe("ooh photos", () => {
  it("saves and reads back the bytes and type", async () => {
    const store = await createTestStore();
    await savePhoto(store, { id: ID, type: "image/png", bytes: png });
    expect(await getPhoto(store, ID)).toEqual({ type: "image/png", bytes: png });
  });
  it("returns null for an unknown or malformed id without querying oddly", async () => {
    const store = await createTestStore();
    expect(await getPhoto(store, ID)).toBeNull();
    expect(await getPhoto(store, "../etc/passwd")).toBeNull();
    expect(await getPhoto(store, "ABCDEF0123456789ABCDEF0123456789")).toBeNull();
  });
  it("the database refuses a bad id, a bad type, an empty or oversize photo", async () => {
    const store = await createTestStore();
    await expect(savePhoto(store, { id: "short", type: "image/png", bytes: png })).rejects.toThrow();
    await expect(savePhoto(store, { id: ID, type: "image/gif" as never, bytes: png })).rejects.toThrow();
    await expect(savePhoto(store, { id: ID, type: "image/png", bytes: Buffer.alloc(0) })).rejects.toThrow();
    await expect(savePhoto(store, { id: ID, type: "image/png", bytes: Buffer.alloc(MAX_PHOTO_BYTES + 1) })).rejects.toThrow();
  });
  it("photos are never changed or deleted", async () => {
    const store = await createTestStore();
    await savePhoto(store, { id: ID, type: "image/png", bytes: png });
    await expect(store.$client.execute({ sql: "UPDATE ooh_photo SET type = 'image/jpeg' WHERE id = ?", args: [ID] })).rejects.toThrow(/cannot be changed/);
    await expect(store.$client.execute({ sql: "DELETE FROM ooh_photo WHERE id = ?", args: [ID] })).rejects.toThrow(/cannot be deleted/);
  });
});

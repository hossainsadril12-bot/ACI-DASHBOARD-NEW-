import { describe, expect, it } from "vitest";
import { createTestStore } from "./test-store";
import { getPhoto, MAX_PHOTO_BYTES, savePhoto } from "./ooh-photos";

const ID = "0123456789abcdef0123456789abcdef";
const png = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1, 2, 3]);

// Drizzle wraps the driver error, so the CHECK constraint name sits on the cause. Collect the whole chain.
async function refusal(write: Promise<unknown>): Promise<string> {
  try {
    await write;
  } catch (e) {
    const parts: string[] = [];
    let cur: unknown = e;
    while (cur instanceof Error) {
      parts.push(cur.message);
      cur = cur.cause;
    }
    return parts.join("\n");
  }
  throw new Error("expected the database to refuse the write");
}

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
  it("the database refuses a short id by constraint name", async () => {
    const store = await createTestStore();
    expect(await refusal(savePhoto(store, { id: "short", type: "image/png", bytes: png }))).toMatch(/ooh_photo_id_format/);
  });
  it("the database refuses a 32-character id with a non-hex letter by constraint name", async () => {
    // 32 characters, so only the GLOB half of the check can refuse it
    const store = await createTestStore();
    expect(await refusal(savePhoto(store, { id: "0123456789abcdef0123456789abcdeg", type: "image/png", bytes: png }))).toMatch(/ooh_photo_id_format/);
  });
  it("the database refuses a 32-character uppercase hex id by constraint name", async () => {
    // 32 characters, so only the GLOB half of the check can refuse it
    const store = await createTestStore();
    expect(await refusal(savePhoto(store, { id: "0123456789ABCDEF0123456789ABCDEF", type: "image/png", bytes: png }))).toMatch(/ooh_photo_id_format/);
  });
  it("the database refuses a bad type by constraint name", async () => {
    const store = await createTestStore();
    expect(await refusal(savePhoto(store, { id: ID, type: "image/gif" as never, bytes: png }))).toMatch(/ooh_photo_type_valid/);
  });
  it("the database refuses an empty photo by constraint name", async () => {
    const store = await createTestStore();
    expect(await refusal(savePhoto(store, { id: ID, type: "image/png", bytes: Buffer.alloc(0) }))).toMatch(/ooh_photo_size_valid/);
  });
  it("the database refuses an oversize photo by constraint name", async () => {
    const store = await createTestStore();
    expect(await refusal(savePhoto(store, { id: ID, type: "image/png", bytes: Buffer.alloc(MAX_PHOTO_BYTES + 1) }))).toMatch(/ooh_photo_size_valid/);
  });
  it("the database refuses a size_bytes that does not match the stored bytes", async () => {
    const store = await createTestStore();
    await expect(
      store.$client.execute({
        sql: "INSERT INTO ooh_photo (id, type, size_bytes, bytes, created_at) VALUES (?, ?, ?, ?, ?)",
        args: [ID, "image/png", 99, png.subarray(0, 3), 0],
      }),
    ).rejects.toThrow(/ooh_photo_size_valid/);
  });
  it("photos are never changed or deleted", async () => {
    const store = await createTestStore();
    await savePhoto(store, { id: ID, type: "image/png", bytes: png });
    await expect(store.$client.execute({ sql: "UPDATE ooh_photo SET type = 'image/jpeg' WHERE id = ?", args: [ID] })).rejects.toThrow(/cannot be changed/);
    await expect(store.$client.execute({ sql: "DELETE FROM ooh_photo WHERE id = ?", args: [ID] })).rejects.toThrow(/cannot be deleted/);
  });
});

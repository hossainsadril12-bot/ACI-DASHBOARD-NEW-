import { describe, expect, it } from "vitest";
import { ValidationError } from "@/lib/errors";
import { NOT_A_PHOTO, PHOTO_TOO_LARGE } from "@/lib/ooh/edits";
import { fitWithin, shrinkPhoto } from "./photo-shrink";

// The browser shrinks a billboard photo to at most 1600 px on its long side before upload. fitWithin is the size rule;
// shrinkPhoto's refusals run before any canvas, so they are checked here (the canvas part is checked in the browser).

describe("fitWithin", () => {
  it("scales a wide photo down to 1600 on its long side", () => {
    expect(fitWithin(4000, 3000)).toEqual({ w: 1600, h: 1200 });
  });
  it("leaves a photo already inside 1600 unchanged", () => {
    expect(fitWithin(1000, 800)).toEqual({ w: 1000, h: 800 });
  });
  it("scales a tall photo by its height: 900 × 3000 → 480 × 1600", () => {
    expect(fitWithin(900, 3000)).toEqual({ w: 480, h: 1600 });
  });
  it("takes another limit", () => {
    expect(fitWithin(400, 200, 100)).toEqual({ w: 100, h: 50 });
  });
  it("never rounds a side down to 0 px", () => {
    expect(fitWithin(5000, 1)).toEqual({ w: 1600, h: 1 });
    expect(fitWithin(1, 5000)).toEqual({ w: 1, h: 1600 });
  });
});

describe("shrinkPhoto refusals", () => {
  it("refuses a file that isn't a JPG, PNG or WebP photo", async () => {
    await expect(shrinkPhoto(new File(["hello"], "notes.txt", { type: "text/plain" }))).rejects.toThrow(NOT_A_PHOTO);
    await expect(shrinkPhoto(new File(["gif"], "a.gif", { type: "image/gif" }))).rejects.toThrow(NOT_A_PHOTO);
  });
  it("refuses a photo over 20 MB before shrinking", async () => {
    const big = new File([new Uint8Array(20 * 1024 * 1024 + 1)], "huge.jpg", { type: "image/jpeg" });
    await expect(shrinkPhoto(big)).rejects.toThrow(PHOTO_TOO_LARGE);
  });
  it("refuses with a ValidationError, so the form shows its message (and anything else as the generic one)", async () => {
    await expect(shrinkPhoto(new File(["x"], "a.txt", { type: "text/plain" }))).rejects.toBeInstanceOf(ValidationError);
  });
  it("uses the exact messages", () => {
    expect(NOT_A_PHOTO).toBe("Use a JPG, PNG or WebP photo.");
    expect(PHOTO_TOO_LARGE).toBe("That photo is too large (max 20 MB).");
  });
});

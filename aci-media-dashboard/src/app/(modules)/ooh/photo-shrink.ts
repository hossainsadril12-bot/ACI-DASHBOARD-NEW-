import { ValidationError } from "@/lib/errors";
import { NOT_A_PHOTO, PHOTO_TOO_LARGE } from "@/lib/ooh/edits";

// Billboard photos are shrunk in the browser before upload: at most 1600 px on the long side, JPEG at quality 0.85.
// The server still sniffs the bytes and caps the size; this only keeps uploads small and fast.

const TYPES = new Set(["image/jpeg", "image/png", "image/webp"]);
const MAX_INPUT_BYTES = 20 * 1024 * 1024;

/** The size that fits inside max × max, keeping the shape; a photo already inside is unchanged. No side goes below 1 px. */
export function fitWithin(w: number, h: number, max = 1600): { w: number; h: number } {
  const long = Math.max(w, h);
  if (long <= max) return { w, h };
  const k = max / long;
  return { w: Math.max(1, Math.round(w * k)), h: Math.max(1, Math.round(h * k)) };
}

/** The photo as a JPEG blob, shrunk with fitWithin. Refuses (ValidationError, exact message) a non-photo or one over 20 MB. */
export async function shrinkPhoto(file: File): Promise<Blob> {
  if (!TYPES.has(file.type)) throw new ValidationError(NOT_A_PHOTO);
  if (file.size > MAX_INPUT_BYTES) throw new ValidationError(PHOTO_TOO_LARGE);
  let bitmap: ImageBitmap;
  try {
    bitmap = await createImageBitmap(file);
  } catch {
    throw new ValidationError(NOT_A_PHOTO); // the browser could not read it as a picture
  }
  try {
    const { w, h } = fitWithin(bitmap.width, bitmap.height);
    const canvas = document.createElement("canvas");
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error("No 2D canvas");
    // JPEG has no transparency: without a white ground, a transparent PNG's clear parts turn black.
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, w, h);
    ctx.drawImage(bitmap, 0, 0, w, h);
    const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/jpeg", 0.85));
    if (!blob) throw new Error("The canvas made no JPEG");
    return blob;
  } finally {
    bitmap.close();
  }
}

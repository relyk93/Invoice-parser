/** Server upload cap (Vercel's serverless body limit is 4.5 MB). */
export const MAX_UPLOAD_BYTES = 4 * 1024 * 1024;
/** Largest raw image we'll accept before shrinking it in the browser. */
export const MAX_RAW_IMAGE_BYTES = 30 * 1024 * 1024;

const TARGET_BYTES = 3 * 1024 * 1024;

function toBlob(canvas: HTMLCanvasElement, quality: number): Promise<Blob | null> {
  return new Promise((resolve) => canvas.toBlob(resolve, "image/jpeg", quality));
}

/**
 * Phone photos are often 4-12 MB. Downscale to a readable size (long edge <= 2400px)
 * and re-encode as JPEG so they fit the upload cap. PDFs and small images pass through.
 * Throws if the image can't be brought under the cap.
 */
export async function prepareUpload(file: File): Promise<File> {
  if (!file.type.startsWith("image/") || file.size <= 1.5 * 1024 * 1024) return file;

  let bitmap: ImageBitmap;
  try {
    bitmap = await createImageBitmap(file);
  } catch {
    if (file.size <= MAX_UPLOAD_BYTES) return file;
    throw new Error("We couldn't read that image. Try a JPG or PNG under 4 MB.");
  }

  try {
    let edge = 2400;
    let quality = 0.85;
    for (let attempt = 0; attempt < 5; attempt++) {
      const scale = Math.min(1, edge / Math.max(bitmap.width, bitmap.height));
      const canvas = document.createElement("canvas");
      canvas.width = Math.round(bitmap.width * scale);
      canvas.height = Math.round(bitmap.height * scale);
      const ctx = canvas.getContext("2d");
      if (!ctx) break;
      ctx.fillStyle = "#fff"; // flatten transparency (PNG) so text stays readable
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);

      const blob = await toBlob(canvas, quality);
      if (blob && blob.size <= TARGET_BYTES) {
        return new File([blob], file.name.replace(/\.[^.]+$/, "") + ".jpg", { type: "image/jpeg" });
      }
      edge = Math.round(edge * 0.8);
      quality = Math.max(0.6, quality - 0.08);
    }
  } finally {
    bitmap.close();
  }
  if (file.size <= MAX_UPLOAD_BYTES) return file;
  throw new Error("That image is too large to shrink automatically. Try a smaller photo.");
}

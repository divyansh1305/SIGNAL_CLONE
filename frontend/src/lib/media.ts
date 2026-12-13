// Data usage > "Sent media quality". Standard resizes photos to at most 1600 px on the
// long side and re-encodes them as JPEG (like Signal's standard quality); High sends the
// original file. GIFs, PNGs with transparency and non-images are never changed.

const STANDARD_MAX = 1600;

export async function prepareForSending(file: File, quality: string): Promise<File> {
  if (quality === "High" || !/^image\/(jpeg|png|webp|heic)$/.test(file.type)) return file;
  try {
    const bitmap = await createImageBitmap(file);
    const scale = Math.min(1, STANDARD_MAX / Math.max(bitmap.width, bitmap.height));
    if (scale === 1 && file.size < 1_000_000) return file;
    const canvas = document.createElement("canvas");
    canvas.width = Math.round(bitmap.width * scale);
    canvas.height = Math.round(bitmap.height * scale);
    const ctx = canvas.getContext("2d")!;
    ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    if (file.type === "image/png" && hasTransparency(ctx, canvas.width, canvas.height)) return file;
    const blob = await new Promise<Blob | null>((res) => canvas.toBlob(res, "image/jpeg", 0.82));
    if (!blob || blob.size >= file.size) return file;
    return new File([blob], file.name.replace(/\.\w+$/, "") + ".jpg", { type: "image/jpeg" });
  } catch {
    return file;
  }
}

function hasTransparency(ctx: CanvasRenderingContext2D, w: number, h: number): boolean {
  const data = ctx.getImageData(0, 0, w, h).data;
  for (let i = 3; i < data.length; i += 4 * 16) if (data[i] < 255) return true;
  return false;
}

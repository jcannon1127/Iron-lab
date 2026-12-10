/**
 * Shrink a photo in the browser before it is uploaded: phone photos are several
 * megabytes, and an estimate needs far less. Returns base64 JPEG data.
 */
export type ShrunkPhoto = { mediaType: "image/jpeg"; data: string; previewUrl: string };

const MAX_SIDE = 1280;

export async function shrinkPhoto(file: File): Promise<ShrunkPhoto> {
  if (!file.type.startsWith("image/")) throw new Error("Choose a photo.");
  const url = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error("That photo could not be opened."));
      el.src = url;
    });
    const scale = Math.min(1, MAX_SIDE / Math.max(img.naturalWidth, img.naturalHeight));
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.round(img.naturalWidth * scale));
    canvas.height = Math.max(1, Math.round(img.naturalHeight * scale));
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error("That photo could not be opened.");
    ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
    const previewUrl = canvas.toDataURL("image/jpeg", 0.8);
    return { mediaType: "image/jpeg", data: previewUrl.slice(previewUrl.indexOf(",") + 1), previewUrl };
  } finally {
    URL.revokeObjectURL(url);
  }
}

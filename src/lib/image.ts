/** Kompres gambar di browser sebelum upload (JPEG, maks dimensi & ukuran tertentu). */
export async function compressImage(
  file: File,
  opts: { maxDim?: number; maxBytes?: number } = {},
): Promise<File> {
  const maxDim = opts.maxDim ?? 1600;
  const maxBytes = opts.maxBytes ?? 800 * 1024;
  if (typeof document === "undefined" || !file.type.startsWith("image/")) return file;

  try {
    const source =
      typeof createImageBitmap === "function"
        ? await createImageBitmap(file, { imageOrientation: "from-image" })
        : await loadImageElement(file);

    let width = source.width;
    let height = source.height;
    const initialScale = Math.min(1, maxDim / Math.max(width, height));
    width = Math.max(1, Math.round(width * initialScale));
    height = Math.max(1, Math.round(height * initialScale));

    const canvas = document.createElement("canvas");
    const ctx = canvas.getContext("2d");
    if (!ctx) return file;

    const qualities = [0.84, 0.74, 0.64, 0.54, 0.44, 0.34];
    let best: Blob | null = null;

    for (let round = 0; round < 4; round++) {
      canvas.width = width;
      canvas.height = height;
      ctx.fillStyle = "#ffffff";
      ctx.fillRect(0, 0, width, height);
      ctx.drawImage(source as CanvasImageSource, 0, 0, width, height);

      for (const q of qualities) {
        const blob = await canvasToBlob(canvas, "image/jpeg", q);
        if (!blob) break;
        if (!best || blob.size < best.size) best = blob;
        if (blob.size <= maxBytes) {
          if ("close" in source && typeof source.close === "function") source.close();
          return new File([blob], jpegName(file.name), {
            type: "image/jpeg",
            lastModified: Date.now(),
          });
        }
      }
      width = Math.max(1, Math.round(width * 0.8));
      height = Math.max(1, Math.round(height * 0.8));
    }

    if ("close" in source && typeof source.close === "function") source.close();
    if (!best) return file;
    // Kalau hasil kompresi justru lebih berat dari file asli yang sudah kecil, pakai aslinya.
    if (best.size >= file.size && file.size <= maxBytes) return file;
    return new File([best], jpegName(file.name), { type: "image/jpeg", lastModified: Date.now() });
  } catch {
    return file;
  }
}

function jpegName(name: string): string {
  const base = name.replace(/\.[^.]+$/, "").trim() || "foto";
  return `${base}.jpg`;
}

function loadImageElement(file: File): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      URL.revokeObjectURL(url);
      resolve(img);
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error("IMAGE_LOAD_FAILED"));
    };
    img.src = url;
  });
}

function canvasToBlob(canvas: HTMLCanvasElement, type: string, quality: number): Promise<Blob | null> {
  return new Promise((resolve) => canvas.toBlob((b) => resolve(b), type, quality));
}

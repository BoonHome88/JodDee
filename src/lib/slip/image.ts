/** Prepare a slip photo/screenshot for OCR: downscale, grayscale, stretch contrast, fix dark-mode screenshots. */

const MAX_SIDE = 2000;
const MIN_WIDTH = 1000;
export const MAX_FILE_BYTES = 20 * 1024 * 1024;

export async function prepareForOcr(file: Blob): Promise<Blob> {
  const bmp = await createImageBitmap(file);
  try {
    let scale = Math.min(1, MAX_SIDE / Math.max(bmp.width, bmp.height));
    if (bmp.width * scale < MIN_WIDTH) scale = Math.min(MIN_WIDTH / bmp.width, 2.5); // upscale small screenshots
    const w = Math.max(1, Math.round(bmp.width * scale));
    const h = Math.max(1, Math.round(bmp.height * scale));
    const canvas = document.createElement("canvas");
    canvas.width = w; canvas.height = h;
    const ctx = canvas.getContext("2d", { willReadFrequently: true });
    if (!ctx) throw new Error("canvas unavailable");
    ctx.fillStyle = "#fff"; ctx.fillRect(0, 0, w, h);
    ctx.drawImage(bmp, 0, 0, w, h);

    const img = ctx.getImageData(0, 0, w, h);
    const d = img.data;
    const total = w * h;
    // 1) grayscale, and decide whether this is a dark-mode screenshot (light text on dark background)
    let sum = 0;
    for (let i = 0; i < d.length; i += 4) {
      const y = Math.round(0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2]);
      d[i] = y; sum += y;
    }
    const invert = sum / total < 110; // Tesseract reads dark-on-light far better
    // 2) histogram of the (possibly inverted) image, then stretch contrast between the 0.1th and 99.9th percentile (text is sparse, so keep the tails)
    const hist = new Uint32Array(256);
    for (let i = 0; i < d.length; i += 4) { if (invert) d[i] = 255 - d[i]; hist[d[i]]++; }
    let acc = 0, lo = 0, hi = 255;
    for (let v = 0; v < 256; v++) { acc += hist[v]; if (acc >= total * 0.001) { lo = v; break; } }
    acc = 0;
    for (let v = 255; v >= 0; v--) { acc += hist[v]; if (acc >= total * 0.001) { hi = v; break; } }
    const range = Math.max(1, hi - lo);
    for (let i = 0; i < d.length; i += 4) {
      const y = Math.min(255, Math.max(0, ((d[i] - lo) * 255) / range));
      d[i] = d[i + 1] = d[i + 2] = y; d[i + 3] = 255;
    }
    ctx.putImageData(img, 0, 0);
    return await new Promise<Blob>((res, rej) => canvas.toBlob((b) => (b ? res(b) : rej(new Error("toBlob failed"))), "image/png"));
  } finally {
    bmp.close();
  }
}

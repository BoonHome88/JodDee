import type { Worker } from "tesseract.js";

/**
 * Tesseract runs in a Web Worker and is loaded on demand (≈3 MB WASM + 1 MB Thai data), so it never
 * slows down normal use of the app. All files are served from /ocr (see scripts/copy-ocr-assets.mjs).
 */
let current: Promise<Worker> | null = null;
let onProgress: ((p: number) => void) | null = null;

const abs = (p: string) => new URL(p, window.location.origin).href;

function getWorker(): Promise<Worker> {
  if (!current) {
    current = import("tesseract.js")
      .then(({ createWorker }) =>
        createWorker("tha+eng", 1, {
          workerPath: abs("/ocr/worker.min.js"),
          corePath: abs("/ocr/core"),
          langPath: abs("/ocr/lang"),
          gzip: true,
          logger: (m: { status: string; progress: number }) => {
            if (m.status === "recognizing text") onProgress?.(m.progress);
          },
        }))
      .catch((e) => { current = null; throw e; });
  }
  return current;
}

/** Warm the engine up (called when the import dialog opens). Errors surface later, on recognise. */
export function preloadOcr() { void getWorker().catch(() => undefined); }

export async function recognize(image: Blob, progress?: (p: number) => void): Promise<string> {
  const worker = await getWorker();
  onProgress = progress ?? null;
  try {
    const { data } = await worker.recognize(image);
    return data.text || "";
  } finally {
    onProgress = null;
  }
}

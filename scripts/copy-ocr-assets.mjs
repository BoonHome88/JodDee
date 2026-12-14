// Copies the self-hosted OCR engine (tesseract.js worker + WASM core + Thai + English language data)
// from node_modules into public/ocr so slip reading works without any third-party CDN
// and keeps working offline once cached. Runs automatically before `dev` and `build`.
import { cpSync, existsSync, mkdirSync, rmSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const nm = (p) => join(root, "node_modules", p);
const out = join(root, "public", "ocr");

const files = [
  [nm("tesseract.js/dist/worker.min.js"), join(out, "worker.min.js")],
  ...["tesseract-core-relaxedsimd-lstm", "tesseract-core-simd-lstm", "tesseract-core-lstm"].map((n) => [
    nm(`tesseract.js-core/${n}.wasm.js`), join(out, "core", `${n}.wasm.js`),
  ]),
  ...["tha", "eng"].map((l) => [nm(`@tesseract.js-data/${l}/4.0.0_best_int/${l}.traineddata.gz`), join(out, "lang", `${l}.traineddata.gz`)]),
];

const missing = files.filter(([src]) => !existsSync(src));
if (missing.length) {
  console.error("OCR assets missing, run `npm install` first:\n" + missing.map(([s]) => " - " + s).join("\n"));
  process.exit(1);
}
rmSync(out, { recursive: true, force: true });
for (const [src, dst] of files) { mkdirSync(dirname(dst), { recursive: true }); cpSync(src, dst); }
console.log(`OCR assets copied to public/ocr (${files.length} files)`);

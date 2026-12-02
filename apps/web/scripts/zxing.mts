// Copies the barcode reader's WebAssembly into public/, so scanning loads it
// from this server instead of a CDN. Runs before `dev` and `build`.
import { copyFile, mkdir } from "node:fs/promises";
import { createRequire } from "node:module";
import path from "node:path";

// zxing-wasm is barcode-detector's dependency, so resolve it from there.
const detector = createRequire(import.meta.url).resolve("barcode-detector/pure");
const wasm = createRequire(detector).resolve("zxing-wasm/reader/zxing_reader.wasm");
const target = path.join(import.meta.dirname, "../public/zxing");
await mkdir(target, { recursive: true });
await copyFile(wasm, path.join(target, "zxing_reader.wasm"));

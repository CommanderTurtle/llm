import { mkdir, copyFile, readFile, writeFile } from "node:fs/promises";
import { resolve, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { createHash } from "node:crypto";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const output = resolve(root, "resources/models");
await mkdir(output, { recursive: true });
const ort = resolve(root, "node_modules/onnxruntime-web");
const build = await Bun.build({
  entrypoints: [resolve(root, "scripts/models-entry.js")], target: "browser", format: "esm", minify: true,
  outdir: output, naming: "transformers.js",
  plugins: [{ name: "wasm-only", setup(builder) {
    builder.onResolve({ filter: /^onnxruntime-web\/webgpu$/ }, () => ({ path: resolve(ort, "dist/ort.wasm.bundle.min.mjs") }));
  } }],
});
if (!build.success) throw new AggregateError(build.logs, "Browser model bundle failed");
const copies = [
  ["onnxruntime-web/dist/ort-wasm-simd-threaded.mjs", "ort-wasm-simd-threaded.mjs"],
  ["onnxruntime-web/dist/ort-wasm-simd-threaded.wasm", "ort-wasm-simd-threaded.wasm"],
];
for (const [from, to] of copies) await copyFile(resolve(root, "node_modules", from), resolve(output, to));
const manifest = { transformers: "4.3.2", onnxruntime: JSON.parse(await readFile(resolve(ort, "package.json"), "utf8")).version, backend: "wasm", files: {} };
manifest.onnxruntimeCommit = (await readFile(resolve(ort, "__commit.txt"), "utf8")).trim();
for (const file of ["transformers.js", ...copies.map(([, to]) => to)]) {
  const bytes = await readFile(resolve(output, file));
  manifest.files[file] = { size: bytes.length, sha256: createHash("sha256").update(bytes).digest("hex") };
}
await writeFile(resolve(output, "runtime.lock.json"), JSON.stringify(manifest, null, 2) + "\n");
console.log("Bundled browser model runtime (WASM only). Model weights remain lazy-loaded.");

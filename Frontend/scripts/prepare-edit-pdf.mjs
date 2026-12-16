// Build the Edit PDF worker from the locked PDF.js distribution on this machine.
// The reviewed Unicode change below is the only modification to upstream code.
import { createHash } from "node:crypto";
import { cp, mkdir, readFile, writeFile } from "node:fs/promises";
import { createRequire } from "node:module";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("../", import.meta.url));
const version = "6.5.438";
const upstreamHash = "8336aabf764cb08c818555a2fd2545e4fed10837146de927564875c93b3c4f83";
const workerHash = "4024f31c664b8261cdbd4ecd8214b00ddf22582181c7db17c364dca6acec8d94";
const require = createRequire(import.meta.url);
const source = dirname(require.resolve("pdfjs-dist/package.json"));
const destination = join(root, "public", "redocx-edit-pdf");
const asset = "pdf.worker-" + version + "-unicode-" + workerHash.slice(0, 16) + ".mjs";
const sha256 = bytes => createHash("sha256").update(bytes).digest("hex");

if (require("pdfjs-dist/package.json").version !== version) {
  throw new Error("Edit PDF needs pdfjs-dist " + version + ". Run npm ci using the matching lockfile.");
}
const loadClient = base => readFile(join(base, "lib", "edit_pdf_document.js"), "utf8");
const client = await loadClient(root).catch(error => {
  if (error.code !== "ENOENT") throw error;
  return loadClient(join(root, "src"));
});
if (!client.includes('EDIT_PDF_PDFJS_VERSION = "' + version + '"') ||
    !client.includes('"/redocx-edit-pdf/' + asset + '"')) {
  throw new Error("The PDF.js version or worker URL in edit_pdf_document.js does not match this build.");
}
const original = await readFile(join(source, "legacy", "build", "pdf.worker.mjs"));
if (sha256(original) !== upstreamHash) {
  throw new Error("Unexpected PDF.js worker. Check the lockfile and reinstall with npm ci.");
}
// PDF.js uses the spelling shouldAddWhitepsace in this release. Consume a
// preceding word gap only once when the next glyph is a zero-width diacritic.
const before = "if (scaledDim) {\n          textChunk.prevTransform = getCurrentTextTransform();";
const after = "// ReDOCX modification: consume a word gap once for a zero-width mark.\n" +
  "        if (scaledDim || (category.isZeroWidthDiacritic && shouldAddWhitepsace())) {\n" +
  "          textChunk.prevTransform = getCurrentTextTransform();";
const worker = original.toString("utf8").replace(before, after);
if (sha256(worker) !== workerHash) {
  throw new Error("The PDF.js Unicode spacing change failed the integrity check.");
}

await mkdir(destination, { recursive: true });
const path = join(destination, asset);
try {
  await writeFile(path, worker, { flag: "wx" });
} catch (error) {
  if (error.code !== "EEXIST") throw error;
}
if (sha256(await readFile(path)) !== workerHash) {
  throw new Error("Unexpected contents in " + path + ". Inspect the generated asset before rebuilding.");
}
const target = join(destination, version);
await mkdir(target, { recursive: true });
for (const entry of ["cmaps", "standard_fonts", "wasm", "iccs", "LICENSE"]) {
  await cp(join(source, entry), join(target, entry), { recursive: true });
}
console.log("Verified Edit PDF worker and local PDF.js resources for " + version);

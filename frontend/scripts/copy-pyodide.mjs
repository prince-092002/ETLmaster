// Copies the Pyodide core from node_modules to frontend/public/pyodide/<version>/, so the site serves it itself.
// Usage: node scripts/copy-pyodide.mjs
import fs from "node:fs";
import path from "node:path";

const src = path.join(import.meta.dirname, "..", "node_modules", "pyodide");
const { version } = JSON.parse(fs.readFileSync(path.join(src, "package.json"), "utf8"));
const root = path.join(import.meta.dirname, "..", "public", "pyodide");
const FILES = ["pyodide.mjs", "pyodide.asm.mjs", "pyodide.asm.wasm", "python_stdlib.zip", "pyodide-lock.json"];

fs.rmSync(root, { recursive: true, force: true }); // drop earlier versions
fs.mkdirSync(path.join(root, version), { recursive: true });
for (const f of FILES) fs.copyFileSync(path.join(src, f), path.join(root, version, f));
console.log(`Pyodide ${version} core copied`);

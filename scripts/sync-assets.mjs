// Puts model, OCR and WASM files into public/assets and checks them against the manifest.
//   node scripts/sync-assets.mjs            copy or download what is missing, fail on any other hash
//   node scripts/sync-assets.mjs --update   accept the current files and rewrite the manifest
import { createHash } from 'node:crypto';
import { mkdir, readFile, rename, writeFile } from 'node:fs/promises';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const assets = join(root, 'public/assets');
const manifestPath = join(assets, 'manifest.json');
const update = process.argv.includes('--update');

const MODEL = 'https://huggingface.co/newmean-ai/pii-large/resolve/v1.1.0/';
const TESSDATA = 'https://github.com/tesseract-ocr/tessdata_fast/raw/4.1.0/';

const packageFile = (path) => join(root, 'node_modules', path);
const engine = (name) => ({ to: `ocr/engine/${name}`, copy: packageFile(`tesseract.js-core/${name}`) });

const PDF_FONTS = [
  ...['Regular', 'Bold', 'Italic', 'BoldItalic'].map((style) => `LiberationSans-${style}.ttf`),
  ...['', 'Bold', 'Italic', 'BoldItalic'].flatMap((style) => [`FoxitFixed${style}.pfb`, `FoxitSerif${style}.pfb`]),
  'FoxitSymbol.pfb',
  'FoxitDingbats.pfb',
];

const files = [
  { to: 'model/tokenizer.web.json', url: `${MODEL}tokenizer.web.json` },
  { to: 'model/onnx/model_q4e.onnx', url: `${MODEL}onnx/model_q4e.onnx` },
  ...['eng', 'ces', 'slk', 'deu', 'spa'].map((l) => ({ to: `ocr/lang/${l}.traineddata`, url: `${TESSDATA}${l}.traineddata` })),
  { to: 'ocr/engine/worker.min.js', copy: packageFile('tesseract.js/dist/worker.min.js') },
  // The browser loads one of these three, depending on what it supports.
  engine('tesseract-core-lstm.wasm.js'),
  engine('tesseract-core-simd-lstm.wasm.js'),
  engine('tesseract-core-relaxedsimd-lstm.wasm.js'),
  // Fonts for PDF files that bring none, also used for the tags, and decoders for pictures in scans.
  ...PDF_FONTS.map((name) => ({ to: `pdf/fonts/${name}`, copy: packageFile(`pdfjs-dist/standard_fonts/${name}`) })),
  ...['openjpeg', 'jbig2', 'qcms_bg'].map((name) => ({ to: `pdf/wasm/${name}.wasm`, copy: packageFile(`pdfjs-dist/wasm/${name}.wasm`) })),
];

const sha256 = (bytes) => createHash('sha256').update(bytes).digest('hex');
const readOrNull = (path) => readFile(path).catch(() => null);

const manifest = JSON.parse((await readOrNull(manifestPath)) ?? '{"files":{}}');

async function sync(file) {
  const target = join(assets, file.to);
  const expected = manifest.files[file.to]?.sha256;
  const present = await readOrNull(target);
  if (present && expected && sha256(present) === expected) return [file.to, manifest.files[file.to]];

  let bytes;
  if (file.copy) bytes = await readFile(file.copy);
  else {
    const res = await fetch(file.url);
    if (!res.ok) throw new Error(`${file.url}: HTTP ${res.status}`);
    bytes = Buffer.from(await res.arrayBuffer());
  }
  const hash = sha256(bytes);
  if (!update && hash !== expected) {
    throw new Error(`${file.to}: hash ${hash} is not the one in the manifest. If the change is intended, run with --update.`);
  }
  await mkdir(dirname(target), { recursive: true });
  await writeFile(`${target}.part`, bytes);
  await rename(`${target}.part`, target);
  return [file.to, { bytes: bytes.length, sha256: hash }];
}

const entries = await Promise.all(files.map(sync));
if (update) {
  entries.sort(([a], [b]) => a.localeCompare(b));
  await writeFile(manifestPath, `${JSON.stringify({ files: Object.fromEntries(entries) }, null, 2)}\n`);
}
const total = entries.reduce((sum, [, f]) => sum + f.bytes, 0);
console.log(`assets: ${entries.length} files, ${(total / 1e6).toFixed(1)} MB, ${update ? 'manifest written' : 'all hashes match'}`);

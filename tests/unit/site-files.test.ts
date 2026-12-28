import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, test } from 'vitest';
import manifest from '../../public/assets/manifest.json';

const MB = 1e6;
const walk = (dir: string): string[] =>
  readdirSync(dir, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(join(dir, e.name)) : [join(dir, e.name)]));
const sha256 = (path: string) => createHash('sha256').update(readFileSync(path)).digest('hex');

describe('files of the site (needs a finished build)', () => {
  test.each(Object.entries(manifest.files))('%s matches the manifest', (path, { bytes, sha256: hash }) => {
    expect(statSync(`dist/assets/${path}`).size).toBe(bytes);
    expect(sha256(`dist/assets/${path}`)).toBe(hash);
  });

  test('sizes stay within the GitHub limits', () => {
    const sizes = walk('dist').map((f) => statSync(f).size);
    expect(Math.max(...sizes)).toBeLessThan(50 * MB);
    expect(sizes.reduce((a, b) => a + b)).toBeLessThan(200 * MB);
  });

  test('the offline list has every file, and the size the help page names is right', () => {
    const list = JSON.parse(/const FILES = (\[.*\]);/.exec(readFileSync('dist/sw.js', 'utf8'))![1]!) as [string, string, number][];
    expect(list.map(([path]) => path).sort()).toEqual(walk('dist').map((f) => f.replace('dist/', '')).filter((f) => f !== 'sw.js' && f !== 'version.json').sort());
    // A saved copy compares itself with this file.
    const { version, commit } = JSON.parse(readFileSync('dist/version.json', 'utf8'));
    expect(readFileSync('dist/index.html', 'utf8')).toContain(`name="outis-version" content="${`${version} ${commit}`.trim()}"`);
    for (const [path, hash] of list) expect(sha256(`dist/${path}`), path).toBe(hash);
    const total = list.reduce((sum, [, , bytes]) => sum + bytes, 0) / MB;
    expect(total).toBeGreaterThan(54);
    expect(total).toBeLessThan(65);
  });

  test('ONNX Runtime is not in the build', () => {
    const files = walk('dist');
    expect(files.filter((f) => /ort-wasm|ort\..*\.m?js/.test(f))).toEqual([]);
    // Apart from the files in the manifest, the only WASM file is the Markdown converter, unchanged from its package.
    const wasm = files.filter((f) => f.endsWith('.wasm') && !Object.hasOwn(manifest.files, f.replace('dist/assets/', '')));
    expect(wasm.map(sha256)).toEqual([sha256('node_modules/@firecrawl/anydoc-wasm/anydoc_wasm_bg.wasm')]);
    expect(files.filter((f) => /onnxruntime.*\.js$/.test(f)).every((f) => statSync(f).size < 2000)).toBe(true);
  });

  test('every page has the security policy, and nothing loads from elsewhere', () => {
    for (const page of ['index.html', 'restore/index.html', 'help/index.html', 'support/index.html', 'trust/index.html', 'check/index.html']) {
      const html = readFileSync(`dist/${page}`, 'utf8');
      expect(html).toContain(`http-equiv="Content-Security-Policy" content="default-src 'none'`);
      expect(html.indexOf('Content-Security-Policy')).toBeLessThan(html.indexOf('<script'));
      expect(html).not.toMatch(/(src|href)="(https?:)?\/\//);
    }
  });

  test('the license list is up to date', () => {
    execFileSync('node', ['scripts/licenses.mjs', '--check']);
  });
});

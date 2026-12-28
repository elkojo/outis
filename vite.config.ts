import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { defineConfig, type Plugin } from 'vite';

/** The one place that knows where the site lives. CSP, base path and the text of the key all follow from it. */
const site = new URL(process.env.OUTIS_SITE ?? 'http://localhost:4173/outis/');
if (!site.pathname.endsWith('/')) throw new Error('OUTIS_SITE must end with "/"');

const here = (path: string) => fileURLToPath(new URL(path, import.meta.url));

/**
 * GitHub Pages cannot send headers, so the policy is a <meta> tag. Sources name the full path of the site, because all
 * projects of one GitHub user share an origin. The tag goes right after the charset, before anything that loads.
 */
function contentSecurityPolicy(): Plugin {
  const policy = [
    `default-src 'none'`,
    `script-src ${site} 'wasm-unsafe-eval'`,
    `worker-src ${site} blob:`,
    `connect-src ${site}`,
    `style-src ${site}`,
    `img-src ${site} blob:`,
    `font-src ${site}`,
    `manifest-src ${site}`,
    `form-action 'none'`,
    `base-uri 'none'`,
  ].join('; ');
  const charset = '<meta charset="utf-8" />';
  return {
    name: 'outis-csp',
    apply: 'build',
    transformIndexHtml: {
      order: 'post',
      handler(html, ctx) {
        if (!html.includes(charset)) throw new Error(`${ctx.path}: ${charset} not found`);
        return html.replace(charset, `${charset}\n    <meta http-equiv="Content-Security-Policy" content="${policy}" />`);
      },
    },
  };
}

/** The version and the commit it was built from. In the pages, not in the scripts, so that an update of a saved copy stays small. */
function versionTag(): Plugin[] {
  const { version } = JSON.parse(readFileSync(here('./package.json'), 'utf8')) as { version: string };
  let commit = process.env.GITHUB_SHA ?? '';
  try {
    commit ||= execFileSync('git', ['rev-parse', 'HEAD'], { cwd: here('.'), encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim();
  } catch {
    // Built from a downloaded archive. The link then leads to the main branch.
  }
  return [
    { name: 'outis-version', transformIndexHtml: () => [{ tag: 'meta', attrs: { name: 'outis-version', content: `${version} ${commit}`.trim() }, injectTo: 'head' }] },
    // A copy saved in the browser asks for this file to learn whether it is the latest one.
    { name: 'outis-version-file', apply: 'build', generateBundle() { this.emitFile({ type: 'asset', fileName: 'version.json', source: JSON.stringify({ version, commit }) }); } },
  ];
}

/** Writes the script for offline use, with the list of all files of this build and their hashes. The version file is left out, because it always has to come from the site. */
function offline(): Plugin {
  return {
    name: 'outis-offline',
    apply: 'build',
    closeBundle() {
      const dist = here('./dist/');
      const files = readdirSync(dist, { recursive: true, withFileTypes: true })
        .filter((f) => f.isFile() && f.name !== 'sw.js' && f.name !== 'version.json')
        .map((f) => `${f.parentPath}/${f.name}`.replace(/\/+/g, '/'))
        .sort()
        .map((path) => {
          const content = readFileSync(path);
          return [path.slice(dist.length), createHash('sha256').update(content).digest('hex'), content.length];
        });
      writeFileSync(`${dist}sw.js`, readFileSync(here('./src/offline/sw.js'), 'utf8').replace('/* files */ []', () => JSON.stringify(files)));
    },
  };
}

export default defineConfig({
  base: site.pathname,
  define: { __SITE_URL__: JSON.stringify(site.href) },
  plugins: [contentSecurityPolicy(), versionTag(), offline()],
  resolve: {
    alias: [
      // The detection package can also run on ONNX Runtime (14 MB). We use its built-in engine, so keep the other one out.
      { find: /^onnxruntime-web(\/.*)?$/, replacement: here('./src/stubs/onnxruntime.ts') },
    ],
  },
  worker: { format: 'es' },
  build: {
    target: 'es2023',
    assetsInlineLimit: 0,
    rolldownOptions: {
      input: { index: here('./index.html'), restore: here('./restore/index.html'), help: here('./help/index.html'), support: here('./support/index.html'), trust: here('./trust/index.html'), check: here('./check/index.html') },
      output: {
        // The PDF reader comes as .mjs. Servers that do not know this ending send it as plain data, and no browser runs that.
        assetFileNames: ({ names }) => `assets/[name]-[hash]${names[0]?.endsWith('.mjs') ? '.js' : '[extname]'}`,
      },
    },
  },
});

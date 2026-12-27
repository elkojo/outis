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

/** Writes the script for offline use, with the list of all files of this build and their hashes. */
function offline(): Plugin {
  return {
    name: 'outis-offline',
    apply: 'build',
    closeBundle() {
      const dist = here('./dist/');
      const files = readdirSync(dist, { recursive: true, withFileTypes: true })
        .filter((f) => f.isFile() && f.name !== 'sw.js')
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
  plugins: [contentSecurityPolicy(), offline()],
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
      input: { index: here('./index.html'), restore: here('./restore/index.html'), help: here('./help/index.html'), support: here('./support/index.html') },
      output: {
        // The PDF reader comes as .mjs. Servers that do not know this ending send it as plain data, and no browser runs that.
        assetFileNames: ({ names }) => `assets/[name]-[hash]${names[0]?.endsWith('.mjs') ? '.js' : '[extname]'}`,
      },
    },
  },
});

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

export default defineConfig({
  base: site.pathname,
  define: { __SITE_URL__: JSON.stringify(site.href) },
  plugins: [contentSecurityPolicy()],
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
      input: { index: here('./index.html'), restore: here('./restore/index.html'), help: here('./help/index.html') },
      output: {
        // The PDF reader comes as .mjs. Servers that do not know this ending send it as plain data, and no browser runs that.
        assetFileNames: ({ names }) => `assets/[name]-[hash]${names[0]?.endsWith('.mjs') ? '.js' : '[extname]'}`,
      },
    },
  },
});

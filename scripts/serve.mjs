// Serves dist/ the way GitHub Pages does: under a base path, compressed, and without any security headers.
import { createReadStream } from 'node:fs';
import { stat } from 'node:fs/promises';
import { createServer } from 'node:http';
import { dirname, extname, join, normalize, resolve } from 'node:path';
import { pipeline } from 'node:stream';
import { fileURLToPath } from 'node:url';
import { createGzip } from 'node:zlib';

const dist = resolve(dirname(fileURLToPath(import.meta.url)), '../dist');
const types = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8', '.wasm': 'application/wasm', '.svg': 'image/svg+xml', '.png': 'image/png', '.webmanifest': 'application/manifest+json',
};

export async function serve({ port = 4173, base = '/outis/', root = dist, cache = 'max-age=600' } = {}) {
  const requests = [];
  const state = { down: false, root };
  const server = createServer(async (req, res) => {
    if (state.down) return req.socket.destroy();
    requests.push({ method: req.method, url: req.url, length: Number(req.headers['content-length'] ?? 0) });
    const path = decodeURIComponent((req.url ?? '/').split('?')[0]);
    let file = path.startsWith(base) ? join(state.root, normalize(path.slice(base.length - 1))) : null;
    let info = file && (await stat(file).catch(() => null));
    if (info?.isDirectory()) info = await stat((file = join(file, 'index.html'))).catch(() => null);
    if (!file || !info) return res.writeHead(404, { 'content-type': 'text/plain' }).end('404');
    const type = types[extname(file)] ?? 'application/octet-stream';
    const gzip = /text|json|wasm|svg/.test(type) && /gzip/.test(String(req.headers['accept-encoding']));
    res.writeHead(200, {
      'content-type': type, 'cache-control': cache,
      ...(gzip ? { 'content-encoding': 'gzip' } : { 'content-length': info.size }),
    });
    const done = () => {};
    if (gzip) pipeline(createReadStream(file), createGzip(), res, done);
    else pipeline(createReadStream(file), res, done);
  });
  await new Promise((ok, fail) => server.once('error', fail).listen(port, 'localhost', ok));
  return { url: `http://localhost:${port}${base}`, requests, state, close: () => new Promise((ok) => { server.close(ok); server.closeAllConnections(); }) };
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  // Started by hand to try the latest build, so the browser must not show an older one.
  console.log(`Serving ${(await serve({ cache: 'no-cache' })).url}`);
}

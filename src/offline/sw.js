// Keeps the whole tool in the browser, for work without a connection. Registered only when the user asks for it.
// It never sees a document: it answers requests for the files listed here and sends nothing of its own.
/** @type {[path: string, sha256: string, bytes: number][]} */
const FILES = /* files */ [];

const CACHE = 'outis-files';
const scope = self.registration.scope;
const hashes = new Map(FILES.map(([path, hash]) => [scope + path, hash]));
/** The hash is part of the name, so files of the old and the new version can lie side by side. */
const keyOf = (url) => `${url}?${hashes.get(url)}`;

const TYPES = { html: 'text/html; charset=utf-8', js: 'text/javascript; charset=utf-8', css: 'text/css; charset=utf-8', json: 'application/json', wasm: 'application/wasm', svg: 'image/svg+xml', woff2: 'font/woff2', png: 'image/png', webmanifest: 'application/manifest+json' };

async function save([path, hash, bytes], cache) {
  const url = scope + path;
  if (await cache.match(keyOf(url))) return;
  const response = await fetch(url, { cache: 'no-cache' });
  if (!response.ok) throw new Error(`${path}: HTTP ${response.status}`);
  const content = await response.arrayBuffer();
  const digest = [...new Uint8Array(await crypto.subtle.digest('SHA-256', content))].map((b) => b.toString(16).padStart(2, '0')).join('');
  // Another version was published meanwhile. The browser tries again later, until then the old one stays.
  if (digest !== hash) throw new Error(`${path}: does not match this version`);
  const type = TYPES[path.split('.').pop()] ?? 'application/octet-stream';
  await cache.put(keyOf(url), new Response(content, { headers: { 'content-type': type, 'content-length': String(bytes) } }));
}

async function tell(message) {
  for (const client of await self.clients.matchAll({ includeUncontrolled: true })) if (client.url.startsWith(scope)) client.postMessage(message);
}

self.addEventListener('install', (event) => {
  event.waitUntil((async () => {
    const cache = await caches.open(CACHE);
    const total = FILES.reduce((sum, [, , bytes]) => sum + bytes, 0);
    const queue = [...FILES];
    let done = 0;
    await Promise.all(Array.from({ length: 4 }, async () => {
      for (let file = queue.shift(); file; file = queue.shift()) {
        await save(file, cache);
        done += file[2];
        await tell({ type: 'outis-saving', done, total });
      }
    }));
  })());
});

self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    const cache = await caches.open(CACHE);
    const current = new Set([...hashes.keys()].map(keyOf));
    for (const request of await cache.keys()) if (!current.has(request.url)) await cache.delete(request);
    await self.clients.claim();
  })());
});

// "Update now". A page in use must never get files of two versions, so this works only if no other page is open.
self.addEventListener('message', (event) => {
  if (event.data?.type !== 'outis-take-over') return;
  event.waitUntil((async () => {
    const open = (await self.clients.matchAll({ type: 'window', includeUncontrolled: true })).filter((client) => client.url.startsWith(scope));
    const alone = open.length <= 1;
    event.ports[0].postMessage(alone);
    if (alone) await self.skipWaiting();
  })());
});

self.addEventListener('fetch', (event) => {
  const { method, url } = event.request;
  if (method !== 'GET' || !url.startsWith(scope)) return;
  const address = url.split('#')[0];
  const file = address.endsWith('/') ? `${address}index.html` : address;
  if (hashes.has(file)) event.respondWith((async () => (await (await caches.open(CACHE)).match(keyOf(file))) ?? fetch(event.request))());
  else if (hashes.has(`${address}/index.html`)) event.respondWith(Response.redirect(`${address}/`));
});

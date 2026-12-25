/**
 * Starts a module worker that obeys the page's Content-Security-Policy.
 *
 * A worker loaded from a normal address takes its policy from the HTTP headers of its script, and GitHub Pages sends
 * none, so such a worker could contact any server. A worker started from a blob inherits the policy of the page.
 */
export function spawnWorker(scriptUrl: string): Worker {
  const absolute = new URL(scriptUrl, location.href).href;
  const blob = new Blob([`import ${JSON.stringify(absolute)};`], { type: 'text/javascript' });
  const blobUrl = URL.createObjectURL(blob);
  const worker = new Worker(blobUrl, { type: 'module' });
  worker.addEventListener('message', () => URL.revokeObjectURL(blobUrl), { once: true });
  return worker;
}

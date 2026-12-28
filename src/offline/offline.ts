/** Saving the tool in the browser, for work without a connection. */
export type OfflineState = 'unsupported' | 'off' | 'saved';

const scope = import.meta.env.BASE_URL;
const registration = () => navigator.serviceWorker.getRegistration(scope);

export async function offlineState(): Promise<OfflineState> {
  if (!('serviceWorker' in navigator)) return 'unsupported';
  try {
    const found = await registration();
    return found?.active ? 'saved' : 'off';
  } catch {
    return 'unsupported';
  }
}

export interface Version {
  number: string;
  commit: string;
}
/** The version on the site. This file is never saved, so the answer does not come from the copy. Null without a connection. */
export async function latestVersion(): Promise<Version | null> {
  if (!navigator.onLine) return null;
  try {
    const response = await fetch(`${scope}version.json`, { cache: 'no-store' });
    if (!response.ok) return null;
    const { version, commit } = (await response.json()) as { version: unknown; commit: unknown };
    return typeof version === 'string' && version ? { number: version, commit: String(commit ?? '') } : null;
  } catch {
    return null;
  }
}

/** Until the worker has reached the state. It becomes redundant when a file could not be saved. */
const reached = (worker: ServiceWorker, ...states: ServiceWorkerState[]) =>
  new Promise<void>((resolve, reject) => {
    const look = () => {
      if (states.includes(worker.state)) resolve();
      else if (worker.state === 'redundant') reject(new Error('Not all files could be saved'));
    };
    worker.addEventListener('statechange', look);
    look();
  });

/** Loads the new version. True if it has taken over, false if it waits until all pages of the old one are closed. */
export async function updateOffline(onProgress: (share: number) => void, mayTakeOver: () => boolean): Promise<boolean> {
  return listening(onProgress, async () => {
    const found = await registration();
    if (!found) throw new Error('No service worker');
    if (!found.waiting) await found.update();
    const worker = found.installing ?? found.waiting;
    if (!worker) throw new Error('The new version is not ready yet');
    await reached(worker, 'installed', 'activating', 'activated');
    if (!mayTakeOver()) return false;
    const alone = await new Promise<boolean>((resolve) => {
      const { port1, port2 } = new MessageChannel();
      port1.onmessage = ({ data }) => resolve(data === true);
      worker.postMessage({ type: 'outis-take-over' }, [port2]);
    });
    if (alone) await reached(worker, 'activated');
    return alone;
  });
}

async function listening<T>(onProgress: (share: number) => void, work: () => Promise<T>): Promise<T> {
  const listen = ({ data }: MessageEvent) => data?.type === 'outis-saving' && onProgress(data.done / data.total);
  navigator.serviceWorker.addEventListener('message', listen);
  navigator.serviceWorker.startMessages();
  try {
    return await work();
  } finally {
    navigator.serviceWorker.removeEventListener('message', listen);
  }
}

export async function saveForOffline(onProgress: (share: number) => void): Promise<void> {
  await listening(onProgress, async () => {
    const { installing, waiting, active } = await navigator.serviceWorker.register(`${scope}sw.js`, { scope });
    const worker = installing ?? waiting ?? active;
    if (!worker) throw new Error('No service worker');
    await reached(worker, 'activated');
    // Otherwise the browser may clear the copy when space runs low. Firefox asks the user, so nobody waits for the answer.
    void navigator.storage?.persist?.().catch(() => false);
  });
}

export async function removeOffline(): Promise<void> {
  await (await registration())?.unregister();
  // Only our own files: other projects at the same address have caches too.
  await caches.delete('outis-files');
}

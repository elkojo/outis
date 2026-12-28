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

export async function saveForOffline(onProgress: (share: number) => void): Promise<void> {
  const listen = ({ data }: MessageEvent) => data?.type === 'outis-saving' && onProgress(data.done / data.total);
  navigator.serviceWorker.addEventListener('message', listen);
  navigator.serviceWorker.startMessages();
  try {
    const { installing, waiting, active } = await navigator.serviceWorker.register(`${scope}sw.js`, { scope });
    const worker = installing ?? waiting ?? active;
    if (!worker) throw new Error('No service worker');
    await new Promise<void>((resolve, reject) => {
      const look = () => {
        if (worker.state === 'activated') resolve();
        else if (worker.state === 'redundant') reject(new Error('Not all files could be saved'));
      };
      worker.addEventListener('statechange', look);
      look();
    });
    // Otherwise the browser may clear the copy when space runs low. Firefox asks the user, so nobody waits for the answer.
    void navigator.storage?.persist?.().catch(() => false);
  } finally {
    navigator.serviceWorker.removeEventListener('message', listen);
  }
}

export async function removeOffline(): Promise<void> {
  await (await registration())?.unregister();
  // Only our own files: other projects at the same address have caches too.
  await caches.delete('outis-files');
}

import type { Language } from '../i18n';
import { spawnWorker } from '../spawn-worker';
import { startLetters } from './letters';
import type { Prepared } from './prepare';
import prepareUrl from './prepare.worker?worker&url';
import type { Reader } from './read';
import { Readers } from './readers';

/** Starts the readers in the browser, with every file from our own site. */
export function siteReaders(language: Language, pages: number): Promise<Readers> {
  const base = new URL(`${import.meta.env.BASE_URL}assets/ocr/`, location.href).href;
  // Each reader takes about 200 MB of memory. More than three hardly read faster.
  const { deviceMemory = 8 } = navigator as { deviceMemory?: number };
  const most = deviceMemory < 8 ? 1 : Math.min(3, Math.floor(navigator.hardwareConcurrency / 2));
  return Readers.start(Math.max(1, Math.min(most, pages)), async (): Promise<Reader> => {
    // The library starts its worker from a blob too, so both obey the policy of the page, see spawn-worker.ts.
    const letters = await startLetters(language, { workerPath: `${base}engine/worker.min.js`, corePath: `${base}engine`, langPath: `${base}lang` });
    const helper = spawnWorker(prepareUrl);
    return {
      letters,
      prepare: (picture, way) =>
        new Promise<Prepared[]>((resolve, reject) => {
          helper.onmessage = ({ data }: MessageEvent<Prepared[]>) => resolve(data);
          helper.onerror = (event) => reject(new Error(event.message));
          helper.postMessage({ picture, way });
        }),
      stop: () => {
        helper.terminate();
        return letters.terminate();
      },
    };
  });
}

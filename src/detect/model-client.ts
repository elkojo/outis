import { spawnWorker } from '../spawn-worker';
import { splitText } from './chunks';
import { MODEL_FILES, type ModelFiles, type ModelProgress, type ModelSpan } from './model';
import type { FromWorker, ToWorker } from './model.worker';
import workerUrl from './model.worker.ts?worker&url';

export interface RunOptions {
  /** Share of the text that is done, 0 to 1. */
  onProgress?: (done: number) => void;
  signal?: AbortSignal;
}

export interface ModelPool {
  detect(text: string, options?: RunOptions): Promise<ModelSpan[]>;
}

type Runner = (text: string) => Promise<ModelSpan[]>;

async function downloadModel(onProgress?: (progress: ModelProgress) => void): Promise<ModelFiles> {
  const progress = MODEL_FILES.map(() => ({ loaded: 0, total: 0 }));
  const files = await Promise.all(
    MODEL_FILES.map(async (name, i) => {
      const response = await fetch(`${import.meta.env.BASE_URL}assets/model/${name}`);
      if (!response.ok || !response.body) throw new Error(`${name}: HTTP ${response.status}`);
      // A compressed answer states the compressed size, so the sum is an estimate and never goes above the total.
      progress[i]!.total = Number(response.headers.get('content-length')) || 0;
      const counter = new TransformStream<Uint8Array, Uint8Array>({
        transform(part, out) {
          progress[i]!.loaded += part.length;
          const loaded = progress.reduce((sum, p) => sum + p.loaded, 0);
          onProgress?.({ loaded, total: Math.max(loaded, progress.reduce((sum, p) => sum + p.total, 0)) });
          out.enqueue(part);
        },
      });
      return [name, await new Response(response.body.pipeThrough(counter)).arrayBuffer()] as const;
    }),
  );
  return Object.fromEntries(files) as ModelFiles;
}

function startWorker(files: ModelFiles): Promise<Runner> {
  const worker = spawnWorker(workerUrl);
  const post = (message: ToWorker) => worker.postMessage(message);
  const waiting = new Map<number, { resolve: (spans: ModelSpan[]) => void; reject: (error: Error) => void }>();
  let nextId = 0;

  const run: Runner = (text) =>
    new Promise((resolve, reject) => {
      waiting.set(++nextId, { resolve, reject });
      post({ type: 'detect', id: nextId, text });
    });

  return new Promise((resolve, reject) => {
    const failAll = (error: Error) => {
      reject(error);
      for (const call of waiting.values()) call.reject(error);
      waiting.clear();
    };
    worker.addEventListener('error', (event) => failAll(new Error(event.message || 'The detection worker did not start')));
    worker.addEventListener('message', ({ data }: MessageEvent<FromWorker>) => {
      if (data.type === 'ready') resolve(run);
      else if (data.type === 'result') {
        waiting.get(data.id)?.resolve(data.spans);
        waiting.delete(data.id);
      } else if (data.id === null) failAll(new Error(data.message));
      else {
        waiting.get(data.id)?.reject(new Error(data.message));
        waiting.delete(data.id);
      }
    });
    post({ type: 'load', files });
  });
}

/**
 * Loads the model. Rejects if a file is missing or does not match its published hash.
 * Long texts are shared among more workers. Those start only when needed and get the files from here, because the browser
 * cache does not reliably keep a file this large: without this, every worker downloaded it again.
 */
export async function loadModel(onProgress?: (progress: ModelProgress) => void): Promise<ModelPool> {
  const files = await downloadModel(onProgress);
  const runners = [await startWorker(files)];
  const most = Math.max(1, Math.min(4, Math.floor((navigator.hardwareConcurrency || 2) / 2)));

  return {
    async detect(text, { onProgress: report, signal } = {}) {
      const chunks = splitText(text);
      const wanted = Math.min(most, Math.ceil(chunks.length / 2));
      // If an extra worker fails to start, for example on a phone short of memory, the others do its work.
      const extra = await Promise.allSettled(Array.from({ length: Math.max(0, wanted - runners.length) }, () => startWorker(files)));
      for (const result of extra) if (result.status === 'fulfilled') runners.push(result.value);

      const found: ModelSpan[][] = [];
      let next = 0;
      let done = 0;
      await Promise.all(
        runners.map(async (run) => {
          while (next < chunks.length) {
            signal?.throwIfAborted();
            const index = next++;
            const chunk = chunks[index]!;
            found[index] = (await run(chunk.text)).map((s) => ({ ...s, start: s.start + chunk.start, end: s.end + chunk.start }));
            done += chunk.text.length;
            report?.(done / text.length);
          }
        }),
      );
      signal?.throwIfAborted();
      return found.flat();
    },
  };
}

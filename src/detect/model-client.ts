import { spawnWorker } from '../spawn-worker';
import type { DetectWithModel, ModelProgress, ModelSpan } from './model';
import type { FromWorker, ToWorker } from './model.worker';
import workerUrl from './model.worker.ts?worker&url';

/** Loads the model in a worker. Rejects if a file is missing or does not match its published hash. */
export function loadModel(onProgress?: (progress: ModelProgress) => void): Promise<DetectWithModel> {
  const worker = spawnWorker(workerUrl);
  const post = (message: ToWorker) => worker.postMessage(message);
  const waiting = new Map<number, { resolve: (spans: ModelSpan[]) => void; reject: (error: Error) => void }>();
  let nextId = 0;

  const detect: DetectWithModel = (text) =>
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
      if (data.type === 'progress') onProgress?.(data.progress);
      else if (data.type === 'ready') resolve(detect);
      else if (data.type === 'result') {
        waiting.get(data.id)?.resolve(data.spans);
        waiting.delete(data.id);
      } else if (data.id === null) failAll(new Error(data.message));
      else {
        waiting.get(data.id)?.reject(new Error(data.message));
        waiting.delete(data.id);
      }
    });
    post({ type: 'load', modelUrl: new URL(`${import.meta.env.BASE_URL}assets/model/`, location.href).href });
  });
}

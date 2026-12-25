import { createModel, type DetectWithModel, type ModelFiles, type ModelSpan } from './model';

export type ToWorker = { type: 'load'; files: ModelFiles } | { type: 'detect'; id: number; text: string };
export type FromWorker =
  | { type: 'ready' }
  | { type: 'result'; id: number; spans: ModelSpan[] }
  | { type: 'failed'; id: number | null; message: string };

const send = (message: FromWorker) => (self as unknown as { postMessage(m: FromWorker): void }).postMessage(message);
let model: DetectWithModel | null = null;

self.addEventListener('message', async ({ data }: MessageEvent<ToWorker>) => {
  const id = data.type === 'detect' ? data.id : null;
  try {
    if (data.type === 'load') {
      model = await createModel(data.files);
      send({ type: 'ready' });
    } else {
      if (!model) throw new Error('model not loaded');
      send({ type: 'result', id: data.id, spans: await model(data.text) });
    }
  } catch (error) {
    send({ type: 'failed', id, message: error instanceof Error ? error.message : String(error) });
  }
});

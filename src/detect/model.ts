import type { Redactor } from '@newmean-ai/pii';

/** A finding of the model, in UTF-16 offsets, with the model's own label. */
export interface ModelSpan {
  start: number;
  end: number;
  label: string;
}

export interface ModelProgress {
  loaded: number;
  total: number;
}

/** Runs the model on a text. The app uses the worker version, tests in Node call `createModel` directly. */
export type DetectWithModel = (text: string) => Promise<ModelSpan[]>;

export const MODEL_FILES = ['tokenizer.web.json', 'onnx/model_q4e.onnx'] as const;
export type ModelFiles = Record<(typeof MODEL_FILES)[number], ArrayBuffer>;

/** Starts the engine with files that are already loaded. It checks them against the published hashes. */
export async function createModel(files: ModelFiles): Promise<DetectWithModel> {
  const { createRedactor } = await import('@newmean-ai/pii');
  const base = 'https://model.invalid/';
  const redactor: Redactor = await createRedactor({
    engine: 'builtin',
    size: 'large',
    modelUrl: base,
    // Never reaches the network: every file comes from `files`, anything else fails.
    fetch: async (url) => {
      const file = files[String(url).slice(base.length) as keyof ModelFiles];
      return file ? new Response(file) : new Response(null, { status: 404 });
    },
    cache: false,
    verify: true,
  });
  return async (text) => (await redactor.detect(text)).map(({ start, end, label }) => ({ start, end, label }));
}

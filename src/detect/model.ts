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

export interface ModelOptions {
  /** Absolute address of the model folder on our own site, ends with "/". */
  modelUrl: string;
  fetch?: typeof fetch;
  onProgress?: (progress: ModelProgress) => void;
}

export async function createModel(options: ModelOptions): Promise<DetectWithModel> {
  const { createRedactor } = await import('@newmean-ai/pii');
  const loaded = new Map<string, ModelProgress>();
  const redactor: Redactor = await createRedactor({
    engine: 'builtin',
    size: 'large',
    modelUrl: options.modelUrl,
    // The package would use a cache name without our prefix. All projects of a GitHub user share one cache storage.
    cache: false,
    verify: true,
    ...(options.fetch ? { fetch: options.fetch } : {}),
    onProgress: (p) => {
      loaded.set(p.file, { loaded: p.loaded, total: p.total });
      const all = [...loaded.values()];
      options.onProgress?.({
        loaded: all.reduce((sum, f) => sum + f.loaded, 0),
        total: all.reduce((sum, f) => sum + f.total, 0),
      });
    },
  });
  return async (text) => (await redactor.detect(text)).map(({ start, end, label }) => ({ start, end, label }));
}

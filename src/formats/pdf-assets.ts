import type { PdfAssetPaths } from '@doccloak/core/pdf';
import workerUrl from 'pdfjs-dist/legacy/build/pdf.worker.min.mjs?url';

let worker: string | null = null;

/** Addresses of what the PDF engine loads while it works, all of it from our own site. */
export function siteAssets(): PdfAssetPaths {
  // The library starts its worker itself. Given a blob, the worker obeys the policy of the page, see spawn-worker.ts.
  const absolute = new URL(workerUrl, location.href).href;
  worker ??= URL.createObjectURL(new Blob([`import ${JSON.stringify(absolute)};`], { type: 'text/javascript' }));
  const base = new URL(`${import.meta.env.BASE_URL}assets/pdf/`, location.href).href;
  return {
    pdfjsWorkerUrl: worker,
    standardFontDataUrl: `${base}fonts/`,
    wasmUrl: `${base}wasm/`,
    loadFont: async (name) => {
      const response = await fetch(`${base}fonts/${tagFont(name)}`);
      if (!response.ok) throw new Error(`${name}: HTTP ${response.status}`);
      return new Uint8Array(await response.arrayBuffer());
    },
  };
}

/** Tags are set in one plain face, also between serif letters. It comes with the PDF reader, and a tag may stand out. */
export const tagFont = (name: string) => name.replace(/Serif|Mono/, 'Sans');

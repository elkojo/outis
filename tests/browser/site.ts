import { test as base, expect, type Request } from '@playwright/test';
import { serve } from '../../scripts/serve.mjs';

export const SITE = 'http://localhost:4173/outis/';
type Server = Awaited<ReturnType<typeof serve>>;

export interface NetworkLog {
  /** Everything the browser asked for, workers included. */
  requests: Request[];
  /** Requests that break the promise: another address, a body, a query, or anything but GET. */
  strays(): string[];
  /** How many requests for a file really reached the server, so not those answered by the browser cache. */
  arrived(file: string): number;
}

export const test = base.extend<{ network: NetworkLog }, { server: Server }>({
  server: [
    async ({}, use) => {
      const server = await serve();
      await use(server);
      await server.close();
    },
    { scope: 'worker', auto: true },
  ],
  network: async ({ context, server }, use) => {
    const requests: Request[] = [];
    const before = server.requests.length;
    context.on('request', (request) => requests.push(request));
    await use({
      requests,
      arrived: (file) => server.requests.slice(before).filter((r) => r.url?.endsWith(file)).length,
      strays: () => [
        ...requests
          .filter((r) => !r.url().startsWith('blob:'))
          .filter((r) => !r.url().startsWith(SITE) || r.url().includes('?') || r.method() !== 'GET' || r.postDataBuffer())
          .map((r) => `${r.method()} ${r.url()}`),
        // Second witness: what really arrived at the server.
        ...server.requests
          .slice(before)
          .filter((r) => r.method !== 'GET' || r.length > 0 || r.url?.includes('?') || !r.url?.startsWith('/outis/'))
          .map((r) => `arrived: ${r.method} ${r.url}`),
      ],
    });
  },
});
export { expect };

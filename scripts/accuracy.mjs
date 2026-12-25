// Prints what detection finds on the test texts.   node scripts/accuracy.mjs [--details] [--heldout]
import { createServer } from 'vite';
const server = await createServer({ configFile: false, server: { middlewareMode: true }, appType: 'custom', logLevel: 'error', optimizeDeps: { noDiscovery: true } });
try {
  const { report } = await server.ssrLoadModule('/tests/measure.ts');
  await report({ details: process.argv.includes('--details'), heldout: process.argv.includes('--heldout') });
} finally {
  await server.close();
}

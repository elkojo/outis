// Prints what detection finds on the test texts.   node scripts/accuracy.mjs [--details] [--heldout]   or --check for the suggested human check
import { createServer } from 'vite';
const server = await createServer({ configFile: false, server: { middlewareMode: true, ws: false, hmr: false }, appType: 'custom', logLevel: 'error', optimizeDeps: { noDiscovery: true } });
try {
  const { report, reportCheck } = await server.ssrLoadModule('/tests/measure.ts');
  if (process.argv.includes('--check')) await reportCheck();
  else
  await report({ details: process.argv.includes('--details'), heldout: process.argv.includes('--heldout') });
} finally {
  await server.close();
}

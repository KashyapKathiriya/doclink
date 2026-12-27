import { createEngine } from '@sentleaf/engine';
import Fastify from 'fastify';
// Keep this the only file named like a server entry, so hosts pick it up.
import { buildApp } from './build.js';
import { loadConfig } from './config.js';

// The unused import lets hosts that detect Fastify from the entry file do so.
void Fastify;

const config = loadConfig();
const engine = createEngine(config.engine);
const app = await buildApp({ engine, config }, { logger: true });
for (const signal of ['SIGTERM', 'SIGINT'] as const) {
  process.once(signal, () => void app.close().then(() => engine.close()));
}
await app.listen({ port: config.port, host: '0.0.0.0' });

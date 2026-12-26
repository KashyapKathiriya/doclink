import Fastify from 'fastify';
// Keep this the only file named like a server entry, so hosts pick it up.
import { buildApp } from './build.js';
import { loadConfig } from './config.js';
import { createDb } from './db.js';

// The unused import lets hosts that detect Fastify from the entry file do so.
void Fastify;

const config = loadConfig();
const app = await buildApp({ db: createDb(config.databaseUrl), config }, { logger: true });
await app.listen({ port: config.port, host: '0.0.0.0' });

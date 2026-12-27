import { createEngine } from '@sentleaf/engine';
import { writeFile } from 'node:fs/promises';
import { buildApp } from '../src/build.js';
import { loadConfig } from '../src/config.js';

const config = loadConfig({ DATABASE_URL: 'postgres://unused' });
const app = await buildApp({ engine: createEngine(config.engine), config });
await app.ready();
await writeFile(new URL('../openapi.json', import.meta.url), JSON.stringify(app.swagger(), null, 2) + '\n');
await app.close();

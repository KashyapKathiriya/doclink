import { writeFile } from 'node:fs/promises';
import { buildApp } from '../src/build.js';
import { loadConfig } from '../src/config.js';
import { createDb } from '../src/db.js';

const config = loadConfig({ DATABASE_URL: 'postgres://unused' });
const app = await buildApp({ db: createDb(config.databaseUrl), config });
await app.ready();
await writeFile(new URL('../openapi.json', import.meta.url), JSON.stringify(app.swagger(), null, 2) + '\n');
await app.close();

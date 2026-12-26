import { createDb, migrate } from '../src/db.js';

const db = createDb(process.env.DATABASE_URL!);
await migrate(db);
await db.end();
console.log('Schema is up to date.');

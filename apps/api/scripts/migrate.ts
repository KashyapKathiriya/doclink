import { createEngine } from '@sentleaf/engine';

// Preview builds must not apply unmerged schema changes to the live database.
if (process.env.VERCEL_ENV && process.env.VERCEL_ENV !== 'production') {
  console.log('Skipping migration outside production.');
} else {
  const engine = createEngine({ databaseUrl: process.env.DATABASE_URL! });
  await engine.migrate();
  await engine.close();
  console.log('Schema is up to date.');
}

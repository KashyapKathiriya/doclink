import type { Limits } from '@sentleaf/engine';

export function loadConfig(env: NodeJS.ProcessEnv = process.env) {
  const databaseUrl = env.DATABASE_URL;
  if (!databaseUrl) throw new Error('DATABASE_URL is not set');
  const production = env.NODE_ENV === 'production';
  if (production && !env.WEB_ORIGIN) throw new Error('WEB_ORIGIN is not set');
  const limits: Partial<Limits> = { inviteCode: env.INVITE_CODE?.trim() || null };
  if (env.MAX_FILE_BYTES) limits.maxFileBytes = Number(env.MAX_FILE_BYTES);
  if (env.MAX_USER_BYTES) limits.maxUserBytes = Number(env.MAX_USER_BYTES);
  if (env.PART_BYTES) limits.partBytes = Number(env.PART_BYTES);
  return {
    engine: { databaseUrl, ...limits },
    production,
    demo: env.DEMO !== 'off',
    port: Number(env.PORT ?? 4000),
    webOrigin: env.WEB_ORIGIN ?? 'http://localhost:3000',
  };
}

export type Config = ReturnType<typeof loadConfig>;

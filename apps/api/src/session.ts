import { SESSION_DAYS } from '@sentleaf/engine';
import type { FastifyReply, FastifyRequest } from 'fastify';
import type { Deps } from './build.js';

const COOKIE = 'session';

export const sessionOf = (request: FastifyRequest) => request.cookies[COOKIE];

export const userOf = ({ engine }: Deps, request: FastifyRequest) => engine.accounts.userFor(sessionOf(request));

export function setSession({ config }: Deps, reply: FastifyReply, session: string) {
  reply.setCookie(COOKIE, session, {
    path: '/',
    httpOnly: true,
    sameSite: 'lax',
    secure: config.production,
    maxAge: SESSION_DAYS * 86400,
  });
}

export const clearSession = (reply: FastifyReply) => reply.clearCookie(COOKIE, { path: '/' });

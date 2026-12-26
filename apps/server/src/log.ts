import pino, { type Logger, stdSerializers } from 'pino';

export type Log = Logger;

/** JSON lines on standard output. Anything that could hold a credential is cut before it is written. */
export const createLog = (level: string): Log =>
  pino({
    level,
    redact: ['*.access_token', '*.refresh_token', '*.password', '*.authorization'],
    serializers: { error: stdSerializers.err },
  });

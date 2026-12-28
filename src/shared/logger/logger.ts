import pino from 'pino';
import { env, isProd } from '#config/env.js';

export const logger = pino({
  level: env.LOG_LEVEL,
  base: { app: env.APP_NAME },
  redact: {
    paths: ['req.headers.authorization', 'req.headers.cookie', '*.password', '*.passwordHash', '*.token', '*.refreshToken'],
    censor: '[REDACTED]',
  },
  ...(isProd ? {} : { transport: { target: 'pino-pretty', options: { colorize: true, translateTime: 'SYS:HH:MM:ss', ignore: 'pid,hostname,app' } } }),
});

/** Server and database status messages: always shown, even when LOG_LEVEL hides info logs. */
export const startupLogger = logger.child({}, { level: 'info' });

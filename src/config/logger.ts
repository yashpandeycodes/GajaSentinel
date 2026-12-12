import pino, { type Logger } from 'pino';

export function createLogger(level: string = process.env.LOG_LEVEL ?? 'info'): Logger {
  return pino({
    name: 'gajasentinel-realtime-geo',
    level,
    base: {
      service: 'member3-realtime-geo',
    },
    redact: {
      paths: [
        'token',
        'auth.token',
        'headers.authorization',
        'password',
        'secret',
        'AUTH_JWT_SECRET',
        'DATABASE_URL',
      ],
      censor: '[REDACTED]',
    },
    timestamp: pino.stdTimeFunctions.isoTime,
  });
}

export const logger = createLogger();

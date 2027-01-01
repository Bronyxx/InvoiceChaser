import pino from 'pino';

/**
 * Structured logger powered by pino.
 *
 * - In development (non-production) logs are pretty-printed via pino-pretty.
 * - In production logs are emitted as JSON for log aggregators (Loki, CloudWatch, etc.).
 * - Log level is controlled by the LOG_LEVEL env var (default: "info").
 */
export const logger = pino({
  level: process.env.LOG_LEVEL ?? 'info',
  ...(process.env.NODE_ENV !== 'production' && {
    transport: {
      target: 'pino-pretty',
      options: { colorize: true },
    },
  }),
});

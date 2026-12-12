import pino from 'pino';
import { loggerEnv } from './env';

/**
 * Central logger. Redaction paths are deny-listed here rather than
 * left to call-site discipline, because "never log raw signature or
 * document contents" is a hard requirement, not a style preference.
 * Add new sensitive field paths here whenever a new log call touches
 * them — do not rely on remembering to omit them at the call site.
 */
export const logger = pino({
  level: loggerEnv.LOG_LEVEL,
  redact: {
    paths: [
      'accessToken',
      'req.headers.authorization',
      '*.accessToken',
      '*.signatureData',
      '*.signatureDataUrl',
      '*.fileBuffer',
      '*.pdfBytes',
      'piServerApiKey',
    ],
    censor: '[redacted]',
  },
  transport:
    loggerEnv.NODE_ENV === 'development'
      ? { target: 'pino-pretty', options: { colorize: true, translateTime: 'HH:MM:ss', ignore: 'pid,hostname' } }
      : undefined,
});

export function childLogger(bindings: Record<string, unknown>) {
  return logger.child(bindings);
}

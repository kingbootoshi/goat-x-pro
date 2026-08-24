/**
 * Lightweight logger - console-based, compatible with Cloudflare Workers.
 * Replaced winston because Workers lack Node.js fs/streams.
 */

type LogLevel = 'error' | 'warn' | 'info' | 'debug';

const LEVEL_PRIORITY: Record<LogLevel, number> = {
  error: 0,
  warn: 1,
  info: 2,
  debug: 3,
};

let currentLevel: LogLevel = (
  typeof process !== 'undefined' ? process.env?.LOG_LEVEL : undefined
) as LogLevel ?? 'info';

function shouldLog(level: LogLevel): boolean {
  return LEVEL_PRIORITY[level] <= LEVEL_PRIORITY[currentLevel];
}

function formatMessage(level: LogLevel, context: string, message: string, metadata?: Record<string, unknown>): string {
  const ts = new Date().toISOString();
  let msg = `${ts} [${level.toUpperCase()}] [${context}]: ${message}`;
  if (metadata && Object.keys(metadata).length > 0) {
    msg += ` ${JSON.stringify(metadata)}`;
  }
  return msg;
}

interface Logger {
  error(message: string, metadata?: Record<string, unknown>): void;
  warn(message: string, metadata?: Record<string, unknown>): void;
  info(message: string, metadata?: Record<string, unknown>): void;
  debug(message: string, metadata?: Record<string, unknown>): void;
  child(meta: Record<string, unknown>): Logger;
  level: string;
}

function makeLogger(context: string): Logger {
  const log: Logger = {
    error(message: string, metadata?: Record<string, unknown>) {
      if (shouldLog('error')) console.error(formatMessage('error', context, message, metadata));
    },
    warn(message: string, metadata?: Record<string, unknown>) {
      if (shouldLog('warn')) console.warn(formatMessage('warn', context, message, metadata));
    },
    info(message: string, metadata?: Record<string, unknown>) {
      if (shouldLog('info')) console.log(formatMessage('info', context, message, metadata));
    },
    debug(message: string, metadata?: Record<string, unknown>) {
      if (shouldLog('debug')) console.debug(formatMessage('debug', context, message, metadata));
    },
    child(meta: Record<string, unknown>) {
      const childContext = meta.context ? `${context}:${meta.context}` : context;
      return makeLogger(String(childContext));
    },
    get level() {
      return currentLevel;
    },
    set level(l: string) {
      currentLevel = l as LogLevel;
    },
  };
  return log;
}

export const logger = makeLogger('goat-x-pro');

export function createLogger(context: string): Logger {
  return makeLogger(context);
}

export function setLogLevel(level: string): void {
  currentLevel = level as LogLevel;
}

export default logger;

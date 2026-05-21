export type LogLevel = "debug" | "info" | "warn" | "error";

export interface Logger {
  debug(msg: string, meta?: Record<string, unknown>): void;
  info(msg: string, meta?: Record<string, unknown>): void;
  warn(msg: string, meta?: Record<string, unknown>): void;
  error(msg: string, meta?: Record<string, unknown>): void;
}

function format(level: LogLevel, msg: string, meta?: Record<string, unknown>): void {
  const entry = { ts: new Date().toISOString(), level, msg, ...(meta ? { meta } : {}) };
  const output = JSON.stringify(entry);
  switch (level) {
    case "error": console.error(output); break;
    case "warn": console.warn(output); break;
    case "info": console.info(output); break;
    default: console.debug(output); break;
  }
}

export const logger: Logger = {
  debug: (msg, meta) => format("debug", msg, meta),
  info: (msg, meta) => format("info", msg, meta),
  warn: (msg, meta) => format("warn", msg, meta),
  error: (msg, meta) => format("error", msg, meta),
};

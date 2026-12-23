/**
 * Structured JSON logging with secret redaction.
 *
 * WHY NOT console.log EVERYWHERE
 * ------------------------------
 * Logs are the first place secrets leak. A single helper that (a) emits
 * machine-parseable JSON lines, (b) filters by level, and (c) redacts any
 * field whose *name* looks secret-bearing makes leak-free logging the path of
 * least resistance. Correlated requests pass a `requestId` binding so traces
 * can be stitched back together (book Chapter 9).
 */
import type { Config } from "./config.js";

export type LogLevel = "debug" | "info" | "warn" | "error";

const LEVEL_SCORE: Record<LogLevel, number> = {
  debug: 10,
  info: 20,
  warn: 30,
  error: 40,
};

const SECRET_KEY_PATTERN = /(secret|token|password|passwd|authorization|api[-_]?key|credential)/i;

/** Recursively replace secret-looking values with a marker (objects in, objects out). */
export function redactRecord(record: Record<string, unknown>): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(record)) {
    out[k] = SECRET_KEY_PATTERN.test(k) ? "[REDACTED]" : redactForLog(v);
  }
  return out;
}

/** Recursively replace secret-looking values with a marker. */
export function redactForLog(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(redactForLog);
  if (value && typeof value === "object") {
    return redactRecord(value as Record<string, unknown>);
  }
  return value;
}

export class Logger {
  constructor(
    private readonly minLevel: LogLevel,
    private readonly bindings: Record<string, unknown> = {},
  ) {}

  child(extra: Record<string, unknown>): Logger {
    return new Logger(this.minLevel, { ...this.bindings, ...extra });
  }

  log(level: LogLevel, message: string, data?: Record<string, unknown>): void {
    if (LEVEL_SCORE[level] < LEVEL_SCORE[this.minLevel]) return;
    const line = {
      ts: new Date().toISOString(),
      level,
      msg: message,
      ...redactRecord({ ...this.bindings, ...(data ?? {}) }),
    };
    // One JSON object per line: grep-able, pipeline-able, and stable to test.
    process.stdout.write(JSON.stringify(line) + "\n");
  }

  debug(message: string, data?: Record<string, unknown>): void {
    this.log("debug", message, data);
  }
  info(message: string, data?: Record<string, unknown>): void {
    this.log("info", message, data);
  }
  warn(message: string, data?: Record<string, unknown>): void {
    this.log("warn", message, data);
  }
  error(message: string, data?: Record<string, unknown>): void {
    this.log("error", message, data);
  }
}

export function createLogger(config?: Pick<Config, "logLevel">, bindings?: Record<string, unknown>): Logger {
  return new Logger(config?.logLevel ?? "info", bindings);
}

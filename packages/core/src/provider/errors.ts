export type ErrorCode = "NETWORK" | "AUTH" | "RATE_LIMIT" | "PROVIDER" | "VALIDATION" | "UNKNOWN";

export interface ProviderErrorOptions {
  code: ErrorCode;
  status?: number;
  providerId: string;
  retryable?: boolean;
  raw?: unknown;
}

export class ProviderError extends Error {
  readonly code: ErrorCode;
  readonly status?: number;
  readonly providerId: string;
  readonly retryable: boolean;
  readonly raw?: unknown;

  constructor(message: string, opts: ProviderErrorOptions) {
    super(message);
    this.name = "ProviderError";
    this.code = opts.code;
    this.status = opts.status;
    this.providerId = opts.providerId;
    this.retryable = opts.retryable ?? false;
    this.raw = opts.raw;
  }
}

export type Result<T> = { ok: true; data: T } | { ok: false; error: ProviderError };

export function isOk<T>(result: Result<T>): result is { ok: true; data: T } {
  return result.ok === true;
}

export function isErr<T>(result: Result<T>): result is { ok: false; error: ProviderError } {
  return result.ok === false;
}

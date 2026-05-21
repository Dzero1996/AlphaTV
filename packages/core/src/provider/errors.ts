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

export function mapResult<T, U>(result: Result<T>, fn: (data: T) => U): Result<U> {
  if (!result.ok) return result;
  return { ok: true, data: fn(result.data) };
}

export async function mapResultAsync<T, U>(
  result: Result<T>,
  fn: (data: T) => Promise<U>
): Promise<Result<U>> {
  if (!result.ok) return result;
  try {
    return { ok: true, data: await fn(result.data) };
  } catch (err) {
    return {
      ok: false,
      error: new ProviderError(
        err instanceof Error ? err.message : String(err),
        { code: "UNKNOWN", providerId: "unknown" }
      ),
    };
  }
}

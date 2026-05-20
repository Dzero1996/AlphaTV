import { HttpClientOptions, RequestOptions } from "./types";
import { ProviderError, type Result, type ErrorCode } from "../errors";

export class ProviderHttpClient {
  private baseUrl: string;
  private defaultHeaders: Record<string, string>;
  private timeoutMs: number;
  private providerId: string;

  constructor(opts: HttpClientOptions) {
    this.baseUrl = opts.baseUrl.replace(/\/$/, "");
    this.defaultHeaders = opts.headers ?? {};
    this.timeoutMs = opts.timeoutMs ?? 30_000;
    this.providerId = opts.providerId ?? "unknown";
  }

  async post<T>(path: string, body: unknown, opts?: RequestOptions): Promise<T> {
    return this.request<T>(path, {
      method: "POST",
      body: JSON.stringify(body),
      headers: { "Content-Type": "application/json", ...opts?.headers },
      timeoutMs: opts?.timeoutMs,
    });
  }

  async get<T>(path: string, opts?: RequestOptions): Promise<T> {
    return this.request<T>(path, {
      method: "GET",
      headers: opts?.headers,
      timeoutMs: opts?.timeoutMs,
    });
  }

  async upload(path: string, formData: FormData, opts?: RequestOptions): Promise<unknown> {
    return this.request(path, {
      method: "POST",
      body: formData,
      timeoutMs: opts?.timeoutMs,
    });
  }

  async postResult<T>(path: string, body: unknown, opts?: RequestOptions): Promise<Result<T>> {
    return this.requestResult<T>(path, {
      method: "POST",
      body: JSON.stringify(body),
      headers: { "Content-Type": "application/json", ...opts?.headers },
      timeoutMs: opts?.timeoutMs,
    });
  }

  async getResult<T>(path: string, opts?: RequestOptions): Promise<Result<T>> {
    return this.requestResult<T>(path, {
      method: "GET",
      headers: opts?.headers,
      timeoutMs: opts?.timeoutMs,
    });
  }

  async stream<T>(
    path: string, body: unknown, onChunk: (chunk: T) => void, opts?: RequestOptions
  ): Promise<void> {
    const url = this.buildUrl(path);
    const headers = this.mergeHeaders({ "Content-Type": "application/json", ...opts?.headers });
    const timeoutMs = opts?.timeoutMs ?? this.timeoutMs;
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);

    try {
      const response = await fetch(url, {
        method: "POST", headers, body: JSON.stringify(body), signal: controller.signal,
      });
      if (!response.ok || !response.body) {
        throw new Error(`HTTP ${response.status}: ${await response.text()}`);
      }
      const reader = response.body.getReader();
      const decoder = new TextDecoder();
      let buffer = "";
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        const lines = buffer.split("\n");
        buffer = lines.pop() ?? "";
        for (const line of lines) {
          const trimmed = line.trim();
          if (!trimmed || !trimmed.startsWith("data: ")) continue;
          const data = trimmed.slice(6);
          if (data === "[DONE]") return;
          try { onChunk(JSON.parse(data) as T); } catch { /* skip */ }
        }
      }
    } finally {
      clearTimeout(timer);
    }
  }

  private async request<T>(
    path: string,
    opts: { method: string; body?: unknown; headers?: Record<string, string>; timeoutMs?: number }
  ): Promise<T> {
    const url = this.buildUrl(path);
    const headers = this.mergeHeaders(opts.headers);
    const timeoutMs = opts.timeoutMs ?? this.timeoutMs;
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);

    try {
      const response = await fetch(url, {
        method: opts.method, headers, body: opts.body as any, signal: controller.signal,
      });
      if (!response.ok) {
        const bodyText = await response.text().catch(() => "");
        throw new Error(`HTTP ${response.status}: ${bodyText}`);
      }
      return (await response.json()) as T;
    } finally {
      clearTimeout(timer);
    }
  }

  private async requestResult<T>(
    path: string,
    opts: { method: string; body?: unknown; headers?: Record<string, string>; timeoutMs?: number }
  ): Promise<Result<T>> {
    try {
      const data = await this.request<T>(path, opts);
      return { ok: true, data };
    } catch (err) {
      const status = this.extractStatus(err);
      const { code, retryable } = this.classifyError(status);
      const message = err instanceof Error ? err.message : String(err);
      return {
        ok: false,
        error: new ProviderError(message, {
          code,
          status,
          providerId: this.providerId,
          retryable,
          raw: err,
        }),
      };
    }
  }

  private classifyError(status?: number): { code: ErrorCode; retryable: boolean } {
    if (status === undefined) return { code: "NETWORK", retryable: true };
    if (status === 401 || status === 403) return { code: "AUTH", retryable: false };
    if (status === 429) return { code: "RATE_LIMIT", retryable: true };
    if (status >= 400 && status < 500) return { code: "VALIDATION", retryable: false };
    if (status >= 500) return { code: "PROVIDER", retryable: true };
    return { code: "UNKNOWN", retryable: false };
  }

  private extractStatus(err: unknown): number | undefined {
    if (err instanceof Error) {
      const match = err.message.match(/HTTP (\d{3})/);
      if (match) return parseInt(match[1]!, 10);
    }
    return undefined;
  }

  private buildUrl(path: string): string {
    const sep = path.startsWith("/") ? "" : "/";
    return `${this.baseUrl}${sep}${path}`;
  }

  private mergeHeaders(extra?: Record<string, string>): Record<string, string> {
    const merged: Record<string, string> = { ...this.defaultHeaders };
    if (extra) {
      for (const [key, value] of Object.entries(extra)) {
        if (value !== undefined) merged[key] = value;
      }
    }
    return merged;
  }
}

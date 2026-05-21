export interface HttpClientOptions {
  baseUrl: string;
  headers?: Record<string, string>;
  timeoutMs?: number;
  providerId?: string;
}

export interface RequestOptions {
  headers?: Record<string, string>;
  timeoutMs?: number;
}

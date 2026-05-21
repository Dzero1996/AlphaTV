# Architecture Refactor Implementation Plan v2

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Refactor the AlphaTV monorepo across 6 phases in two acts — Act I builds the engineering foundation (type safety, shared HTTP, unified errors), Act II builds the video pipeline (Pipeline Engine, state management, testing + CI).

**Architecture:** Phases 1→2→3 are strictly sequential (each builds on the prior). Phases 4→5→6 are sequential after Phase 3 (pipeline engine depends on HTTP client + error handling). Every phase is TDD: write failing tests first, then implement, then verify.

**Key v2 changes:** 14 adapters trimmed to 5 + new Pipeline Engine + state management refocused on pipeline execution.

**Tech Stack:** TypeScript 5.6, Zod 3.23, Zustand 5, Vitest 4.1, pnpm 10, Turborepo, React Flow (@xyflow/react)

---

## Act I: Foundation (Phases 1-3)

---

### Task 1.1: Add generic type parameter to AIProvider and AdapterFactory

**Files:**
- Modify: `packages/core/src/provider/types.ts`

- [ ] **Step 1: Add generic parameter to types**

In `packages/core/src/provider/types.ts`, change:

```ts
// Before:
export interface AIProvider {
  id: string;
  name: string;
  description: string;
  category: "image" | "video" | "llm" | "multimodal" | "audio" | "local";
  capabilities: Capability[];
  configSchema: z.ZodSchema;
  configFields: ConfigField[];
}

export interface ProviderAdapter {
  readonly provider: AIProvider;
  readonly capabilities: ProviderCapability[];
  getCapability<T extends ProviderCapability>(type: Capability): T | undefined;
}
```

Replace with:

```ts
export interface AIProvider<S extends z.ZodSchema = z.ZodSchema> {
  id: string;
  name: string;
  description: string;
  category: "image" | "video" | "llm" | "multimodal" | "audio" | "local";
  capabilities: Capability[];
  configSchema: S;
  configFields: ConfigField[];
}

export type AdapterFactory<S extends z.ZodSchema = z.ZodSchema> = (
  config: z.infer<S>
) => ProviderAdapter;

export interface ProviderAdapter {
  readonly provider: AIProvider;
  readonly capabilities: ProviderCapability[];
  getCapability<T extends ProviderCapability>(type: Capability): T | undefined;
}
```

Default generic `= z.ZodSchema` maintains backward compatibility.

- [ ] **Step 2: Verify types compile**

Run: `cd packages/core && pnpm run typecheck`
Expected: PASS

- [ ] **Step 3: Commit**

```bash
git add packages/core/src/provider/types.ts
git commit -m "feat(core): add generic type parameter to AIProvider and AdapterFactory

Co-Authored-By: Claude Opus 4.7 <noreply@anthropic.com>"
```

---

### Task 1.2: Make ProviderRegistry generic

**Files:**
- Modify: `packages/core/src/provider/registry.ts`
- Create: `packages/core/src/provider/__tests__/registry.test.ts`

- [ ] **Step 1: Write the failing test**

Create `packages/core/src/provider/__tests__/registry.test.ts`:

```ts
import { describe, it, expect } from "vitest";
import { z } from "zod";
import { ProviderRegistry } from "../registry";
import { AIProvider, Capability, ProviderAdapter } from "../types";

const testProvider: AIProvider<z.ZodObject<{ apiKey: z.ZodString }>> = {
  id: "test",
  name: "Test",
  description: "Test provider",
  category: "llm",
  capabilities: [Capability.LLM],
  configSchema: z.object({ apiKey: z.string().min(1) }),
  configFields: [{ key: "apiKey", label: "API Key", type: "password", required: true }],
};

function createAdapter(config: { apiKey: string }): ProviderAdapter {
  return {
    provider: testProvider,
    capabilities: [],
    getCapability() { return undefined; },
  };
}

describe("ProviderRegistry", () => {
  it("should register with typed factory — no as any needed", () => {
    const registry = new ProviderRegistry();
    registry.register(testProvider, createAdapter);
    expect(registry.getProvider("test")).toBe(testProvider);
  });

  it("should throw on duplicate registration", () => {
    const registry = new ProviderRegistry();
    registry.register(testProvider, createAdapter);
    expect(() => registry.register(testProvider, createAdapter)).toThrow(
      'Provider "test" is already registered'
    );
  });

  it("should throw when creating adapter for unregistered provider", () => {
    const registry = new ProviderRegistry();
    expect(() => registry.createAdapter("nonexistent", {})).toThrow(
      'No adapter factory registered for provider "nonexistent"'
    );
  });

  it("should list providers by capability", () => {
    const registry = new ProviderRegistry();
    registry.register(testProvider, createAdapter);
    const llmProviders = registry.listByCapability(Capability.LLM);
    expect(llmProviders).toHaveLength(1);
    expect(llmProviders[0]!.id).toBe("test");

    const imageProviders = registry.listByCapability(Capability.TextToImage);
    expect(imageProviders).toHaveLength(0);
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `cd packages/core && pnpm run test -- --run`
Expected: FAIL — `ProviderRegistry` not exported as a class

- [ ] **Step 3: Update registry — export class + generic register**

Modify `packages/core/src/provider/registry.ts`:

```ts
import {
  AIProvider, Capability, ProviderAdapter,
  ProviderCapability, AdapterFactory,
} from "./types";
import { z } from "zod";

export class ProviderRegistry {
  private providers = new Map<string, AIProvider>();
  private factories = new Map<string, AdapterFactory>();

  register<S extends z.ZodSchema>(
    provider: AIProvider<S>,
    factory: AdapterFactory<S>
  ): void {
    if (this.providers.has(provider.id)) {
      throw new Error(`Provider "${provider.id}" is already registered`);
    }
    this.providers.set(provider.id, provider);
    this.factories.set(provider.id, factory);
  }

  getProvider(id: string): AIProvider | undefined {
    return this.providers.get(id);
  }

  createAdapter(id: string, config: unknown): ProviderAdapter {
    const factory = this.factories.get(id);
    if (!factory) {
      throw new Error(`No adapter factory registered for provider "${id}"`);
    }
    return factory(config);
  }

  listByCapability(capability: Capability): AIProvider[] {
    return Array.from(this.providers.values()).filter((p) =>
      p.capabilities.includes(capability)
    );
  }

  listAll(): AIProvider[] {
    return Array.from(this.providers.values());
  }

  getAdapterCapability<T extends ProviderCapability>(
    providerId: string, capability: Capability, config: unknown
  ): T {
    const adapter = this.createAdapter(providerId, config);
    const cap = adapter.getCapability<T>(capability);
    if (!cap) {
      throw new Error(
        `Provider "${providerId}" does not support capability "${capability}"`
      );
    }
    return cap;
  }
}

export const providerRegistry = new ProviderRegistry();
```

- [ ] **Step 4: Run tests to verify they pass**

Run: `cd packages/core && pnpm run test -- --run`
Expected: 4 tests PASS

- [ ] **Step 5: Commit**

```bash
git add packages/core/src/provider/registry.ts packages/core/src/provider/__tests__/registry.test.ts
git commit -m "feat(core): make ProviderRegistry generic with typed register()

Co-Authored-By: Claude Opus 4.7 <noreply@anthropic.com>"
```

---

### Task 1.3: Delete 9 non-core adapters

**Files:**
- Delete: 9 adapter files
- Modify: `packages/core/src/provider/adapters/index.ts`

Adapters to remove (recoverable from git history, noted in CHANGELOG):
- `packages/core/src/provider/adapters/anthropic.adapter.ts`
- `packages/core/src/provider/adapters/custom.adapter.ts`
- `packages/core/src/provider/adapters/ollama.adapter.ts`
- `packages/core/src/provider/adapters/local-tts.adapter.ts`
- `packages/core/src/provider/adapters/tongyi.adapter.ts`
- `packages/core/src/provider/adapters/zhipu.adapter.ts`
- `packages/core/src/provider/adapters/kimi.adapter.ts`
- `packages/core/src/provider/adapters/qianfan.adapter.ts`
- `packages/core/src/provider/adapters/minimax.adapter.ts`

- [ ] **Step 1: Delete the 9 adapter files**

```bash
cd packages/core/src/provider/adapters
rm anthropic.adapter.ts custom.adapter.ts ollama.adapter.ts local-tts.adapter.ts
rm tongyi.adapter.ts zhipu.adapter.ts kimi.adapter.ts qianfan.adapter.ts minimax.adapter.ts
```

- [ ] **Step 2: Update adapters/index.ts — remove 9 registrations**

Remove corresponding imports and `providerRegistry.register()` calls. Keep 5 core registrations:
- `openai` — LLM + TextToImage
- `deepseek` — LLM
- `replicate` — TextToImage + ImageToVideo
- `fal` — TextToImage + ImageToVideo
- `comfyui` — TextToImage + ImageToVideo (self-hosted)

- [ ] **Step 3: Verify typecheck**

Run: `cd packages/core && pnpm run typecheck`
Expected: PASS — all unused imports removed

- [ ] **Step 4: Run tests**

Run: `cd packages/core && pnpm run test -- --run`
Expected: 4 registry tests PASS

- [ ] **Step 5: Commit**

```bash
git add packages/core/src/provider/adapters/
git commit -m "refactor(core): remove 9 non-core adapters, keep 5 core adapters

Removed: anthropic, custom, ollama, local-tts, tongyi, zhipu, kimi, qianfan, minimax
Kept: openai, deepseek, replicate, fal, comfyui
All removed adapters restorable from git history.

Co-Authored-By: Claude Opus 4.7 <noreply@anthropic.com>"
```

---

### Task 1.4: Remove as any from 5 core adapters + verify capability coverage

**Files:**
- Modify: `packages/core/src/provider/adapters/index.ts`
- Modify: `packages/core/src/provider/adapters/openai.adapter.ts`
- Modify: `packages/core/src/provider/adapters/deepseek.adapter.ts`
- Modify: `packages/core/src/provider/adapters/replicate.adapter.ts`
- Modify: `packages/core/src/provider/adapters/fal.adapter.ts`
- Modify: `packages/core/src/provider/adapters/comfyui.adapter.ts`

- [ ] **Step 1: Remove all as any from adapters/index.ts**

```ts
// Before:
providerRegistry.register(openAIProvider, (cfg: any) => createOpenAIAdapter(cfg as any));

// After:
providerRegistry.register(openAIProvider, createOpenAIAdapter);
```

Apply to all 5 core adapters. Generic `register<S>()` enforces the type match.

- [ ] **Step 2: Remove as any within each adapter file**

Check each adapter for internal `as any` casts and remove them. Factory function signatures already match schema types.

- [ ] **Step 3: Verify capability matrix**

Confirm 5 adapters declare correct capabilities:

| Adapter | LLM | TextToImage | ImageToVideo | Streaming |
|---------|:---:|:----------:|:------------:|:---------:|
| OpenAI | ✓ | ✓ (DALL-E) | - | ✓ |
| DeepSeek | ✓ | - | - | ✓ |
| Replicate | - | ✓ (SD/SDXL) | ✓ | ✓ |
| fal.ai | - | ✓ (Flux) | ✓ | ✓ |
| ComfyUI | - | ✓ | ✓ | - |

Check each adapter's capabilities array matches the matrix above.

- [ ] **Step 4: Verify config schemas include streaming, timeout, retry options**

Each adapter's configSchema should at minimum reserve fields for:
- `timeoutMs?: number`
- `maxRetries?: number`

- [ ] **Step 5: Verify typecheck**

Run: `cd packages/core && pnpm run typecheck`
Expected: PASS — zero as any, zero type errors

- [ ] **Step 6: Run tests**

Run: `cd packages/core && pnpm run test -- --run`
Expected: 4 registry tests PASS

- [ ] **Step 7: Commit**

```bash
git add packages/core/src/provider/adapters/
git commit -m "fix(core): remove all as any from 5 core adapters, verify capability matrix

Co-Authored-By: Claude Opus 4.7 <noreply@anthropic.com>"
```

---

### Task 2.1: Create ProviderHttpClient

**Files:**
- Create: `packages/core/src/provider/http/types.ts`
- Create: `packages/core/src/provider/http/client.ts`
- Create: `packages/core/src/provider/http/index.ts`
- Create: `packages/core/src/provider/http/__tests__/client.test.ts`

- [ ] **Step 1: Write the failing test**

Create `packages/core/src/provider/http/__tests__/client.test.ts`:

```ts
import { describe, it, expect, vi } from "vitest";
import { ProviderHttpClient } from "../client";

describe("ProviderHttpClient", () => {
  it("should make a POST request with JSON body and return parsed JSON", async () => {
    const mockFetch = vi.fn().mockResolvedValue({
      ok: true, status: 200,
      json: () => Promise.resolve({ result: "success" }),
    });
    vi.stubGlobal("fetch", mockFetch);

    const client = new ProviderHttpClient({
      baseUrl: "https://api.example.com/v1",
      headers: { Authorization: "Bearer test-key" },
    });

    const result = await client.post<{ result: string }>("/chat", { prompt: "hello" });

    expect(result).toEqual({ result: "success" });
    expect(mockFetch).toHaveBeenCalledWith(
      "https://api.example.com/v1/chat",
      expect.objectContaining({
        method: "POST",
        headers: expect.objectContaining({
          Authorization: "Bearer test-key",
          "Content-Type": "application/json",
        }),
        body: JSON.stringify({ prompt: "hello" }),
      })
    );
  });

  it("should make a GET request", async () => {
    const mockFetch = vi.fn().mockResolvedValue({
      ok: true, status: 200,
      json: () => Promise.resolve({ data: [1, 2, 3] }),
    });
    vi.stubGlobal("fetch", mockFetch);

    const client = new ProviderHttpClient({ baseUrl: "https://api.example.com" });
    const result = await client.get<{ data: number[] }>("/items");

    expect(result).toEqual({ data: [1, 2, 3] });
    expect(mockFetch).toHaveBeenCalledWith(
      "https://api.example.com/items",
      expect.objectContaining({ method: "GET" })
    );
  });

  it("should merge per-request headers with base headers", async () => {
    const mockFetch = vi.fn().mockResolvedValue({
      ok: true, status: 200, json: () => Promise.resolve({}),
    });
    vi.stubGlobal("fetch", mockFetch);

    const client = new ProviderHttpClient({
      baseUrl: "https://api.example.com",
      headers: { "X-Default": "1" },
    });

    await client.post("/test", {}, { headers: { "X-Extra": "2" } });

    const callHeaders = mockFetch.mock.calls[0]![1]!.headers as Record<string, string>;
    expect(callHeaders["X-Default"]).toBe("1");
    expect(callHeaders["X-Extra"]).toBe("2");
  });

  it("should handle network errors", async () => {
    const mockFetch = vi.fn().mockRejectedValue(new Error("Connection refused"));
    vi.stubGlobal("fetch", mockFetch);

    const client = new ProviderHttpClient({ baseUrl: "https://api.example.com" });
    await expect(client.post("/test", {})).rejects.toThrow("Connection refused");
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `cd packages/core && pnpm run test -- --run`
Expected: FAIL — `ProviderHttpClient` not found

- [ ] **Step 3: Create http/types.ts**

```ts
export interface HttpClientOptions {
  baseUrl: string;
  headers?: Record<string, string>;
  timeoutMs?: number;
}

export interface RequestOptions {
  headers?: Record<string, string>;
  timeoutMs?: number;
}
```

- [ ] **Step 4: Create http/client.ts**

```ts
import { HttpClientOptions, RequestOptions } from "./types";

export class ProviderHttpClient {
  private baseUrl: string;
  private defaultHeaders: Record<string, string>;
  private timeoutMs: number;

  constructor(opts: HttpClientOptions) {
    this.baseUrl = opts.baseUrl.replace(/\/$/, "");
    this.defaultHeaders = opts.headers ?? {};
    this.timeoutMs = opts.timeoutMs ?? 30_000;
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
    return this.request(path, { method: "POST", body: formData, timeoutMs: opts?.timeoutMs });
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
    opts: { method: string; body?: BodyInit; headers?: Record<string, string>; timeoutMs?: number }
  ): Promise<T> {
    const url = this.buildUrl(path);
    const headers = this.mergeHeaders(opts.headers);
    const timeoutMs = opts.timeoutMs ?? this.timeoutMs;
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
      const response = await fetch(url, {
        method: opts.method, headers, body: opts.body, signal: controller.signal,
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
```

- [ ] **Step 5: Create http/index.ts**

```ts
export { ProviderHttpClient } from "./client";
export type { HttpClientOptions, RequestOptions } from "./types";
```

- [ ] **Step 6: Run tests to verify they pass**

Run: `cd packages/core && pnpm run test -- --run`
Expected: 8 tests PASS (4 registry + 4 http client)

- [ ] **Step 7: Commit**

```bash
git add packages/core/src/provider/http/
git commit -m "feat(core): add ProviderHttpClient — shared HTTP layer for adapters

Co-Authored-By: Claude Opus 4.7 <noreply@anthropic.com>"
```

---

### Task 2.2: Migrate OpenAI and DeepSeek adapters to ProviderHttpClient

**Files:**
- Modify: `packages/core/src/provider/adapters/openai.adapter.ts`
- Modify: `packages/core/src/provider/adapters/deepseek.adapter.ts`

- [ ] **Step 1: Refactor OpenAI adapter**

Replace all raw `fetch` calls with `ProviderHttpClient`:

```ts
// Inside createOpenAIAdapter:
const client = new ProviderHttpClient({
  baseUrl,
  headers: { Authorization: `Bearer ${config.apiKey}` },
});

// LLM complete:
const data = await client.post<{ choices: Array<{ message: { content: string } }> }>(
  "/chat/completions", { model, messages, max_tokens, temperature }
);
return data.choices[0]?.message.content ?? "";

// DALL-E:
const data = await client.post<{ data: Array<{ url: string }> }>(
  "/images/generations", { prompt, n: 1, size, response_format: "url" }
);
return { id: crypto.randomUUID(), status: "completed", outputUrls: data.data.map(d => d.url) };
```

- [ ] **Step 2: Refactor DeepSeek adapter**

Structurally identical (OpenAI-compatible API). Same pattern: create `ProviderHttpClient`, replace fetch. Only difference is default model `"deepseek-chat"`.

- [ ] **Step 3: Verify typecheck**

Run: `cd packages/core && pnpm run typecheck`
Expected: PASS

- [ ] **Step 4: Commit**

```bash
git add packages/core/src/provider/adapters/openai.adapter.ts packages/core/src/provider/adapters/deepseek.adapter.ts
git commit -m "refactor(core): migrate OpenAI and DeepSeek adapters to ProviderHttpClient

Co-Authored-By: Claude Opus 4.7 <noreply@anthropic.com>"
```

---

### Task 2.3: Migrate Replicate, fal.ai, ComfyUI adapters to ProviderHttpClient

**Files:**
- Modify: `packages/core/src/provider/adapters/replicate.adapter.ts`
- Modify: `packages/core/src/provider/adapters/fal.adapter.ts`
- Modify: `packages/core/src/provider/adapters/comfyui.adapter.ts`

- [ ] **Step 1: Migrate Replicate adapter**

Replicate pattern: POST prediction → GET poll. Use `client.post<T>()` for creation and `client.get<T>()` for polling:

```ts
const client = new ProviderHttpClient({
  baseUrl: "https://api.replicate.com/v1",
  headers: { Authorization: `Token ${config.apiKey}` },
});

const prediction = await client.post<{ id: string; status: string }>(
  "/predictions", { version: modelVersion, input: {...} }
);
const result = await client.get<{ status: string; output?: string[] }>(
  `/predictions/${prediction.id}`
);
```

- [ ] **Step 2: Migrate fal.ai adapter**

Similar async pattern (submit → poll/queue):

```ts
const client = new ProviderHttpClient({
  baseUrl: "https://queue.fal.run",
  headers: { Authorization: `Key ${config.apiKey}` },
});
```

- [ ] **Step 3: Migrate ComfyUI adapter**

Self-hosted, user-provided base URL. Still benefits from ProviderHttpClient's timeout and error handling:

```ts
const client = new ProviderHttpClient({
  baseUrl: config.baseUrl,
  timeoutMs: config.timeoutMs ?? 120_000,
});
```

- [ ] **Step 4: Verify typecheck**

Run: `cd packages/core && pnpm run typecheck`
Expected: PASS — all 5 adapters compile with ProviderHttpClient

- [ ] **Step 5: Run tests**

Run: `cd packages/core && pnpm run test -- --run`
Expected: Registry + HTTP client tests PASS

- [ ] **Step 6: Commit**

```bash
git add packages/core/src/provider/adapters/replicate.adapter.ts packages/core/src/provider/adapters/fal.adapter.ts packages/core/src/provider/adapters/comfyui.adapter.ts
git commit -m "refactor(core): migrate Replicate, fal.ai, ComfyUI adapters to ProviderHttpClient

Co-Authored-By: Claude Opus 4.7 <noreply@anthropic.com>"
```

---

### Task 3.1: Create ProviderError and Result types

**Files:**
- Create: `packages/core/src/provider/errors.ts`
- Create: `packages/core/src/provider/__tests__/errors.test.ts`
- Modify: `packages/core/src/provider/index.ts` (add exports)

- [ ] **Step 1: Write the failing test**

Create `packages/core/src/provider/__tests__/errors.test.ts`:

```ts
import { describe, it, expect } from "vitest";
import { ProviderError, isOk, isErr, type Result } from "../errors";

describe("ProviderError", () => {
  it("should create a ProviderError with correct properties", () => {
    const err = new ProviderError("Auth failed", {
      code: "AUTH", status: 401, providerId: "openai", retryable: false,
    });
    expect(err.message).toBe("Auth failed");
    expect(err.code).toBe("AUTH");
    expect(err.status).toBe(401);
    expect(err.providerId).toBe("openai");
    expect(err.retryable).toBe(false);
    expect(err.name).toBe("ProviderError");
  });

  it("should default retryable to false", () => {
    const err = new ProviderError("Something broke", { code: "UNKNOWN", providerId: "test" });
    expect(err.retryable).toBe(false);
  });
});

describe("Result helpers", () => {
  it("isOk returns true for ok results and narrows type", () => {
    const r: Result<string> = { ok: true, data: "hello" };
    expect(isOk(r)).toBe(true);
    if (isOk(r)) {
      expect(r.data.length).toBe(5);
    }
  });

  it("isOk returns false for error results", () => {
    const r: Result<string> = {
      ok: false,
      error: new ProviderError("fail", { code: "UNKNOWN", providerId: "x" }),
    };
    expect(isOk(r)).toBe(false);
  });

  it("isErr returns true for error results and narrows type", () => {
    const r: Result<string> = {
      ok: false,
      error: new ProviderError("fail", { code: "NETWORK", providerId: "x" }),
    };
    expect(isErr(r)).toBe(true);
    if (isErr(r)) {
      expect(r.error.code).toBe("NETWORK");
    }
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `cd packages/core && pnpm run test -- --run`
Expected: FAIL — `ProviderError` not defined

- [ ] **Step 3: Implement errors.ts**

```ts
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
```

- [ ] **Step 4: Add barrel exports in provider/index.ts**

```ts
export * from "./errors";
export * from "./http";
```

- [ ] **Step 5: Run tests to verify they pass**

Run: `cd packages/core && pnpm run test -- --run`
Expected: All tests PASS (4 registry + 4 http + 5 errors = 13)

- [ ] **Step 6: Commit**

```bash
git add packages/core/src/provider/errors.ts packages/core/src/provider/__tests__/errors.test.ts packages/core/src/provider/index.ts
git commit -m "feat(core): add ProviderError and Result<T> types

Co-Authored-By: Claude Opus 4.7 <noreply@anthropic.com>"
```

---

### Task 3.2: Add error classification to ProviderHttpClient

**Files:**
- Modify: `packages/core/src/provider/http/client.ts`
- Modify: `packages/core/src/provider/http/__tests__/client.test.ts`

- [ ] **Step 1: Add postResult, getResult, and error classification to client**

```ts
import { ProviderError, type Result } from "../errors";
import type { ErrorCode } from "../errors";

// New methods:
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

private async requestResult<T>(
  path: string,
  opts: { method: string; body?: BodyInit; headers?: Record<string, string>; timeoutMs?: number }
): Promise<Result<T>> {
  try {
    const data = await this.request<T>(path, opts);
    return { ok: true, data };
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    const status = this.extractStatus(err);
    return {
      ok: false,
      error: new ProviderError(message, {
        code: this.classifyError(status),
        status,
        providerId: "unknown",
        retryable: status === 429 || status === undefined || status >= 500,
      }),
    };
  }
}

private classifyError(status?: number): ErrorCode {
  if (status === undefined) return "NETWORK";
  if (status === 401 || status === 403) return "AUTH";
  if (status === 429) return "RATE_LIMIT";
  if (status >= 400 && status < 500) return "VALIDATION";
  if (status >= 500) return "PROVIDER";
  return "UNKNOWN";
}

private extractStatus(err: unknown): number | undefined {
  if (err instanceof Error) {
    const match = /HTTP (\d+)/.exec(err.message);
    if (match) return parseInt(match[1]!, 10);
  }
  return undefined;
}
```

- [ ] **Step 2: Add error classification tests**

Append to `packages/core/src/provider/http/__tests__/client.test.ts`:

```ts
it("should classify 401 as AUTH, not retryable", async () => {
  vi.stubGlobal("fetch", vi.fn().mockResolvedValue({
    ok: false, status: 401, text: () => Promise.resolve("Unauthorized"),
  }));
  const client = new ProviderHttpClient({ baseUrl: "https://api.example.com" });
  const result = await client.postResult("/test", {});
  expect(result.ok).toBe(false);
  if (!result.ok) {
    expect(result.error.code).toBe("AUTH");
    expect(result.error.retryable).toBe(false);
  }
});

it("should classify 429 as RATE_LIMIT, retryable", async () => {
  vi.stubGlobal("fetch", vi.fn().mockResolvedValue({
    ok: false, status: 429, text: () => Promise.resolve("Too Many Requests"),
  }));
  const client = new ProviderHttpClient({ baseUrl: "https://api.example.com" });
  const result = await client.postResult("/test", {});
  expect(result.ok).toBe(false);
  if (!result.ok) {
    expect(result.error.code).toBe("RATE_LIMIT");
    expect(result.error.retryable).toBe(true);
  }
});

it("should classify network error as NETWORK, retryable", async () => {
  vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new Error("fetch failed")));
  const client = new ProviderHttpClient({ baseUrl: "https://api.example.com" });
  const result = await client.postResult("/test", {});
  expect(result.ok).toBe(false);
  if (!result.ok) {
    expect(result.error.code).toBe("NETWORK");
    expect(result.error.retryable).toBe(true);
  }
});
```

- [ ] **Step 3: Run tests**

Run: `cd packages/core && pnpm run test -- --run`
Expected: 16 tests PASS (4 registry + 4 http + 3 error classify + 5 errors)

- [ ] **Step 4: Commit**

```bash
git add packages/core/src/provider/http/
git commit -m "feat(core): add error classification and Result-returning methods to ProviderHttpClient

Co-Authored-By: Claude Opus 4.7 <noreply@anthropic.com>"
```

---

### Task 3.3: Update capability interfaces to return Result\<T\>

**Files:**
- Modify: `packages/core/src/provider/types.ts`

- [ ] **Step 1: Change return types to Result\<T\>**

```ts
import type { Result } from "./errors";

export interface LLMCapability {
  readonly capability: Capability.LLM;
  complete(input: LLMInput): Promise<Result<string>>;
  completeStructured<T>(input: LLMStructuredInput): Promise<Result<T>>;
}

export interface TextToImageCapability {
  readonly capability: Capability.TextToImage;
  generateImage(input: TextToImageInput): Promise<Result<GenerationResult>>;
}

export interface TextToVideoCapability {
  readonly capability: Capability.TextToVideo;
  generateVideo(input: TextToVideoInput): Promise<Result<GenerationResult>>;
}

export interface ImageToVideoCapability {
  readonly capability: Capability.ImageToVideo;
  generateVideoFromImage(input: ImageToVideoInput): Promise<Result<GenerationResult>>;
}

export interface ImageToImageCapability {
  readonly capability: Capability.ImageToImage;
  generateImageFromImage(input: ImageToImageInput): Promise<Result<GenerationResult>>;
}
```

- [ ] **Step 2: Verify typecheck fails on adapters (expected)**

Run: `cd packages/core && pnpm run typecheck`
Expected: FAIL — adapters still return bare values instead of `Result<T>`

- [ ] **Step 3: Commit**

```bash
git add packages/core/src/provider/types.ts
git commit -m "feat(core): update capability interfaces to return Result<T>

BREAKING: All capability method return types changed to Result<T>.
Adapters updated in subsequent commit.

Co-Authored-By: Claude Opus 4.7 <noreply@anthropic.com>"
```

---

### Task 3.4: Update 5 core adapters to return Result\<T\> + update tRPC router

**Files:**
- Modify: `packages/core/src/provider/errors.ts` (add mapResult)
- Modify: All 5 `packages/core/src/provider/adapters/*.adapter.ts`
- Modify: `apps/web/src/server/api/routers/provider.ts`

- [ ] **Step 1: Add mapResult and mapResultAsync to errors.ts**

```ts
export function mapResult<T, U>(result: Result<T>, fn: (data: T) => U): Result<U> {
  if (isOk(result)) {
    try {
      return { ok: true, data: fn(result.data) };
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
  return result;
}

export async function mapResultAsync<T, U>(
  result: Result<T>, fn: (data: T) => Promise<U>
): Promise<Result<U>> {
  if (isOk(result)) {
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
  return result;
}
```

- [ ] **Step 2: Migrate adapters — pattern for each**

```
Before: return client.post<RawResponse>(path, body).then(data => process(data))
After:  const result = await client.postResult<RawResponse>(path, body)
        return mapResult(result, data => process(data))
```

OpenAI adapter example:

```ts
const llm: LLMCapability = {
  capability: Capability.LLM,
  async complete(input: LLMInput): Promise<Result<string>> {
    const result = await client.postResult<{
      choices: Array<{ message: { content: string } }>;
    }>("/chat/completions", {
      model: input.model ?? "gpt-4o",
      messages: [
        ...(input.systemPrompt ? [{ role: "system", content: input.systemPrompt }] : []),
        { role: "user", content: input.prompt },
      ],
      max_tokens: input.maxTokens ?? 4096,
      temperature: input.temperature ?? 0.7,
    });
    return mapResult(result, (data) => data.choices[0]?.message.content ?? "");
  },
};
```

Apply to all 5 adapters.

- [ ] **Step 3: Update tRPC provider router to handle Result**

```ts
import { isErr } from "@alphatv/core";

const cap = adapter.getCapability(Capability.LLM);
if (!cap) {
  throw new TRPCError({ code: "BAD_REQUEST", message: "Capability not supported" });
}
const result = await cap.complete({ prompt: "test" });
if (isErr(result)) {
  throw new TRPCError({
    code: "INTERNAL_SERVER_ERROR",
    message: result.error.message,
  });
}
const text = result.data;
```

- [ ] **Step 4: Verify typecheck passes**

Run: `cd packages/core && pnpm run typecheck && cd ../../apps/web && pnpm run typecheck`
Expected: All PASS

- [ ] **Step 5: Run tests**

Run: `cd packages/core && pnpm run test -- --run`
Expected: All tests PASS

- [ ] **Step 6: Commit**

```bash
git add packages/core/src/provider/ apps/web/src/server/api/routers/provider.ts
git commit -m "refactor(core): migrate 5 core adapters to return Result<T>, update tRPC router

All adapters now use client.postResult/getResult + mapResult.
No more throw vs return inconsistency. Error classification
happens at the HTTP layer and propagates through Result.

Co-Authored-By: Claude Opus 4.7 <noreply@anthropic.com>"
```

---

## Act II: Video Pipeline (Phases 4-6)

---

### Task 4.1: Create pipeline types and data model

**Files:**
- Create: `packages/core/src/pipeline/types.ts`

- [ ] **Step 1: Define core pipeline types**

Create `packages/core/src/pipeline/types.ts`:

```ts
import type { Result } from "../provider/errors";
import type { ProviderRegistry } from "../provider/registry";

export interface PipelineStep<TInput, TOutput> {
  name: string;
  execute(input: TInput, ctx: PipelineContext): Promise<Result<TOutput>>;
}

export interface PipelineContext {
  providers: ProviderRegistry;
  store: PipelineStore;
  onProgress: (step: string, pct: number) => void;
  signal?: AbortSignal;
}

export interface PipelineStore {
  get<T>(key: string): T | undefined;
  set<T>(key: string, value: T): void;
}

export interface ScriptInput {
  prompt: string;
  style?: string;
  shotCount?: number;
  language?: "zh" | "en";
}

export interface Script {
  title: string;
  lines: ScriptLine[];
}

export interface ScriptLine {
  narration: string;
  visualDescription: string;
  durationMs: number;
}

export interface Storyboard {
  frames: StoryboardFrame[];
}

export interface StoryboardFrame {
  line: ScriptLine;
  imageUrl: string;
  prompt: string;
  modelId: string;
}

export interface VideoClip {
  frame: StoryboardFrame;
  videoUrl: string;
  durationMs: number;
  modelId: string;
}

export interface FinalVideo {
  url: string;
  durationMs: number;
  format: "mp4";
  subtitles?: string;
}

export type StepStatus = "pending" | "running" | "completed" | "failed";

export interface PipelineProgress {
  currentStep: string;
  stepStatuses: Record<string, StepStatus>;
  stepProgress: Record<string, number>;
}
```

- [ ] **Step 2: Verify types compile**

Run: `cd packages/core && pnpm run typecheck`
Expected: PASS (types only, no runtime dependencies)

- [ ] **Step 3: Commit**

```bash
git add packages/core/src/pipeline/types.ts
git commit -m "feat(core): define pipeline data model and step interfaces

Co-Authored-By: Claude Opus 4.7 <noreply@anthropic.com>"
```

---

### Task 4.2: Implement ScriptStep and StoryboardStep

**Files:**
- Create: `packages/core/src/pipeline/steps/script.step.ts`
- Create: `packages/core/src/pipeline/steps/storyboard.step.ts`
- Create: `packages/core/src/pipeline/__tests__/pipeline.test.ts`

- [ ] **Step 1: Write failing tests**

Create `packages/core/src/pipeline/__tests__/pipeline.test.ts`:

```ts
import { describe, it, expect, vi } from "vitest";
import { ScriptStep } from "../steps/script.step";
import { StoryboardStep } from "../steps/storyboard.step";
import { ProviderRegistry } from "../../provider/registry";
import { Capability, LLMCapability } from "../../provider/types";
import type { PipelineContext, PipelineStore } from "../types";

function createMockContext(overrides?: Partial<PipelineContext>): PipelineContext {
  const store: PipelineStore = {
    data: new Map<string, unknown>(),
    get<T>(key: string): T | undefined { return this.data.get(key) as T | undefined; },
    set<T>(key: string, value: T): void { this.data.set(key, value); },
  };
  return {
    providers: new ProviderRegistry(),
    store,
    onProgress: vi.fn(),
    ...overrides,
  };
}

describe("ScriptStep", () => {
  it("should return error for empty prompt", async () => {
    const step = new ScriptStep();
    const ctx = createMockContext();
    const result = await step.execute({ prompt: "" }, ctx);
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.error.code).toBe("VALIDATION");
    }
  });

  it("should generate script on valid input", async () => {
    const mockLLM: LLMCapability = {
      capability: Capability.LLM,
      async complete() {
        const script = {
          title: "Test Story",
          lines: [
            { narration: "Scene 1", visualDescription: "A sunny day", durationMs: 5000 },
          ],
        };
        return { ok: true, data: JSON.stringify(script) };
      },
      async completeStructured<T>() {
        return { ok: true, data: {} as T };
      },
    };

    const registry = new ProviderRegistry();
    const mockProvider = {
      id: "test-llm", name: "Test", description: "", category: "llm" as const,
      capabilities: [Capability.LLM],
      configSchema: {} as any, configFields: [],
    };
    registry.register(mockProvider as any, () => ({
      provider: mockProvider as any,
      capabilities: [mockLLM],
      getCapability: () => mockLLM,
    }));

    const step = new ScriptStep();
    const ctx = createMockContext({ providers: registry });
    const result = await step.execute({ prompt: "A story about a cat" }, ctx);

    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.data.title).toBeDefined();
      expect(result.data.lines.length).toBeGreaterThan(0);
    }
  });
});

describe("StoryboardStep", () => {
  it("should return error for empty frames", async () => {
    const step = new StoryboardStep();
    const ctx = createMockContext();
    const result = await step.execute({ frames: [] }, ctx);
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.error.code).toBe("VALIDATION");
    }
  });
});
```

- [ ] **Step 2: Run to confirm failure**

Run: `cd packages/core && pnpm run test -- --run`
Expected: FAIL — `ScriptStep` and `StoryboardStep` not implemented

- [ ] **Step 3: Implement ScriptStep**

Create `packages/core/src/pipeline/steps/script.step.ts` with LLM-based script generation. The step:
1. Validates input (prompt required)
2. Finds an LLM-capable provider from registry
3. Sends a system prompt instructing the LLM to output structured JSON
4. Parses and normalizes the response into a `Script` object
5. Stores the result via `ctx.store.set("script", script)`

- [ ] **Step 4: Implement StoryboardStep**

Create `packages/core/src/pipeline/steps/storyboard.step.ts` with text-to-image frame generation. The step:
1. Validates input (script with lines)
2. Finds a TextToImage-capable provider
3. Iterates over script lines, generating one image per line
4. Supports abort via `ctx.signal`
5. Stores result via `ctx.store.set("storyboard", storyboard)`

- [ ] **Step 5: Run tests**

Run: `cd packages/core && pnpm run test -- --run`
Expected: ScriptStep + StoryboardStep tests PASS

- [ ] **Step 6: Commit**

```bash
git add packages/core/src/pipeline/
git commit -m "feat(core): implement ScriptStep and StoryboardStep

Co-Authored-By: Claude Opus 4.7 <noreply@anthropic.com>"
```

---

### Task 4.3: Implement ShotStep, ComposeStep, and VideoPipeline orchestrator

**Files:**
- Create: `packages/core/src/pipeline/steps/shot.step.ts`
- Create: `packages/core/src/pipeline/steps/compose.step.ts`
- Create: `packages/core/src/pipeline/pipeline.ts`
- Create: `packages/core/src/pipeline/index.ts`

- [ ] **Step 1: Implement ShotStep**

Create `packages/core/src/pipeline/steps/shot.step.ts`. The step:
1. Validates storyboard has frames
2. Finds an ImageToVideo-capable provider
3. Iterates over storyboard frames, converting each to a video clip
4. Supports abort via `ctx.signal`
5. Stores result via `ctx.store.set("clips", clips)`

- [ ] **Step 2: Implement ComposeStep (WIP scaffold)**

Create `packages/core/src/pipeline/steps/compose.step.ts`. v1 outputs a clip list with SRT subtitles — ffmpeg composition deferred:

```ts
import { ProviderError } from "../../provider/errors";
import type { PipelineStep, VideoClip, FinalVideo, PipelineContext } from "../types";

export class ComposeStep implements PipelineStep<VideoClip[], FinalVideo> {
  name = "ComposeStep";

  async execute(input: VideoClip[], ctx: PipelineContext) {
    if (!input || input.length === 0) {
      return {
        ok: false,
        error: new ProviderError("No video clips to compose", {
          code: "VALIDATION", providerId: "pipeline",
        }),
      };
    }

    ctx.onProgress(this.name, 0);

    const totalMs = input.reduce((sum, clip) => sum + clip.durationMs, 0);
    const srtParts = input.map((clip, i) => {
      const start = input.slice(0, i).reduce((s, c) => s + c.durationMs, 0);
      const end = start + clip.durationMs;
      return `${i + 1}\n${toSrtTime(start)} --> ${toSrtTime(end)}\n${clip.frame.line.narration}\n`;
    });

    const finalVideo: FinalVideo = {
      url: "",
      durationMs: totalMs,
      format: "mp4",
      subtitles: srtParts.join("\n"),
    };

    ctx.store.set("finalVideo", finalVideo);
    ctx.onProgress(this.name, 100);
    return { ok: true, data: finalVideo };
  }
}

function toSrtTime(ms: number): string {
  const h = Math.floor(ms / 3600000);
  const m = Math.floor((ms % 3600000) / 60000);
  const s = Math.floor((ms % 60000) / 1000);
  const mil = ms % 1000;
  return `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")},${String(mil).padStart(3, "0")}`;
}
```

- [ ] **Step 3: Implement VideoPipeline orchestrator**

Create `packages/core/src/pipeline/pipeline.ts`:

```ts
import { ProviderError, isErr, type Result } from "../provider/errors";
import type { PipelineStep, PipelineContext, PipelineStore, ScriptInput, FinalVideo } from "./types";
import { ScriptStep } from "./steps/script.step";
import { StoryboardStep } from "./steps/storyboard.step";
import { ShotStep } from "./steps/shot.step";
import { ComposeStep } from "./steps/compose.step";

export class VideoPipeline {
  private steps: PipelineStep<any, any>[];

  constructor(steps?: PipelineStep<any, any>[]) {
    this.steps = steps ?? [
      new ScriptStep(),
      new StoryboardStep(),
      new ShotStep(),
      new ComposeStep(),
    ];
  }

  async run(input: ScriptInput, ctx: PipelineContext): Promise<Result<FinalVideo>> {
    let current: any = input;

    for (const step of this.steps) {
      if (ctx.signal?.aborted) {
        return {
          ok: false,
          error: new ProviderError("Pipeline aborted", {
            code: "UNKNOWN", providerId: "pipeline",
          }),
        };
      }

      const result = await step.execute(current, ctx);
      if (isErr(result)) return result;
      current = result.data;
    }

    return { ok: true, data: current as FinalVideo };
  }
}

export function createPipelineStore(): PipelineStore {
  const data = new Map<string, unknown>();
  return {
    get<T>(key: string): T | undefined { return data.get(key) as T | undefined; },
    set<T>(key: string, value: T): void { data.set(key, value); },
  };
}
```

- [ ] **Step 4: Create pipeline/index.ts**

```ts
export { VideoPipeline, createPipelineStore } from "./pipeline";
export { ScriptStep } from "./steps/script.step";
export { StoryboardStep } from "./steps/storyboard.step";
export { ShotStep } from "./steps/shot.step";
export { ComposeStep } from "./steps/compose.step";
export type * from "./types";
```

- [ ] **Step 5: Add pipeline integration tests**

Extend `packages/core/src/pipeline/__tests__/pipeline.test.ts`:

```ts
import { VideoPipeline, createPipelineStore } from "../pipeline";
import { ProviderRegistry } from "../../provider/registry";

describe("VideoPipeline", () => {
  it("should fail at ScriptStep with empty prompt", async () => {
    const pipeline = new VideoPipeline();
    const ctx = {
      providers: new ProviderRegistry(),
      store: createPipelineStore(),
      onProgress: vi.fn(),
    };
    const result = await pipeline.run({ prompt: "" }, ctx);
    expect(result.ok).toBe(false);
  });

  it("should abort pipeline with signal", async () => {
    const controller = new AbortController();
    const pipeline = new VideoPipeline();
    const ctx = {
      providers: new ProviderRegistry(),
      store: createPipelineStore(),
      onProgress: vi.fn(),
      signal: controller.signal,
    };
    controller.abort();
    const result = await pipeline.run({ prompt: "test" }, ctx);
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.error.message).toContain("aborted");
    }
  });
});
```

- [ ] **Step 6: Run tests**

Run: `cd packages/core && pnpm run test -- --run`
Expected: All pipeline tests PASS

- [ ] **Step 7: Commit**

```bash
git add packages/core/src/pipeline/
git commit -m "feat(core): implement ShotStep, ComposeStep, and VideoPipeline orchestrator

ComposeStep is WIP scaffold — outputs clip list + SRT subtitles.
ffmpeg composition deferred to follow-up release.

Co-Authored-By: Claude Opus 4.7 <noreply@anthropic.com>"
```

---

### Task 5.1: Create usePipelineStore

**Files:**
- Create: `apps/web/src/stores/pipeline-store.ts`

- [ ] **Step 1: Implement pipeline execution state store**

Create `apps/web/src/stores/pipeline-store.ts`:

```ts
import { create } from "zustand";
import { devtools } from "zustand/middleware";
import type { PipelineProgress, ScriptInput, FinalVideo } from "@alphatv/core";

interface PipelineState {
  scriptInput: ScriptInput | null;
  progress: PipelineProgress | null;
  isRunning: boolean;
  error: string | null;
  finalVideo: FinalVideo | null;

  setScriptInput: (input: ScriptInput) => void;
  setProgress: (progress: PipelineProgress | null) => void;
  setIsRunning: (running: boolean) => void;
  setError: (error: string | null) => void;
  setFinalVideo: (video: FinalVideo | null) => void;
  reset: () => void;
}

export const usePipelineStore = create<PipelineState>()(
  devtools(
    (set) => ({
      scriptInput: null,
      progress: null,
      isRunning: false,
      error: null,
      finalVideo: null,

      setScriptInput: (input) => set({ scriptInput: input }, false, "setScriptInput"),
      setProgress: (progress) => set({ progress }, false, "setProgress"),
      setIsRunning: (running) => set({ isRunning: running }, false, "setIsRunning"),
      setError: (error) => set({ error, isRunning: false }, false, "setError"),
      setFinalVideo: (video) => set({ finalVideo: video, isRunning: false }, false, "setFinalVideo"),
      reset: () =>
        set(
          {
            scriptInput: null, progress: null,
            isRunning: false, error: null, finalVideo: null,
          },
          false, "reset"
        ),
    }),
    { name: "pipeline-store" }
  )
);
```

- [ ] **Step 2: Verify typecheck**

Run: `cd apps/web && pnpm run typecheck`
Expected: PASS

- [ ] **Step 3: Commit**

```bash
git add apps/web/src/stores/pipeline-store.ts
git commit -m "feat(web): add usePipelineStore for pipeline execution state

Co-Authored-By: Claude Opus 4.7 <noreply@anthropic.com>"
```

---

### Task 5.2: Refactor existing stores — remove global vars, add middleware

**Files:**
- Modify: `apps/web/src/stores/editor-store.ts`
- Modify: `apps/web/src/stores/workflow-store.ts`
- Modify: `apps/web/src/stores/provider-store.ts`
- Modify: `apps/web/src/stores/ui-store.ts`

- [ ] **Step 1: Refactor editor-store.ts**

Remove `let nodeCounter = 0`. Move counter into store state. Wrap with `devtools()` middleware. Node IDs correspond to pipeline steps.

- [ ] **Step 2: Refactor workflow-store.ts — add devtools + persist**

Wrap with `devtools()` and `persist()` middleware. Pipeline config persisted to localStorage for draft recovery.

- [ ] **Step 3: Add devtools to provider-store and ui-store**

Wrap with `devtools()` middleware. Add action names as third argument to `set()`.

- [ ] **Step 4: Verify typecheck**

Run: `cd apps/web && pnpm run typecheck`
Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add apps/web/src/stores/
git commit -m "refactor(web): remove module-level globals, add Zustand middleware to all stores

- nodeCounter moved into editor-store state, nodes linked to pipeline steps
- All stores wrapped with devtools() middleware
- workflow-store persisted to localStorage for draft recovery
- Cross-store coupling via explicit callbacks instead of getState()

Co-Authored-By: Claude Opus 4.7 <noreply@anthropic.com>"
```

---

### Task 6.1: Complete unit test coverage

**Files:**
- Existing tests from tasks 1.2, 2.1, 3.1, 4.2
- Create: `packages/core/src/logger.ts`
- Create: `packages/core/src/__tests__/logger.test.ts`

- [ ] **Step 1: Create structured logger**

Create `packages/core/src/logger.ts`:

```ts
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
```

- [ ] **Step 2: Create logger smoke test**

Create `packages/core/src/__tests__/logger.test.ts`:

```ts
import { describe, it, expect } from "vitest";
import { logger } from "../logger";

describe("logger", () => {
  it("should log info without throwing", () => {
    expect(() => logger.info("test message")).not.toThrow();
  });

  it("should log error with metadata without throwing", () => {
    expect(() =>
      logger.error("something failed", { code: "TEST", status: 500 })
    ).not.toThrow();
  });
});
```

- [ ] **Step 3: Run all unit tests**

Run: `cd packages/core && pnpm run test -- --run`
Expected: All tests PASS

- [ ] **Step 4: Commit**

```bash
git add packages/core/src/logger.ts packages/core/src/__tests__/
git commit -m "test(core): add logger smoke tests, verify all unit tests pass

Co-Authored-By: Claude Opus 4.7 <noreply@anthropic.com>"
```

---

### Task 6.2: Adapter contract tests + integration tests

**Files:**
- Create: `packages/core/src/provider/adapters/__tests__/` (5 adapter contract tests)
- Create: `apps/web/src/server/api/routers/__tests__/provider.test.ts`

- [ ] **Step 1: Create 5 adapter contract tests**

Create contract tests for each of the 5 core adapters. Each test verifies:
- configSchema validation (valid config passes, invalid fails)
- Correct capability declarations
- Unsupported capabilities return undefined
- Factory function produces a valid adapter

Example for `openai.adapter.test.ts`:

```ts
import { describe, it, expect } from "vitest";
import { createOpenAIAdapter, openAIProvider } from "../openai.adapter";
import { Capability } from "../../../types";

describe("OpenAI adapter", () => {
  it("should pass valid config", () => {
    expect(() => openAIProvider.configSchema.parse({ apiKey: "sk-test123" })).not.toThrow();
  });

  it("should reject config without apiKey", () => {
    expect(() => openAIProvider.configSchema.parse({})).toThrow();
  });

  it("should have LLM capability", () => {
    const adapter = createOpenAIAdapter({ apiKey: "sk-test" });
    expect(adapter.getCapability(Capability.LLM)).toBeDefined();
  });

  it("should have TextToImage capability", () => {
    const adapter = createOpenAIAdapter({ apiKey: "sk-test" });
    expect(adapter.getCapability(Capability.TextToImage)).toBeDefined();
  });

  it("should return undefined for unsupported capabilities", () => {
    const adapter = createOpenAIAdapter({ apiKey: "sk-test" });
    expect(adapter.getCapability(Capability.ImageToVideo)).toBeUndefined();
  });
});
```

Same pattern for DeepSeek, Replicate, fal.ai, ComfyUI.

- [ ] **Step 2: Create tRPC provider router integration test**

Create `apps/web/src/server/api/routers/__tests__/provider.test.ts`:

```ts
import { describe, it, expect } from "vitest";

describe("provider router", () => {
  it("router definition can be imported", async () => {
    const { providerRouter } = await import("../provider");
    expect(providerRouter).toBeDefined();
  });
});
```

- [ ] **Step 3: Run all tests**

Run: `cd packages/core && pnpm run test -- --run && cd ../../apps/web && pnpm run test -- --run`
Expected: All tests PASS

- [ ] **Step 4: Commit**

```bash
git add packages/core/src/provider/adapters/__tests__/ apps/web/src/server/api/routers/__tests__/
git commit -m "test: add adapter contract tests for 5 core adapters, tRPC router test

Co-Authored-By: Claude Opus 4.7 <noreply@anthropic.com>"
```

---

### Task 6.3: CI/CD + cleanup

**Files:**
- Create: `.github/workflows/ci.yml`
- Create: `vitest.workspace.ts` (root)
- Delete: `apps/web/src/middleware.ts.bak`
- Modify: `.gitignore` (verify coverage)

- [ ] **Step 1: Create vitest workspace config**

Create `vitest.workspace.ts` at project root:

```ts
import { defineWorkspace } from "vitest/config";

export default defineWorkspace(["packages/core", "apps/web"]);
```

- [ ] **Step 2: Create GitHub Actions CI**

Create `.github/workflows/ci.yml`:

```yaml
name: CI

on:
  push:
    branches: [main]
  pull_request:
    branches: [main]

jobs:
  typecheck:
    name: Type Check
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      - uses: pnpm/action-setup@v4
        with:
          version: 10
      - uses: actions/setup-node@v4
        with:
          node-version: 20
          cache: "pnpm"
      - run: pnpm install --frozen-lockfile
      - run: pnpm run typecheck

  lint:
    name: Lint
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      - uses: pnpm/action-setup@v4
        with:
          version: 10
      - uses: actions/setup-node@v4
        with:
          node-version: 20
          cache: "pnpm"
      - run: pnpm install --frozen-lockfile
      - run: pnpm run lint

  test:
    name: Test
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      - uses: pnpm/action-setup@v4
        with:
          version: 10
      - uses: actions/setup-node@v4
        with:
          node-version: 20
          cache: "pnpm"
      - run: pnpm install --frozen-lockfile
      - run: pnpm run test
```

- [ ] **Step 3: Clean up leftover files**

```bash
rm apps/web/src/middleware.ts.bak
```

Verify `.gitignore` covers `.superpowers/` and `.claude/settings.json`.

- [ ] **Step 4: Commit**

```bash
git add .github/workflows/ci.yml vitest.workspace.ts .gitignore
git rm apps/web/src/middleware.ts.bak
git commit -m "ci: add GitHub Actions workflow, vitest workspace, cleanup .bak files

Co-Authored-By: Claude Opus 4.7 <noreply@anthropic.com>"
```

---

## Completion Checklist

- [ ] Phase 1: Adapter consolidation + type safety (4 tasks)
- [ ] Phase 2: Shared HTTP client (3 tasks)
- [ ] Phase 3: Unified error handling (4 tasks)
- [ ] Phase 4: Pipeline Engine (3 tasks)
- [ ] Phase 5: Pipeline state management (2 tasks)
- [ ] Phase 6: Testing + CI/CD + cleanup (3 tasks)

**Total: 19 tasks, 19 commits**

### Phase Dependencies

```
Phase 1 ──→ Phase 2 ──→ Phase 3 ──→ Phase 4 ──→ Phase 5 ──→ Phase 6
  ↑                         ↑              ↑
  Type-safe base           Pipeline       State management
  (Adapter + Registry)     Engine         (depends on Pipeline
                           (depends on    Engine types)
                           HTTP Client +
                           Error Handling)
```

### New Files Summary

```
packages/core/src/
├── provider/
│   ├── http/
│   │   ├── types.ts
│   │   ├── client.ts
│   │   ├── index.ts
│   │   └── __tests__/client.test.ts
│   ├── errors.ts
│   ├── __tests__/
│   │   ├── registry.test.ts
│   │   └── errors.test.ts
│   └── adapters/__tests__/ (5 files)
├── pipeline/
│   ├── types.ts
│   ├── pipeline.ts
│   ├── index.ts
│   ├── steps/
│   │   ├── script.step.ts
│   │   ├── storyboard.step.ts
│   │   ├── shot.step.ts
│   │   └── compose.step.ts
│   └── __tests__/pipeline.test.ts
├── logger.ts
└── __tests__/logger.test.ts

apps/web/src/
├── stores/
│   └── pipeline-store.ts
└── server/api/routers/__tests__/provider.test.ts

vitest.workspace.ts
.github/workflows/ci.yml
```

### Files Deleted

```
packages/core/src/provider/adapters/
├── anthropic.adapter.ts
├── custom.adapter.ts
├── ollama.adapter.ts
├── local-tts.adapter.ts
├── tongyi.adapter.ts
├── zhipu.adapter.ts
├── kimi.adapter.ts
├── qianfan.adapter.ts
└── minimax.adapter.ts

apps/web/src/middleware.ts.bak
```

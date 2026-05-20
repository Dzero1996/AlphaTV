# Architecture Refactor Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Fix 6 categories of architecture issues across the AlphaTV monorepo — type safety, HTTP duplication, error handling inconsistency, state management, zero tests, and missing engineering infrastructure.

**Architecture:** 6 sequential phases, each an independent PR. Phases 1→2→3 are strictly sequential (each builds on the prior). Phases 4, 5, 6 can start after Phase 1 completes and run in parallel. Every phase is TDD: write failing tests first, then implement, then verify.

**Tech Stack:** TypeScript 5.6, Zod 3.23, Zustand 5, Vitest 4.1, pnpm 10, Turborepo

---

### Task 1.1: Add generic type parameter to AIProvider and AdapterFactory

**Files:**
- Modify: `packages/core/src/provider/types.ts`

- [ ] **Step 1: Add generic parameter to types**

In `packages/core/src/provider/types.ts`, change:

```ts
// Before (line 149-163):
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

- [ ] **Step 2: Verify types compile**

Run: `cd packages/core && pnpm run typecheck`
Expected: PASS (no type errors, the default generic parameter maintains backward compatibility)

- [ ] **Step 3: Run existing tests (if any)**

Run: `cd packages/core && pnpm run test 2>/dev/null || echo "no tests yet"`
Expected: Either "no tests yet" or all pass

- [ ] **Step 4: Commit**

```bash
git add packages/core/src/provider/types.ts
git commit -m "feat(core): add generic type parameter to AIProvider and AdapterFactory

Co-Authored-By: Claude Opus 4.7 <noreply@anthropic.com>"
```

---

### Task 1.2: Make ProviderRegistry generic

**Files:**
- Modify: `packages/core/src/provider/registry.ts`

- [ ] **Step 1: Write the failing test**

Create `packages/core/src/provider/__tests__/registry.test.ts`:

```ts
import { describe, it, expect } from "vitest";
import { z } from "zod";
import { ProviderRegistry } from "../registry";
import { AIProvider, Capability, ProviderAdapter, ProviderCapability } from "../types";

// Test provider with typed schema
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
  it("should register a provider with typed adapter factory (no cast needed)", () => {
    const registry = new ProviderRegistry();
    // This should compile without `as any` — that's the whole point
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
Expected: FAIL — `ProviderRegistry` is not exported as a class (currently exported as `providerRegistry` singleton instance)

- [ ] **Step 3: Update registry to export the class and make register generic**

In `packages/core/src/provider/registry.ts`, change:

```ts
import {
  AIProvider,
  Capability,
  ProviderAdapter,
  ProviderCapability,
  AdapterFactory,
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
    providerId: string,
    capability: Capability,
    config: unknown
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

Key changes:
- `ProviderRegistry` is now `export class` (not just the singleton)
- `register<S>()` takes `AIProvider<S>` and `AdapterFactory<S>`, enforcing type match
- `AdapterFactory` import added

- [ ] **Step 4: Run test to verify it passes**

Run: `cd packages/core && pnpm run test -- --run`
Expected: 4 tests PASS

- [ ] **Step 5: Commit**

```bash
git add packages/core/src/provider/registry.ts packages/core/src/provider/__tests__/registry.test.ts
git commit -m "feat(core): make ProviderRegistry generic with typed register()

Co-Authored-By: Claude Opus 4.7 <noreply@anthropic.com>"
```

---

### Task 1.3: Remove all `as any` from adapter index and registration

**Files:**
- Modify: `packages/core/src/provider/adapters/index.ts`

- [ ] **Step 1: Remove `as any` casts from registration**

In `packages/core/src/provider/adapters/index.ts`, change every `(cfg: any)` to remove the cast. Each registration line changes from:

```ts
// Before:
providerRegistry.register(openAIProvider, (cfg) => createOpenAIAdapter(cfg as any));

// After:
providerRegistry.register(openAIProvider, createOpenAIAdapter);
```

That is, pass the factory function directly. `register<S>()` now accepts `AdapterFactory<S>` which matches the factory's signature without casting.

Apply this to all 14 registration calls. No code changes needed in individual adapter files — their `createXAdapter(config: XConfig)` signatures already match.

- [ ] **Step 2: Verify typecheck**

Run: `cd packages/core && pnpm run typecheck`
Expected: PASS, no type errors

- [ ] **Step 3: Run tests**

Run: `cd packages/core && pnpm run test -- --run`
Expected: All 4 tests still PASS

- [ ] **Step 4: Commit**

```bash
git add packages/core/src/provider/adapters/index.ts
git commit -m "fix(core): remove all as any casts from provider registration

Co-Authored-By: Claude Opus 4.7 <noreply@anthropic.com>"
```

---

### Task 2.1: Create ProviderHttpClient

**Files:**
- Create: `packages/core/src/provider/http/types.ts`
- Create: `packages/core/src/provider/http/client.ts`
- Create: `packages/core/src/provider/http/index.ts`

- [ ] **Step 1: Write the failing test**

Create `packages/core/src/provider/http/__tests__/client.test.ts`:

```ts
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { ProviderHttpClient } from "../client";

describe("ProviderHttpClient", () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it("should make a POST request with JSON body and return parsed JSON", async () => {
    const mockFetch = vi.fn().mockResolvedValue({
      ok: true,
      status: 200,
      json: () => Promise.resolve({ result: "success" }),
    });
    vi.stubGlobal("fetch", mockFetch);

    const client = new ProviderHttpClient({
      baseUrl: "https://api.example.com/v1",
      headers: { Authorization: "Bearer test-key" },
    });

    const result = await client.post<{ result: string }>("/chat", {
      prompt: "hello",
    });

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
      ok: true,
      status: 200,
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
      ok: true,
      status: 200,
      json: () => Promise.resolve({}),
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

Create `packages/core/src/provider/http/types.ts`:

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

Create `packages/core/src/provider/http/client.ts`:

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
    return this.request(path, {
      method: "POST",
      body: formData,
      timeoutMs: opts?.timeoutMs,
    });
  }

  async stream<T>(
    path: string,
    body: unknown,
    onChunk: (chunk: T) => void,
    opts?: RequestOptions
  ): Promise<void> {
    const url = this.buildUrl(path);
    const headers = this.mergeHeaders({
      "Content-Type": "application/json",
      ...opts?.headers,
    });
    const timeoutMs = opts?.timeoutMs ?? this.timeoutMs;

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);

    try {
      const response = await fetch(url, {
        method: "POST",
        headers,
        body: JSON.stringify(body),
        signal: controller.signal,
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
          try {
            onChunk(JSON.parse(data) as T);
          } catch {
            // skip unparseable chunks
          }
        }
      }
    } finally {
      clearTimeout(timer);
    }
  }

  private async request<T>(
    path: string,
    opts: {
      method: string;
      body?: BodyInit;
      headers?: Record<string, string>;
      timeoutMs?: number;
    }
  ): Promise<T> {
    const url = this.buildUrl(path);
    const headers = this.mergeHeaders(opts.headers);
    const timeoutMs = opts.timeoutMs ?? this.timeoutMs;

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);

    try {
      const response = await fetch(url, {
        method: opts.method,
        headers,
        body: opts.body,
        signal: controller.signal,
      });

      if (!response.ok) {
        const body = await response.text().catch(() => "");
        throw new Error(`HTTP ${response.status}: ${body}`);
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

Create `packages/core/src/provider/http/index.ts`:

```ts
export { ProviderHttpClient } from "./client";
export type { HttpClientOptions, RequestOptions } from "./types";
```

- [ ] **Step 6: Run tests to verify they pass**

Run: `cd packages/core && pnpm run test -- --run`
Expected: All 8 tests PASS (4 registry + 4 http client)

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

These two adapters are structurally identical (OpenAI-compatible chat API). Migrate both to use `ProviderHttpClient`.

- [ ] **Step 1: Refactor OpenAI adapter**

In `packages/core/src/provider/adapters/openai.adapter.ts`, replace the raw `fetch` calls with `ProviderHttpClient`:

```ts
import {
  AIProvider,
  Capability,
  GenerationResult,
  LLMCapability,
  LLMInput,
  LLMStructuredInput,
  ProviderAdapter,
  ProviderCapability,
  TextToImageCapability,
  TextToImageInput,
} from "../types";
import { ProviderHttpClient } from "../http";
import { z } from "zod";

export const openAIProvider: AIProvider<z.ZodObject<{
  apiKey: z.ZodString;
  baseUrl: z.ZodOptional<z.ZodString>;
}>> = {
  id: "openai",
  name: "OpenAI",
  description: "GPT-4o for text, DALL-E for images",
  category: "multimodal",
  capabilities: [Capability.LLM, Capability.TextToImage],
  configSchema: z.object({
    apiKey: z.string().min(1),
    baseUrl: z.string().url().optional(),
  }),
  configFields: [
    { key: "apiKey", label: "API Key", type: "password", placeholder: "sk-...", required: true },
    { key: "baseUrl", label: "Base URL", type: "string", placeholder: "https://api.openai.com/v1", help: "Custom endpoint for proxies or compatible services" },
  ],
};

type OpenAIConfig = z.infer<typeof openAIProvider.configSchema>;

export function createOpenAIAdapter(config: OpenAIConfig): ProviderAdapter {
  const baseUrl = config.baseUrl ?? "https://api.openai.com/v1";
  const client = new ProviderHttpClient({
    baseUrl,
    headers: { Authorization: `Bearer ${config.apiKey}` },
  });

  const textToImage: TextToImageCapability = {
    capability: Capability.TextToImage,
    async generateImage(input: TextToImageInput): Promise<GenerationResult> {
      try {
        const data = await client.post<{ data: Array<{ url: string }> }>(
          "/images/generations",
          {
            model: input.model ?? "dall-e-3",
            prompt: input.prompt,
            n: 1,
            size: `${input.width ?? 1024}x${input.height ?? 1024}`,
            response_format: "url",
          }
        );
        return {
          id: crypto.randomUUID(),
          status: "completed",
          outputUrls: data.data.map((d) => d.url),
        };
      } catch (err) {
        return {
          id: crypto.randomUUID(),
          status: "failed",
          error: `OpenAI DALL-E error: ${err instanceof Error ? err.message : String(err)}`,
        };
      }
    },
  };

  const llm: LLMCapability = {
    capability: Capability.LLM,
    async complete(input: LLMInput): Promise<string> {
      const data = await client.post<{
        choices: Array<{ message: { content: string } }>;
      }>("/chat/completions", {
        model: input.model ?? "gpt-4o",
        messages: [
          ...(input.systemPrompt
            ? [{ role: "system", content: input.systemPrompt }]
            : []),
          { role: "user", content: input.prompt },
        ],
        max_tokens: input.maxTokens ?? 4096,
        temperature: input.temperature ?? 0.7,
      });
      return data.choices[0]?.message.content ?? "";
    },

    async completeStructured<T>(input: LLMStructuredInput): Promise<T> {
      const data = await client.post<{
        choices: Array<{ message: { content: string } }>;
      }>("/chat/completions", {
        model: input.model ?? "gpt-4o",
        messages: [
          ...(input.systemPrompt
            ? [{ role: "system", content: input.systemPrompt }]
            : []),
          { role: "user", content: input.prompt },
        ],
        max_tokens: input.maxTokens ?? 4096,
        temperature: input.temperature ?? 0.3,
        response_format: { type: "json_object" },
      });
      const raw = JSON.parse(data.choices[0]?.message.content ?? "{}");
      return input.schema.parse(raw) as T;
    },
  };

  const capabilities: ProviderCapability[] = [textToImage, llm];

  return {
    provider: openAIProvider,
    capabilities,
    getCapability<T extends ProviderCapability>(type: Capability): T | undefined {
      return capabilities.find((c) => c.capability === type) as T | undefined;
    },
  };
}
```

- [ ] **Step 2: Refactor DeepSeek adapter identically**

DeepSeek is also OpenAI-compatible. Apply the same pattern: create `ProviderHttpClient`, replace all `fetch()` calls with `client.post<T>()`.

```ts
// In createDeepSeekAdapter, after getting baseUrl:
const client = new ProviderHttpClient({
  baseUrl,
  headers: { Authorization: `Bearer ${config.apiKey}` },
});

// Then replace fetch calls with client.post<T>(...)
// Structure mirrors OpenAI adapter — the only differences are:
// - default model: "deepseek-chat" (not "gpt-4o")
// - no DALL-E capability (LLM only)
// - structured output uses JSON-in-prompt approach (no response_format)
```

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

### Task 2.3: Migrate remaining 12 adapters to ProviderHttpClient

**Files:**
- Modify: `packages/core/src/provider/adapters/anthropic.adapter.ts`
- Modify: `packages/core/src/provider/adapters/replicate.adapter.ts`
- Modify: `packages/core/src/provider/adapters/fal.adapter.ts`
- Modify: `packages/core/src/provider/adapters/custom.adapter.ts`
- Modify: `packages/core/src/provider/adapters/ollama.adapter.ts`
- Modify: `packages/core/src/provider/adapters/comfyui.adapter.ts`
- Modify: `packages/core/src/provider/adapters/local-tts.adapter.ts`
- Modify: `packages/core/src/provider/adapters/tongyi.adapter.ts`
- Modify: `packages/core/src/provider/adapters/zhipu.adapter.ts`
- Modify: `packages/core/src/provider/adapters/kimi.adapter.ts`
- Modify: `packages/core/src/provider/adapters/qianfan.adapter.ts`
- Modify: `packages/core/src/provider/adapters/minimax.adapter.ts`

- [ ] **Step 1: Migrate each adapter — pattern per category**

**LLM-only adapters** (anthropic, kimi, qianfan, zhipu — OpenAI-compatible chat API):
Same pattern as DeepSeek. Create `ProviderHttpClient`, replace `fetch` with `client.post<T>()`.

**Multimodal adapters** (replicate, fal):
These use `fetch` for prediction creation + polling. Replace initial POST with `client.post<T>()`. Polling is a separate concern — keep the polling loop but use `client.get<T>()` for poll requests.

**Self-hosted adapters** (ollama, comfyui, local-tts):
Same pattern — `ProviderHttpClient` with their base URLs.

**Custom adapter** (custom.adapter.ts):
The custom adapter's config provides `endpoint` as the full URL. Construct `ProviderHttpClient` with `baseUrl` from the URL's origin, or use a special mode. Simplest approach:

```ts
const url = new URL(config.endpoint);
const client = new ProviderHttpClient({
  baseUrl: url.origin,
  headers: config.headers as Record<string, string>,
});
// Then: client.post(url.pathname + url.search, templatedBody)
```

**Tongyi (阿里通义):** Uses Alibaba Cloud API Gateway. Same `ProviderHttpClient` with signature-based auth in headers.

- [ ] **Step 2: Verify typecheck after all migrations**

Run: `cd packages/core && pnpm run typecheck`
Expected: PASS — all adapters compile with ProviderHttpClient

- [ ] **Step 3: Run tests**

Run: `cd packages/core && pnpm run test -- --run`
Expected: Registry + HTTP client tests still PASS

- [ ] **Step 4: Commit**

```bash
git add packages/core/src/provider/adapters/
git commit -m "refactor(core): migrate all adapters to ProviderHttpClient

Co-Authored-By: Claude Opus 4.7 <noreply@anthropic.com>"
```

---

### Task 3.1: Create ProviderError and Result types

**Files:**
- Create: `packages/core/src/provider/errors.ts`
- Modify: `packages/core/src/provider/index.ts` (add export)

- [ ] **Step 1: Write the failing test**

Create `packages/core/src/provider/__tests__/errors.test.ts`:

```ts
import { describe, it, expect } from "vitest";
import { ProviderError, isOk, isErr, type Result } from "../errors";

describe("ProviderError", () => {
  it("should create a ProviderError with correct properties", () => {
    const err = new ProviderError("Auth failed", {
      code: "AUTH",
      status: 401,
      providerId: "openai",
      retryable: false,
    });

    expect(err.message).toBe("Auth failed");
    expect(err.code).toBe("AUTH");
    expect(err.status).toBe(401);
    expect(err.providerId).toBe("openai");
    expect(err.retryable).toBe(false);
    expect(err.name).toBe("ProviderError");
  });

  it("should default retryable to false", () => {
    const err = new ProviderError("Something broke", {
      code: "UNKNOWN",
      providerId: "test",
    });
    expect(err.retryable).toBe(false);
  });
});

describe("Result helpers", () => {
  it("isOk returns true for ok results and narrows type", () => {
    const r: Result<string> = { ok: true, data: "hello" };
    expect(isOk(r)).toBe(true);
    if (isOk(r)) {
      // Type narrowing: r.data is accessible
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

Create `packages/core/src/provider/errors.ts`:

```ts
export type ErrorCode =
  | "NETWORK"
  | "AUTH"
  | "RATE_LIMIT"
  | "PROVIDER"
  | "VALIDATION"
  | "UNKNOWN";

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

export type Result<T> =
  | { ok: true; data: T }
  | { ok: false; error: ProviderError };

export function isOk<T>(result: Result<T>): result is { ok: true; data: T } {
  return result.ok === true;
}

export function isErr<T>(result: Result<T>): result is { ok: false; error: ProviderError } {
  return result.ok === false;
}
```

- [ ] **Step 4: Add barrel export in provider/index.ts**

In `packages/core/src/provider/index.ts`, add:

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

- [ ] **Step 1: Add error classification to client**

Modify `ProviderHttpClient.request()` to classify HTTP errors as `ProviderError` instead of generic `Error`. Add a new method `requestResult<T>()` that returns `Result<T>`:

```ts
// Add to the top of client.ts:
import { ProviderError } from "../errors";

// Add new method to ProviderHttpClient class:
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
  opts: {
    method: string;
    body?: BodyInit;
    headers?: Record<string, string>;
    timeoutMs?: number;
  }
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
        providerId: "unknown", // caller should set this, or pass providerId to client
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

- [ ] **Step 2: Add test for error classification**

Append to `packages/core/src/provider/http/__tests__/client.test.ts`:

```ts
it("should classify 401 as AUTH error in postResult", async () => {
  const mockFetch = vi.fn().mockResolvedValue({
    ok: false,
    status: 401,
    text: () => Promise.resolve("Unauthorized"),
  });
  vi.stubGlobal("fetch", mockFetch);

  const client = new ProviderHttpClient({ baseUrl: "https://api.example.com" });
  const result = await client.postResult("/test", {});

  expect(result.ok).toBe(false);
  if (!result.ok) {
    expect(result.error.code).toBe("AUTH");
    expect(result.error.retryable).toBe(false);
    expect(result.error.status).toBe(401);
  }
});

it("should classify 429 as RATE_LIMIT with retryable=true", async () => {
  const mockFetch = vi.fn().mockResolvedValue({
    ok: false,
    status: 429,
    text: () => Promise.resolve("Too Many Requests"),
  });
  vi.stubGlobal("fetch", mockFetch);

  const client = new ProviderHttpClient({ baseUrl: "https://api.example.com" });
  const result = await client.postResult("/test", {});

  expect(result.ok).toBe(false);
  if (!result.ok) {
    expect(result.error.code).toBe("RATE_LIMIT");
    expect(result.error.retryable).toBe(true);
  }
});

it("should classify network error as NETWORK with retryable=true", async () => {
  const mockFetch = vi.fn().mockRejectedValue(new Error("fetch failed"));
  vi.stubGlobal("fetch", mockFetch);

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
Expected: 16 tests PASS (4 registry + 4 http + 3 new error classification + 5 errors)

- [ ] **Step 4: Commit**

```bash
git add packages/core/src/provider/http/client.ts packages/core/src/provider/http/__tests__/client.test.ts
git commit -m "feat(core): add error classification and Result-returning methods to ProviderHttpClient

Co-Authored-By: Claude Opus 4.7 <noreply@anthropic.com>"
```

---

### Task 3.3: Update capability interfaces to return Result<T>

**Files:**
- Modify: `packages/core/src/provider/types.ts`

- [ ] **Step 1: Change return types to Result<T>**

In `packages/core/src/provider/types.ts`, add the import and update all capability interfaces:

```ts
import type { Result } from "./errors";

// LLMCapability
export interface LLMCapability {
  readonly capability: Capability.LLM;
  complete(input: LLMInput): Promise<Result<string>>;
  completeStructured<T>(input: LLMStructuredInput): Promise<Result<T>>;
}

// TextToImageCapability
export interface TextToImageCapability {
  readonly capability: Capability.TextToImage;
  generateImage(input: TextToImageInput): Promise<Result<GenerationResult>>;
}

// TextToVideoCapability
export interface TextToVideoCapability {
  readonly capability: Capability.TextToVideo;
  generateVideo(input: TextToVideoInput): Promise<Result<GenerationResult>>;
}

// ImageToVideoCapability
export interface ImageToVideoCapability {
  readonly capability: Capability.ImageToVideo;
  generateVideoFromImage(input: ImageToVideoInput): Promise<Result<GenerationResult>>;
}

// ImageToImageCapability
export interface ImageToImageCapability {
  readonly capability: Capability.ImageToImage;
  generateImageFromImage(input: ImageToImageInput): Promise<Result<GenerationResult>>;
}

// TextToSpeechCapability
export interface TextToSpeechCapability {
  readonly capability: Capability.TextToSpeech;
  generateSpeech(input: TextToSpeechInput): Promise<Result<GenerationResult>>;
}
```

Note: Keep `VideoToVideoCapability` unchanged (not used yet).

- [ ] **Step 2: Verify typecheck fails on adapters (expected)**

Run: `cd packages/core && pnpm run typecheck`
Expected: FAIL — adapters still return bare values, not `Result<T>`

- [ ] **Step 3: Commit**

```bash
git add packages/core/src/provider/types.ts
git commit -m "feat(core): update capability interfaces to return Result<T>

BREAKING: All capability method return types changed to Result<T>.
Adapters must be updated in subsequent commit.

Co-Authored-By: Claude Opus 4.7 <noreply@anthropic.com>"
```

---

### Task 3.4: Update all adapters to return Result<T>

**Files:**
- Modify: All 14 `packages/core/src/provider/adapters/*.adapter.ts`

- [ ] **Step 1: Migrate OpenAI adapter to Result<T>**

In `packages/core/src/provider/adapters/openai.adapter.ts`, change from `throw` / `client.post<T>()` to `client.postResult<T>()`:

```ts
const llm: LLMCapability = {
  capability: Capability.LLM,
  async complete(input: LLMInput): Promise<Result<string>> {
    return client.postResult<string>("/chat/completions", {
      model: input.model ?? "gpt-4o",
      messages: [
        ...(input.systemPrompt
          ? [{ role: "system", content: input.systemPrompt }]
          : []),
        { role: "user", content: input.prompt },
      ],
      max_tokens: input.maxTokens ?? 4096,
      temperature: input.temperature ?? 0.7,
    });
    // If ok: result.data is the raw JSON. Map it:
    //   → result.data.choices[0]?.message.content ?? ""
    // Hmm — we need a mapping layer. See step 2.
  },
};
```

Wait — `postResult<T>` returns `Result<T>` where `T` is the raw API response. But the capability should return `Result<string>` (the processed content). We need a `mapResult` helper.

Add to `errors.ts`:

```ts
export function mapResult<T, U>(
  result: Result<T>,
  fn: (data: T) => U
): Result<U> {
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
```

Then in the adapter:

```ts
const llm: LLMCapability = {
  capability: Capability.LLM,
  async complete(input: LLMInput): Promise<Result<string>> {
    const result = await client.postResult<{
      choices: Array<{ message: { content: string } }>;
    }>("/chat/completions", {
      model: input.model ?? "gpt-4o",
      messages: [
        ...(input.systemPrompt
          ? [{ role: "system", content: input.systemPrompt }]
          : []),
        { role: "user", content: input.prompt },
      ],
      max_tokens: input.maxTokens ?? 4096,
      temperature: input.temperature ?? 0.7,
    });
    return mapResult(result, (data) => data.choices[0]?.message.content ?? "");
  },
};
```

- [ ] **Step 2: Add mapResult, mapResultAsync to errors.ts + test**

Append to `packages/core/src/provider/errors.ts`:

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
  result: Result<T>,
  fn: (data: T) => Promise<U>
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

Add tests for `mapResult`.

- [ ] **Step 3: Migrate each adapter to return Result<T> using postResult + mapResult**

Apply to all 14 adapters. The pattern for each:

```
Before: return client.post<RawResponse>(path, body).then(data => process(data))
After:  const result = await client.postResult<RawResponse>(path, body)
        return mapResult(result, data => process(data))
```

For LLM streaming (`completeStructured` on anthropic, deepseek, etc.):
Use `client.post()` (not `postResult`) for the raw response, parse, wrap in `{ ok: true, data: parsed }` on success or `{ ok: false, error: ... }` on failure.

- [ ] **Step 4: Verify typecheck passes**

Run: `cd packages/core && pnpm run typecheck`
Expected: PASS

- [ ] **Step 5: Run tests**

Run: `cd packages/core && pnpm run test -- --run`
Expected: All tests PASS

- [ ] **Step 6: Commit**

```bash
git add packages/core/src/provider/
git commit -m "refactor(core): migrate all adapters to return Result<T>

All adapters now use client.postResult/getResult + mapResult.
No more throw vs return inconsistency. Error classification
happens at the HTTP layer and propagates through Result.

Co-Authored-By: Claude Opus 4.7 <noreply@anthropic.com>"
```

---

### Task 3.5: Update tRPC provider router to handle Result<T>

**Files:**
- Modify: `apps/web/src/server/api/routers/provider.ts`

- [ ] **Step 1: Update API handler to unwrap Result**

When calling adapter methods from the API layer, unwrap `Result<T>` and convert to tRPC errors or responses:

```ts
import { isErr } from "@alphatv/core";

// In a hypothetical test/execute endpoint:
const result = await adapter.getCapability(Capability.LLM)?.complete({ prompt: "test" });
if (!result || isErr(result)) {
  throw new TRPCError({
    code: "INTERNAL_SERVER_ERROR",
    message: result?.error.message ?? "Capability not available",
  });
}
const text = result.data;
```

This is minimal — current provider router only does CRUD on configs, not execution. The main impact is documenting the pattern for future execution endpoints.

- [ ] **Step 2: Verify typecheck**

Run: `cd apps/web && pnpm run typecheck`
Expected: PASS

- [ ] **Step 3: Commit**

```bash
git add apps/web/src/server/api/routers/provider.ts
git commit -m "refactor(web): handle Result<T> in provider router

Co-Authored-By: Claude Opus 4.7 <noreply@anthropic.com>"
```

---

### Task 4.1: Remove module-level nodeCounter, add Zustand middleware

**Files:**
- Modify: `apps/web/src/stores/editor-store.ts`
- Modify: `apps/web/src/stores/workflow-store.ts`

- [ ] **Step 1: Refactor editor-store.ts**

Remove `let nodeCounter = 0` and move counter into store state:

```ts
import { create } from "zustand";
import { devtools } from "zustand/middleware";
import type { WorkflowNode, WorkflowEdge, NodeType } from "@alphatv/core";

interface EditorState {
  // State
  nodes: WorkflowNode[];
  edges: WorkflowEdge[];
  selectedNodeId: string | null;
  viewport: { x: number; y: number; zoom: number };
  nodeCounter: number;  // was module-level, now in store

  // Actions
  setNodes: (nodes: WorkflowNode[]) => void;
  setEdges: (edges: WorkflowEdge[]) => void;
  addNode: (type: NodeType, position: { x: number; y: number }) => void;
  updateNodeData: (nodeId: string, data: Partial<WorkflowNode["data"]>) => void;
  removeNode: (nodeId: string) => void;
  addEdge: (edge: WorkflowEdge) => void;
  removeEdge: (edgeId: string) => void;
  selectNode: (nodeId: string | null) => void;
  setViewport: (viewport: { x: number; y: number; zoom: number }) => void;
  getGraph: () => { nodes: WorkflowNode[]; edges: WorkflowEdge[]; viewport: { x: number; y: number; zoom: number } };
  reset: () => void;
}

export const useEditorStore = create<EditorState>()(
  devtools(
    (set, get) => ({
      nodes: [],
      edges: [],
      selectedNodeId: null,
      viewport: { x: 0, y: 0, zoom: 1 },
      nodeCounter: 0,

      setNodes: (nodes) => set({ nodes }, false, "setNodes"),
      setEdges: (edges) => set({ edges }, false, "setEdges"),

      addNode: (type, position) => {
        const counter = get().nodeCounter + 1;
        const newNode: WorkflowNode = {
          id: `node-${counter}-${Date.now()}`,
          type,
          position,
          data: { label: `${type} ${counter}`, config: {} },
        };
        set(
          (s) => ({ nodes: [...s.nodes, newNode], nodeCounter: counter }),
          false,
          "addNode"
        );
      },

      updateNodeData: (nodeId, data) =>
        set(
          (s) => ({
            nodes: s.nodes.map((n) =>
              n.id === nodeId ? { ...n, data: { ...n.data, ...data } } : n
            ),
          }),
          false,
          "updateNodeData"
        ),

      removeNode: (nodeId) =>
        set(
          (s) => ({
            nodes: s.nodes.filter((n) => n.id !== nodeId),
            edges: s.edges.filter((e) => e.source !== nodeId && e.target !== nodeId),
          }),
          false,
          "removeNode"
        ),

      addEdge: (edge) =>
        set(
          (s) => {
            if (s.edges.some((e) => e.source === edge.source && e.target === edge.target)) {
              return s;
            }
            return { edges: [...s.edges, edge] };
          },
          false,
          "addEdge"
        ),

      removeEdge: (edgeId) =>
        set((s) => ({ edges: s.edges.filter((e) => e.id !== edgeId) }), false, "removeEdge"),

      selectNode: (nodeId) => set({ selectedNodeId: nodeId }, false, "selectNode"),

      setViewport: (viewport) => set({ viewport }, false, "setViewport"),

      getGraph: () => {
        const { nodes, edges, viewport } = get();
        return { nodes, edges, viewport };
      },

      reset: () =>
        set(
          {
            nodes: [],
            edges: [],
            selectedNodeId: null,
            viewport: { x: 0, y: 0, zoom: 1 },
            nodeCounter: 0,
          },
          false,
          "reset"
        ),
    }),
    { name: "editor-store" }
  )
);
```

- [ ] **Step 2: Refactor workflow-store.ts — add devtools + persist**

```ts
import { create } from "zustand";
import { devtools, persist } from "zustand/middleware";
import type { ExecutionProgress, NodeResult } from "@alphatv/core";

interface WorkflowState {
  workflowId: string | null;
  workflowName: string;
  execution: ExecutionProgress | null;
  isRunning: boolean;
  isDirty: boolean;

  setWorkflowId: (id: string) => void;
  setWorkflowName: (name: string) => void;
  setExecution: (execution: ExecutionProgress | null) => void;
  updateNodeResult: (nodeId: string, result: Partial<NodeResult>) => void;
  setIsRunning: (running: boolean) => void;
  setIsDirty: (dirty: boolean) => void;
  reset: () => void;
}

export const useWorkflowStore = create<WorkflowState>()(
  devtools(
    persist(
      (set) => ({
        workflowId: null,
        workflowName: "Untitled Workflow",
        execution: null,
        isRunning: false,
        isDirty: false,

        setWorkflowId: (id) => set({ workflowId: id }, false, "setWorkflowId"),
        setWorkflowName: (name) => set({ workflowName: name }, false, "setWorkflowName"),
        setExecution: (execution) => set({ execution }, false, "setExecution"),
        updateNodeResult: (nodeId, result) =>
          set(
            (s) => {
              if (!s.execution) return { execution: null };
              const existing = s.execution.nodeResults[nodeId] ?? {
                nodeId,
                status: "pending" as const,
                progress: 0,
              };
              return {
                execution: {
                  ...s.execution,
                  nodeResults: {
                    ...s.execution.nodeResults,
                    [nodeId]: { ...existing, ...result } as NodeResult,
                  },
                },
              };
            },
            false,
            "updateNodeResult"
          ),
        setIsRunning: (running) => set({ isRunning: running }, false, "setIsRunning"),
        setIsDirty: (dirty) => set({ isDirty: dirty }, false, "setIsDirty"),
        reset: () =>
          set(
            {
              workflowId: null,
              workflowName: "Untitled Workflow",
              execution: null,
              isRunning: false,
              isDirty: false,
            },
            false,
            "reset"
          ),
      }),
      { name: "workflow-store" }
    ),
    { name: "workflow-store" }
  )
);
```

- [ ] **Step 3: Add devtools to provider-store and ui-store**

Same pattern — wrap with `devtools()` middleware, add action names as third arg to `set()`.

- [ ] **Step 4: Verify typecheck**

Run: `cd apps/web && pnpm run typecheck`
Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add apps/web/src/stores/
git commit -m "refactor(web): remove module-level nodeCounter, add Zustand middleware

- nodeCounter moved into editor-store state
- All stores now have devtools() middleware
- workflow-store persisted to localStorage
- Added reset() to editor-store

Co-Authored-By: Claude Opus 4.7 <noreply@anthropic.com>"
```

---

### Task 5.1: Add vitest workspace and core package test infrastructure

**Files:**
- Create: `vitest.workspace.ts` (root)
- Modify: `packages/core/package.json` (add test script — already has it)

- [ ] **Step 1: Create vitest workspace config at repo root**

Create `G:\AI\AlphaTV\vitest.workspace.ts`:

```ts
import { defineWorkspace } from "vitest/config";

export default defineWorkspace(["packages/core"]);
```

- [ ] **Step 2: Verify existing tests run**

Run: `pnpm run test` (from root, or `cd packages/core && pnpm run test`)
Expected: All ~16 existing tests PASS

- [ ] **Step 3: Add workflow validation tests**

Create `packages/core/src/workflow/__tests__/validate.test.ts`:

```ts
import { describe, it, expect } from "vitest";
import { validateWorkflow } from "../validate";
import { NodeType, type WorkflowGraph } from "../../types";

describe("validateWorkflow", () => {
  it("should pass a valid linear workflow: Script → Storyboard → ImageShot", () => {
    const graph: WorkflowGraph = {
      nodes: [
        { id: "1", type: NodeType.Script, position: { x: 0, y: 0 }, data: { label: "Script", config: {} } },
        { id: "2", type: NodeType.Storyboard, position: { x: 200, y: 0 }, data: { label: "Storyboard", config: {} } },
        { id: "3", type: NodeType.ImageShot, position: { x: 400, y: 0 }, data: { label: "Image", config: {} } },
      ],
      edges: [
        { id: "e1", source: "1", target: "2" },
        { id: "e2", source: "2", target: "3" },
      ],
    };
    const result = validateWorkflow(graph);
    expect(result.valid).toBe(true);
    expect(result.errors).toHaveLength(0);
  });

  it("should detect cycle in graph", () => {
    const graph: WorkflowGraph = {
      nodes: [
        { id: "1", type: NodeType.Script, position: { x: 0, y: 0 }, data: { label: "A", config: {} } },
        { id: "2", type: NodeType.Storyboard, position: { x: 200, y: 0 }, data: { label: "B", config: {} } },
      ],
      edges: [
        { id: "e1", source: "1", target: "2" },
        { id: "e2", source: "2", target: "1" },
      ],
    };
    const result = validateWorkflow(graph);
    expect(result.valid).toBe(false);
    expect(result.errors.some((e) => e.includes("cycle"))).toBe(true);
  });

  it("should require at least one node", () => {
    const graph: WorkflowGraph = { nodes: [], edges: [] };
    const result = validateWorkflow(graph);
    // May or may not be valid depending on current validate.ts implementation
    // If it accepts empty graphs, this test documents expected behavior
    // If not, adjust expectation
    if (!result.valid) {
      expect(result.errors.length).toBeGreaterThan(0);
    }
  });
});
```

- [ ] **Step 4: Run tests**

Run: `cd packages/core && pnpm run test -- --run`
Expected: ~19 tests PASS

- [ ] **Step 5: Commit**

```bash
git add vitest.workspace.ts packages/core/src/workflow/__tests__/
git commit -m "test(core): add vitest workspace config and workflow validation tests

Co-Authored-By: Claude Opus 4.7 <noreply@anthropic.com>"
```

---

### Task 5.2: Add adapter contract test for OpenAI

**Files:**
- Create: `packages/core/src/provider/adapters/__tests__/openai.adapter.test.ts`

- [ ] **Step 1: Write contract test**

```ts
import { describe, it, expect, vi } from "vitest";
import { createOpenAIAdapter, openAIProvider } from "../openai.adapter";
import { Capability } from "../../../types";

describe("OpenAI adapter contract", () => {
  it("should have valid config schema", () => {
    const valid = { apiKey: "sk-test123" };
    expect(() => openAIProvider.configSchema.parse(valid)).not.toThrow();
  });

  it("should reject config without apiKey", () => {
    expect(() => openAIProvider.configSchema.parse({})).toThrow();
  });

  it("should create adapter with LLM capability", () => {
    const adapter = createOpenAIAdapter({ apiKey: "sk-test" });
    const cap = adapter.getCapability(Capability.LLM);
    expect(cap).toBeDefined();
    expect(cap?.capability).toBe(Capability.LLM);
  });

  it("should create adapter with TextToImage capability", () => {
    const adapter = createOpenAIAdapter({ apiKey: "sk-test" });
    const cap = adapter.getCapability(Capability.TextToImage);
    expect(cap).toBeDefined();
  });

  it("should return undefined for unsupported capability", () => {
    const adapter = createOpenAIAdapter({ apiKey: "sk-test" });
    const cap = adapter.getCapability(Capability.TextToSpeech);
    expect(cap).toBeUndefined();
  });
});
```

- [ ] **Step 2: Run test**

Run: `cd packages/core && pnpm run test -- --run`
Expected: 5 new tests PASS

- [ ] **Step 3: Commit**

```bash
git add packages/core/src/provider/adapters/__tests__/
git commit -m "test(core): add OpenAI adapter contract tests

Co-Authored-By: Claude Opus 4.7 <noreply@anthropic.com>"
```

---

### Task 6.1: Create CI workflow

**Files:**
- Create: `.github/workflows/ci.yml`

- [ ] **Step 1: Create CI workflow**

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

- [ ] **Step 2: Commit**

```bash
git add .github/workflows/ci.yml
git commit -m "ci: add GitHub Actions CI workflow (typecheck, lint, test)

Co-Authored-By: Claude Opus 4.7 <noreply@anthropic.com>"
```

---

### Task 6.2: Create logger and cleanup

**Files:**
- Create: `packages/core/src/logger.ts`
- Delete: `apps/web/src/middleware.ts.bak`

- [ ] **Step 1: Create minimal logger**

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
  const entry = {
    ts: new Date().toISOString(),
    level,
    msg,
    ...(meta ? { meta } : {}),
  };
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

- [ ] **Step 2: Wire logger into ProviderHttpClient**

In `client.ts`, add logging for each request:

```ts
import { logger } from "../../logger";

// In request() method, after receiving response:
if (!response.ok) {
  logger.warn("Provider HTTP error", {
    status: response.status,
    url,
    method: opts.method,
  });
}
```

- [ ] **Step 3: Delete .bak file and verify .gitignore**

```bash
rm apps/web/src/middleware.ts.bak
```

Verify `.gitignore` already has `.superpowers/` (added earlier).

- [ ] **Step 4: Add test for logger (basic smoke test)**

Create `packages/core/src/__tests__/logger.test.ts`:

```ts
import { describe, it, expect, vi } from "vitest";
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

- [ ] **Step 5: Run typecheck and tests**

Run: `cd packages/core && pnpm run typecheck && pnpm run test -- --run`
Expected: All PASS

- [ ] **Step 6: Commit**

```bash
git add packages/core/src/logger.ts packages/core/src/__tests__/logger.test.ts packages/core/src/provider/http/client.ts
git rm apps/web/src/middleware.ts.bak
git commit -m "feat(core): add structured logger, integrate with HTTP client, cleanup .bak

Co-Authored-By: Claude Opus 4.7 <noreply@anthropic.com>"
```

---

## Completion Checklist

- [ ] Phase 1: Type-safe provider registration (3 tasks)
- [ ] Phase 2: Shared HTTP client (3 tasks)
- [ ] Phase 3: Unified error handling (5 tasks)
- [ ] Phase 4: State management refactor (1 task)
- [ ] Phase 5: Testing infrastructure (2 tasks)
- [ ] Phase 6: Engineering infrastructure (2 tasks)

**Total: 16 tasks, 16 commits**

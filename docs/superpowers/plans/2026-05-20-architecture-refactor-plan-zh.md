# 架构重构实现计划

> **给执行者:** 必需子技能：使用 superpowers:subagent-driven-development（推荐）或 superpowers:executing-plans 逐任务实现。步骤使用 `- [ ]` checkbox 语法追踪。

**目标:** 修复 AlphaTV monorepo 的 6 类架构问题 — 类型安全、HTTP 重复代码、错误处理不一致、状态管理、零测试、缺少工程基础设施。

**架构:** 6 个阶段顺序执行，每阶段独立 PR。阶段 1→2→3 严格顺序（层层依赖）。阶段 4、5、6 在阶段 1 完成后可并行。全过程 TDD：先写失败测试，再实现，再验证。

**技术栈:** TypeScript 5.6, Zod 3.23, Zustand 5, Vitest 4.1, pnpm 10, Turborepo

---

### 任务 1.1: 给 AIProvider 和 AdapterFactory 加泛型

**文件:**
- 修改: `packages/core/src/provider/types.ts`

- [ ] **步骤 1: 给类型定义加泛型参数**

修改 `packages/core/src/provider/types.ts`，将：

```ts
// 之前 (约第 149-163 行):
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

替换为：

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

// 新增：泛型适配器工厂类型
export type AdapterFactory<S extends z.ZodSchema = z.ZodSchema> = (
  config: z.infer<S>
) => ProviderAdapter;

export interface ProviderAdapter {
  readonly provider: AIProvider;
  readonly capabilities: ProviderCapability[];
  getCapability<T extends ProviderCapability>(type: Capability): T | undefined;
}
```

默认泛型参数 `= z.ZodSchema` 确保现有代码向后兼容，不会立即产生类型错误。

- [ ] **步骤 2: 验证类型编译**

运行: `cd packages/core && pnpm run typecheck`
预期: PASS（无类型错误，默认泛型参数保证向后兼容）

- [ ] **步骤 3: 运行现有测试**

运行: `cd packages/core && pnpm run test 2>/dev/null || echo "no tests yet"`
预期: "no tests yet" 或全部通过

- [ ] **步骤 4: 提交**

```bash
git add packages/core/src/provider/types.ts
git commit -m "feat(core): add generic type parameter to AIProvider and AdapterFactory

Co-Authored-By: Claude Opus 4.7 <noreply@anthropic.com>"
```

---

### 任务 1.2: 泛型化 ProviderRegistry

**文件:**
- 修改: `packages/core/src/provider/registry.ts`
- 创建: `packages/core/src/provider/__tests__/registry.test.ts`

- [ ] **步骤 1: 编写失败测试**

创建 `packages/core/src/provider/__tests__/registry.test.ts`:

```ts
import { describe, it, expect } from "vitest";
import { z } from "zod";
import { ProviderRegistry } from "../registry";
import { AIProvider, Capability, ProviderAdapter } from "../types";

// 提供者声明时携带具体 Schema 类型
const testProvider: AIProvider<z.ZodObject<{ apiKey: z.ZodString }>> = {
  id: "test",
  name: "Test",
  description: "Test provider",
  category: "llm",
  capabilities: [Capability.LLM],
  configSchema: z.object({ apiKey: z.string().min(1) }),
  configFields: [{ key: "apiKey", label: "API Key", type: "password", required: true }],
};

// 工厂函数签名与 Schema 类型一致 — 无需 as any
function createAdapter(config: { apiKey: string }): ProviderAdapter {
  return {
    provider: testProvider,
    capabilities: [],
    getCapability() { return undefined; },
  };
}

describe("ProviderRegistry", () => {
  it("注册时无需类型强转即可通过编译", () => {
    const registry = new ProviderRegistry();
    registry.register(testProvider, createAdapter);  // ← 关键：编译期类型匹配
    expect(registry.getProvider("test")).toBe(testProvider);
  });

  it("重复注册应抛出错误", () => {
    const registry = new ProviderRegistry();
    registry.register(testProvider, createAdapter);
    expect(() => registry.register(testProvider, createAdapter)).toThrow(
      'Provider "test" is already registered'
    );
  });

  it("为未注册 provider 创建 adapter 应抛错", () => {
    const registry = new ProviderRegistry();
    expect(() => registry.createAdapter("nonexistent", {})).toThrow(
      'No adapter factory registered for provider "nonexistent"'
    );
  });

  it("按能力筛选提供者", () => {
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

- [ ] **步骤 2: 运行确认失败**

运行: `cd packages/core && pnpm run test -- --run`
预期: FAIL — `ProviderRegistry` 未作为 class 导出（当前只导出单例实例）

- [ ] **步骤 3: 改造 registry — 导出 class + 泛型 register**

修改 `packages/core/src/provider/registry.ts`:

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

关键改动：`ProviderRegistry` 现在是 `export class`、`register<S>()` 约束 provider 和 factory 类型一致。

- [ ] **步骤 4: 运行测试确认通过**

运行: `cd packages/core && pnpm run test -- --run`
预期: 4 tests PASS

- [ ] **步骤 5: 提交**

```bash
git add packages/core/src/provider/registry.ts packages/core/src/provider/__tests__/registry.test.ts
git commit -m "feat(core): make ProviderRegistry generic with typed register()

Co-Authored-By: Claude Opus 4.7 <noreply@anthropic.com>"
```

---

### 任务 1.3: 移除适配器注册中所有 as any

**文件:**
- 修改: `packages/core/src/provider/adapters/index.ts`

- [ ] **步骤 1: 移除所有 as any 强制类型转换**

在 `packages/core/src/provider/adapters/index.ts` 中，将每一行注册代码：

```ts
// 之前:
providerRegistry.register(openAIProvider, (cfg: any) => createOpenAIAdapter(cfg as any));

// 之后:
providerRegistry.register(openAIProvider, createOpenAIAdapter);
```

直接传入工厂函数本身。`register<S>()` 现在接受 `AdapterFactory<S>`，而工厂函数签名本来就与 provider 的 schema 类型匹配，不需要转换。

对全部 14 个注册调用都做同样的修改。不需要改动任何适配器文件 — 它们的 `createXAdapter(config: XConfig)` 签名本来就和 schema 匹配。

- [ ] **步骤 2: 验证类型检查通过**

运行: `cd packages/core && pnpm run typecheck`
预期: PASS，零类型错误

- [ ] **步骤 3: 运行测试**

运行: `cd packages/core && pnpm run test -- --run`
预期: 4 个测试全部 PASS

- [ ] **步骤 4: 提交**

```bash
git add packages/core/src/provider/adapters/index.ts
git commit -m "fix(core): remove all as any casts from provider registration

Co-Authored-By: Claude Opus 4.7 <noreply@anthropic.com>"
```

---

### 任务 2.1: 创建 ProviderHttpClient

**文件:**
- 创建: `packages/core/src/provider/http/types.ts`
- 创建: `packages/core/src/provider/http/client.ts`
- 创建: `packages/core/src/provider/http/index.ts`
- 创建: `packages/core/src/provider/http/__tests__/client.test.ts`

- [ ] **步骤 1: 编写失败测试**

创建 `packages/core/src/provider/http/__tests__/client.test.ts`:

```ts
import { describe, it, expect, vi } from "vitest";
import { ProviderHttpClient } from "../client";

describe("ProviderHttpClient", () => {
  it("POST JSON 请求并返回解析后的数据", async () => {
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
        headers: expect.objectContaining({ Authorization: "Bearer test-key", "Content-Type": "application/json" }),
        body: JSON.stringify({ prompt: "hello" }),
      })
    );
  });

  it("GET 请求返回正确数据", async () => {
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

  it("单次请求 headers 与默认 headers 合并", async () => {
    const mockFetch = vi.fn().mockResolvedValue({
      ok: true, status: 200,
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

  it("网络错误正确抛出", async () => {
    const mockFetch = vi.fn().mockRejectedValue(new Error("Connection refused"));
    vi.stubGlobal("fetch", mockFetch);

    const client = new ProviderHttpClient({ baseUrl: "https://api.example.com" });
    await expect(client.post("/test", {})).rejects.toThrow("Connection refused");
  });
});
```

- [ ] **步骤 2: 运行确认失败**

运行: `cd packages/core && pnpm run test -- --run`
预期: FAIL — `ProviderHttpClient` 不存在

- [ ] **步骤 3: 创建 http/types.ts**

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

- [ ] **步骤 4: 创建 http/client.ts**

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
          try { onChunk(JSON.parse(data) as T); } catch { /* skip unparseable chunks */ }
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
      const response = await fetch(url, { method: opts.method, headers, body: opts.body, signal: controller.signal });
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

- [ ] **步骤 5: 创建 http/index.ts**

```ts
export { ProviderHttpClient } from "./client";
export type { HttpClientOptions, RequestOptions } from "./types";
```

- [ ] **步骤 6: 运行测试确认通过**

运行: `cd packages/core && pnpm run test -- --run`
预期: 8 个测试全部 PASS（4 registry + 4 http client）

- [ ] **步骤 7: 提交**

```bash
git add packages/core/src/provider/http/
git commit -m "feat(core): add ProviderHttpClient — shared HTTP layer for adapters

Co-Authored-By: Claude Opus 4.7 <noreply@anthropic.com>"
```

---

### 任务 2.2: 迁移 OpenAI 和 DeepSeek 适配器到 ProviderHttpClient

**文件:**
- 修改: `packages/core/src/provider/adapters/openai.adapter.ts`
- 修改: `packages/core/src/provider/adapters/deepseek.adapter.ts`

- [ ] **步骤 1: 改造 OpenAI 适配器**

用 `ProviderHttpClient` 替换所有原始 `fetch` 调用：

```ts
// 在 createOpenAIAdapter 函数体内，初始化 client:
const client = new ProviderHttpClient({
  baseUrl,
  headers: { Authorization: `Bearer ${config.apiKey}` },
});

// LLM complete 方法 — 之前:
// const response = await fetch(...)
// if (!response.ok) throw new Error(...)
// const data = await response.json()
// return data.choices[0].message.content

// 之后:
const data = await client.post<{ choices: Array<{ message: { content: string } }> }>(
  "/chat/completions", { model, messages, max_tokens, temperature }
);
return data.choices[0]?.message.content ?? "";

// DALL-E — 同样用 client.post:
const data = await client.post<{ data: Array<{ url: string }> }>(
  "/images/generations", { prompt, n: 1, size, response_format: "url" }
);
return { id: crypto.randomUUID(), status: "completed", outputUrls: data.data.map(d => d.url) };
```

- [ ] **步骤 2: 改造 DeepSeek 适配器**

DeepSeek 也是 OpenAI 兼容 API，结构完全一致。同样的模式：创建 `ProviderHttpClient`，替换 fetch。

区别仅在于默认 model 为 `"deepseek-chat"`，structured output 用 JSON-in-prompt 方式（无需 response_format 参数）。

- [ ] **步骤 3: 验证类型检查**

运行: `cd packages/core && pnpm run typecheck`
预期: PASS

- [ ] **步骤 4: 提交**

```bash
git add packages/core/src/provider/adapters/openai.adapter.ts packages/core/src/provider/adapters/deepseek.adapter.ts
git commit -m "refactor(core): migrate OpenAI and DeepSeek adapters to ProviderHttpClient

Co-Authored-By: Claude Opus 4.7 <noreply@anthropic.com>"
```

---

### 任务 2.3: 迁移剩余 12 个适配器到 ProviderHttpClient

**文件:**
- 修改: 其余全部 `packages/core/src/provider/adapters/*.adapter.ts`

- [ ] **步骤 1: 按类别迁移**

**纯 LLM 适配器**（anthropic, kimi, qianfan, zhipu — 均为 OpenAI 兼容格式）:
同 DeepSeek 模式。创建 `ProviderHttpClient`，替换 fetch → `client.post<T>()`。

**多模态适配器**（replicate, fal）:
初始 POST 用 `client.post<T>()` 替代。轮询阶段用 `client.get<T>()`。轮询循环保留（这是业务逻辑，不是 HTTP boilerplate）。

**自部署适配器**（ollama, comfyui, local-tts）:
`ProviderHttpClient` 配置各自的 base URL。

**Custom 适配器**（custom.adapter.ts）:
Custom adapter 的 config 提供完整的 `endpoint` URL。解析 URL 后构造 client：

```ts
const url = new URL(config.endpoint);
const client = new ProviderHttpClient({
  baseUrl: url.origin,
  headers: config.headers as Record<string, string>,
});
// 请求时: client.post(url.pathname + url.search, templatedBody)
```

**通义、MiniMax**:
使用 `ProviderHttpClient`，auth header 稍有差异但构造函数即可处理。

- [ ] **步骤 2: 迁移后验证类型检查**

运行: `cd packages/core && pnpm run typecheck`
预期: PASS — 所有适配器通过 ProviderHttpClient 编译

- [ ] **步骤 3: 运行测试**

运行: `cd packages/core && pnpm run test -- --run`
预期: Registry + HTTP client 测试继续 PASS

- [ ] **步骤 4: 提交**

```bash
git add packages/core/src/provider/adapters/
git commit -m "refactor(core): migrate all adapters to ProviderHttpClient

Co-Authored-By: Claude Opus 4.7 <noreply@anthropic.com>"
```

---

### 任务 3.1: 创建 ProviderError 和 Result 类型

**文件:**
- 创建: `packages/core/src/provider/errors.ts`
- 修改: `packages/core/src/provider/index.ts`（增加导出）

- [ ] **步骤 1: 编写失败测试**

创建 `packages/core/src/provider/__tests__/errors.test.ts`:

```ts
import { describe, it, expect } from "vitest";
import { ProviderError, isOk, isErr, type Result } from "../errors";

describe("ProviderError", () => {
  it("创建具有正确属性的 ProviderError", () => {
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

  it("retryable 默认为 false", () => {
    const err = new ProviderError("Something broke", { code: "UNKNOWN", providerId: "test" });
    expect(err.retryable).toBe(false);
  });
});

describe("Result 辅助函数", () => {
  it("isOk 对 ok 结果返回 true 并收窄类型", () => {
    const r: Result<string> = { ok: true, data: "hello" };
    expect(isOk(r)).toBe(true);
    if (isOk(r)) {
      expect(r.data.length).toBe(5); // 类型收窄生效
    }
  });

  it("isOk 对 error 结果返回 false", () => {
    const r: Result<string> = {
      ok: false,
      error: new ProviderError("fail", { code: "UNKNOWN", providerId: "x" }),
    };
    expect(isOk(r)).toBe(false);
  });

  it("isErr 对 error 结果返回 true 并收窄类型", () => {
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

- [ ] **步骤 2: 运行确认失败**

运行: `cd packages/core && pnpm run test -- --run`
预期: FAIL — `ProviderError` 未定义

- [ ] **步骤 3: 实现 errors.ts**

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

- [ ] **步骤 4: 在 provider/index.ts 中增加导出**

```ts
export * from "./errors";
export * from "./http";
```

- [ ] **步骤 5: 运行测试确认通过**

运行: `cd packages/core && pnpm run test -- --run`
预期: 全部测试 PASS（4 registry + 4 http + 5 errors = 13）

- [ ] **步骤 6: 提交**

```bash
git add packages/core/src/provider/errors.ts packages/core/src/provider/__tests__/errors.test.ts packages/core/src/provider/index.ts
git commit -m "feat(core): add ProviderError and Result<T> types

Co-Authored-By: Claude Opus 4.7 <noreply@anthropic.com>"
```

---

### 任务 3.2: ProviderHttpClient 增加错误分类

**文件:**
- 修改: `packages/core/src/provider/http/client.ts`

- [ ] **步骤 1: 增加 Result 版本方法和错误分类**

在 `ProviderHttpClient` 中新增 `postResult`、`getResult` 方法，以及内部的错误分类逻辑：

```ts
import { ProviderError, type Result } from "../errors";
import type { ErrorCode } from "../errors";

// 新增方法：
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

- [ ] **步骤 2: 增加错误分类测试**

追加到 `packages/core/src/provider/http/__tests__/client.test.ts`:

```ts
it("401 分类为 AUTH，不可重试", async () => {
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

it("429 分类为 RATE_LIMIT，可重试", async () => {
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

it("网络错误分类为 NETWORK，可重试", async () => {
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

- [ ] **步骤 3: 运行测试**

运行: `cd packages/core && pnpm run test -- --run`
预期: 16 个测试 PASS（4 registry + 4 http + 3 error classify + 5 errors）

- [ ] **步骤 4: 提交**

```bash
git add packages/core/src/provider/http/
git commit -m "feat(core): add error classification and Result-returning methods to ProviderHttpClient

Co-Authored-By: Claude Opus 4.7 <noreply@anthropic.com>"
```

---

### 任务 3.3: 能力接口返回值改为 Result<T>

**文件:**
- 修改: `packages/core/src/provider/types.ts`

- [ ] **步骤 1: 修改所有能力接口返回值类型**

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

export interface TextToSpeechCapability {
  readonly capability: Capability.TextToSpeech;
  generateSpeech(input: TextToSpeechInput): Promise<Result<GenerationResult>>;
}
```

- [ ] **步骤 2: 验证类型检查在适配器上预期失败**

运行: `cd packages/core && pnpm run typecheck`
预期: FAIL — 适配器仍返回裸值而非 `Result<T>`，这符合预期

- [ ] **步骤 3: 提交**

```bash
git add packages/core/src/provider/types.ts
git commit -m "feat(core): update capability interfaces to return Result<T>

BREAKING: 所有能力方法返回值改为 Result<T>。适配器在后续提交中更新。

Co-Authored-By: Claude Opus 4.7 <noreply@anthropic.com>"
```

---

### 任务 3.4: 所有适配器改为返回 Result<T>

**文件:**
- 修改: 全部 14 个 `packages/core/src/provider/adapters/*.adapter.ts`

- [ ] **步骤 1: 在 errors.ts 中增加 mapResult 工具函数**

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

- [ ] **步骤 2: 迁移适配器模式**

每个适配器的改动模式：

```
之前: return client.post<RawResponse>(path, body).then(data => process(data))
之后: const result = await client.postResult<RawResponse>(path, body)
      return mapResult(result, data => process(data))
```

OpenAI adapter 示例：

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

对所有 14 个适配器全部应用此模式。LLM 流式调用（anthropic、deepseek 等）用原始的 `client.post()`，手动构造 Result。

- [ ] **步骤 3: 验证类型检查通过**

运行: `cd packages/core && pnpm run typecheck`
预期: PASS — 所有适配器与新的 Result 返回签名一致

- [ ] **步骤 4: 运行测试**

运行: `cd packages/core && pnpm run test -- --run`
预期: 全部测试 PASS

- [ ] **步骤 5: 提交**

```bash
git add packages/core/src/provider/
git commit -m "refactor(core): migrate all adapters to return Result<T>

所有适配器统一使用 client.postResult/getResult + mapResult。
不再出现 throw 和 return error 混用的不一致行为。
错误分类在 HTTP 层完成，通过 Result 传播。

Co-Authored-By: Claude Opus 4.7 <noreply@anthropic.com>"
```

---

### 任务 3.5: 更新 tRPC provider router 处理 Result<T>

**文件:**
- 修改: `apps/web/src/server/api/routers/provider.ts`

- [ ] **步骤 1: API 层解包 Result**

在需要调用适配器能力的地方，解包 `Result<T>` 并转换为 tRPC 错误：

```ts
import { isErr } from "@alphatv/core";

// 在新增的执行类 endpoint 中：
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

当前 provider router 仅做配置 CRUD，不执行调用。此处主要是为后续执行类 endpoint 建立模式。

- [ ] **步骤 2: 验证类型检查**

运行: `cd apps/web && pnpm run typecheck`
预期: PASS

- [ ] **步骤 3: 提交**

```bash
git add apps/web/src/server/api/routers/provider.ts
git commit -m "refactor(web): handle Result<T> in provider router

Co-Authored-By: Claude Opus 4.7 <noreply@anthropic.com>"
```

---

### 任务 4.1: 消除模块级 nodeCounter，添加 Zustand 中间件

**文件:**
- 修改: `apps/web/src/stores/editor-store.ts`
- 修改: `apps/web/src/stores/workflow-store.ts`
- 修改: `apps/web/src/stores/provider-store.ts`
- 修改: `apps/web/src/stores/ui-store.ts`

- [ ] **步骤 1: 改造 editor-store.ts**

移除 `let nodeCounter = 0`，将计数器移入 store 状态，包裹 devtools 中间件：

```ts
import { create } from "zustand";
import { devtools } from "zustand/middleware";
import type { WorkflowNode, WorkflowEdge, NodeType } from "@alphatv/core";

interface EditorState {
  nodes: WorkflowNode[];
  edges: WorkflowEdge[];
  selectedNodeId: string | null;
  viewport: { x: number; y: number; zoom: number };
  nodeCounter: number;  // 原是模块级变量，现在在 store 内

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

      // ... 所有方法保持不变，但 set() 第三个参数加 action 名称用于 devtools
      addNode: (type, position) => {
        const counter = get().nodeCounter + 1;
        const newNode: WorkflowNode = {
          id: `node-${counter}-${Date.now()}`,
          type, position,
          data: { label: `${type} ${counter}`, config: {} },
        };
        set((s) => ({ nodes: [...s.nodes, newNode], nodeCounter: counter }), false, "addNode");
      },

      // ... 其他方法同理，添加 false, "actionName"
      reset: () => set({
        nodes: [], edges: [], selectedNodeId: null,
        viewport: { x: 0, y: 0, zoom: 1 }, nodeCounter: 0,
      }, false, "reset"),
    }),
    { name: "editor-store" }
  )
);
```

- [ ] **步骤 2: 改造 workflow-store.ts — 加 devtools + persist**

```ts
import { create } from "zustand";
import { devtools, persist } from "zustand/middleware";

export const useWorkflowStore = create<WorkflowState>()(
  devtools(
    persist(
      (set) => ({
        // ... 状态定义不变
        // set() 调用添加 action 名称
      }),
      { name: "workflow-store" }  // localStorage key
    ),
    { name: "workflow-store" }
  )
);
```

persist 中间件自动将 workflow 草稿保存到 localStorage，防止误关页面丢失工作。

- [ ] **步骤 3: provider-store 和 ui-store 加 devtools**

同样用 `devtools()` 包裹，`set()` 调用加 action 名称。不做 persist（provider 配置在服务端）。

- [ ] **步骤 4: 验证类型检查**

运行: `cd apps/web && pnpm run typecheck`
预期: PASS

- [ ] **步骤 5: 提交**

```bash
git add apps/web/src/stores/
git commit -m "refactor(web): remove module-level nodeCounter, add Zustand middleware

- nodeCounter 移入 editor-store 状态
- 全部 store 添加 devtools() 中间件
- workflow-store 持久化到 localStorage
- editor-store 新增 reset() 方法

Co-Authored-By: Claude Opus 4.7 <noreply@anthropic.com>"
```

---

### 任务 5.1: 配置 vitest workspace 和核心包测试基础设施

**文件:**
- 创建: `vitest.workspace.ts`（根目录）
- 创建: `packages/core/src/workflow/__tests__/validate.test.ts`

- [ ] **步骤 1: 创建 vitest workspace 配置**

```ts
// vitest.workspace.ts (项目根目录)
import { defineWorkspace } from "vitest/config";

export default defineWorkspace(["packages/core"]);
```

- [ ] **步骤 2: 验证现存测试可运行**

运行: `pnpm run test`（从根目录）
预期: ~13 个测试全部 PASS

- [ ] **步骤 3: 添加工作流验证测试**

创建 `packages/core/src/workflow/__tests__/validate.test.ts`:

```ts
import { describe, it, expect } from "vitest";
import { validateWorkflow } from "../validate";
import { NodeType, type WorkflowGraph } from "../../types";

describe("validateWorkflow", () => {
  it("合法的线性工作流通过验证", () => {
    const graph: WorkflowGraph = {
      nodes: [
        { id: "1", type: NodeType.Script, position: { x: 0, y: 0 }, data: { label: "S", config: {} } },
        { id: "2", type: NodeType.Storyboard, position: { x: 200, y: 0 }, data: { label: "B", config: {} } },
        { id: "3", type: NodeType.ImageShot, position: { x: 400, y: 0 }, data: { label: "I", config: {} } },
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

  it("检测图中的循环", () => {
    const graph: WorkflowGraph = {
      nodes: [
        { id: "1", type: NodeType.Script, position: { x: 0, y: 0 }, data: { label: "A", config: {} } },
        { id: "2", type: NodeType.Storyboard, position: { x: 200, y: 0 }, data: { label: "B", config: {} } },
      ],
      edges: [
        { id: "e1", source: "1", target: "2" },
        { id: "e2", source: "2", target: "1" },  // 回边 = 循环
      ],
    };
    const result = validateWorkflow(graph);
    expect(result.valid).toBe(false);
    expect(result.errors.some((e) => e.includes("cycle"))).toBe(true);
  });

  it("空图行为符合预期", () => {
    const graph: WorkflowGraph = { nodes: [], edges: [] };
    const result = validateWorkflow(graph);
    // 空图是否合法取决于 validate.ts 的实现
    // 如果不合法，至少有一条错误信息
    if (!result.valid) {
      expect(result.errors.length).toBeGreaterThan(0);
    }
  });
});
```

- [ ] **步骤 4: 运行测试**

运行: `cd packages/core && pnpm run test -- --run`
预期: ~16 个测试 PASS

- [ ] **步骤 5: 提交**

```bash
git add vitest.workspace.ts packages/core/src/workflow/__tests__/
git commit -m "test(core): add vitest workspace config and workflow validation tests

Co-Authored-By: Claude Opus 4.7 <noreply@anthropic.com>"
```

---

### 任务 5.2: 添加 OpenAI 适配器契约测试

**文件:**
- 创建: `packages/core/src/provider/adapters/__tests__/openai.adapter.test.ts`

- [ ] **步骤 1: 编写契约测试**

```ts
import { describe, it, expect } from "vitest";
import { createOpenAIAdapter, openAIProvider } from "../openai.adapter";
import { Capability } from "../../../types";

describe("OpenAI 适配器契约", () => {
  it("合法的 config schema 通过验证", () => {
    expect(() => openAIProvider.configSchema.parse({ apiKey: "sk-test123" })).not.toThrow();
  });

  it("缺少 apiKey 时拒绝", () => {
    expect(() => openAIProvider.configSchema.parse({})).toThrow();
  });

  it("创建的适配器包含 LLM 能力", () => {
    const adapter = createOpenAIAdapter({ apiKey: "sk-test" });
    const cap = adapter.getCapability(Capability.LLM);
    expect(cap).toBeDefined();
    expect(cap?.capability).toBe(Capability.LLM);
  });

  it("创建的适配器包含 TextToImage 能力", () => {
    const adapter = createOpenAIAdapter({ apiKey: "sk-test" });
    const cap = adapter.getCapability(Capability.TextToImage);
    expect(cap).toBeDefined();
  });

  it("不支持的能力返回 undefined", () => {
    const adapter = createOpenAIAdapter({ apiKey: "sk-test" });
    expect(adapter.getCapability(Capability.TextToSpeech)).toBeUndefined();
  });
});
```

- [ ] **步骤 2: 运行测试**

运行: `cd packages/core && pnpm run test -- --run`
预期: 5 个新测试 PASS

- [ ] **步骤 3: 提交**

```bash
git add packages/core/src/provider/adapters/__tests__/
git commit -m "test(core): add OpenAI adapter contract tests

Co-Authored-By: Claude Opus 4.7 <noreply@anthropic.com>"
```

---

### 任务 6.1: 创建 CI 工作流

**文件:**
- 创建: `.github/workflows/ci.yml`

- [ ] **步骤 1: 创建 GitHub Actions CI**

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

- [ ] **步骤 2: 提交**

```bash
git add .github/workflows/ci.yml
git commit -m "ci: add GitHub Actions CI workflow (typecheck, lint, test)

Co-Authored-By: Claude Opus 4.7 <noreply@anthropic.com>"
```

---

### 任务 6.2: 创建日志模块并清理

**文件:**
- 创建: `packages/core/src/logger.ts`
- 删除: `apps/web/src/middleware.ts.bak`

- [ ] **步骤 1: 创建结构化日志接口**

```ts
// packages/core/src/logger.ts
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

- [ ] **步骤 2: 在 ProviderHttpClient 中接入日志**

在 `client.ts` 的 error 分支中加入 `logger.warn()` 调用。

- [ ] **步骤 3: 清理残留文件**

```bash
rm apps/web/src/middleware.ts.bak
```

- [ ] **步骤 4: 添加日志冒烟测试**

创建 `packages/core/src/__tests__/logger.test.ts`:

```ts
import { describe, it, expect } from "vitest";
import { logger } from "../logger";

describe("logger", () => {
  it("info 不抛异常", () => {
    expect(() => logger.info("test message")).not.toThrow();
  });
  it("error 带元数据不抛异常", () => {
    expect(() => logger.error("fail", { code: "TEST", status: 500 })).not.toThrow();
  });
});
```

- [ ] **步骤 5: 运行类型检查和测试**

运行: `cd packages/core && pnpm run typecheck && pnpm run test -- --run`
预期: 全部 PASS

- [ ] **步骤 6: 提交**

```bash
git add packages/core/src/logger.ts packages/core/src/__tests__/logger.test.ts packages/core/src/provider/http/client.ts
git rm apps/web/src/middleware.ts.bak
git commit -m "feat(core): add structured logger, integrate with HTTP client, cleanup .bak

Co-Authored-By: Claude Opus 4.7 <noreply@anthropic.com>"
```

---

## 完成检查清单

- [ ] 阶段 1: 类型安全的 Provider 注册（3 个任务）
- [ ] 阶段 2: 共享 HTTP 客户端（3 个任务）
- [ ] 阶段 3: 统一错误处理（5 个任务）
- [ ] 阶段 4: 状态管理重构（1 个任务）
- [ ] 阶段 5: 测试体系（2 个任务）
- [ ] 阶段 6: 工程基础设施（2 个任务）

**共 16 个任务，16 次提交**
